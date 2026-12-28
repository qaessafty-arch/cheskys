import { AiAnalysisService, getAiClient } from './src/services/aiAnalysisService';
import express from 'express';
import path from 'path';
import cookieParser from 'cookie-parser';
import { resolveCaller, sessionFromCookie, playsIn } from './server/security/callerIdentity';
import { isGuestId, GUEST_TOKEN_HEADER, guestTokenFor, newGuestId, verifyGuestToken } from './server/security/guestToken';
import { claimedRating } from './server/matchmaking/queueClaims';
import { createPool } from './server/db/pool';
import { createApiRouter } from './server/db/api/router';
import { migrateOnStart, startRetention } from './server/db/bootstrap';
import { RealtimeHub } from './server/db/realtime';
import { startFirestoreCopy } from './server/db/copy/startCopy';
import { apiSessionFromCookie, authTimeFromIdToken } from './server/db/api/session';
import { SessionValidator, parseSessionCookie, newSessionId, SESSION_COOKIE, type SessionCookie, type AccountFacts } from './server/security/sessionValidity';
import { requireFreshAuth } from './server/security/freshAuth';
import { deleteAccountData, deleteAccountRows } from './server/account/deleteAccount';
import { RevocationWatch, type Subscribe } from './server/security/revocationWatch';
import { ConfigRelay, isRelayedConfig, type RelayedConfig } from './server/system/configRelay';
import crypto from 'node:crypto';
import { securityHeaders, cspModeFrom, hstsMaxAgeFrom, CspReportLog, cspReportRouter, CSP_REPORT_PATH } from './server/security/securityHeaders';
import { createRateLimiter, sweepRateLimits, trustProxySetting, clientKey, addressChainShape, DEFAULT_TRUST_PROXY } from './server/security/httpRateLimit';
import { validateLiveFeedback } from './server/feedback/liveFeedback';
import { accountLookupUrl, allowedSocketOrigins, isAllowedSocketOrigin } from './server/security/gameServerAccess';
import { createServer as createViteServer } from 'vite';
import { Chess } from 'chess.js';

import fsSync from 'fs';
import Redis from 'ioredis-mock';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, collection, getDocs, doc, getDoc, setLogLevel } from 'firebase/firestore';
import { initializeApp as initAdminApp, getApps as getAdminApps, cert as adminCert } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore, FieldValue, Timestamp, type Firestore as AdminFirestore } from 'firebase-admin/firestore';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { publicMessage } from './server/security/publicMessage';
import { leaderboardMode, leaderboardPeriod } from './server/leaderboard/params';
import { firestoreRatings, type RatingWriter } from './server/ratings/firestoreRatings';
import { withPostgresMirror } from './server/ratings/postgresMirror';
import { academyLedger, AcademyError } from './server/academy/ledger';
import { cachedLedger, type CachedLedger } from './server/academy/ledgerCache';
import { createCheckout, verifySignature, decide, paymentsEnabled, PaymentError, type StripeConfig } from './server/payments/stripe';
import { privilegedAccountForEmail, DEVELOPER_EMAILS, SKY_EMAILS } from './src/config/privilegedAccounts';
import { publicProfileLoader, type ProfileDb } from './server/profile/publicProfile';
import { pageHandler } from './server/system/pageHtml';
import { checkReport, reportId, reportRecord } from './server/profile/reports';
import { checkAvatarBody, avatarPath } from './server/profile/avatarImage';
import { resetDemoData, resetDemoWithoutReads } from './server/account/resetDemo';
import { chainLockGuard, type ChainLockGuard } from './server/security/chainLocks';
import { fairPlayStore } from './server/db/repo/fairPlay';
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

/**
 * Step 1 of leaving Firestore: with RATINGS_TO_POSTGRES=1 (and a database), each online result
 * is copied to Postgres after it is saved to Firestore. Off by default; removing the setting undoes it.
 */
function ratingsWithCopy(base: RatingWriter | null): RatingWriter | null {
  // An online result can pay KÛRO to both players: their remembered wallet views are dropped.
  const writer: RatingWriter | null = base && {
    async save(input: Parameters<RatingWriter['save']>[0]) {
      try { return await base.save(input); } finally { academy?.forget(input.whiteUid); academy?.forget(input.blackUid); }
    },
  };
  if (!writer || process.env.RATINGS_TO_POSTGRES !== '1') return writer;
  if (!pgLive) {
    console.warn('[ratings] RATINGS_TO_POSTGRES is set but there is no database; results stay in Firestore only.');
    return writer;
  }
  console.log('[ratings] online results are copied to Postgres');
  return withPostgresMirror(writer, pgLive.pool as any);
}

// Every profile read counts against the Firestore daily quota, so the player list is read
// once for all modes and kept for 30 minutes. Requests that arrive while a read is in
// flight share it (the leaderboard page makes three calls at once). Only players with a
// finished game are read: nobody else can appear on a board.
// 30 minutes: each refresh reads every ranked player, so a shorter cache costs far more reads.
const LEADERBOARD_TTL_MS = 30 * 60 * 1000;
let playersCache: { at: number; players: Promise<any[]> } | null = null;
/**
 * Step 2 of leaving Firestore: with VITE_PG_GAMES=1 (the same switch that moves the app's stats,
 * game history and leaderboard to Postgres) the ranked players are read from Postgres, in the
 * field names of a Firestore profile so the ranking below is unchanged.
 */
const leaderboardFromPostgres = () => process.env.VITE_PG_GAMES === '1' && !!pgLive;
async function rankedPlayersFromPostgres(): Promise<any[]> {
  const { rows } = await pgLive!.pool.query(
    `SELECT uid AS id, display_name AS "displayName", username, photo_url AS "photoURL",
            CASE WHEN jsonb_typeof(avatar) = 'string' THEN avatar #>> '{}' ELSE NULL END AS avatar,
            country, flag, elo_rapid AS elo, games_played AS "gamesPlayed", wins, losses, draws,
            respect_points AS "respectPoints", profile->>'honorRank' AS "honorRank",
            profile->>'rankBadge' AS "rankBadge", is_public AS "isPublic", is_guest AS "isGuest",
            presence->>'lastSeen' AS "lastSeen", updated_at AS "updatedAt"
       FROM users WHERE games_played > 0`,
  );
  return rows;
}
function loadRankedPlayers(): Promise<any[]> {
  // Postgres has no per-read charge, so its list is kept for one minute instead of thirty.
  const ttl = leaderboardFromPostgres() ? 60_000 : LEADERBOARD_TTL_MS;
  if (playersCache && Date.now() - playersCache.at < ttl) return playersCache.players;
  const players = leaderboardFromPostgres()
    ? rankedPlayersFromPostgres()
    : leaderboardDb().collection('users').where('gamesPlayed', '>', 0).get()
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

  await redis.set(cacheKey, JSON.stringify(leaderboard), 'EX', (leaderboardFromPostgres() ? 60_000 : LEADERBOARD_TTL_MS) / 1000);
  return leaderboard;
}


const app = express();
// Hosts such as Render set PORT and expect the app to listen on it; 3000 stays the local default.
const PORT = Number(process.env.PORT) || 3000;

// Client addresses: X-Forwarded-For is honoured only from loopback/private peers (Render's
// own proxies, or the nginx container) unless TRUST_PROXY says otherwise. No other header is read.
app.set('trust proxy', trustProxySetting(process.env.TRUST_PROXY));
app.disable('x-powered-by');
app.use(securityHeaders({
  production: process.env.NODE_ENV === 'production',
  cspMode: cspModeFrom(process.env.CSP_MODE),
  hstsMaxAge: hstsMaxAgeFrom(process.env.HSTS_MAX_AGE),
  firebaseAuthDomain: firebaseConfig.authDomain,
  extraConnectOrigins: (process.env.CSP_CONNECT_EXTRA || '').split(',').map(s => s.trim()).filter(Boolean),
}));
// Browsers post what the report-only policy would have blocked. Small, rate-limited, logged once per kind.
const cspReports = new CspReportLog();
const cspReportRateLimit = createRateLimiter('csp', 30, 60 * 1000);
app.post(CSP_REPORT_PATH, ...cspReportRouter(cspReports, cspReportRateLimit,
  express.json({ type: ['application/csp-report', 'application/reports+json', 'application/json'], limit: '16kb' })));
{
  // Deploy check for the proxy chain: logs a few request shapes after every start, never an
  // address (only counts and private/public flags). LOG_CLIENT_IP_SHAPE=1 logs 20 instead of 3.
  const isPrivate = (() => { const fn = express().set('trust proxy', DEFAULT_TRUST_PROXY).get('trust proxy fn'); return (a: string) => fn(a, 0) === true; })();
  const limit = process.env.LOG_CLIENT_IP_SHAPE === '1' ? 20 : 3;
  let logged = 0;
  app.use((req, _res, next) => {
    if (logged < limit && req.path !== '/api/health') { logged++; console.log('[client-ip shape]', JSON.stringify(addressChainShape(req, isPrivate))); }
    next();
  });
}
// Signs the session cookie. A secret written in the source would let anyone forge a
// session (it authorises the fair-play reviewer endpoints), so without SESSION_SECRET
// each run gets a random one: sessions keep working until the server restarts.
const SESSION_SECRET = process.env.SESSION_SECRET || (() => {
  console.warn('[security] SESSION_SECRET is not set; using a random secret for this run. Set SESSION_SECRET so sessions survive restarts.');
  return crypto.randomBytes(32).toString('hex');
})();
app.use(cookieParser(SESSION_SECRET));
// Guest tokens are signed with their own key, derived from the session secret.
const GUEST_TOKEN_SECRET = `${SESSION_SECRET}|guest-token`;
/** The guest id the request's guest token proves, or null. */
const verifiedGuestOf = (req: express.Request): string | null => verifyGuestToken(GUEST_TOKEN_SECRET, req.get(GUEST_TOKEN_HEADER));

// ----------------------------------------------------
// SESSION VALIDITY (Stage D1, H3)
// ----------------------------------------------------
// Every /api request with a session cookie is checked here, before any route reads the cookie:
// the account must exist and be enabled, and the session must not be revoked (Firebase
// tokensValidAfterTime, users/{uid}.sessionsRevokedAt, or this session signed out). A cookie that
// fails is removed from the request, so every route below sees a signed-out caller.
const COOKIE_OPTS = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/' };
function setSessionCookie(res: express.Response, payload: SessionCookie) {
  const maxAge = typeof payload.expiresAt === 'number' ? Math.max(0, payload.expiresAt - Date.now()) : 1000 * 60 * 60 * 24 * 7;
  res.cookie(SESSION_COOKIE, JSON.stringify(payload), { ...COOKIE_OPTS, signed: true, maxAge });
}
function clearSessionCookie(res: express.Response) {
  res.clearCookie(SESSION_COOKIE, COOKIE_OPTS);
}
async function accountFacts(uid: string): Promise<AccountFacts | null> {
  let user;
  try {
    user = await getAdminAuth(adminApp()).getUser(uid);
  } catch (e: any) {
    if (e?.code === 'auth/user-not-found') return null;
    throw e;
  }
  // Known from the live watch when it is running; otherwise one read of the profile.
  let revokedMs = revocations?.sessionsRevokedAtMs(uid);
  if (revokedMs === undefined) {
    const snap = await leaderboardDb().collection('users').doc(uid).get();
    const revokedAt = snap.exists ? snap.get('sessionsRevokedAt') : null;
    revokedMs = typeof revokedAt?.toMillis === 'function' ? revokedAt.toMillis() : null;
  }
  const validAfter = user.tokensValidAfterTime ? Date.parse(user.tokensValidAfterTime) : NaN;
  return {
    disabled: user.disabled === true,
    tokensValidAfterMs: Number.isFinite(validAfter) ? validAfter : null,
    sessionsRevokedAtMs: revokedMs,
  };
}
// Ended and signed-out sessions, watched live (a read per change, not per player per minute).
const revocations: RevocationWatch | null = adminAvailable() && process.env.REVOCATION_WATCH !== '0' ? (() => {
  const watchOf = (q: FirebaseFirestore.Query): Subscribe => (next, error) => q.onSnapshot(
    snap => next({ docs: snap.docs.map(d => ({ id: d.id, get: (f: string) => d.get(f) })) }), error);
  try {
    return new RevocationWatch(
      watchOf(leaderboardDb().collection('users').where('sessionsRevokedAt', '>', Timestamp.fromMillis(0))),
      watchOf(leaderboardDb().collection('revoked_sessions').where('expiresAt', '>', Timestamp.now())),
      msg => console.log(msg),
    );
  } catch (e: any) {
    console.warn('[security] could not watch ended sessions, reading directly:', e?.message);
    return null;
  }
})() : null;
// Signed-out session ids, server-only (no rule opens this collection). expiresAt allows a TTL policy.
const sessionValidator: SessionValidator | null = adminAvailable() ? new SessionValidator({
  // SESSION_CHECK_TTL_MS shortens the 60 s account cache (tests use it; production keeps the default).
  accountTtlMs: Number(process.env.SESSION_CHECK_TTL_MS) > 0 ? Number(process.env.SESSION_CHECK_TTL_MS) : undefined,
  account: accountFacts,
  isSidRevoked: async sid => revocations?.sidRevoked(sid) ?? (await leaderboardDb().collection('revoked_sessions').doc(sid).get()).exists,
  revokeSid: async (sid, uid, expiresAtMs) => {
    revocations?.noteSidRevoked(sid);
    await leaderboardDb().collection('revoked_sessions').doc(sid).set({ uid, revokedAt: FieldValue.serverTimestamp(), expiresAt: Timestamp.fromMillis(expiresAtMs) });
  },
}) : null;
if (!sessionValidator) console.warn('[security] Firebase Admin is not configured: session cookies cannot be checked for revocation or disabled accounts.');

/** Checks a raw signed cookie value; null when it is not a usable session right now. */
async function validSession(raw: unknown): Promise<{ session: SessionCookie | null; invalid: boolean }> {
  if (raw === undefined || raw === null || raw === '') return { session: null, invalid: false };
  if (raw === false) return { session: null, invalid: true }; // bad signature
  if (!sessionValidator) return { session: parseSessionCookie(raw), invalid: false };
  const v = await sessionValidator.check(raw);
  if (v.state === 'valid') return { session: v.session, invalid: false };
  return { session: null, invalid: v.state === 'invalid' };
}
app.use('/api', async (req, res, next) => {
  const raw = req.signedCookies?.[SESSION_COOKIE];
  if (raw === undefined) return next();
  try {
    const { session, invalid } = await validSession(raw);
    if (session) {
      (req as any).verifiedSession = session;
      // Cookies from before session ids get one, so they can be signed out individually.
      if (!session.sid) setSessionCookie(res, { ...session, sid: newSessionId() });
      return next();
    }
    delete req.signedCookies[SESSION_COOKIE];
    if (invalid) clearSessionCookie(res);
  } catch (e: any) {
    console.error('[session] check failed', e?.code || e?.name || 'error');
    delete req.signedCookies[SESSION_COOKIE];
  }
  next();
});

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
  if (d.action === 'refund' || d.action === 'dispute') {
    try {
      const r = await academyStore().reconcilePayment(d.paymentIntent, d.action === 'refund'
        ? { refundedCents: d.refundedCents, chargedCents: d.chargedCents } : { disputeOpen: d.open });
      if (!r.found) console.error(`[Payments] ${d.action} for a payment with no KÛRO top-up: ${d.paymentIntent}`);
      else console.log(`[Payments] ${d.action} ${d.paymentIntent}: took ${r.taken}, returned ${r.returned}, unrecovered ${r.unrecovered}`);
      if (r.found && (r.unrecovered ?? 0) > 0) console.error(`[Payments] ACTION NEEDED: ${r.unrecovered} KÛRO of ${d.paymentIntent} were already spent and could not be taken back.`);
      return res.json({ received: true, reconciled: r.found });
    } catch (e: any) {
      console.error('[Payments] Could not reconcile', d.paymentIntent, e?.message ?? e);
      return res.status(500).json({ error: 'Could not reconcile yet.' });
    }
  }
  try {
    const r = await academyStore().topUp(d.uid, d.kuro, d.ref, d.paymentIntent);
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

// Rate Limiter instances
// Mobile carriers, schools and cafés put hundreds of players behind one address, so what one
// player may do is counted per account, and the per-address limits only stop floods.
const perPlayer = (req: express.Request) => { const uid = sessionUid(req); return uid ? `uid:${uid}` : `ip:${clientKey(req)}`; };
const authRateLimit = createRateLimiter('auth', 120, 60 * 1000); // needs a Firebase-signed token, so there is nothing to guess
const chatRateLimit = createRateLimiter('chat', 1, 1000, Date.now, perPlayer); // 1 / sec
const friendRateLimit = createRateLimiter('friend', 10, 60 * 1000, Date.now, perPlayer); // 10 friend requests / min
const moveRateLimit = createRateLimiter('move', 180, 60 * 1000, Date.now, perPlayer); // 180 moves / min
const roomLookupRateLimit = createRateLimiter('roomLookup', 120, 60 * 1000, Date.now, perPlayer); // slows guessing of room codes
const leaderboardRateLimit = createRateLimiter('leaderboard', 180, 60 * 1000, Date.now, perPlayer);
const telemetryRateLimit = createRateLimiter('telemetry', 20, 60 * 1000, Date.now, perPlayer); // 20 client signals / min
const aiRateLimit = createRateLimiter('ai', 60, 10 * 60 * 1000); // 60 AI requests / 10 min / address
// AI calls cost money, so they need a signed-in session (requireAiSession, below) and are limited
// per account as well as per address: one account cannot spend more by switching networks.
const aiAccountRateLimit = createRateLimiter('aiAccount', 30, 24 * 60 * 60 * 1000, Date.now, req => `uid:${(req as any).aiUid}`); // 30 / day / account
// Accounts are free to make, so there is also one ceiling for everybody: AI_DAILY_LIMIT calls a day.
const AI_DAILY_LIMIT = Number(process.env.AI_DAILY_LIMIT) > 0 ? Number(process.env.AI_DAILY_LIMIT) : 1000;
const aiTotalRateLimit = createRateLimiter('aiTotal', AI_DAILY_LIMIT, 24 * 60 * 60 * 1000, Date.now, () => 'all');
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
// Shared settings documents, watched once here and served to every browser
// (server/system/configRelay.ts). 503 tells the app to read Firestore itself.
// ----------------------------------------------------
let configNudge: ((name: RelayedConfig) => void) | null = null;
const configRelay: ConfigRelay | null = adminAvailable() && process.env.CONFIG_RELAY !== '0' ? (() => {
  try {
    return new ConfigRelay(
      (name, next, error) => leaderboardDb().doc(`system_configs/${name}`).onSnapshot(
        snap => next(snap.exists ? (snap.data() as Record<string, unknown>) : null), error),
      name => configNudge?.(name),
      msg => console.log(msg),
    );
  } catch (e: any) {
    console.warn('[config] could not watch the settings documents; browsers read them directly:', e?.message);
    return null;
  }
})() : null;
app.get('/api/system-config/:name', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const name = req.params.name;
  if (!isRelayedConfig(name)) return res.status(404).json({ error: 'not found' });
  const entry = configRelay?.get(name);
  if (!entry) return res.status(503).json({ error: 'not available' });
  res.json({ exists: entry.data !== null, data: entry.data });
});

// Google Play app (Trusted Web Activity): Android checks this file to trust the app.
app.get('/.well-known/assetlinks.json', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  res.json(assetLinks());
});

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

// Deeper check for uptime monitors: can the server reach its databases, and can it save games?
// Cached for 60 s, so a monitor polling it costs at most one Firestore read a minute.
// Answers 503 when something players depend on is down. Holds no player data.
let matchStoreStatus: (() => Record<string, unknown>) | null = null;
let pgHealthPool: { query: (sql: string) => Promise<unknown> } | null = null;
let deepHealthCache: { at: number; status: number; body: Record<string, unknown> } | null = null;
let deepHealthRunning: Promise<void> | null = null;
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<T>((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), ms); })])
    .finally(() => clearTimeout(timer));
}
async function runDeepHealth(): Promise<void> {
  const checks: Record<string, unknown> = {};
  let ok = true;
  // Firestore: one read of a small health document through the Admin SDK.
  if (adminAvailable()) {
    const t = Date.now();
    try {
      await withTimeout(leaderboardDb().collection('_system_health_').doc('deep_health').get(), 5000);
      checks.firestore = { ok: true, ms: Date.now() - t };
    } catch (e: any) {
      ok = false;
      checks.firestore = { ok: false, error: String(e?.code ?? e?.message ?? 'error').slice(0, 80) };
    }
  } else {
    ok = false;
    checks.firestore = { ok: false, error: 'no admin access' };
  }
  // Postgres: SELECT 1 when the API database is configured (players do not depend on it today).
  if (pgHealthPool) {
    const t = Date.now();
    try {
      await withTimeout(pgHealthPool.query('SELECT 1'), 5000);
      checks.postgres = { ok: true, ms: Date.now() - t };
    } catch (e: any) {
      checks.postgres = { ok: false, error: String(e?.code ?? e?.message ?? 'error').slice(0, 80) };
    }
  } else {
    checks.postgres = { ok: null, configured: false };
  }
  const matches = matchStoreStatus ? matchStoreStatus() : null;
  checks.matches = matches;
  if (matches && matches.acceptingNewGames === false) ok = false;
  deepHealthCache = {
    at: Date.now(),
    status: ok ? 200 : 503,
    body: {
      status: ok ? 'ok' : 'degraded',
      commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? null,
      uptimeSeconds: Math.round(process.uptime()),
      checks,
      checkedAt: new Date().toISOString(),
    },
  };
}
app.get('/api/health/deep', async (_req, res) => {
  if (!deepHealthCache || Date.now() - deepHealthCache.at > 60_000) {
    if (!deepHealthRunning) deepHealthRunning = runDeepHealth().finally(() => { deepHealthRunning = null; });
    await deepHealthRunning;
  }
  res.set('Cache-Control', 'no-store');
  res.status(deepHealthCache!.status).json(deepHealthCache!.body);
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

    // The token's auth_time: when the player last really signed in. With the Admin SDK the token
    // is checked again in full (signature, revocation, disabled account) and the claim read from it.
    let authTimeMs: number | null;
    if (adminAvailable()) {
      let decoded;
      try {
        decoded = await getAdminAuth(adminApp()).verifyIdToken(idToken, true);
      } catch {
        return res.status(401).json({ error: 'Invalid or expired ID token.' });
      }
      if (decoded.uid !== account.localId) return res.status(401).json({ error: 'Invalid or expired ID token.' });
      authTimeMs = typeof decoded.auth_time === 'number' ? decoded.auth_time * 1000 : null;
    } else {
      authTimeMs = authTimeFromIdToken(idToken);
    }
    if (authTimeMs == null) {
      return res.status(401).json({ error: 'Invalid or expired ID token.' });
    }

    const sessionPayload: SessionCookie = {
      uid: sanitizeString(account.localId),
      sid: newSessionId(),
      displayName: sanitizeString(account.displayName || 'Grandmaster'),
      email: sanitizeString(account.email || ''),
      phoneNumber: sanitizeString(account.phoneNumber || ''),
      photoURL: account.photoUrl || '',
      issuedAt: Date.now(),
      authTimeMs,
      expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
    };

    // A disabled account, or a sign-in older than a revoke, gets no session.
    if (sessionValidator) {
      sessionValidator.forgetUser(sessionPayload.uid);
      const v = await sessionValidator.check(JSON.stringify(sessionPayload));
      if (v.state !== 'valid') {
        return res.status(v.state === 'unverifiable' ? 503 : 401).json({ error: v.state === 'unverifiable' ? 'Sign-in could not be checked. Please try again.' : 'This sign-in is no longer valid. Sign in again.' });
      }
    }

    // HttpOnly, Secure, SameSite=Strict cookie
    setSessionCookie(res, sessionPayload);
    const { sid: _sid, ...visible } = sessionPayload;
    res.json({ success: true, session: visible });
  } catch (e: any) {
    console.error('[session] login failed', e?.code || e?.name || 'error');
    res.status(500).json({ error: 'Session creation failed' });
  }
});

// Postgres API (Phase 3). Mounted only when the database is configured, so the live app is unchanged
// until DATABASE_URL is set. Callers come from the signed session cookie, never from the request.
// Live updates for Postgres data. Routes publish here after each write; the socket server attaches later.
const dbRealtime = new RealtimeHub();
// The Postgres pool for the game server's own match saves (MATCH_STORE=postgres).
let pgLive: { pool: ReturnType<typeof createPool>; ready: Promise<unknown> } | null = null;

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
    pgHealthPool = pool;
    const dbReady = migrateOnStart(pool);
    pgLive = { pool, ready: dbReady };
    // Phase 6: copies Firestore data in the background when COPY_FROM_FIRESTORE is set.
    startFirestoreCopy(pool, dbReady, () => leaderboardDb());
    // Old security events and stale matchmaking rows are removed every 15 minutes.
    startRetention(pool, dbReady);
    dbRealtime.setPool(pool);
    // Fair-play results live in the database, so a release does not wipe them.
    fairPlay.useStore(fairPlayStore(pool, dbReady));
    app.use('/api/v2', createApiRouter({
      pool,
      resolveSession: (req) => apiSessionFromCookie(req.signedCookies?.chesskys_auth_session),
      resolveGuest: (req) => verifiedGuestOf(req),
      isStaff: (uid) => liveStaffCheck(uid),
      ready: dbReady,
      publish: (room, event, payload) => dbRealtime.publish(room, event, payload),
    }));
  }
}

// Sign-out ends this session on the server too: a copy of the cookie kept elsewhere stops working.
app.post('/api/auth/session-logout', async (req, res) => {
  const session = (req as any).verifiedSession as SessionCookie | undefined;
  if (session && sessionValidator) {
    try { await sessionValidator.revoke(session); } catch (e: any) { console.error('[session] could not store sign-out', e?.code || e?.name || 'error'); }
  }
  clearSessionCookie(res);
  res.json({ success: true, message: 'Session terminated securely.' });
});

// Signs the player out on every device: Firebase revokes their refresh tokens (moving
// tokensValidAfterTime forward), so every session cookie that started earlier is refused here,
// and other devices lose their Firebase sign-in when their current token runs out (within an hour).
app.post('/api/auth/sign-out-everywhere', authRateLimit, async (req, res) => {
  const session = (req as any).verifiedSession as SessionCookie | undefined;
  if (!session) return res.status(401).json({ error: 'Sign in first.' });
  if (!sessionValidator) return res.status(503).json({ error: 'This server cannot do that right now.' });
  try {
    await getAdminAuth(adminApp()).revokeRefreshTokens(session.uid);
    sessionValidator.forgetAllSessionsOf(session.uid);
    try { await sessionValidator.revoke(session); } catch { /* tokensValidAfterTime already ends it */ }
    clearSessionCookie(res);
    res.json({ success: true });
  } catch (e: any) {
    console.error('[session] sign-out-everywhere failed', e?.code || e?.name || 'error');
    res.status(503).json({ error: 'Could not sign out everywhere. Please try again.' });
  }
});

app.get('/api/auth/session-verify', (req, res) => {
  const session = sessionOf(req);
  if (!session) return res.status(401).json({ authenticated: false });
  const { sid: _sid, ...visible } = session;
  res.json({ authenticated: true, session: visible });
});

// ----------------------------------------------------
// FAIR PLAY
// ----------------------------------------------------

/**
 * The session the /api gate checked for this request, or null. Without Firebase Admin (local
 * development without the emulators) the gate cannot check, and the signed cookie is read as before.
 */
function sessionOf(req: express.Request): SessionCookie | null {
  const checked = (req as any).verifiedSession as SessionCookie | undefined;
  if (checked) return checked;
  if (sessionValidator) return null;
  return parseSessionCookie(req.signedCookies?.[SESSION_COOKIE]);
}
/** The signed-in player's uid from a checked session, or null. */
function sessionUid(req: express.Request): string | null {
  return sessionOf(req)?.uid ?? null;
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
// Wallet views are remembered for a few minutes and forgotten on every change (ledgerCache.ts).
let academy: CachedLedger | null = null;
function academyStore(): CachedLedger {
  if (!academy) academy = cachedLedger(academyLedger(leaderboardDb()));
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
// The top bar only needs the balance: one Firestore read instead of 31.
app.get('/api/academy/balance', requireLearner, academyRateLimit, (req, res) => academyRoute(res, () => academyStore().balance(learner(req))));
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
// Staff and the founder (from the main staff list) see private rooms in the Command Center lists.
// Cached for a minute, since a signed-in player's list queries would otherwise read it each time.
const liveStaffCache = new Map<string, { at: number; value: Promise<boolean> }>();
function liveStaffCheck(uid: string): Promise<boolean> {
  if (!adminAvailable()) return Promise.resolve(false);
  const hit = liveStaffCache.get(uid);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  const value = staffRoleResolver(leaderboardDb(), founderCheck)(uid).then(w => w.role !== null).catch(() => false);
  liveStaffCache.set(uid, { at: Date.now(), value });
  if (liveStaffCache.size > 5000) liveStaffCache.delete(liveStaffCache.keys().next().value as string);
  return value;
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
// Owner and admin economy actions need a sign-in from the last five minutes (server/security/freshAuth.ts).
const adminRateLimit = createRateLimiter('admin', 20, 60 * 1000, Date.now, req => `uid:${sessionUid(req) ?? clientKey(req)}`);
// ----------------------------------------------------
// TOURNAMENTS: bracket games are started here and moved on by the game server
// ----------------------------------------------------
let tournamentsStore: TournamentStore | null = null;
/** The game server's own match store, once it has started. */
let tournamentGames: MatchStore | null = null;
function tournamentsFor(): TournamentStore | null {
  if (!adminAvailable()) return null;
  return tournamentsStore ??= tournamentStore(leaderboardDb(), () => tournamentGames ?? firestoreMatchStore(leaderboardDb()));
}
const tournamentRateLimit = createRateLimiter('tournaments', 20, 60 * 1000, Date.now, req => { const uid = sessionUid(req); return uid ? `uid:${uid}` : `ip:${clientKey(req)}`; });
app.post('/api/tournaments/join', tournamentRateLimit, requireOpen(['tournaments']), async (req, res) => {
  const uid = sessionUid(req);
  if (!uid) return res.status(401).json({ error: 'Sign in to join tournaments.', signInRequired: true });
  const store = tournamentsFor();
  if (!store) return res.status(503).json({ error: 'Tournaments are not available on this server right now.', unavailable: true });
  const { tournamentId, player } = req.body ?? {};
  if (typeof tournamentId !== 'string') return res.status(400).json({ error: 'Invalid tournament.' });
  try {
    res.json(await store.join(tournamentId, uid, player && typeof player === 'object' ? player : {}));
  } catch (e: any) {
    if (e instanceof TournamentError) return res.status(e.status).json({ error: e.message });
    console.error('[Tournaments]', e);
    res.status(500).json({ error: 'Could not join the tournament. Please try again.' });
  }
});
app.post('/api/tournaments/start-match', tournamentRateLimit, requireOpen(['tournaments']), async (req, res) => {
  const uid = sessionUid(req);
  if (!uid) return res.status(401).json({ error: 'Sign in to play tournament games.', signInRequired: true });
  const store = tournamentsFor();
  if (!store) return res.status(503).json({ error: 'Tournaments are not available on this server right now.', unavailable: true });
  const { tournamentId, matchId } = req.body ?? {};
  if (typeof tournamentId !== 'string' || typeof matchId !== 'string') return res.status(400).json({ error: 'Invalid tournament or match.' });
  try {
    res.json({ sessionId: await store.startMatch(tournamentId, matchId, uid) });
  } catch (e: any) {
    if (e instanceof TournamentError) return res.status(e.status).json({ error: e.message });
    console.error('[Tournaments]', e);
    res.status(500).json({ error: 'The game could not be started. Please try again.' });
  }
});

const freshAuth = requireFreshAuth(token => getAdminAuth(adminApp()).verifyIdToken(token, true), sessionUid);

// Deleting an account: the player's data goes from Firestore (and the Postgres copy), then the
// sign-in. Needs a sign-in from the last few minutes and the typed confirmation.
app.post('/api/account/delete', authRateLimit, freshAuth, async (req, res) => {
  const uid = sessionUid(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first.' });
  if (req.body?.confirm !== 'DELETE') return res.status(400).json({ error: 'Type DELETE to confirm.' });
  if (!adminAvailable()) return res.status(503).json({ error: 'Account deletion is not available right now. Please try again later.' });
  try {
    const summary = await deleteAccountData(leaderboardDb(), uid);
    academy?.forget(uid);
    if (pgHealthPool) {
      try { await deleteAccountRows(pgHealthPool as any, uid); }
      catch (e: any) { console.error('[account] Postgres copy not cleaned', e?.code || e?.name || 'error'); }
    }
    const adminAuth = getAdminAuth(adminApp());
    try { await adminAuth.revokeRefreshTokens(uid); } catch { /* the account is deleted next */ }
    sessionValidator?.forgetAllSessionsOf(uid);
    try { await adminAuth.deleteUser(uid); } catch (e: any) { if (e?.code !== 'auth/user-not-found') throw e; }
    clearSessionCookie(res);
    console.log('[account] deleted an account', JSON.stringify(summary));
    res.json({ success: true });
  } catch (e: any) {
    console.error('[account] deletion failed', e?.code || e?.name || 'error');
    res.status(500).json({ error: 'Could not delete the account. Nothing was lost; please try again.' });
  }
});
app.post('/api/shop/admin/product', adminRateLimit, requireShopStaff('super_admin'), freshAuth, (req, res) => shopRoute(req, res, async () => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 3) throw new ShopError(400, 'Write a short reason for the change.');
  const productId = req.body?.productId;
  const r = await shopStoreFor().setOverride(productId, req.body?.patch);
  await shopAudit(req, { action: 'shop.product.update', target: `shop_catalog/${productId}`, targetLabel: String(productId), reason, before: r.before, after: r.after });
  return { ok: true, override: r.after };
}));
app.post('/api/shop/admin/grant', adminRateLimit, requireShopStaff('founder'), freshAuth, (req, res) => shopRoute(req, res, async () => {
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

// Review queue: for staff (decided on the server) and anyone listed in FAIRPLAY_REVIEWER_UIDS.
async function requireReviewer(req: express.Request, res: express.Response, next: express.NextFunction) {
  const uid = sessionUid(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first.' });
  if (isFairPlayReviewer(uid)) return next();
  try {
    if (adminAvailable() && (await staffRoleResolver(leaderboardDb(), founderCheck)(uid)).role) return next();
  } catch (e) {
    console.error('[FairPlay staff]', e);
    return res.status(503).json({ error: 'Your permissions could not be checked. Please try again.' });
  }
  res.status(403).json({ error: 'Not a fair-play reviewer.' });
}

/** Player names for the review screen; a name that cannot be read is left out. */
async function fairPlayNames(uids: string[]): Promise<Record<string, string>> {
  const names: Record<string, string> = {};
  if (!uids.length || !adminAvailable()) return names;
  try {
    const db = leaderboardDb();
    for (const snap of await db.getAll(...[...new Set(uids)].map(uid => db.doc(`users/${uid}`)))) {
      const name = snap.get('displayName');
      if (typeof name === 'string') names[snap.id] = name;
    }
  } catch (e: any) {
    console.warn('[FairPlay] could not read names', e?.code || e?.name || 'error');
  }
  return names;
}

app.get('/api/fairplay/review', requireReviewer, async (req, res) => {
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
  try {
    const games = await fairPlay.review(limit);
    res.json({ games, names: await fairPlayNames(games.map(g => g.uid)), storage: fairPlay.storage });
  } catch (e: any) {
    console.error('[FairPlay] review queue failed', e?.code || e?.name || 'error');
    res.status(503).json({ error: 'The review queue could not be read. Please try again.' });
  }
});

app.get('/api/fairplay/player/:uid', requireReviewer, async (req, res) => {
  try {
    res.json({ uid: req.params.uid, games: await fairPlay.player(req.params.uid) });
  } catch (e: any) {
    console.error('[FairPlay] player history failed', e?.code || e?.name || 'error');
    res.status(503).json({ error: 'The history could not be read. Please try again.' });
  }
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
import { firestoreMatchStore, memoryMatchStore, postgresMatchStore, type MatchStore } from './server/matchmaking/matchStore';
import { copyMatchesToPostgres, firestoreMatchesSource } from './server/db/copy/matchesCopy';
import { tournamentStore, TournamentError, type TournamentStore } from './server/tournaments/bracket';
import { mountMcp } from './mcp/chesskys-server';
import { assetLinks } from './server/android/assetLinks';
import { hideServerFiles, missingAssets, staticCacheHeaders } from './server/system/staticFiles';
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

app.get('/api/leaderboard', leaderboardRateLimit, async (req, res) => {
  try {
    const mode = leaderboardMode(req.query.mode);
    const scope = (req.query.scope as string) || 'global';
    const period = leaderboardPeriod(req.query.period);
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

app.get('/api/leaderboard/rank/:userId', leaderboardRateLimit, async (req, res) => {
  try {
    const mode = leaderboardMode(req.query.mode);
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

// Public profiles: built on the server from server-written fields only (server/profile/publicProfile.ts).
const profileRateLimit = createRateLimiter('profile', 60, 60 * 1000, Date.now, req => { const uid = sessionUid(req); return uid ? `uid:${uid}` : `ip:${clientKey(req)}`; });
const privilegedByUid = new Map<string, Promise<'founder' | 'sky' | null>>();
const privilegedOfUid = (uid: string): Promise<'founder' | 'sky' | null> => {
  if (!privilegedByUid.has(uid)) {
    privilegedByUid.set(uid, getAdminAuth(adminApp()).getUser(uid)
      .then((u) => (u.emailVerified === true ? privilegedAccountForEmail(u.email) : null))
      .catch(() => null));
    if (privilegedByUid.size > 2000) privilegedByUid.delete(privilegedByUid.keys().next().value as string);
  }
  return privilegedByUid.get(uid)!;
};
let profileLoader: ReturnType<typeof publicProfileLoader> | null = null;
app.get('/api/profile/:key', profileRateLimit, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!adminAvailable()) return res.status(503).json({ error: 'Profiles are unavailable right now.' });
  try {
    const db = leaderboardDb();
    profileLoader ??= publicProfileLoader({ db: db as unknown as ProfileDb, privilegedOf: privilegedOfUid });
    const viewerUid = sessionUid(req);
    // Staff see private profiles in full (moderation). Decided here, never from the request.
    let staff = false;
    if (viewerUid) {
      staff = !!(await privilegedOfUid(viewerUid))
        || (await db.doc(`staff/${viewerUid}`).get().then(s => s.exists).catch(() => false));
    }
    const r = await profileLoader.load(String(req.params.key), { uid: viewerUid, staff });
    res.status(r.status).json(r.body);
  } catch (e: any) {
    console.error('[profile] load failed', e?.code || e?.name || 'error');
    res.status(500).json({ error: 'Could not load this profile.' });
  }
});

// Reporting a player: signed-in accounts only, stored with staff's moderation records.
const reportRateLimit = createRateLimiter('report', 10, 60 * 60 * 1000, Date.now, req => { const uid = sessionUid(req); return uid ? `uid:${uid}` : `ip:${clientKey(req)}`; });
app.post('/api/profile/:uid/report', reportRateLimit, async (req, res) => {
  if (!adminAvailable()) return res.status(503).json({ error: 'Reports are unavailable right now.' });
  try {
    const reporterUid = sessionUid(req);
    const targetUid = String(req.params.uid);
    let reporterIsGuest = false;
    if (reporterUid) {
      const u = await getAdminAuth(adminApp()).getUser(reporterUid).catch(() => null);
      reporterIsGuest = !u || u.providerData.length === 0;
    }
    const check = checkReport({ reporterUid, reporterIsGuest, targetUid, body: req.body });
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    const db = leaderboardDb();
    // Guests have no profile, but they play and chat, so they can be reported too.
    if (!isGuestId(targetUid) && !(await db.doc(`users/${targetUid}`).get()).exists) return res.status(404).json({ error: 'Player not found.' });
    const ref = db.doc(`moderation_events/${reportId(reporterUid!, targetUid, new Date())}`);
    try {
      await ref.create({ ...reportRecord(reporterUid!, targetUid, check.reason, check.note), at: FieldValue.serverTimestamp() });
    } catch (e: any) {
      // Already reported today: the first report stands.
      if (e?.code === 6 || /already exists/i.test(String(e?.message))) return res.json({ ok: true, duplicate: true });
      throw e;
    }
    res.status(201).json({ ok: true });
  } catch (e: any) {
    console.error('[report] failed', e?.code || e?.name || 'error');
    res.status(500).json({ error: 'Could not send the report. Try again.' });
  }
});

// Guest identity: the server picks a guest id and signs it (server/security/guestToken.ts).
// A browser that already holds a valid token gets it back unchanged, so a guest keeps their id.
// Only new ids count against the limit: a returning guest is not using up anyone's share.
const guestTokenRateLimit = createRateLimiter('guest', 600, 60 * 60 * 1000, Date.now, req => `ip:${clientKey(req)}`);
app.post('/api/guest/token', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const held = verifyGuestToken(GUEST_TOKEN_SECRET, req.body?.token);
  if (!held) return next();
  res.json({ uid: held, token: guestTokenFor(GUEST_TOKEN_SECRET, held) });
}, guestTokenRateLimit, (_req, res) => {
  const uid = newGuestId();
  res.json({ uid, token: guestTokenFor(GUEST_TOKEN_SECRET, uid) });
});

// Profile pictures uploaded in the app: stored in avatar_images/{uid} (server-only, no client access)
// and served from /api/avatar/{uid}. The user's profile then keeps that short address.
const avatarRateLimit = createRateLimiter('avatar', 10, 60 * 60 * 1000, Date.now, req => { const uid = sessionUid(req); return uid ? `uid:${uid}` : `ip:${clientKey(req)}`; });

app.post('/api/avatar', avatarRateLimit, async (req, res) => {
  if (!adminAvailable()) return res.status(503).json({ error: 'Picture upload is unavailable right now.' });
  try {
    const uid = sessionUid(req);
    if (!uid) return res.status(401).json({ error: 'Sign in to change your picture.' });
    const u = await getAdminAuth(adminApp()).getUser(uid).catch(() => null);
    if (!u || u.providerData.length === 0) return res.status(403).json({ error: 'Guests cannot upload a picture. Sign in first.' });
    const check = checkAvatarBody(req.body);
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    const db = leaderboardDb();
    if (!(await db.doc(`users/${uid}`).get()).exists) return res.status(404).json({ error: 'Profile not found.' });
    const version = Date.now();
    await db.doc(`avatar_images/${uid}`).set({ type: check.type, base64: check.base64, bytes: check.bytes, version, updatedAt: FieldValue.serverTimestamp() });
    res.json({ url: avatarPath(uid, version) });
  } catch (e: any) {
    console.error('[avatar] upload failed', e?.code || e?.name || 'error');
    res.status(500).json({ error: 'Could not save the picture. Try again.' });
  }
});

app.get('/api/avatar/:uid', async (req, res) => {
  const uid = String(req.params.uid);
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(uid) || !adminAvailable()) return res.status(404).end();
  try {
    const snap = await leaderboardDb().doc(`avatar_images/${uid}`).get();
    if (!snap.exists) return res.status(404).end();
    const d = snap.data() as { type?: string; base64?: string };
    if (!d.type || !d.base64) return res.status(404).end();
    res.set({
      'Content-Type': d.type,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(Buffer.from(d.base64, 'base64'));
  } catch (e: any) {
    console.error('[avatar] read failed', e?.code || e?.name || 'error');
    res.status(500).end();
  }
});

app.get('/api/leaderboard/distribution', leaderboardRateLimit, async (req, res) => {
  try {
    const mode = leaderboardMode(req.query.mode);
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
  configNudge = name => io.emit('system:config', { name });

  // Socket.IO handshake: decide who this connection belongs to (the uid the client
  // claims is not trusted). Same-site pages send the signed session cookie the REST
  // API uses. Pages on cheskys.online reach this server cross-site, where that cookie
  // is not sent, so they send a Firebase ID token, which is checked with Firebase.
  io.use((socket, next) => {
    const req = socket.request as any;
    cookieParser(SESSION_SECRET)(req, {} as any, async () => {
      // The same check as the /api gate: a revoked or disabled session gives no identity.
      let verifiedUid: string | null = null;
      try {
        verifiedUid = (await validSession(req.signedCookies?.[SESSION_COOKIE])).session?.uid ?? null;
      } catch (e: any) {
        console.warn('[socket] session check failed:', e?.code || e?.name || 'error');
      }
      const idToken = socket.handshake.auth?.idToken;
      if (!verifiedUid && typeof idToken === 'string' && idToken.length > 0 && idToken.length < 8192) {
        try {
          if (adminAvailable()) {
            // Signature, revocation and disabled account, checked by the Admin SDK.
            verifiedUid = (await getAdminAuth(adminApp()).verifyIdToken(idToken, true)).uid;
          } else {
            const account = await verifyFirebaseIdToken(idToken);
            verifiedUid = account?.localId ?? null;
          }
        } catch (e: any) {
          console.warn('[socket] ID token check failed:', e?.code || e?.name || 'error');
        }
      }
      (socket.data as any).verifiedUid = verifiedUid;
      // A guest proves its guest id with the token /api/guest/token signed.
      (socket.data as any).verifiedGuest = verifiedUid ? null : verifyGuestToken(GUEST_TOKEN_SECRET, socket.handshake.auth?.guestToken);
      next();
    });
  });

  // Postgres live updates: players subscribe to rooms they may see (checked against the database).
  dbRealtime.attach(io as any);

  // Initialize Enterprise Matchmaking Engine
  // The game server keeps every match in online_matches and is its only writer of game state.
  // In production a game that cannot be saved is not started: without database access (or while
  // saving keeps failing) new online games are refused with a clear message, and games already
  // running carry on (their saves are retried). See MatchmakingEngine.newGameBlocker.
  const isProduction = process.env.NODE_ENV === 'production';
  // MATCH_STORE=postgres keeps games in Render Postgres (live_docs) instead of Firestore. Browsers
  // must read them there too (VITE_PG_MATCHES). Without a database it falls back to Firestore.
  const wantPgMatches = process.env.MATCH_STORE === 'postgres';
  if (wantPgMatches && !pgLive) console.error('[Matches] MATCH_STORE=postgres but DATABASE_URL is missing or invalid; using Firestore.');
  const matchStore = wantPgMatches && pgLive
    ? postgresMatchStore(pgLive.pool, { ready: pgLive.ready, publish: (room, event, payload) => dbRealtime.publish(room, event, payload) })
    : adminAvailable() ? firestoreMatchStore(leaderboardDb())
    : isProduction ? memoryMatchStore() : null;
  console.log(`[Matches] Games are saved to ${wantPgMatches && pgLive ? 'Postgres' : adminAvailable() ? 'Firestore' : 'memory'}.`);
  if (!(wantPgMatches && pgLive) && !adminAvailable()) {
    console.warn(isProduction
      ? '[Matches] DEGRADED: no database access; new online games are refused until FIREBASE_SERVICE_ACCOUNT_JSON is fixed.'
      : '[Matches] No database access: games are kept in memory only (development only).');
  }
  tournamentGames = matchStore;
  const tournaments = tournamentsFor();
  const matchmaking = new MatchmakingEngine(io, {
    ratings: ratingsWithCopy(onlineRatings()),
    store: matchStore,
    requireDurable: isProduction,
    // A won bracket game moves the tournament on, from the server's own result.
    onDecided: (matchId, winnerUid) => {
      tournaments?.recordResult(matchId, winnerUid)
        .then((moved) => { if (moved) console.log(`[Tournaments] Bracket moved on after ${matchId}.`); })
        .catch((e) => console.error(`[Tournaments] Could not record ${matchId}:`, e?.message ?? e));
    },
  });
  console.log('[Matchmaking] Enterprise Real-Time Engine Initialized.');
  matchStoreStatus = () => matchmaking.storeStatus();
  // One-time clean start (RESET_DEMO_DATA=<label>): every account but the developer and Sky
  // accounts goes, with all games. Runs once per label, before games are copied or restored.
  const resetLabel = (process.env.RESET_DEMO_DATA || '').trim();
  const demoReset = resetLabel && pgLive && adminAvailable()
    ? (async () => {
      const live = pgLive!;
      await live.ready;
      const run = process.env.RESET_DEMO_MODE === 'no-reads' ? resetDemoWithoutReads : resetDemoData;
      const r = await run({
        db: leaderboardDb(), auth: getAdminAuth(adminApp()), pool: live.pool as any,
        keepEmails: [...DEVELOPER_EMAILS, ...SKY_EMAILS], log: (m) => console.log(m),
      }, resetLabel);
      console.log(`[reset] demo reset ${resetLabel}: ${r.status}`, JSON.stringify(r));
    })().catch((e) => console.error('[reset] demo reset failed (will try again at the next start):', e?.code, String(e?.message ?? e).slice(0, 300)))
    : Promise.resolve();
  if (resetLabel && !(pgLive && adminAvailable())) console.error('[reset] demo reset needs Postgres and the Admin SDK; not run.');
  if (matchStore) {
    // Switching to Postgres: games still in Firestore are copied over once (never overwriting a
    // game already in Postgres) before the games in progress are picked up again.
    const copyGames = wantPgMatches && pgLive && adminAvailable()
      ? (async () => {
        const live = pgLive!;
        await demoReset;
        await live.ready;
        const r = await copyMatchesToPostgres(live.pool, firestoreMatchesSource(leaderboardDb()));
        if (r.status === 'already-done') console.log('[copy] online games: already copied to Postgres.');
      })().catch((e) => console.error('[copy] online games could not be copied (will try again at the next start):', e?.code ?? e?.message ?? e))
      : demoReset;
    copyGames.then(() => matchmaking.restoreLiveMatches())
      .then(({ restored, skipped }) => console.log(`[Matches] Restored ${restored} game(s) in progress (${skipped} skipped).`))
      .catch((e) => console.error('[Matches] Could not restore games in progress:', e?.message ?? e));
  }

  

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
  app.post('/api/games', async (req, res) => {
    try {
      const { timeControl, side, playerInfo, customCode } = req.body || {};
      // Rooms are private unless the host chose to list them in Open Games.
      const isPrivate = req.body?.visibility !== 'public';
      const who = resolveCaller(req.signedCookies?.chesskys_auth_session, playerInfo, Date.now(), verifiedGuestOf(req));
      if (!who.ok) return res.status(who.status).json({ error: who.error });
      // The app has already saved this room under its code, and the server opens that record when a
      // player joins. A second room here (another id, its own colours) took the moves instead, so
      // nothing of a game between friends was saved.
      const saved = matchmaking.savedRoomCode(customCode);
      if (saved) {
        const tc = { name: String(timeControl?.name ?? ''), initialSeconds: Number(timeControl?.initialSeconds) || 600, incrementSeconds: Number(timeControl?.incrementSeconds) || 0 };
        // Only the room's host may list it: knowing its code is not enough.
        if (!isPrivate && (await matchmaking.savedRoomHost(saved)) === who.caller.uid) io.emit('roomListUpdate', {
          action: 'create',
          room: { code: saved, hostId: who.caller.uid, hostName: who.caller.name, timeControl: tc, side, status: 'waiting', createdAt: new Date().toISOString() },
        });
        return res.status(201).json({ gameId: saved, gameCode: saved, status: 'waiting', timeControl: tc });
      }
      const game = matchmaking.createCustomRoom({
        isPrivate,
        hostUid: who.caller.uid,
        hostName: who.caller.name,
        hostRating: claimedRating(playerInfo?.elo ?? playerInfo?.rating),
        timeControl,
        side,
        customCode
      });
      // Everyone hears about a public room; a private room's code is only for the people it is sent to.
      if (!isPrivate) io.emit('roomListUpdate', {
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
      res.status(500).json({ error: publicMessage(e, 'Failed to create game') });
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
      console.error('[games] cancel failed', e?.message ?? e);
      res.status(500).json({ error: 'Failed to cancel game' });
    }
  });

  // POST /api/games/:id/join → Join game with 6-character code or ID
  app.post('/api/games/:id/join', (req, res) => {
    try {
      const { id } = req.params;
      const { playerInfo } = req.body || {};
      const who = resolveCaller(req.signedCookies?.chesskys_auth_session, playerInfo, Date.now(), verifiedGuestOf(req));
      if (!who.ok) return res.status(who.status).json({ error: who.error });
      // A saved room is joined in its record, which the app has just done; there is nothing to do here.
      if (matchmaking.savedRoomCode(id)) return res.json({ success: false, gameCode: id });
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
      res.status(400).json({ error: publicMessage(e, 'Failed to join game') });
    }
  });

  // GET & POST /api/rooms/join/:code → Resilient Tier 5 fallback for in-memory Node.js/Socket rooms
  app.get('/api/rooms/join/:code', roomLookupRateLimit, (req, res) => {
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
      console.error('[rooms] lookup failed', e?.message ?? e);
      res.status(500).json({ error: 'Failed to query room' });
    }
  });

  app.post('/api/rooms/join/:code', (req, res) => {
    try {
      const code = (req.params.code || '').trim().toUpperCase();
      const { playerInfo } = req.body || {};
      const who = resolveCaller(req.signedCookies?.chesskys_auth_session, playerInfo, Date.now(), verifiedGuestOf(req));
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
      res.status(400).json({ error: publicMessage(e, 'Failed to join room') });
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
  app.post('/api/ai/coach', aiRateLimit, requireAiSession, aiAccountRateLimit, aiTotalRateLimit, async (req, res) => {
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
      console.error('AI coach error:', error?.message ?? error);
      res.status(500).json({ error: 'Failed to analyze the position' });
    }
  });

  // AI Game Recap Endpoint
  app.post('/api/gemini/recap', aiRateLimit, requireAiSession, aiAccountRateLimit, aiTotalRateLimit, async (req, res) => {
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

  // Any /api address no route answered: a JSON 404, never the web page.
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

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
    // Cheskys 2.0 has its own page; its addresses must not fall back to the current app.
    app.use((req, _res, next) => {
      if (/^\/next(\/[a-z-]*)*(\?.*)?$/i.test(req.url)) req.url = '/next/index.html';
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(hideServerFiles);
    app.use(express.static(distPath, { setHeaders: staticCacheHeaders }));
    app.use(missingAssets);
    // Not in a build made with VITE_NEXT=0.
    const nextPage = path.join(distPath, 'next', 'index.html');
    app.get(['/next', '/next/*'], (_req, res, next) => {
      if (!fsSync.existsSync(nextPage)) return next();
      res.set('Cache-Control', 'no-cache');
      res.sendFile(nextPage);
    });
    app.get('*', pageHandler(path.join(distPath, 'index.html')));
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Cheskys PRO] Server running securely on http://0.0.0.0:${PORT}`);
  });
}

startServer();
