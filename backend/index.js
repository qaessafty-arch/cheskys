/**
 * PRODUCTION MULTIPLAYER CHESS PLATFORM BACKEND
 * Technology Stack: Node.js + Express + Socket.IO + Redis + PostgreSQL + chess.js
 */

import http from 'http';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import Joi from 'joi';
import pg from 'pg';
import Redis from 'ioredis';
import { Chess } from 'chess.js';
import { v4 as uuidv4 } from 'uuid';
import winston from 'winston';
import dotenv from 'dotenv';
import crypto from 'crypto';
import cookieParser from 'cookie-parser';
import csrf from 'csurf';
import { registerUser, loginUser, logoutUser, socketAuthMiddleware } from './auth.js';
import { calculateRatingChanges, scoreForWinner, DEFAULT_RATING } from './elo.js';
import apiRouter from './routes.js';
import { AntiCheatService } from './antiCheat.js';
import { SocialService } from './social.js';
import { TournamentEngine } from './tournament.js';
import { AnalysisQueueService } from './bullQueue.js';

dotenv.config();

// ==========================================
// 1. CONFIGURATION & LOGGER SETUP
// ==========================================
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;
// No built-in password: production must name its database; local runs fall back to a local
// database reached with the standard PG* variables.
const DATABASE_URL = process.env.DATABASE_URL || (process.env.NODE_ENV === 'production' ? '' : 'postgres://localhost:5432/chess_db');
if (!DATABASE_URL) {
  throw new Error('DATABASE_URL must be set in production');
}
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

if (!JWT_SECRET || !JWT_REFRESH_SECRET) {
  throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be set in environment variables');
}

// Security constants
const MAX_GAME_CODE_ATTEMPTS = 5;
const GAME_CODE_ATTEMPT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const REFRESH_TOKEN_ROTATION = true;
const TOKEN_BLACKLIST_TTL = 7 * 24 * 60 * 60; // 7 days

// Game code attempt tracking (IP-based)
const gameCodeAttempts = new Map();

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    })
  ]
});

// ==========================================
// 2. DATABASE & REDIS CLIENTS
// ==========================================
const { Pool } = pg;
const db = new Pool({
  connectionString: DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
});

db.on('error', (err) => {
  logger.error('Unexpected database client error', { error: err.message });
});

let redis;
try {
  redis = new Redis(REDIS_URL, {
    retryStrategy: (times) => Math.min(times * 50, 2000),
    maxRetriesPerRequest: 3
  });
  redis.on('connect', () => logger.info('Connected to Redis server'));
  redis.on('error', (err) => logger.warn('Redis error (falling back to memory)', { error: err.message }));
} catch (e) {
  logger.warn('Failed to initialize Redis, using in-memory mock fallback');
}

// In-memory cache fallback if Redis is unreachable
const memoryStore = new Map();
const memoryExpiry = new Map();

const cacheGet = async (key) => {
  try {
    if (redis && redis.status === 'ready') return await redis.get(key);
  } catch {}
  if (memoryExpiry.has(key) && Date.now() > memoryExpiry.get(key)) {
    memoryStore.delete(key);
    memoryExpiry.delete(key);
    return null;
  }
  return memoryStore.get(key) || null;
};

const cacheSet = async (key, val, ttlSeconds = 300) => {
  try {
    if (redis && redis.status === 'ready') return await redis.set(key, val, 'EX', ttlSeconds);
  } catch {}
  memoryStore.set(key, val);
  memoryExpiry.set(key, Date.now() + ttlSeconds * 1000);
};

const cacheDel = async (key) => {
  try {
    if (redis && redis.status === 'ready') return await redis.del(key);
  } catch {}
  memoryStore.delete(key);
  memoryExpiry.delete(key);
};

// ==========================================
// 3. EXPRESS APP & MIDDLEWARE
// ==========================================
const app = express();
const server = http.createServer(app);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      fontSrc: ["'self'"],
      connectSrc: ["'self'", "wss:", "https:"],
      frameSrc: ["'none'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"]
    }
  },
  hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  crossOriginEmbedderPolicy: false
}));

// Prevent clickjacking
app.use((req, res, next) => {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Download-Options', 'noopen');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  next();
});
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map(o => o.trim())
  : ['http://localhost:5173', 'https://cheskys.vercel.app', 'https://qaessafty-arch.github.io'];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
app.use(cookieParser());

// Security headers for cookies
app.use((req, res, next) => {
  res.cookie('test', 'test', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 0
  });
  next();
});

// CSRF protection (disabled for Socket.IO handshake & health checks)
const csrfProtection = csrf({
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 3600000 // 1 hour
  },
  ignoreMethods: ['GET', 'HEAD', 'OPTIONS'],
  value: (req) => req.cookies['csrf-token'] || req.headers['x-csrf-token']
});

app.use((req, res, next) => {
  if (req.path.startsWith('/api/auth/refresh') || req.path === '/api/health' || req.path === '/metrics') {
    return next();
  }
  csrfProtection(req, res, next);
});

// Expose CSRF token endpoint
app.get('/api/csrf-token', (req, res) => {
  res.json({ csrfToken: req.csrfToken() });
});

// Security headers middleware
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Download-Options', 'noopen');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()');
  next();
});

// Rate Limiting: 100 requests per minute per IP
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please slow down.' },
  keyGenerator: (req) => req.ip,
  skip: (req) => req.path === '/api/health' || req.path === '/metrics'
});
app.use('/api/', apiLimiter);

// Auth endpoint specific rate limits
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 attempts per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many auth attempts, please try again later.' }
});
app.use('/api/auth/', authLimiter);

// Refresh token endpoint rate limit
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many refresh attempts, please try again later.' }
});
app.post('/api/auth/refresh', refreshLimiter);

function checkGameCodeAttempts(ip) {
  const now = Date.now();
  const record = gameCodeAttempts.get(ip) || { count: 0, windowStart: Date.now() };
  if (now - record.windowStart > GAME_CODE_ATTEMPT_WINDOW_MS) {
    record.count = 0;
    record.windowStart = now;
  }
  record.count++;
  gameCodeAttempts.set(ip, record);
  return record.count <= MAX_GAME_CODE_ATTEMPTS;
}

function recordGameCodeAttempt(ip, success) {
  const record = gameCodeAttempts.get(ip) || { count: 0, windowStart: Date.now() };
  if (!success) {
    record.count++;
  } else {
    record.count = 0; // Reset on success
  }
  gameCodeAttempts.set(ip, record);
}

// Request validation middleware
app.use((req, res, next) => {
  // Block requests with suspicious patterns
  const suspiciousPatterns = [
    /<script/i,
    /javascript:/i,
    /on\w+\s*=/i,
    /eval\s*\(/i,
    /document\.cookie/i,
    /document\.write/i,
    /innerHTML/i,
    /outerHTML/i
  ];

  const checkValue = (val) => {
    if (typeof val === 'string') {
      return suspiciousPatterns.some(pattern => pattern.test(val));
    }
    if (typeof val === 'object' && val !== null) {
      return Object.values(val).some(checkValue);
    }
    return false;
  };

  if (checkValue(req.body) || checkValue(req.query) || checkValue(req.params)) {
    logger.warn('Suspicious request blocked', {
      ip: req.ip,
      path: req.path,
      userAgent: req.get('user-agent')
    });
    return res.status(400).json({ error: 'Invalid request' });
  }
  next();
});

// Prometheus / Metrics Endpoint
let activeConnectionsCount = 0;
let totalMovesProcessed = 0;
app.get('/metrics', (req, res) => {
  res.setHeader('Content-Type', 'text/plain');
  res.send(`
# HELP chess_active_connections Current active WebSocket connections
# TYPE chess_active_connections gauge
chess_active_connections ${activeConnectionsCount}

# HELP chess_moves_total Total chess moves processed
# TYPE chess_moves_total counter
chess_moves_total ${totalMovesProcessed}

# HELP chess_uptime_seconds Server uptime in seconds
# TYPE chess_uptime_seconds gauge
chess_uptime_seconds ${Math.floor(process.uptime())}
  `.trim());
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    activeSockets: activeConnectionsCount,
    timestamp: new Date().toISOString()
  });
});

// ==========================================
// 4. AUTHENTICATION & JWT UTILITIES
// ==========================================
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access token required' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token' });
    req.user = user;
    next();
  });
};

// 6-Character Game Code Generator (No ambiguous characters: 0/O, 1/I)
// Uses crypto.randomBytes for cryptographic security
const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export function generateGameCode() {
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  }
  return code;
}

// Time control parser: e.g., '10+0' -> { initial: 600, increment: 0 }
export function parseTimeControl(tc) {
  if (!tc || typeof tc !== 'string') return { initialSeconds: 600, incrementSeconds: 0 };
  const parts = tc.split('+');
  const mins = parseInt(parts[0], 10) || 10;
  const inc = parseInt(parts[1], 10) || 0;
  return {
    initialSeconds: mins * 60,
    incrementSeconds: inc
  };
}

// Reads a registered player's current rating. Guests (no account) play at the default rating
// and are never rated.
async function loadPlayerRating(userId) {
  const guest = { rating: DEFAULT_RATING, games: 0, registered: false };
  if (!userId) return guest;
  try {
    const { rows } = await db.query('SELECT elo_rating, games_played FROM users WHERE id = $1', [userId]);
    if (!rows[0]) return guest;
    return {
      rating: rows[0].elo_rating ?? DEFAULT_RATING,
      games: rows[0].games_played ?? 0,
      registered: true
    };
  } catch (err) {
    logger.error('Failed to load player rating', { error: err.message });
    return guest;
  }
}

// Applies a rated result to both players in one transaction. Both rows are locked first,
// so two games that finish at the same moment can't both start from the same old rating.
async function applyRatedResult({ whiteId, blackId, winner }) {
  const outcome = winner === 'white' || winner === 'black' ? winner : 'draw';
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'SELECT id, elo_rating, games_played FROM users WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE',
      [[whiteId, blackId]]
    );
    const white = rows.find(r => r.id === whiteId);
    const black = rows.find(r => r.id === blackId);
    if (!white || !black) {
      await client.query('ROLLBACK');
      return null;
    }

    const change = calculateRatingChanges({
      whiteRating: white.elo_rating,
      blackRating: black.elo_rating,
      whiteGames: white.games_played,
      blackGames: black.games_played,
      scoreWhite: scoreForWinner(outcome)
    });

    const update = `UPDATE users
      SET elo_rating = $1,
          peak_rating = GREATEST(peak_rating, $1),
          games_played = games_played + 1,
          games_won = games_won + $2,
          games_drawn = games_drawn + $3,
          games_lost = games_lost + $4
      WHERE id = $5`;
    const stats = (side) => ({
      won: outcome === side ? 1 : 0,
      drawn: outcome === 'draw' ? 1 : 0,
      lost: outcome !== side && outcome !== 'draw' ? 1 : 0
    });

    const w = stats('white');
    const b = stats('black');
    await client.query(update, [change.newWhiteRating, w.won, w.drawn, w.lost, whiteId]);
    await client.query(update, [change.newBlackRating, b.won, b.drawn, b.lost, blackId]);
    await client.query('COMMIT');

    return {
      newWhiteRating: change.newWhiteRating,
      newBlackRating: change.newBlackRating,
      whiteDelta: change.whiteDelta,
      blackDelta: change.blackDelta
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    logger.error('Failed to apply rated result', { error: err.message });
    return null;
  } finally {
    client.release();
  }
}

// ==========================================
// 5. REST API ROUTES
// ==========================================

// Register
app.post('/api/auth/register', async (req, res) => {
  const schema = Joi.object({
    username: Joi.string().alphanum().min(3).max(30).required(),
    email: Joi.string().email().required(),
    password: Joi.string().min(6).required(),
    countryCode: Joi.string().max(3).default('US')
  });

  const { error, value } = schema.validate(req.body);
  if (error) return res.status(400).json({ error: error.details[0].message });

  try {
    const passwordHash = await bcrypt.hash(value.password, 12);
    const result = await db.query(
      `INSERT INTO users (username, email, password_hash, country_code)
       VALUES ($1, $2, $3, $4)
       RETURNING id, username, email, elo_rating, country_code, created_at`,
      [value.username, value.email, passwordHash, value.countryCode]
    );

    const user = result.rows[0];
    const accessToken = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '15m' });
    const refreshToken = jwt.sign({ id: user.id }, JWT_REFRESH_SECRET, { expiresIn: '7d' });

    res.status(201).json({ user, accessToken, refreshToken });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Username or email already exists' });
    }
    logger.error('Registration error', { error: err.message });
    res.status(500).json({ error: 'Failed to create user account' });
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  const schema = Joi.object({
    emailOrUsername: Joi.string().required(),
    password: Joi.string().required()
  });
  const { error, value } = schema.validate(req.body);
  if (error) return res.status(400).json({ error: error.details[0].message });

  try {
    const result = await db.query(
      `SELECT * FROM users WHERE email = $1 OR username = $1`,
      [value.emailOrUsername]
    );

    const user = result.rows[0];
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const match = await bcrypt.compare(value.password, user.password_hash);
    if (!match) return res.status(401).json({ error: 'Invalid credentials' });

    if (user.is_banned && user.banned_until && new Date() < new Date(user.banned_until)) {
      return res.status(403).json({ error: `Account suspended until ${user.banned_until}` });
    }

    const accessToken = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '15m' });
    const refreshToken = jwt.sign({ id: user.id }, JWT_REFRESH_SECRET, { expiresIn: '7d' });

    // Store refresh token in Redis (7 days TTL: 604800s)
    await cacheSet(`refresh:${user.id}`, refreshToken, 604800);

    await db.query('UPDATE users SET last_active = CURRENT_TIMESTAMP WHERE id = $1', [user.id]);

    delete user.password_hash;
    res.json({ user, accessToken, refreshToken });
  } catch (err) {
    logger.error('Login error', { error: err.message });
    res.status(500).json({ error: 'Authentication failed' });
  }
});

// Logout - Invalidate refresh token in Redis
app.post('/api/auth/logout', async (req, res) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (token) {
      try {
        const decoded = jwt.verify(token, JWT_SECRET);
        if (decoded?.id || decoded?.userId) {
          await cacheDel(`refresh:${decoded.id || decoded.userId}`);
        }
      } catch {}
    }
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    res.json({ message: 'Logged out successfully' });
  }
});

// Current User Profile
app.get('/api/users/me', authenticateToken, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, username, email, elo_rating, games_played, games_won, games_drawn, country_code, avatar_url, created_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'User not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Database query failed' });
  }
});

// Get User Profile
app.get('/api/users/:id', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, username, elo_rating, games_played, games_won, games_drawn, country_code, avatar_url, created_at
       FROM users WHERE id = $1`,
      [req.params.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'User not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Database query failed' });
  }
});

// Update User Profile
app.put('/api/users/:id', authenticateToken, async (req, res) => {
  if (req.user.id !== req.params.id) {
    return res.status(403).json({ error: 'Unauthorized to modify this profile' });
  }

  const { countryCode, avatarUrl } = req.body;
  try {
    const result = await db.query(
      `UPDATE users
       SET country_code = COALESCE($1, country_code),
           avatar_url = COALESCE($2, avatar_url),
           last_active = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING id, username, elo_rating, country_code, avatar_url`,
      [countryCode, avatarUrl, req.user.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// Leaderboard: Top players by ELO
app.get('/api/leaderboard', async (req, res) => {
  try {
    const cached = await cacheGet('leaderboard:top100');
    if (cached) return res.json(JSON.parse(cached));

    const result = await db.query(
      `SELECT id, username, elo_rating, games_played, games_won, games_drawn, country_code, avatar_url
       FROM users
       WHERE is_banned = FALSE
       ORDER BY elo_rating DESC
       LIMIT 100`
    );
    await cacheSet('leaderboard:top100', JSON.stringify(result.rows), 60);
    res.json(result.rows);
  } catch (err) {
    logger.error('Leaderboard error', { error: err.message });
    res.status(500).json({ error: 'Failed to fetch leaderboard' });
  }
});

// List Available Public Games
app.get('/api/games/available', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT g.id, g.game_code, g.time_control, g.rated, g.variant, g.created_at,
              u.username AS white_username, u.elo_rating AS white_rating
       FROM games g
       LEFT JOIN users u ON g.white_player_id = u.id
       WHERE g.status = 'waiting'
       ORDER BY g.created_at DESC
       LIMIT 20`
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch available games' });
  }
});

// Get Game Details
app.get('/api/games/:id', async (req, res) => {
  try {
    // Check Redis active game cache first
    const cached = await cacheGet(`game:${req.params.id}`);
    if (cached) return res.json(JSON.parse(cached));

    const result = await db.query(`SELECT * FROM games WHERE id = $1`, [req.params.id]);
    if (!result.rows[0]) return res.status(404).json({ error: 'Game not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve game' });
  }
});

// Get Game PGN
app.get('/api/games/:id/pgn', async (req, res) => {
  try {
    const result = await db.query(`SELECT pgn, game_code FROM games WHERE id = $1`, [req.params.id]);
    if (!result.rows[0]) return res.status(404).json({ error: 'Game not found' });
    res.setHeader('Content-Type', 'application/x-chess-pgn');
    res.setHeader('Content-Disposition', `attachment; filename="game_${result.rows[0].game_code}.pgn"`);
    res.send(result.rows[0].pgn || '');
  } catch (err) {
    res.status(500).json({ error: 'Failed to download PGN' });
  }
});

// Get Game Current FEN
app.get('/api/games/:id/fen', async (req, res) => {
  try {
    const cached = await cacheGet(`game:${req.params.id}`);
    if (cached) {
      const g = JSON.parse(cached);
      return res.json({ fen: g.fen });
    }
    const result = await db.query(`SELECT fen_history FROM games WHERE id = $1`, [req.params.id]);
    if (!result.rows[0]) return res.status(404).json({ error: 'Game not found' });
    const history = result.rows[0].fen_history;
    const currentFen = Array.isArray(history) && history.length > 0
      ? history[history.length - 1]
      : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    res.json({ fen: currentFen });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve FEN' });
  }
});

// Create Game via REST API
app.post('/api/games', authenticateToken, async (req, res) => {
  const { timeControl = '10+0', rated = true, variant = 'standard', colorPreference = 'white' } = req.body;
  const gameCode = generateGameCode();
  const whiteId = colorPreference === 'black' ? null : req.user.id;
  const blackId = colorPreference === 'black' ? req.user.id : null;

  try {
    const result = await db.query(
      `INSERT INTO games (game_code, white_player_id, black_player_id, time_control, rated, variant, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'waiting')
       RETURNING *`,
      [gameCode, whiteId, blackId, timeControl, rated, variant]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create game' });
  }
});

// Join Game via REST API
app.post('/api/games/:id/join', authenticateToken, async (req, res) => {
  try {
    const gameRes = await db.query(`SELECT * FROM games WHERE id = $1 AND status = 'waiting'`, [req.params.id]);
    const game = gameRes.rows[0];
    if (!game) return res.status(404).json({ error: 'Game not open for joining' });

    let updateQuery;
    let params;
    if (!game.white_player_id && game.black_player_id !== req.user.id) {
      updateQuery = `UPDATE games SET white_player_id = $1, status = 'active', start_time = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *`;
      params = [req.user.id, game.id];
    } else if (!game.black_player_id && game.white_player_id !== req.user.id) {
      updateQuery = `UPDATE games SET black_player_id = $1, status = 'active', start_time = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *`;
      params = [req.user.id, game.id];
    } else {
      return res.status(400).json({ error: 'Cannot join own game or game is already full' });
    }

    const updated = await db.query(updateQuery, params);
    res.json(updated.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to join game' });
  }
});

// Tournament Endpoints
app.get('/api/tournaments', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT t.*, u.username AS creator_name, COUNT(p.user_id) as participant_count
       FROM tournaments t
       LEFT JOIN users u ON t.created_by = u.id
       LEFT JOIN tournament_participants p ON t.id = p.tournament_id
       GROUP BY t.id, u.username
       ORDER BY t.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve tournaments' });
  }
});

app.post('/api/tournaments', authenticateToken, async (req, res) => {
  const { name, type = 'swiss', maxPlayers = 16, timeControl = '5+3', prizePool = 0 } = req.body;
  try {
    const result = await db.query(
      `INSERT INTO tournaments (name, type, max_players, time_control, prize_pool, created_by, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending')
       RETURNING *`,
      [name, type, maxPlayers, timeControl, prizePool, req.user.id]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create tournament' });
  }
});

app.post('/api/tournaments/:id/join', authenticateToken, async (req, res) => {
  try {
    await db.query(
      `INSERT INTO tournament_participants (tournament_id, user_id, score, tiebreak_score)
       VALUES ($1, $2, 0.0, 0.0)
       ON CONFLICT DO NOTHING`,
      [req.params.id, req.user.id]
    );
    res.json({ success: true, message: 'Joined tournament successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to register for tournament' });
  }
});

app.get('/api/tournaments/:id', async (req, res) => {
  try {
    const tourneyRes = await db.query(`SELECT * FROM tournaments WHERE id = $1`, [req.params.id]);
    if (!tourneyRes.rows[0]) return res.status(404).json({ error: 'Tournament not found' });

    const participants = await db.query(
      `SELECT p.*, u.username, u.elo_rating, u.country_code
       FROM tournament_participants p
       JOIN users u ON p.user_id = u.id
       WHERE p.tournament_id = $1
       ORDER BY p.score DESC, p.tiebreak_score DESC`,
      [req.params.id]
    );

    res.json({
      tournament: tourneyRes.rows[0],
      participants: participants.rows
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tournament' });
  }
});

// WebSocket connection tracking for rate limiting
const socketConnections = new Map();
const socketEventCounts = new Map(); // key: "userId:eventName" -> { count, windowStart }

function trackSocketConnection(socket, userId) {
  const now = Date.now();
  const key = userId || socket.id;
  const record = socketConnections.get(key) || { count: 0, windowStart: Date.now() };
  if (now - record.windowStart > 60000) {
    record.count = 0;
    record.windowStart = now;
  }
  record.count++;
  socketConnections.set(key, record);
  if (socketConnections.size > 10000) {
    const cutoff = Date.now() - 120000;
    for (const [k, v] of socketConnections.entries()) {
      if (v.windowStart < cutoff) socketConnections.delete(k);
    }
  }
  return record.count;
}

function checkSocketRateLimit(socket, userId, maxPerMinute = 30) {
  const count = trackSocketConnection(socket, userId);
  return count <= maxPerMinute;
}

// Per-event WebSocket rate limiting
const socketEventCountsMap = new Map(); // "userId:eventName" -> { count, windowStart }

function trackSocketEvent(userId, eventName) {
  const now = Date.now();
  const key = `${userId}:${eventName}`;
  const record = socketEventCountsMap.get(key) || { count: 0, windowStart: Date.now() };
  if (now - record.windowStart > 60000) {
    record.count = 0;
    record.windowStart = now;
  }
  record.count++;
  socketEventCountsMap.set(key, record);
  return record.count;
}

function checkSocketEventRateLimit(userId, eventName, maxPerMinute) {
  const count = trackSocketEvent(userId, eventName);
  return count <= maxPerMinute;
}

// Sensitive event rate limits (per minute per user)
const WS_EVENT_LIMITS = {
  makeMove: 30,
  resign: 5,
  offerDraw: 10,
  acceptDraw: 5,
  declineDraw: 5,
  requestTakeback: 10,
  acceptTakeback: 5,
  declineTakeback: 5,
  pauseGame: 5,
  resumeGame: 5,
  claimDraw: 5,
  sendMessage: 20,
  spectateGame: 10,
  stopSpectating: 10,
  heartbeat: 60,
  reconnectGame: 10,
  quickMatch: 5,
  cancelMatchmaking: 10
};

// ==========================================
// 6. REAL-TIME ENGINE & SOCKET.IO EVENTS
// ==========================================
const io = new SocketIOServer(server, {
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST'],
    credentials: true
  },
  pingInterval: 10000,
  pingTimeout: 5000
});

// Modular Services Integration
const antiCheatService = new AntiCheatService(redis, io);
const socialService = new SocialService(io);
const tournamentEngine = new TournamentEngine(io);
const analysisQueue = new AnalysisQueueService(redis, antiCheatService);

app.locals.redis = redis;
app.locals.antiCheatService = antiCheatService;
app.locals.socialService = socialService;
app.locals.tournamentEngine = tournamentEngine;
app.locals.analysisQueue = analysisQueue;

// Mount extended REST API routes
app.use(apiRouter);

// BACKEND: Socket.IO middleware - authenticate on connection
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) {
    // Allow guest / preview connections
    return next();
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    socket.userId = decoded.userId || decoded.id;
    socket.user = decoded;
    next();
  } catch (err) {
    next(new Error('Authentication error'));
  }
});

// Active game runtime objects kept in memory + synchronized with Redis
class GameSession {
  constructor(data) {
    this.id = data.id || uuidv4();
    this.gameCode = data.gameCode || generateGameCode();
    this.white = data.white || null; // { id, username, rating, socketId }
    this.black = data.black || null;
    this.spectators = new Set();
    this.timeControl = data.timeControl || '10+0';
    this.rated = data.rated !== false;
    this.variant = data.variant || 'standard';
    this.status = data.status || 'waiting'; // 'waiting', 'active', 'completed', 'paused'
    
    const tc = parseTimeControl(this.timeControl);
    this.timeWhite = data.timeWhite ?? tc.initialSeconds;
    this.timeBlack = data.timeBlack ?? tc.initialSeconds;
    this.increment = tc.incrementSeconds;

    this.chess = new Chess(data.initialFen || undefined);
    this.initialFen = this.chess.fen();
    this.moveTimes = [];
    this.fenHistory = [this.initialFen];
    this.movesList = [];
    this.pendingDraw = null; // color 'w' or 'b'
    this.pendingTakeback = null;
    this.lastMoveTimestamp = Date.now();
    this.timerInterval = null;
  }

  startTimer(onTimeout) {
    if (this.timerInterval) clearInterval(this.timerInterval);
    this.lastMoveTimestamp = Date.now();

    this.timerInterval = setInterval(() => {
      if (this.status !== 'active') return;

      const turn = this.chess.turn(); // 'w' or 'b'
      if (turn === 'w') {
        this.timeWhite = Math.max(0, this.timeWhite - 1);
        if (this.timeWhite <= 0) {
          clearInterval(this.timerInterval);
          onTimeout('w');
        }
      } else {
        this.timeBlack = Math.max(0, this.timeBlack - 1);
        if (this.timeBlack <= 0) {
          clearInterval(this.timerInterval);
          onTimeout('b');
        }
      }

      // Broadcast timer updates every second
      io.to(this.id).emit('timerUpdate', {
        white: this.timeWhite,
        black: this.timeBlack,
        active: turn === 'w' ? 'white' : 'black'
      });
    }, 1000);
  }

  stopTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  serialize() {
    return {
      id: this.id,
      gameCode: this.gameCode,
      white: this.white,
      black: this.black,
      timeControl: this.timeControl,
      timeWhite: this.timeWhite,
      timeBlack: this.timeBlack,
      status: this.status,
      fen: this.chess.fen(),
      turn: this.chess.turn(),
      pgn: this.chess.pgn(),
      moveCount: this.movesList.length
    };
  }
}

// Runtime active sessions map
const activeGames = new Map();
const gameCodeIndex = new Map();
const quickMatchQueue = new Map(); // timeControl -> array of waiting players

// Anti-Cheat Engine: Evaluates timing variance & suspicious speed
const antiCheatTracker = new Map(); // userId -> { moveTimes: [], flags: 0 }

function evaluateAntiCheat(userId, moveDurationMs, gameId) {
  if (!antiCheatTracker.has(userId)) {
    antiCheatTracker.set(userId, { moveTimes: [], flags: 0 });
  }

  const tracker = antiCheatTracker.get(userId);
  tracker.moveTimes.push(moveDurationMs);

  if (tracker.moveTimes.length >= 10) {
    const recent = tracker.moveTimes.slice(-10);
    const avg = recent.reduce((a, b) => a + b, 0) / recent.length;
    const variance = Math.sqrt(recent.map(x => Math.pow(x - avg, 2)).reduce((a, b) => a + b, 0) / recent.length);

    // Rule 1: Move time variance < 50ms with average < 300ms
    // Rule 2: Consistently fast moves (<200ms average with low variance)
    if ((avg < 300 && variance < 50) || (avg < 200 && variance < 80)) {
      tracker.flags += 1;
      logger.warn(`[Anti-Cheat] Suspicious play flagged for user ${userId}`, { avg, variance, flags: tracker.flags });

      // Save flag to database
      db.query(
        `INSERT INTO anti_cheat_flags (user_id, game_id, flag_type, metric_value, threshold_value, flag_count)
         VALUES ($1, $2, 'SUPERHUMAN_TIME_VARIANCE', $3, 50, $4)`,
        [userId, gameId, variance, tracker.flags]
      ).catch(() => {});

      // Notify moderators via WebSocket
      io.to('moderators').emit('antiCheatAlert', {
        userId,
        gameId,
        flag: 'SUPERHUMAN_TIMING_VARIANCE',
        avgTime: Math.round(avg),
        variance: Math.round(variance),
        totalFlags: tracker.flags
      });

      // Auto-ban after 5 flags (7 days)
      if (tracker.flags >= 5) {
        const bannedUntil = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        db.query(`UPDATE users SET is_banned = TRUE, banned_until = $1 WHERE id = $2`, [bannedUntil, userId]).catch(() => {});
        logger.error(`[Anti-Cheat] User ${userId} auto-banned for 7 days.`);
      }
    }
  }
}

// WS connection rate limiter
io.use((socket, next) => {
  if (!checkSocketRateLimit(socket, socket.userId)) {
    return next(new Error('Rate limit exceeded'));
  }
  next();
});

// Socket Connection Lifecycle
io.on('connection', (socket) => {
  activeConnectionsCount++;
  let currentUserId = null;
  let currentGameId = null;

  // Authentication & handshake
  const token = socket.handshake.auth?.token;
  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      currentUserId = decoded.id;
      socket.join(`user:${currentUserId}`);
    } catch {}
  }

  // 1. 'createGame'
  socket.on('createGame', async ({ timeControl = '10+0', rated = true, variant = 'standard', colorPreference = 'white', visibility = 'public' }, callback) => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'createGame', WS_EVENT_LIMITS.quickMatch)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many game creation requests' });
      return;
    }
    try {
      const gameId = uuidv4();
      const code = generateGameCode();
      const session = new GameSession({
        id: gameId,
        gameCode: code,
        timeControl,
        rated,
        variant
      });

      const ownRating = await loadPlayerRating(currentUserId);
      const playerInfo = {
        id: currentUserId || socket.id,
        username: socket.handshake.auth?.username || 'Player 1',
        rating: ownRating.rating,
        games: ownRating.games,
        registered: ownRating.registered,
        socketId: socket.id
      };

      if (colorPreference === 'black') {
        session.black = playerInfo;
      } else if (colorPreference === 'white') {
        session.white = playerInfo;
      } else {
        crypto.randomBytes(1)[0] > 127 ? (session.white = playerInfo) : (session.black = playerInfo);
      }

      activeGames.set(gameId, session);
      gameCodeIndex.set(code, gameId);
      socket.join(gameId);
      currentGameId = gameId;

      await cacheSet(`game:${gameId}`, JSON.stringify(session.serialize()), 3600);

      const response = { gameId, gameCode: code, visibility };
      socket.emit('gameCreated', response);
      if (typeof callback === 'function') callback(response);
    } catch (err) {
      socket.emit('error', { code: 'CREATE_GAME_FAILED', message: err.message });
    }
  });

  // 2. 'joinGame'
  socket.on('joinGame', async ({ gameCode }, callback) => {
    try {
      // Get client IP for rate limiting
      const clientIp = socket.handshake.headers['x-forwarded-for'] || socket.handshake.address;
      if (!checkGameCodeAttempts(clientIp)) {
        recordGameCodeAttempt(clientIp, false);
        return socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many failed join attempts, please wait' });
      }

      try {
        const cleanCode = (gameCode || '').trim().toUpperCase();
        const gameId = gameCodeIndex.get(cleanCode);
        if (!gameId || !activeGames.has(gameId)) {
          recordGameCodeAttempt(clientIp, false);
          return socket.emit('error', { code: 'GAME_NOT_FOUND', message: 'No game found with code ' + cleanCode });
        }
      } catch (err) {
        recordGameCodeAttempt(clientIp, false);
        throw err;
      }

      // If we get here, the game code exists - reset attempts
      const cleanCode = (gameCode || '').trim().toUpperCase();
      const gameId = gameCodeIndex.get(cleanCode);
      recordGameCodeAttempt(clientIp, true);

      const session = activeGames.get(gameId);
      if (session.status !== 'waiting') {
        return socket.emit('error', { code: 'GAME_ALREADY_STARTED', message: 'This game has already commenced' });
      }

      const ownRating = await loadPlayerRating(currentUserId);
      const playerInfo = {
        id: currentUserId || socket.id,
        username: socket.handshake.auth?.username || 'Player 2',
        rating: ownRating.rating,
        games: ownRating.games,
        registered: ownRating.registered,
        socketId: socket.id
      };

      let assignedColor = 'b';
      if (!session.white) {
        session.white = playerInfo;
        assignedColor = 'w';
      } else if (!session.black) {
        session.black = playerInfo;
        assignedColor = 'b';
      }

      session.status = 'active';
      socket.join(gameId);
      currentGameId = gameId;

      // Notify player who joined
      socket.emit('gameJoined', {
        gameId,
        color: assignedColor === 'w' ? 'white' : 'black',
        opponent: assignedColor === 'w' ? session.black : session.white,
        timeControl: session.timeControl,
        variant: session.variant,
        initialFen: session.initialFen,
        rated: session.rated
      });

      // Notify entire room game started
      io.to(gameId).emit('gameStarted', {
        gameId,
        white: session.white,
        black: session.black,
        timeControl: session.timeControl,
        initialFen: session.initialFen,
        variant: session.variant
      });

      // Start clock
      session.startTimer(async (timeoutColor) => {
        handleGameOver(session, {
          result: timeoutColor === 'w' ? '0-1' : '1-0',
          reason: 'timeout',
          winner: timeoutColor === 'w' ? 'black' : 'white'
        });
      });

      if (typeof callback === 'function') callback({ success: true, gameId });
    } catch (err) {
      socket.emit('error', { code: 'JOIN_GAME_FAILED', message: err.message });
    }
  });

  // 3. 'quickMatch'
  socket.on('quickMatch', async ({ timeControl = '10+0' }) => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'quickMatch', WS_EVENT_LIMITS.quickMatch)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many quick match requests' });
      return;
    }
    if (!quickMatchQueue.has(timeControl)) {
      quickMatchQueue.set(timeControl, []);
    }
    const queue = quickMatchQueue.get(timeControl);
    const ownRating = await loadPlayerRating(currentUserId);
    const playerInfo = {
      id: currentUserId || socket.id,
      username: socket.handshake.auth?.username || 'Guest',
      rating: ownRating.rating,
      games: ownRating.games,
      registered: ownRating.registered,
      socket
    };

    if (queue.length > 0) {
      const opponent = queue.shift();
      const gameId = uuidv4();
      const code = generateGameCode();
      const session = new GameSession({ id: gameId, gameCode: code, timeControl, rated: true });

      session.white = opponent;
      session.black = playerInfo;
      session.status = 'active';

      activeGames.set(gameId, session);
      gameCodeIndex.set(code, gameId);

      opponent.socket.join(gameId);
      socket.join(gameId);

      io.to(gameId).emit('gameStarted', {
        gameId,
        white: { id: session.white.id, username: session.white.username, rating: session.white.rating },
        black: { id: session.black.id, username: session.black.username, rating: session.black.rating },
        timeControl,
        initialFen: session.initialFen,
        variant: 'standard'
      });

      session.startTimer((timeoutColor) => {
        handleGameOver(session, {
          result: timeoutColor === 'w' ? '0-1' : '1-0',
          reason: 'timeout',
          winner: timeoutColor === 'w' ? 'black' : 'white'
        });
      });
    } else {
      queue.push(playerInfo);
      socket.emit('matchmakingQueued', { timeControl });
    }
  });

  // 4. 'cancelMatchmaking'
  socket.on('cancelMatchmaking', () => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'cancelMatchmaking', WS_EVENT_LIMITS.cancelMatchmaking)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many cancel requests' });
      return;
    }
    for (const [tc, queue] of quickMatchQueue.entries()) {
      const idx = queue.findIndex(p => p.socket.id === socket.id);
      if (idx !== -1) {
        queue.splice(idx, 1);
        socket.emit('matchmakingCancelled');
        break;
      }
    }
  });

  // 5. 'makeMove'
  socket.on('makeMove', async ({ gameId, from, to, promotion = 'q' }, callback) => {
    const session = activeGames.get(gameId);
    if (!session || session.status !== 'active') {
      const err = { code: 'INVALID_GAME', message: 'Game is not active' };
      socket.emit('error', err);
      if (typeof callback === 'function') callback(err);
      return;
    }

    const currentTurn = session.chess.turn(); // 'w' or 'b'
    const isWhite = (session.white?.socketId === socket.id) || (session.white?.id === currentUserId);
    const isBlack = (session.black?.socketId === socket.id) || (session.black?.id === currentUserId);

    if ((currentTurn === 'w' && !isWhite) || (currentTurn === 'b' && !isBlack)) {
      const err = { code: 'NOT_YOUR_TURN', message: 'It is not your turn' };
      socket.emit('error', err);
      if (typeof callback === 'function') callback(err);
      return;
    }

    // Time elapsed for move
    const now = Date.now();
    const elapsedMs = now - session.lastMoveTimestamp;
    session.lastMoveTimestamp = now;

    // Run Anti-cheat analysis
    const movingPlayerId = currentTurn === 'w' ? session.white?.id : session.black?.id;
    if (movingPlayerId) {
      evaluateAntiCheat(movingPlayerId, elapsedMs, session.id);
    }

    // Per-event WS rate limit for makeMove
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'makeMove', WS_EVENT_LIMITS.makeMove)) {
      const err = { code: 'RATE_LIMITED', message: 'Too many moves, please slow down' };
      socket.emit('error', err);
      if (typeof callback === 'function') callback(err);
      return;
    }

    const fenBefore = session.chess.fen();
    let moveResult;
    try {
      moveResult = session.chess.move({ from, to, promotion });
    } catch {
      moveResult = null;
    }

    if (!moveResult) {
      const err = { code: 'ILLEGAL_MOVE', message: `Illegal move: ${from} -> ${to}` };
      socket.emit('error', err);
      if (typeof callback === 'function') callback(err);
      return;
    }

    totalMovesProcessed++;
    const fenAfter = session.chess.fen();
    session.fenHistory.push(fenAfter);
    session.moveTimes.push(elapsedMs);

    // Apply time increment
    if (currentTurn === 'w') session.timeWhite += session.increment;
    else session.timeBlack += session.increment;

    const movePayload = {
      move: { from, to, promotion },
      san: moveResult.san,
      fen: fenAfter,
      turn: session.chess.turn(),
      captured: moveResult.captured || null,
      promotion: moveResult.promotion || null,
      lastMove: { from, to },
      legalMoves: session.chess.moves({ verbose: true }),
      timeWhite: session.timeWhite,
      timeBlack: session.timeBlack,
      moveNumber: session.fenHistory.length - 1,
      isCheck: session.chess.isCheck(),
      isCheckmate: session.chess.isCheckmate(),
      isStalemate: session.chess.isStalemate(),
      isDraw: session.chess.isDraw(),
      pgn: session.chess.pgn()
    };

    session.movesList.push({
      fenBefore,
      fenAfter,
      san: moveResult.san,
      from,
      to,
      piece: moveResult.piece,
      captured: moveResult.captured,
      elapsed: elapsedMs
    });

    // Broadcast move to all participants and spectators
    io.to(gameId).emit('moveMade', movePayload);
    if (typeof callback === 'function') callback({ success: true, ...movePayload });

    // Check game termination conditions
    if (session.chess.isGameOver()) {
      let result = '½-½';
      let reason = 'draw';
      let winner = 'draw';

      if (session.chess.isCheckmate()) {
        result = currentTurn === 'w' ? '1-0' : '0-1';
        reason = 'checkmate';
        winner = currentTurn === 'w' ? 'white' : 'black';
      } else if (session.chess.isStalemate()) {
        reason = 'stalemate';
      } else if (session.chess.isThreefoldRepetition()) {
        reason = 'threefold_repetition';
      } else if (session.chess.isInsufficientMaterial()) {
        reason = 'insufficient_material';
      }

      await handleGameOver(session, { result, reason, winner });
    }
  });

  // 6. 'resign'
  socket.on('resign', async ({ gameId }) => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'resign', WS_EVENT_LIMITS.resign)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many resignations' });
      return;
    }
    const session = activeGames.get(gameId);
    if (!session || session.status !== 'active') return;

    const isWhite = (session.white?.socketId === socket.id) || (session.white?.id === currentUserId);
    const winner = isWhite ? 'black' : 'white';
    const result = isWhite ? '0-1' : '1-0';

    await handleGameOver(session, { result, reason: 'resignation', winner });
  });

  // 7. Draw Offer & Response
  socket.on('offerDraw', ({ gameId }) => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'offerDraw', WS_EVENT_LIMITS.offerDraw)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many draw offers' });
      return;
    }
    const session = activeGames.get(gameId);
    if (!session || session.status !== 'active') return;
    const isWhite = (session.white?.socketId === socket.id) || (session.white?.id === currentUserId);
    session.pendingDraw = isWhite ? 'w' : 'b';

    socket.to(gameId).emit('drawOffered', {
      offeredBy: isWhite ? 'white' : 'black',
      playerId: currentUserId || socket.id
    });
  });

  socket.on('acceptDraw', async ({ gameId }) => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'acceptDraw', WS_EVENT_LIMITS.acceptDraw)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many draw acceptances' });
      return;
    }
    const session = activeGames.get(gameId);
    if (!session || session.status !== 'active' || !session.pendingDraw) return;
    await handleGameOver(session, { result: '½-½', reason: 'draw_agreement', winner: 'draw' });
    io.to(gameId).emit('drawAccepted');
  });

  socket.on('declineDraw', ({ gameId }) => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'declineDraw', WS_EVENT_LIMITS.declineDraw)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many draw declines' });
      return;
    }
    const session = activeGames.get(gameId);
    if (session) {
      session.pendingDraw = null;
      io.to(gameId).emit('drawDeclined');
    }
  });

  // 8. Takeback Request & Handling
  socket.on('requestTakeback', ({ gameId, moveIndex }) => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'requestTakeback', WS_EVENT_LIMITS.requestTakeback)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many takeback requests' });
      return;
    }
    const session = activeGames.get(gameId);
    if (!session || session.status !== 'active') return;
    const isWhite = (session.white?.socketId === socket.id) || (session.white?.id === currentUserId);
    session.pendingTakeback = isWhite ? 'w' : 'b';

    socket.to(gameId).emit('takebackRequested', {
      requestedBy: isWhite ? 'white' : 'black',
      moveIndex,
      lastMove: session.movesList[session.movesList.length - 1]
    });
  });

  socket.on('acceptTakeback', ({ gameId }) => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'acceptTakeback', WS_EVENT_LIMITS.acceptTakeback)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many takeback acceptances' });
      return;
    }
    const session = activeGames.get(gameId);
    if (!session || session.status !== 'active' || !session.pendingTakeback) return;

    // Undo last move
    session.chess.undo();
    session.fenHistory.pop();
    session.movesList.pop();
    session.pendingTakeback = null;

    const last = session.movesList[session.movesList.length - 1];
    io.to(gameId).emit('takebackAccepted', {
      fen: session.chess.fen(),
      turn: session.chess.turn(),
      lastMove: last ? { from: last.from, to: last.to } : null
    });
  });

  socket.on('declineTakeback', ({ gameId }) => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'declineTakeback', WS_EVENT_LIMITS.declineTakeback)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many takeback declines' });
      return;
    }
    const session = activeGames.get(gameId);
    if (session) {
      session.pendingTakeback = null;
      io.to(gameId).emit('takebackDeclined');
    }
  });

  // 9. Pause & Resume Game
  socket.on('pauseGame', ({ gameId }) => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'pauseGame', WS_EVENT_LIMITS.pauseGame)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many pause requests' });
      return;
    }
    const session = activeGames.get(gameId);
    if (!session || session.status !== 'active') return;
    session.status = 'paused';
    session.stopTimer();
    io.to(gameId).emit('gamePaused', { pausedBy: currentUserId || socket.id, pauseTime: Date.now() });
  });

  socket.on('resumeGame', ({ gameId }) => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'resumeGame', WS_EVENT_LIMITS.resumeGame)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many resume requests' });
      return;
    }
    const session = activeGames.get(gameId);
    if (!session || session.status !== 'paused') return;
    session.status = 'active';
    session.startTimer((timeoutColor) => {
      handleGameOver(session, {
        result: timeoutColor === 'w' ? '0-1' : '1-0',
        reason: 'timeout',
        winner: timeoutColor === 'w' ? 'black' : 'white'
      });
    });
    io.to(gameId).emit('gameResumed');
  });

  // 10. Claim Draw (50-move rule, threefold repetition)
  socket.on('claimDraw', async ({ gameId, reason }) => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'claimDraw', WS_EVENT_LIMITS.claimDraw)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many draw claims' });
      return;
    }
    const session = activeGames.get(gameId);
    if (!session || session.status !== 'active') return;

    let valid = false;
    if (reason === 'threefold_repetition' && session.chess.isThreefoldRepetition()) valid = true;
    if (reason === 'fifty_move_rule' && session.chess.isDraw()) valid = true;

    if (valid) {
      await handleGameOver(session, { result: '½-½', reason, winner: 'draw' });
    } else {
      socket.emit('error', { code: 'INVALID_DRAW_CLAIM', message: 'Draw conditions not currently met' });
    }
  });

  // 11. In-game Chat Messaging
  socket.on('sendMessage', async ({ gameId, message }) => {
    if (!checkSocketEventRateLimit(currentUserId || socket.id, 'sendMessage', WS_EVENT_LIMITS.sendMessage)) {
      socket.emit('error', { code: 'RATE_LIMITED', message: 'Too many messages, please slow down' });
      return;
    }
    if (!message || !message.trim()) return;
    const cleanMsg = message.trim().slice(0, 500);

    const payload = {
      username: socket.handshake.auth?.username || 'Player',
      userId: currentUserId || socket.id,
      message: cleanMsg,
      timestamp: Date.now()
    };

    io.to(gameId).emit('newMessage', payload);

    // Persist to PostgreSQL if UUID game
    db.query(
      `INSERT INTO chat_messages (game_id, user_id, message)
       VALUES ($1, $2, $3)`,
      [gameId, currentUserId, cleanMsg]
    ).catch(() => {});
  });

  // 12. Spectator Mode
  socket.on('spectateGame', ({ gameId }) => {
    const session = activeGames.get(gameId);
    if (session) {
      session.spectators.add(socket.id);
      socket.join(gameId);
      socket.emit('gameStarted', {
        gameId,
        white: session.white,
        black: session.black,
        timeControl: session.timeControl,
        initialFen: session.initialFen,
        variant: session.variant
      });
      io.to(gameId).emit('spectatorCount', { count: session.spectators.size });
      socket.to(gameId).emit('spectatorJoined', { username: socket.handshake.auth?.username || 'Spectator' });
    }
  });

  socket.on('stopSpectating', ({ gameId }) => {
    const session = activeGames.get(gameId);
    if (session) {
      session.spectators.delete(socket.id);
      socket.leave(gameId);
      io.to(gameId).emit('spectatorCount', { count: session.spectators.size });
    }
  });

  // 13. Heartbeat & Reconnection
  socket.on('heartbeat', ({ gameId, timestamp }) => {
    socket.emit('heartbeatAck', { timestamp, serverTime: Date.now() });
  });

  socket.on('reconnectGame', ({ gameId }) => {
    const session = activeGames.get(gameId);
    if (session) {
      socket.join(gameId);
      socket.emit('gameJoined', {
        gameId,
        color: (session.white?.id === currentUserId) ? 'white' : 'black',
        opponent: (session.white?.id === currentUserId) ? session.black : session.white,
        timeControl: session.timeControl,
        variant: session.variant,
        initialFen: session.initialFen,
        rated: session.rated
      });
      socket.to(gameId).emit('playerReconnected', { playerId: currentUserId, playerName: socket.handshake.auth?.username });
    }
  });

  // Disconnect handler
  socket.on('disconnect', () => {
    activeConnectionsCount = Math.max(0, activeConnectionsCount - 1);
    if (currentGameId) {
      socket.to(currentGameId).emit('playerDisconnected', {
        playerId: currentUserId || socket.id,
        playerName: socket.handshake.auth?.username || 'Player'
      });
    }
  });
});

// Game Over Finalizer
async function handleGameOver(session, { result, reason, winner }) {
  // Timeouts, resignations and draw offers can race for the same game. Only the first one counts.
  if (session.status === 'completed') return;
  session.status = 'completed';
  session.stopTimer();

  // Guests have no account row, so they are never rated and never stored as a player.
  const whiteId = session.white?.registered ? session.white.id : null;
  const blackId = session.black?.registered ? session.black.id : null;

  let ratingChanges = null;
  if (session.rated && whiteId && blackId) {
    ratingChanges = await applyRatedResult({ whiteId, blackId, winner });
  }

  // Save game to PostgreSQL
  db.query(
    `INSERT INTO games (id, game_code, white_player_id, black_player_id, winner, result, pgn, fen_history, total_moves, time_control, status, end_time)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'completed', CURRENT_TIMESTAMP)
     ON CONFLICT (id) DO UPDATE
     SET winner = $5, result = $6, pgn = $7, fen_history = $8, total_moves = $9, status = 'completed', end_time = CURRENT_TIMESTAMP`,
    [
      session.id,
      session.gameCode,
      whiteId,
      blackId,
      winner,
      reason,
      session.chess.pgn(),
      JSON.stringify(session.fenHistory),
      session.movesList.length,
      session.timeControl
    ]
  ).catch(() => {});

  const gameOverPayload = {
    result,
    reason,
    winner,
    pgn: session.chess.pgn(),
    finalFen: session.chess.fen(),
    ratingChanges,
    gameStats: {
      totalMoves: session.movesList.length,
      durationMs: Date.now() - session.lastMoveTimestamp
    }
  };

  io.to(session.id).emit('gameOver', gameOverPayload);
  await cacheDel(`game:${session.id}`);
}

// ==========================================
// 7. BOOTSTRAP SERVER
// ==========================================
server.listen(PORT, '0.0.0.0', () => {
  logger.info(`Multiplayer Chess Backend listening on http://0.0.0.0:${PORT}`);
});

export { app, server, io };
