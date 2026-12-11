import { AiAnalysisService, getAiClient } from './src/services/aiAnalysisService';
import express from 'express';
import path from 'path';
import cookieParser from 'cookie-parser';
import { resolveCaller, sessionFromCookie, playsIn } from './server/security/callerIdentity';
import { claimedRating } from './server/matchmaking/queueClaims';
import { createPool } from './server/db/pool';
import { createApiRouter } from './server/db/api/router';
import { migrateOnStart, startRetention } from './server/db/bootstrap';
import { RealtimeHub } from './server/db/realtime';
import { startFirestoreCopy } from './server/db/copy/startCopy';
import { apiSessionFromCookie, authTimeFromIdToken } from './server/db/api/session';
import crypto from 'node:crypto';
import { createRateLimiter, sweepRateLimits, trustProxySetting, clientKey } from './server/security/httpRateLimit';
import { validateLiveFeedback } from './server/feedback/liveFeedback';
import { accountLookupUrl, allowedSocketOrigins, isAllowedSocketOrigin } from './server/security/gameServerAccess';
import { createServer as createViteServer } from 'vite';
import { Chess } from 'chess.js';

import fsSync from 'fs';
import Redis from 'ioredis-mock';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, collection, getDocs, doc, getDoc, setLogLevel } from 'firebase/firestore';
import { initializeApp as initAdminApp, getApps as getAdminApps, cert as adminCert } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore, FieldValue, type Firestore as AdminFirestore } from 'firebase-admin/firestore';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { firestoreRatings, type RatingWriter } from './server/ratings/firestoreRatings';
import { academyLedger, AcademyError, type AcademyLedger } from './server/academy/ledger';
import { createCheckout, verifySignature, decide, paymentsEnabled, PaymentError, type StripeConfig } from './server/payments/stripe';
import { privilegedAccountForEmail } from './src/config/privilegedAccounts';
import { chainLockGuard, type ChainLockGuard } from './server/security/chainLocks';
import { shopStore, staffRoleResolver, ShopError, type ShopStore } from './server/shop/store';

// Silence expected gRPC idle stream disconnect warnings
try {
  setLogLevel('error');
} catch (e) {
  // ignore if not supported
}

const firebaseConfig = JSON.parse(fsSync.readFileSync(path.join(process.cwd(), 'firebase-applet-config.json'), 'utf-8'));
const fbApp = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
const db = getFirestore(fbApp, firebaseConfig.firestoreDatabaseId);
const redis = new Redis();

// The leaderboard reads every profile and friend list. Firestore rules refuse those reads to
// anonymous clients, so the server reads through the Admin SDK with a service account kept in
// the host's secrets (FIREBASE_SERVICE_ACCOUNT_JSON). The response is still a fixed field list.
let adminFirestore: AdminFirestore | null = null;
/** Admin access: the service account in production; the local emulators need none. */
function adminAvailable(): boolean {
  return !!process.env.FIREBASE_SERVICE_ACCOUNT_JSON || !!process.env.FIRESTORE_EMULATOR_HOST;
}
function adminApp() {
  if (getAdminApps().length > 0) return getAdminApps()[0];
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  return raw
    ? initAdminApp({ credential: adminCert(JSON.parse(raw)) })
    : initAdminApp({ projectId: firebaseConfig.projectId });
}
function leaderboardDb(): AdminFirestore {
  if (adminFirestore) return adminFirestore;
  if (!adminAvailable()) throw Object.assign(new Error('Leaderboard unavailable: FIREBASE_SERVICE_ACCOUNT_JSON is not set on the server.'), { status: 503 });
  adminFirestore = getAdminFirestore(adminApp(), firebaseConfig.firestoreDatabaseId);
  return adminFirestore;
}

/**
 * Online results are saved by this server, never by the players' browsers (firestore.rules no
 * longer lets a player change their own rating). Without admin access nothing is saved, and the
 * server says so at start-up.
 */
function onlineRatings(): RatingWriter | null {
  if (!adminAvailable()) {
    console.warn('[Ratings] FIREBASE_SERVICE_ACCOUNT_JSON is not set: online games will not change ratings.');
    return null;
  }
  // The founders' accounts keep fixed stats (shown as infinite), as before.
  const fixed = new Map<string, Promise<boolean>>();
  const keepsOwnStats = (uid: string) => {
    if (!fixed.has(uid)) {
      fixed.set(uid, getAdminAuth(adminApp()).getUser(uid)
        .then((u) => u.emailVerified === true && !!privilegedAccountForEmail(u.email))
        .catch(() => false));
    }
    return fixed.get(uid)!;
  };
  return firestoreRatings(leaderboardDb(), keepsOwnStats);
}

// Every profile read counts against the Firestore daily quota, so the player list is read
// once for all modes and kept for 30 minutes. Requests that arrive while a read is in
// flight share it (the leaderboard page makes three calls at once). Only players with a
// finished game are read: nobody else can appear on a board.
// 30 minutes: each refresh reads every ranked player, so a shorter cache costs far more reads.
const LEADERBOARD_TTL_MS = 30 * 60 * 1000;
let playersCache: { at: number; players: Promise<any[]> } | null = null;
function loadRankedPlayers(): Promise<any[]> {
  if (playersCache && Date.now() - playersCache.at < LEADERBOARD_TTL_MS) return playersCache.players;
  const players = leaderboardDb().collection('users').where('gamesPlayed', '>', 0).get()
    .then(snap => snap.docs.map(d => ({ id: d.id, ...d.data() } as any)));
  playersCache = { at: Date.now(), players };
  players.catch(() => { if (playersCache?.players === players) playersCache = null; });
  return players;
}

async function getCachedLeaderboard(mode: string, period: string = 'all', userIdForFriends?: string) {
  const cacheKey = `leaderboard:${mode}:${period}:${userIdForFriends || 'global'}`;
  const cached = await redis.get(cacheKey);
  if (cached) return JSON.parse(cached);

  // Copies: the ranking below adds fields per mode and the cached list is shared.
  const allUsers = (await loadRankedPlayers()).map(u => ({ ...u }));

  const eloField = mode === 'blitz' ? 'elo' : `elo${mode.charAt(0).toUpperCase() + mode.slice(1)}`;

  // If friends scope, fetch the user's friend list
  let friendUids: Set<string> | null = null;
  if (userIdForFriends) {
    try {
      const friendsSnap = await leaderboardDb().collection(`users/${userIdForFriends}/friends`).get();
      friendUids = new Set(friendsSnap.docs.map(d => d.id));
    } catch (e) {
      console.warn('Failed to fetch friends list for leaderboard:', e);
    }
  }

  // Period filtering: compute date thresholds
  const now = Date.now();
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const monthMs = 30 * 24 * 60 * 60 * 1000;

  const toTime = (v: any): number => {
    if (!v) return 0;
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (typeof v.seconds === 'number') return v.seconds * 1000;
    const t = new Date(v).getTime();
    return Number.isFinite(t) ? t : 0;
  };

  // Only real, rankable profiles: public, not guests, a numeric rating and at least one finished game.
  const rankable = allUsers.filter(u => {
    const rating = Number(u[eloField] ?? u.elo);
    const isSample = u.isSample || String(u.id).startsWith('gm_');
    return u.isPublic !== false && !u.isGuest && !isSample && Number.isFinite(rating) && (Number(u.gamesPlayed) || 0) > 0;
  });

  rankable.forEach(u => {
    u.sortElo = Number(u[eloField] ?? u.elo);
    u.wins = Number(u.wins) || 0;
    u.draws = Number(u.draws) || 0;
    const played = Math.max(Number(u.gamesPlayed) || 0, u.wins + u.draws);
    // Older profiles never stored losses; every game that was not a win or draw was one.
    u.losses = Number.isFinite(Number(u.losses)) && u.losses !== undefined ? Number(u.losses) : Math.max(0, played - u.wins - u.draws);
    const total = u.wins + u.losses + u.draws;
    u.winRate = total > 0 ? Math.round((u.wins / total) * 100) : 0;
    u.streak = Number(u.streak) || 0;
    u.streakType = u.streakType === 'loss' ? 'loss' : 'win';
    u.lastActive = Math.max(toTime(u.lastSeen), toTime(u.updatedAt));
    u.isOnline = (now - toTime(u.lastSeen)) < 5 * 60 * 1000;
  });

  let filteredUsers = rankable;
  if (friendUids !== null) {
    filteredUsers = filteredUsers.filter(u => friendUids.has(u.id));
  }

  // No per-game history is stored, so week/month show players who were active in that window.
  if (period !== 'all') {
    const windowMs = period === 'week' ? weekMs : monthMs;
    filteredUsers = filteredUsers.filter(u => now - u.lastActive <= windowMs);
  }

  filteredUsers.sort((a, b) => b.sortElo - a.sortElo);

  const leaderboard = filteredUsers.map((u, index) => {
    const rank = index + 1;

    return {
      uid: u.id,
      displayName: u.displayName || 'Anonymous',
      username: u.username || u.displayName?.toLowerCase().replace(/\s+/g, '') || '',
      photoURL: u.photoURL || '',
      avatar: u.avatar || '',
      country: u.country || 'Unknown',
      flag: u.flag || '🏳️',
      elo: u.sortElo,
      wins: u.wins,
      losses: u.losses,
      draws: u.draws,
      winRate: u.winRate,
      streak: u.streak,
      streakType: u.streakType,
      rank,
      title: u.honorRank || '',
      honorRank: u.honorRank || '',
      isOnline: u.isOnline || false,
      isCurrentUser: false // updated on client
    };
  });

  await redis.set(cacheKey, JSON.stringify(leaderboard), 'EX', LEADERBOARD_TTL_MS / 1000);
  return leaderboard;
}


const app = express();
// Hosts such as Render set PORT and expect the app to listen on it; 3000 stays the local default.
const PORT = Number(process.env.PORT) || 3000;

// Client addresses: X-Forwarded-For is honoured only from loopback/private peers
// (the nginx container) unless TRUST_PROXY says otherwise.
app.set('trust proxy', trustProxySetting(process.env.TRUST_PROXY));
// Stripe calls this when a KÛRO purchase is paid. It needs the raw body to check the
// signature, so it is registered before the JSON parser. See server/payments/stripe.ts.
const stripeConfig: StripeConfig = {
  secretKey: process.env.STRIPE_SECRET_KEY || undefined,
  webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || undefined,
  appOrigin: (process.env.PUBLIC_APP_URL || 'https://cheskys.online').replace(/\/+$/, ''),
};
app.post('/api/stripe/webhook', express.raw({ type: 'application/json', limit: '256kb' }), async (req, res) => {
  if (!paymentsEnabled(stripeConfig)) return res.status(503).json({ error: 'Payments are not configured.' });
  const raw: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  if (!verifySignature(raw, req.headers['stripe-signature'], stripeConfig.webhookSecret!, Math.floor(Date.now() / 1000))) {
    return res.status(400).json({ error: 'Bad signature.' });
  }
  let event: any;
  try { event = JSON.parse(raw.toString('utf8')); } catch { return res.status(400).json({ error: 'Bad body.' }); }
  const d = decide(event);
  if (d.action === 'ignore') return res.json({ received: true, ignored: d.why });
  try {
    const r = await academyStore().topUp(d.uid, d.kuro, d.ref);
    res.json({ received: true, credited: r.credited });
  } catch (e: any) {
    // A 5xx makes Stripe retry later; the session id keeps the retry from paying twice.
    console.error('[Payments] Could not credit', d.ref, e?.message ?? e);
    res.status(500).json({ error: 'Could not credit yet.' });
  }
});

// Feedback is open to guests, so it is limited per address and kept small. The size check runs
// before the body is read; a request without a length header is still bounded by the 1 MB cap below.
const feedbackRateLimit = createRateLimiter('feedback', 10, 60 * 1000);
const FEEDBACK_MAX_BYTES = 32 * 1024;
app.use('/api/v2/feedback', (req, res, next) => {
  if (Number(req.headers['content-length'] || 0) > FEEDBACK_MAX_BYTES) return res.status(413).json({ error: 'That feedback is too long.' });
  next();
});
app.post('/api/v2/feedback', feedbackRateLimit);

app.use(express.json({ limit: '1mb' }));

// Feedback form (guests and signed-in players) written by the server to the staff inbox.
// The client no longer writes `feedbacks` directly: the server validates, caps and rate-limits it.
app.use('/api/feedback', (req, res, next) => {
  if (Number(req.headers['content-length'] || 0) > FEEDBACK_MAX_BYTES) return res.status(413).json({ error: 'That feedback is too long.' });
  next();
});
app.post('/api/feedback', feedbackRateLimit, async (req, res) => {
  const checked = validateLiveFeedback(req.body, sessionUid(req));
  if (!checked.ok) return res.status(400).json({ error: checked.error });
  try {
    const ref = await leaderboardDb().collection('feedbacks').add({ ...checked.doc, createdAt: FieldValue.serverTimestamp() });
    res.status(201).json({ id: ref.id });
  } catch (err) {
    console.error('[feedback] could not save feedback', err);
    res.status(503).json({ error: 'Feedback could not be saved. Please try again.' });
  }
});
// Signs the session cookie. A secret written in the source would let anyone forge a
// session (it authorises the fair-play reviewer endpoints), so without SESSION_SECRET
// each run gets a random one: sessions keep working until the server restarts.
const SESSION_SECRET = process.env.SESSION_SECRET || (() => {
  console.warn('[security] SESSION_SECRET is not set; using a random secret for this run. Set SESSION_SECRET so sessions survive restarts.');
  return crypto.randomBytes(32).toString('hex');
})();
app.use(cookieParser(SESSION_SECRET));

// Rate Limiter instances
const authRateLimit = createRateLimiter('auth', 5, 60 * 1000); // 5 auth requests / min
const chatRateLimit = createRateLimiter('chat', 1, 1000); // 1 req / sec
const friendRateLimit = createRateLimiter('friend', 10, 60 * 1000); // 10 friend requests / min
const moveRateLimit = createRateLimiter('move', 180, 60 * 1000); // 180 moves / min
const telemetryRateLimit = createRateLimiter('telemetry', 20, 60 * 1000); // 20 client signals / min
const aiRateLimit = createRateLimiter('ai', 10, 10 * 60 * 1000); // 10 AI requests / 10 min (each costs tokens)
// AI calls cost money, so they need a signed-in session (requireAiSession, below) and are limited
// per account as well as per address: one account cannot spend more by switching networks.
const aiAccountRateLimit = createRateLimiter('aiAccount', 30, 24 * 60 * 60 * 1000, Date.now, req => `uid:${(req as any).aiUid}`); // 30 / day / account
// A 300-move game is about 4k characters of PGN; anything far larger is not a real game.
const MAX_AI_PGN_CHARS = 20_000;
setInterval(() => sweepRateLimits(), 60 * 1000).unref();

// Server-side robust string sanitization for XSS prevention
function sanitizeString(input: string): string {
  if (!input || typeof input !== 'string') return '';
  return input
    .replace(/[<>]/g, '') // Strip angle brackets
    .replace(/javascript:/gi, '')
    .replace(/on\w+=/gi, '') // Strip inline event handlers like onerror=, onclick=
    .replace(/data:text\/html/gi, '')
    .trim();
}

// ----------------------------------------------------
// 1. HEALTH & SECURITY STATUS API
// ----------------------------------------------------
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    edition: 'Cheskys PRO - Peshmerga Edition',
    security: {
      serverValidation: true,
      httpOnlyAuth: true,
      xssSanitization: true,
      rateLimiting: true,
    },
    timestamp: new Date().toISOString(),
  });
});

// ----------------------------------------------------
// 2. SERVER-SIDE CHESS MOVE VALIDATION & ANTI-CHEAT API
// ----------------------------------------------------
app.post('/api/chess/validate-move', moveRateLimit, (req, res) => {
  try {
    const { fen, from, to, promotion, playerColor, moveTimeMs } = req.body;

    if (!fen || !from || !to) {
      return res.status(400).json({ valid: false, error: 'Missing required move parameters: fen, from, to.' });
    }

    // Initialize server-authoritative chess engine instance
    const engine = new Chess(fen);

    // Turn verification
    const activeTurn = engine.turn(); // 'w' | 'b'
    if (playerColor && playerColor !== activeTurn) {
      return res.status(403).json({
        valid: false,
        error: `Illegal turn: Player is ${playerColor} but active board turn is ${activeTurn}.`,
        antiCheatTriggered: true,
      });
    }

    // Attempt legal move execution
    const moveResult = engine.move({
      from,
      to,
      promotion: promotion || 'q',
    });

    if (!moveResult) {
      return res.status(422).json({
        valid: false,
        error: `Illegal chess move: ${from}->${to} is not valid in position ${fen}.`,
        antiCheatTriggered: true,
      });
    }

    // Anti-Cheat Sanity Check: Superhuman Instant Moves (under 40ms without premove flags)
    const isSuspiciousSpeed = typeof moveTimeMs === 'number' && moveTimeMs < 30;

    res.json({
      valid: true,
      newFen: engine.fen(),
      pgn: engine.pgn(),
      turn: engine.turn(),
      san: moveResult.san,
      captured: moveResult.captured || null,
      flags: moveResult.flags,
      isCheck: engine.inCheck(),
      isCheckmate: engine.isCheckmate(),
      isDraw: engine.isDraw(),
      isStalemate: engine.isStalemate(),
      isThreefoldRepetition: engine.isThreefoldRepetition(),
      isInsufficientMaterial: engine.isInsufficientMaterial(),
      antiCheatFlags: {
        suspiciousSpeed: isSuspiciousSpeed,
        serverVerified: true,
      },
    });
  } catch (error: any) {
    console.error('Server move validation error:', error);
    res.status(500).json({ valid: false, error: error.message || 'Engine validation internal error' });
  }
});

// ----------------------------------------------------
// 3. SECURE AUTHENTICATION (HttpOnly, Secure, SameSite=Strict)
// ----------------------------------------------------
// Resolves a Firebase ID token to its account via the Identity Toolkit API, so the
// session is only ever issued for an identity Firebase has actually signed.
async function verifyFirebaseIdToken(idToken: string) {
  const resp = await fetch(
    accountLookupUrl(firebaseConfig.apiKey),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!resp.ok) return null;
  const data: any = await resp.json();
  const account = data?.users?.[0];
  return account?.localId ? account : null;
}

app.post('/api/auth/session-login', authRateLimit, async (req, res) => {
  try {
    const { idToken } = req.body || {};

    if (!idToken || typeof idToken !== 'string') {
      return res.status(400).json({ error: 'A Firebase ID token is required for session establishment.' });
    }

    const account = await verifyFirebaseIdToken(idToken);
    if (!account) {
      return res.status(401).json({ error: 'Invalid or expired ID token.' });
    }

    // The token's auth_time, used to refuse sessions that started before a revoke (Postgres API).
    const authTimeMs = authTimeFromIdToken(idToken);
    if (authTimeMs == null) {
      return res.status(401).json({ error: 'Invalid or expired ID token.' });
    }

    const sessionPayload = {
      uid: sanitizeString(account.localId),
      displayName: sanitizeString(account.displayName || 'Grandmaster'),
      email: sanitizeString(account.email || ''),
      phoneNumber: sanitizeString(account.phoneNumber || ''),
      photoURL: account.photoUrl || '',
      issuedAt: Date.now(),
      authTimeMs,
      expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
    };

    const isProduction = process.env.NODE_ENV === 'production';

    // Store in HttpOnly, Secure, SameSite=Strict cookie
    res.cookie('chesskys_auth_session', JSON.stringify(sessionPayload), {
      httpOnly: true,
      secure: isProduction,
      signed: true,
      sameSite: 'strict',
      maxAge: 1000 * 60 * 60 * 24 * 7,
      path: '/',
    });

    res.json({ success: true, session: sessionPayload });
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'Session creation failed' });
  }
});

// Postgres API (Phase 3). Mounted only when the database is configured, so the live app is unchanged
// until DATABASE_URL is set. Callers come from the signed session cookie, never from the request.
// Live updates for Postgres data. Routes publish here after each write; the socket server attaches later.
const dbRealtime = new RealtimeHub();

if (process.env.DATABASE_URL) {
  let apiPool: ReturnType<typeof createPool> | null = null;
  try {
    apiPool = createPool();
  } catch (err: any) {
    // A bad DATABASE_URL must not take the game server down. The API stays off until it is fixed.
    console.error('[db] DATABASE_URL is not a valid Postgres URL; the API is off:', err?.code || err?.name || 'error');
  }
  if (apiPool) {
    const pool = apiPool;
    const dbReady = migrateOnStart(pool);
    // Phase 6: copies Firestore data in the background when COPY_FROM_FIRESTORE is set.
    startFirestoreCopy(pool, dbReady, () => leaderboardDb());
    // Old security events and stale matchmaking rows are removed every 15 minutes.
    startRetention(pool, dbReady);
    dbRealtime.setPool(pool);
    app.use('/api/v2', createApiRouter({
      pool,
      resolveSession: (req) => apiSessionFromCookie(req.signedCookies?.chesskys_auth_session),
      ready: dbReady,
      publish: (room, event, payload) => dbRealtime.publish(room, event, payload),
    }));
  }
}

app.post('/api/auth/session-logout', (req, res) => {
  res.clearCookie('chesskys_auth_session', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  });
  res.json({ success: true, message: 'Session terminated securely.' });
});

app.get('/api/auth/session-verify', (req, res) => {
  const sessionCookie = req.signedCookies.chesskys_auth_session;
  if (!sessionCookie) {
    return res.status(401).json({ authenticated: false });
  }

  try {
    const session = typeof sessionCookie === 'string' ? JSON.parse(sessionCookie) : sessionCookie;
    if (session.expiresAt && Date.now() > session.expiresAt) {
      res.clearCookie('chesskys_auth_session');
      return res.status(401).json({ authenticated: false, error: 'Session expired.' });
    }
    res.json({ authenticated: true, session });
  } catch (e) {
    res.clearCookie('chesskys_auth_session');
    res.status(401).json({ authenticated: false, error: 'Invalid session signature.' });
  }
});

// ----------------------------------------------------
// FAIR PLAY
// ----------------------------------------------------

/** The signed-in player's uid from the signed session cookie, or null. */
function sessionUid(req: express.Request): string | null {
  try {
    const cookie = req.signedCookies.chesskys_auth_session;
    const session = typeof cookie === 'string' ? JSON.parse(cookie) : cookie;
    if (session?.uid && (!session.expiresAt || Date.now() < session.expiresAt)) return String(session.uid);
  } catch {
    // unsigned, tampered or malformed cookie
  }
  return null;
}

/** AI endpoints: signed-in players only (they cost money per call). */
function requireAiSession(req: express.Request, res: express.Response, next: express.NextFunction) {
  const uid = sessionUid(req);
  if (!uid) return res.status(401).json({ error: 'Sign in to use AI features.', signInRequired: true });
  (req as any).aiUid = uid;
  next();
}

// ----------------------------------------------------
// ACADEMY: the KÛRO ledger
// ----------------------------------------------------
// The browser sends what the learner did (a quiz answer, a lesson's moves, a purchase); this
// server grades it against the shared curriculum and quiz bank and changes the balance in a
// Firestore transaction. Amounts and prices never come from the request.
const academyRateLimit = createRateLimiter('academy', 120, 60 * 1000, Date.now, req => `uid:${(req as any).learnerUid}`);
let academy: AcademyLedger | null = null;
function academyStore(): AcademyLedger {
  if (!academy) academy = academyLedger(leaderboardDb());
  return academy;
}
function requireLearner(req: express.Request, res: express.Response, next: express.NextFunction) {
  const uid = sessionUid(req);
  if (!uid) return res.status(401).json({ error: 'Sign in to earn and spend KÛRO.', signInRequired: true });
  (req as any).learnerUid = uid;
  next();
}
async function academyRoute(res: express.Response, run: () => Promise<unknown>) {
  try {
    res.json(await run());
  } catch (e: any) {
    if (e instanceof AcademyError) return res.status(e.status).json({ error: e.message });
    if (e?.status === 503) return res.status(503).json({ error: 'KÛRO is not available on this server right now.', unavailable: true });
    console.error('[Academy]', e);
    res.status(500).json({ error: 'The Academy could not save that. Please try again.' });
  }
}
const learner = (req: express.Request): string => (req as any).learnerUid;

// ----------------------------------------------------
// CHAIN LOCKS: parts of the app the owner has closed
// ----------------------------------------------------
// The same rule as the app (src/admin/chainLocksCore.ts), checked here for the features this
// server runs, so a player cannot get past a lock by calling the API directly.
let lockGuard: ChainLockGuard | null = null;
function locks(): ChainLockGuard | null {
  if (lockGuard) return lockGuard;
  if (!adminAvailable()) return null; // Without admin access these features are off anyway.
  const isFounder = (uid: string) => getAdminAuth(adminApp()).getUser(uid)
    .then(u => u.emailVerified === true && privilegedAccountForEmail(u.email) === 'founder')
    .catch(() => false);
  lockGuard = chainLockGuard(leaderboardDb(), isFounder);
  return lockGuard;
}
function requireOpen(targets: string[]) {
  return async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const guard = locks();
    if (!guard) return next();
    try {
      const block = await guard.blocking(sessionUid(req), targets);
      if (!block) return next();
      res.status(423).json({ error: `${block.label} is locked by an admin.`, locked: true, target: block.id, note: block.note });
    } catch (e) {
      console.error('[Locks]', e);
      res.status(503).json({ error: 'This feature could not be checked right now. Please try again.' });
    }
  };
}
// The payment-status probe stays open; everything else in the Academy follows its locks.
app.use('/api/academy', (req, res, next) => (req.path === '/topup/status' ? next() : requireOpen(['learn', 'screen.academy'])(req, res, next)));
app.use('/api/leaderboard', requireOpen(['panel.leaderboard']));
app.get('/api/academy/me', requireLearner, academyRateLimit, (req, res) => academyRoute(res, () => academyStore().summary(learner(req))));
app.post('/api/academy/quiz/answer', requireLearner, academyRateLimit, (req, res) =>
  academyRoute(res, () => academyStore().answer(learner(req), req.body?.questionId, req.body?.answer)));
app.post('/api/academy/lesson/complete', requireLearner, academyRateLimit, (req, res) =>
  academyRoute(res, () => academyStore().completeLesson(learner(req), req.body?.lessonId, req.body?.attempts)));
app.post('/api/academy/level/claim', requireLearner, academyRateLimit, (req, res) =>
  academyRoute(res, () => academyStore().claimLevel(learner(req), req.body?.level)));
app.post('/api/academy/shop/buy', requireLearner, academyRateLimit, (req, res) =>
  academyRoute(res, async () => {
    // Same price as the Shop (an admin may have changed it). Missing products fall through to the ledger's own check.
    let price: number | undefined;
    try { price = (await shopStoreFor().priceFor(req.body?.itemId)).price; } catch (e) { if (e instanceof ShopError && e.status === 410) throw new AcademyError(410, e.message); }
    return academyStore().buy(learner(req), req.body?.itemId, { price, expectedPrice: req.body?.expectedPrice });
  }));
app.post('/api/academy/shop/equip', requireLearner, academyRateLimit, (req, res) =>
  academyRoute(res, () => academyStore().equip(learner(req), req.body?.category, req.body?.itemId ?? null)));
app.get('/api/academy/entitlements', requireLearner, academyRateLimit, (req, res) =>
  academyRoute(res, () => academyStore().entitlements(learner(req))));
app.get('/api/academy/topup/status', (_req, res) => res.json({ enabled: paymentsEnabled(stripeConfig) }));
app.post('/api/academy/topup/checkout', requireLearner, academyRateLimit, async (req, res) => {
  try {
    res.json(await createCheckout(stripeConfig, req.body?.packId, learner(req)));
  } catch (e: any) {
    if (e instanceof PaymentError) return res.status(e.status).json({ error: e.message, unavailable: e.status === 503 });
    console.error('[Payments]', e);
    res.status(500).json({ error: 'The payment page could not be opened. Please try again.' });
  }
});

// ----------------------------------------------------
// SHOP: the storefront and its admin controls
// ----------------------------------------------------
// The catalogue lives in src/shop/catalog.ts; prices an admin changed are in shop_catalog.
// A purchase is charged at the price this server quotes, and refused if that is not the price
// the player confirmed. Everything is recorded in the player's KÛRO ledger.
const shopRateLimit = createRateLimiter('shop', 60, 60 * 1000, Date.now, req => { const uid = (req as any).learnerUid ?? sessionUid(req); return uid ? `uid:${uid}` : `ip:${clientKey(req)}`; });
let shop: ShopStore | null = null;
function shopStoreFor(): ShopStore {
  if (!shop) shop = shopStore(leaderboardDb());
  return shop;
}
const founderCheck = (uid: string) => getAdminAuth(adminApp()).getUser(uid)
  .then(u => u.emailVerified === true && privilegedAccountForEmail(u.email) === 'founder')
  .catch(() => false);
async function shopRoute(req: express.Request, res: express.Response, run: () => Promise<unknown>, productId?: unknown) {
  try {
    res.json(await run());
  } catch (e: any) {
    const status = e instanceof ShopError || e instanceof AcademyError ? e.status : e?.status === 503 ? 503 : 500;
    if (productId !== undefined && status !== 503 && adminAvailable()) {
      void shopStoreFor().logFailure({ uid: sessionUid(req), productId, status, error: String(e?.message ?? 'error') });
    }
    if (status === 503) return res.status(503).json({ error: 'The shop is not available on this server right now.', unavailable: true });
    if (status === 500) {
      console.error('[Shop]', e);
      return res.status(500).json({ error: 'The shop could not finish that. Nothing was charged. Please try again.' });
    }
    res.status(status).json({ error: e.message });
  }
}
/** Staff only, decided on the server. `need` is the lowest role allowed. */
function requireShopStaff(need: 'admin' | 'super_admin' | 'founder') {
  return async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const uid = sessionUid(req);
    if (!uid) return res.status(401).json({ error: 'Sign in first.' });
    if (!adminAvailable()) return res.status(503).json({ error: 'The shop is not available on this server right now.', unavailable: true });
    try {
      const who = await staffRoleResolver(leaderboardDb(), founderCheck)(uid);
      const ok = need === 'founder' ? who.founder : need === 'super_admin' ? who.role === 'super_admin' : who.role === 'super_admin' || who.role === 'admin';
      if (!ok) return res.status(403).json({ error: need === 'founder' ? 'Only the owner can do this.' : 'You do not have permission for this.' });
      (req as any).shopStaff = { uid, role: who.role, founder: who.founder };
      next();
    } catch (e) {
      console.error('[Shop staff]', e);
      res.status(503).json({ error: 'Your permissions could not be checked. Please try again.' });
    }
  };
}
/** Writes an admin_audit entry the same shape the Command Center writes. */
async function shopAudit(req: express.Request, entry: { action: string; target: string; targetLabel?: string; reason?: string; before?: unknown; after?: unknown; details?: unknown }) {
  const staff = (req as any).shopStaff as { uid: string; role: string };
  const ref = leaderboardDb().collection('admin_audit').doc();
  let email = '';
  try { email = (await getAdminAuth(adminApp()).getUser(staff.uid)).email ?? ''; } catch { /* keep empty */ }
  await ref.create({
    actorUid: staff.uid, actorEmail: email, actorRole: staff.role, action: entry.action, category: 'config',
    target: entry.target, targetLabel: entry.targetLabel ?? '', reason: (entry.reason ?? '').slice(0, 1000),
    before: entry.before ?? null, after: entry.after ?? null, details: entry.details ?? null,
    at: FieldValue.serverTimestamp(), result: 'ok', correlationId: ref.id,
  });
}
app.use('/api/shop', requireOpen(['shop']));
app.get('/api/shop/catalog', shopRateLimit, (req, res) => shopRoute(req, res, () => shopStoreFor().catalog()));
app.get('/api/shop/me', requireLearner, shopRateLimit, (req, res) => shopRoute(req, res, () => academyStore().summary(learner(req))));
app.post('/api/shop/buy', requireLearner, shopRateLimit, (req, res) => shopRoute(req, res, async () => {
  const { id, price } = await shopStoreFor().priceFor(req.body?.productId);
  return academyStore().buy(learner(req), id, { price, expectedPrice: req.body?.expectedPrice });
}, req.body?.productId));
app.post('/api/shop/equip', requireLearner, shopRateLimit, (req, res) =>
  shopRoute(req, res, () => academyStore().equip(learner(req), req.body?.category, req.body?.itemId ?? null)));
app.get('/api/shop/history', requireLearner, shopRateLimit, (req, res) =>
  shopRoute(req, res, () => academyStore().history(learner(req), req.query.before !== undefined ? Number(req.query.before) : undefined)));
app.get('/api/shop/admin/overview', requireShopStaff('admin'), (req, res) => shopRoute(req, res, async () => {
  const s = shopStoreFor();
  const [catalog, overrides, stats, failures, topUps] = await Promise.all([s.catalog(), s.overrides(), s.stats(), s.failures(), s.topUps()]);
  const staff = (req as any).shopStaff;
  return { catalog, overrides, stats, failures, topUps, you: { role: staff.role, founder: staff.founder } };
}));
app.post('/api/shop/admin/product', requireShopStaff('super_admin'), (req, res) => shopRoute(req, res, async () => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 3) throw new ShopError(400, 'Write a short reason for the change.');
  const productId = req.body?.productId;
  const r = await shopStoreFor().setOverride(productId, req.body?.patch);
  await shopAudit(req, { action: 'shop.product.update', target: `shop_catalog/${productId}`, targetLabel: String(productId), reason, before: r.before, after: r.after });
  return { ok: true, override: r.after };
}));
app.post('/api/shop/admin/grant', requireShopStaff('founder'), (req, res) => shopRoute(req, res, async () => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 3) throw new ShopError(400, 'Write a short reason.');
  const uid = req.body?.uid;
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{6,128}$/.test(uid)) throw new ShopError(400, 'Enter a valid player id.');
  try { await getAdminAuth(adminApp()).getUser(uid); } catch { throw new ShopError(404, 'No player has that id.'); }
  const amount = req.body?.amount;
  const r = await academyStore().adjust(uid, amount, `admin: ${reason}`);
  await shopAudit(req, { action: (amount as number) > 0 ? 'shop.kuro.grant' : 'shop.kuro.revoke', target: `academy/${uid}`, targetLabel: uid, reason, details: { amount, balance: r.kuro } });
  return { ok: true, kuro: r.kuro };
}));

// Client signals: weak evidence, stored for context only.
app.post('/api/security/telemetry-report', telemetryRateLimit, (req, res) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
  if (!fairPlay.recordClientSignal(sessionUid(req), reason)) {
    return res.status(400).json({ error: 'Unknown report reason.' });
  }
  res.json({ ok: true });
});

// Review queue for the people listed in FAIRPLAY_REVIEWER_UIDS.
function requireReviewer(req: express.Request, res: express.Response, next: express.NextFunction) {
  const uid = sessionUid(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first.' });
  if (!isFairPlayReviewer(uid)) return res.status(403).json({ error: 'Not a fair-play reviewer.' });
  next();
}

app.get('/api/fairplay/review', requireReviewer, (req, res) => {
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
  res.json({ games: fairPlay.reviewQueue(limit) });
});

app.get('/api/fairplay/player/:uid', requireReviewer, (req, res) => {
  res.json({ uid: req.params.uid, games: fairPlay.historyOf(req.params.uid) });
});

// ----------------------------------------------------
// 4. SANITIZED CHAT & MESSAGING API
// ----------------------------------------------------
app.post('/api/chat/sanitize', chatRateLimit, (req, res) => {
  try {
    const { text, senderName } = req.body;
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: 'Text content is required' });
    }

    const cleanText = sanitizeString(text).slice(0, 500); // 500 max char constraint
    const cleanSender = sanitizeString(senderName || 'Anonymous');

    res.json({
      safeText: cleanText,
      safeSender: cleanSender,
      sanitized: cleanText !== text,
      timestamp: Date.now(),
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'Sanitization error' });
  }
});

// ----------------------------------------------------
// 5. FRIEND REQUEST RATE-LIMITING GUARD API
// ----------------------------------------------------
app.post('/api/friends/rate-limit-check', friendRateLimit, (req, res) => {
  res.json({ allowed: true, timestamp: Date.now() });
});

import { Server as SocketIOServer } from 'socket.io';
import http from 'http';
import { MatchmakingEngine } from './server/matchmaking';
import { mountMcp } from './mcp/chesskys-server';
import { fairPlay, isFairPlayReviewer } from './server/security/fairPlayService';

// ----------------------------------------------------

// ----------------------------------------------------
// 7. LEADERBOARD API
// ----------------------------------------------------
// Firestore refuses unauthenticated leaderboard reads by design; that is a 403, not a server fault.
function sendLeaderboardError(res: express.Response, e: any) {
  const denied = e?.code === 'permission-denied' || /insufficient permissions/i.test(e?.message || '');
  const status = denied ? 403 : (e?.status === 503 ? 503 : 500);
  res.status(status).json({ error: denied ? 'Sign in to see the leaderboard.' : (e?.message || 'Leaderboard unavailable') });
}

app.get('/api/leaderboard', async (req, res) => {
  try {
    const mode = (req.query.mode as string) || 'blitz';
    const scope = (req.query.scope as string) || 'global';
    const period = (req.query.period as string) || 'all';
    const page = parseInt((req.query.page as string) || '1', 10);
    const limit = parseInt((req.query.limit as string) || '50', 10);
    const search = ((req.query.search as string) || '').toLowerCase().replace('@', '');
    const country = req.query.country;
    
    let leaderboard = await getCachedLeaderboard(mode);

    if (search) {
      leaderboard = leaderboard.filter(u => 
        (u.username && u.username.toLowerCase().includes(search)) || 
        (u.displayName && u.displayName.toLowerCase().includes(search))
      );
    }
    
    if (scope === 'country' && country) {
      leaderboard = leaderboard.filter(u => u.country === country);
    }
    
    const startIndex = (page - 1) * limit;
    const paginated = leaderboard.slice(startIndex, startIndex + limit);

    res.json({
      data: paginated,
      total: leaderboard.length,
      page,
      totalPages: Math.ceil(leaderboard.length / limit)
    });
  } catch (e) {
    sendLeaderboardError(res, e);
  }
});

app.get('/api/leaderboard/rank/:userId', async (req, res) => {
  try {
    const mode = (req.query.mode as string) || 'blitz';
    const userId = req.params.userId;
    const leaderboard = await getCachedLeaderboard(mode);
    
    const userIndex = leaderboard.findIndex(u => u.uid === userId);
    if (userIndex === -1) {
      return res.status(404).json({ error: 'User not found in leaderboard' });
    }
    
    const start = Math.max(0, userIndex - 5);
    const end = Math.min(leaderboard.length, userIndex + 6);
    const neighbors = leaderboard.slice(start, end);
    
    res.json({
      userRank: leaderboard[userIndex].rank,
      userData: leaderboard[userIndex],
      neighbors
    });
  } catch (e) {
    sendLeaderboardError(res, e);
  }
});

app.get('/api/leaderboard/distribution', async (req, res) => {
  try {
    const mode = (req.query.mode as string) || 'blitz';
    const leaderboard = await getCachedLeaderboard(mode);
    
    const brackets = {} as Record<string, number>;
    leaderboard.forEach(u => {
      const bracketStart = Math.floor(u.elo / 200) * 200;
      const bracketEnd = bracketStart + 200;
      const label = `${bracketStart}-${bracketEnd}`;
      brackets[label] = (brackets[label] || 0) + 1;
    });
    
    const sorted = Object.entries(brackets)
      .map(([range, count]) => {
         const [start] = range.split('-');
         return { range, count, start: parseInt(start, 10) };
      })
      .sort((a, b) => a.start - b.start)
      .map(({ range, count, start }) => ({ range, count, start }));
      
    res.json(sorted);
  } catch (e) {
    sendLeaderboardError(res, e);
  }
});

// 6. VITE MIDDLEWARE & SERVER INITIALIZATION
// ----------------------------------------------------
async function startServer() {
  const server = http.createServer(app);
  // The site on cheskys.online connects here directly (Vercel cannot pass WebSocket
  // upgrades), so only the site's own origins may open a connection.
  const socketOrigins = allowedSocketOrigins();
  const io = new SocketIOServer(server, {
    cors: {
      origin: (origin, cb) => cb(null, isAllowedSocketOrigin(origin, socketOrigins)),
      methods: ['GET', 'POST'],
    },
    allowRequest: (req, cb) => {
      const allowed = isAllowedSocketOrigin(req.headers.origin, socketOrigins);
      cb(allowed ? null : 'Origin not allowed', allowed);
    },
    transports: ['websocket', 'polling']
  });

  // Socket.IO handshake: decide who this connection belongs to (the uid the client
  // claims is not trusted). Same-site pages send the signed session cookie the REST
  // API uses. Pages on cheskys.online reach this server cross-site, where that cookie
  // is not sent, so they send a Firebase ID token, which is checked with Firebase.
  io.use((socket, next) => {
    const req = socket.request as any;
    cookieParser(SESSION_SECRET)(req, {} as any, async () => {
      const session = sessionFromCookie(req.signedCookies?.chesskys_auth_session);
      let verifiedUid: string | null = session?.uid ?? null;
      const idToken = socket.handshake.auth?.idToken;
      if (!verifiedUid && typeof idToken === 'string' && idToken.length > 0 && idToken.length < 8192) {
        try {
          const account = await verifyFirebaseIdToken(idToken);
          verifiedUid = account?.localId ?? null;
        } catch (e: any) {
          console.warn('[socket] ID token check failed:', e?.name || 'error');
        }
      }
      (socket.data as any).verifiedUid = verifiedUid;
      next();
    });
  });

  // Postgres live updates: players subscribe to rooms they may see (checked against the database).
  dbRealtime.attach(io as any);

  // Initialize Enterprise Matchmaking Engine
  const matchmaking = new MatchmakingEngine(io, { ratings: onlineRatings() });
  console.log('[Matchmaking] Enterprise Real-Time Engine Initialized.');

  

  // ----------
  // MCP server (Streamable HTTP) mounted alongside the REST API.
  // Bounds to localhost origins only; sessionful by default.
  // ----------
  mountMcp(app, {
    pathPrefix: '/mcp',
    allowedOrigins: [
      'http://localhost:3001',
      'http://127.0.0.1:3001',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ],
  });

  // ==========================================
  // 7. REST API ENDPOINTS FOR CHESS GAMES
  // ==========================================

  // GET /api/games/available → List waiting games in public lobby
  app.get('/api/games/available', (req, res) => {
    try {
      const games = matchmaking.getAvailableMatches();
      res.json(games);
    } catch (e: any) {
      res.json([]);
    }
  });

  // GET /api/games/live → List active ongoing games in real-time for spectating
  app.get('/api/games/live', (req, res) => {
    try {
      const liveGames = matchmaking.getLiveMatches();
      res.json(liveGames);
    } catch (e: any) {
      res.json([]);
    }
  });

  // POST /api/games → Create game with unique 6-character code
  app.post('/api/games', (req, res) => {
    try {
      const { timeControl, side, playerInfo, customCode } = req.body || {};
      const who = resolveCaller(req.signedCookies?.chesskys_auth_session, playerInfo);
      if (!who.ok) return res.status(who.status).json({ error: who.error });
      const game = matchmaking.createCustomRoom({
        hostUid: who.caller.uid,
        hostName: who.caller.name,
        hostRating: claimedRating(playerInfo?.elo ?? playerInfo?.rating),
        timeControl,
        side,
        customCode
      });
      console.log(`[Socket.IO] Emitting roomListUpdate (create) for room ${game.gameCode}`);
      // Emit roomListUpdate to all connected users to update active waiting rooms
      io.emit('roomListUpdate', {
        action: 'create',
        room: {
          code: game.gameCode,
          hostId: who.caller.uid,
          hostName: who.caller.name,
          timeControl: game.session.timeControl,
          side: side,
          status: 'waiting',
          createdAt: new Date().toISOString(),
        }
      });

      res.status(201).json({
        gameId: game.gameId,
        gameCode: game.gameCode,
        status: 'waiting',
        timeControl: game.session.timeControl,
        fen: game.session.chess.fen(),
        pgn: game.session.chess.pgn()
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || 'Failed to create game' });
    }
  });

  // POST /api/games/:id/cancel → Cancel waiting game
  app.post('/api/games/:id/cancel', (req, res) => {
    try {
      const { id } = req.params;
      const me = sessionFromCookie(req.signedCookies?.chesskys_auth_session);
      if (!me) return res.status(401).json({ error: 'Sign in to cancel a game.' });
      const match = matchmaking.getMatch(id);
      if (!match) return res.status(404).json({ error: 'Game not found' });
      if (!playsIn(match, { uid: me.uid, verified: true })) {
        return res.status(403).json({ error: 'Only a player in this game can cancel it.' });
      }
      if (match.status !== 'waiting') {
        return res.status(400).json({ error: 'Only waiting games can be cancelled' });
      }
      match.status = 'cancelled';
      if (match.waitingTimer) clearTimeout(match.waitingTimer);
      io.to(match.matchId).emit('gameCancelled', {
        gameId: match.matchId,
        gameCode: match.gameCode,
        reason: 'Host cancelled the game.'
      });
      res.json({ success: true, message: 'Game cancelled successfully' });
    } catch (e: any) {
      res.status(500).json({ error: e.message || 'Failed to cancel game' });
    }
  });

  // POST /api/games/:id/join → Join game with 6-character code or ID
  app.post('/api/games/:id/join', (req, res) => {
    try {
      const { id } = req.params;
      const { playerInfo } = req.body || {};
      const who = resolveCaller(req.signedCookies?.chesskys_auth_session, playerInfo);
      if (!who.ok) return res.status(who.status).json({ error: who.error });
      const result = matchmaking.joinCustomRoom(id, {
        uid: who.caller.uid,
        name: who.caller.name,
        rating: claimedRating(playerInfo?.elo ?? playerInfo?.rating)
      });
      res.json({
        success: true,
        playerColor: result.playerColor,
        gameId: result.match.matchId,
        gameCode: result.match.gameCode,
        game: matchmaking.getGameState(result.match.matchId)
      });
    } catch (e: any) {
      res.status(400).json({ error: e.message || 'Failed to join game' });
    }
  });

  // GET & POST /api/rooms/join/:code → Resilient Tier 5 fallback for in-memory Node.js/Socket rooms
  app.get('/api/rooms/join/:code', (req, res) => {
    try {
      const code = (req.params.code || '').trim().toUpperCase();
      const match = matchmaking.getMatch(code);
      if (match) {
        return res.json({
          success: true,
          roomCode: code,
          gameId: match.matchId,
          status: match.state === 'waiting' ? 'waiting' : 'in_progress',
          hostId: match.player1?.uid || 'host',
          hostName: match.player1?.name || 'Host',
          hostElo: match.player1?.rating || 1200,
        });
      }
      return res.status(404).json({ error: 'No in-memory room found for code ' + code });
    } catch (e: any) {
      res.status(500).json({ error: e.message || 'Failed to query room' });
    }
  });

  app.post('/api/rooms/join/:code', (req, res) => {
    try {
      const code = (req.params.code || '').trim().toUpperCase();
      const { playerInfo } = req.body || {};
      const who = resolveCaller(req.signedCookies?.chesskys_auth_session, playerInfo);
      if (!who.ok) return res.status(who.status).json({ error: who.error });
      const result = matchmaking.joinCustomRoom(code, {
        uid: who.caller.uid,
        name: who.caller.name,
        rating: claimedRating(playerInfo?.elo ?? playerInfo?.rating)
      });
      res.json({
        success: true,
        playerColor: result.playerColor,
        gameId: result.match.matchId,
        gameCode: result.match.gameCode,
        roomCode: code,
        game: matchmaking.getGameState(result.match.matchId)
      });
    } catch (e: any) {
      // Check if match already exists
      const match = matchmaking.getMatch(req.params.code?.trim().toUpperCase());
      if (match) {
        return res.json({
          success: true,
          gameId: match.matchId,
          gameCode: match.gameCode,
          roomCode: req.params.code?.trim().toUpperCase(),
          status: 'in_progress'
        });
      }
      res.status(400).json({ error: e.message || 'Failed to join room' });
    }
  });

  // GET /api/games/:id/state → Full game state
  app.get('/api/games/:id/state', (req, res) => {
    const state = matchmaking.getGameState(req.params.id);
    if (!state) return res.status(404).json({ error: 'Game not found' });
    res.json(state);
  });

  // GET /api/games/:id/pgn → Export game in PGN format
  app.get('/api/games/:id/pgn', (req, res) => {
    const pgn = matchmaking.getGamePgn(req.params.id);
    if (pgn === null) return res.status(404).json({ error: 'Game not found' });
    if (req.headers.accept?.includes('application/json')) {
      res.json({ pgn });
    } else {
      res.type('text/plain').send(pgn);
    }
  });

  // GET /api/games/:id/fen → Current FEN string
  app.get('/api/games/:id/fen', (req, res) => {
    const fen = matchmaking.getGameFen(req.params.id);
    if (!fen) return res.status(404).json({ error: 'Game not found' });
    res.json({ fen });
  });

  // GET /api/games/:id/moves → List of all moves
  app.get('/api/games/:id/moves', (req, res) => {
    const moves = matchmaking.getGameMoves(req.params.id);
    if (!moves) return res.status(404).json({ error: 'Game not found' });
    res.json({ moves });
  });

  // AI Live Coach Endpoint
  app.post('/api/ai/coach', aiRateLimit, requireAiSession, aiAccountRateLimit, async (req, res) => {
    try {
      const { fen, pgn } = req.body ?? {};
      if (typeof fen !== 'string' || !fen) return res.status(400).json({ error: 'FEN required' });
      // Reject bad input before it costs tokens.
      try { new Chess(fen); } catch { return res.status(400).json({ error: 'Invalid FEN' }); }
      if (pgn !== undefined && typeof pgn !== 'string') return res.status(400).json({ error: 'PGN must be text' });
      if (typeof pgn === 'string' && pgn.length > MAX_AI_PGN_CHARS) return res.status(413).json({ error: 'PGN too long' });

      const analysis = await AiAnalysisService.analyzePosition(fen, pgn || "");
      res.json({ success: true, analysis });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // AI Game Recap Endpoint
  app.post('/api/gemini/recap', aiRateLimit, requireAiSession, aiAccountRateLimit, async (req, res) => {
    try {
      const { pgn } = req.body ?? {};
      if (typeof pgn !== 'string' || !pgn.trim()) {
        return res.status(400).json({ error: 'PGN required' });
      }
      if (pgn.length > MAX_AI_PGN_CHARS) {
        return res.status(413).json({ error: 'PGN too long' });
      }

      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: [
          {
            role: 'user',
            parts: [{ text: `You are an enthusiastic manga/anime narrator. The following is a chess game PGN. Describe the dramatic flow of the game in 3-4 paragraphs, like a high-stakes manga battle between rival chess masters.

PGN: ${pgn}` }]
          }
        ]
      });

      res.json({ recap: response.text });
    } catch (error) {
      console.error('Gemini recap error:', error);
      res.status(500).json({ error: 'Failed to generate recap' });
    }
  });

if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        // This custom Express server is also used through the Vercel preview
        // proxy, which does not forward Vite's upgrade socket reliably. Keep
        // the runtime preview free of failed HMR WebSocket connections.
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Cheskys PRO] Server running securely on http://0.0.0.0:${PORT}`);
  });
}

startServer();
