import type express from 'express';

/**
 * Fixed-window per-client rate limiting for the HTTP API.
 *
 * The client is `req.ip` and nothing else. Express derives it from X-Forwarded-For by
 * walking the list from the right and skipping only the proxies the app's `trust proxy`
 * setting names, so values a client writes at the left of the list, or in any other
 * header (x-vercel-forwarded-for, x-real-ip, true-client-ip, cf-connecting-ip ...),
 * cannot choose the key. Expired windows are swept so the stores do not grow without bound.
 */
export type RateLimitCategory = 'auth' | 'chat' | 'friend' | 'move' | 'telemetry' | 'ai' | 'aiAccount' | 'academy' | 'feedback' | 'shop' | 'csp' | 'admin' | 'tournaments' | 'profile' | 'report' | 'avatar' | 'guest' | 'roomLookup' | 'aiTotal' | 'leaderboard';

interface RateLimitBucket {
  count: number;
  resetTime: number;
}

export const rateLimitStores: Record<RateLimitCategory, Map<string, RateLimitBucket>> = {
  auth: new Map(),
  chat: new Map(),
  friend: new Map(),
  move: new Map(),
  telemetry: new Map(),
  ai: new Map(),
  aiAccount: new Map(),
  academy: new Map(),
  feedback: new Map(),
  shop: new Map(),
  csp: new Map(),
  admin: new Map(),
  tournaments: new Map(),
  profile: new Map(),
  report: new Map(),
  avatar: new Map(),
  guest: new Map(),
  roomLookup: new Map(),
  aiTotal: new Map(),
  leaderboard: new Map(),
};

/** The caller's address as Express resolved it through the trusted proxies only. */
export function clientKey(req: express.Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function createRateLimiter(
  category: RateLimitCategory,
  maxRequests: number,
  windowMs: number,
  now: () => number = Date.now,
  keyOf: (req: express.Request) => string = clientKey,
) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = keyOf(req);
    const store = rateLimitStores[category];
    const t = now();

    const record = store.get(key);
    if (!record || t > record.resetTime) {
      store.set(key, { count: 1, resetTime: t + windowMs });
      return next();
    }

    if (record.count >= maxRequests) {
      const retryAfter = Math.ceil((record.resetTime - t) / 1000);
      res.setHeader('Retry-After', retryAfter.toString());
      return res.status(429).json({
        error: `Rate limit exceeded for ${category}. Please retry in ${retryAfter} seconds.`,
        retryAfter,
      });
    }

    record.count += 1;
    next();
  };
}

/** Removes windows that have ended. Returns how many entries were removed. */
export function sweepRateLimits(t: number = Date.now()): number {
  let removed = 0;
  for (const store of Object.values(rateLimitStores)) {
    for (const [key, record] of store) {
      if (t > record.resetTime) { store.delete(key); removed++; }
    }
  }
  return removed;
}

export const DEFAULT_TRUST_PROXY = 'loopback, linklocal, uniquelocal';

/**
 * Express `trust proxy` value from TRUST_PROXY. The default trusts loopback and private
 * peers only: Render's own proxies reach the app from private addresses and append the
 * visitor's address to X-Forwarded-For, so the right-most public address is the visitor.
 * `true` (trust every hop, which makes the left-most, client-written value the address)
 * is refused. A hop count or an address list is accepted for a proxy chain an operator
 * has checked.
 */
export function trustProxySetting(value: string | undefined, warn: (msg: string) => void = console.warn): boolean | number | string {
  const v = value?.trim() ?? '';
  if (v === '') return DEFAULT_TRUST_PROXY;
  if (v === 'false') return false;
  if (v === 'true') {
    warn('[security] TRUST_PROXY=true would trust every proxy, so any client could choose its own address. Using the default (loopback and private peers) instead.');
    return DEFAULT_TRUST_PROXY;
  }
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}

/**
 * The shape of a request's address chain, with no address in it: how many X-Forwarded-For
 * entries arrived, whether the connecting peer and the resolved address are private, and
 * whether the resolved address is the peer itself. Turned on with LOG_CLIENT_IP_SHAPE=1 to
 * check, after a deploy, that Render's proxies are the trusted hops (peer private, resolved
 * public). A resolved address that is private, or the same for every visitor, means
 * TRUST_PROXY needs adjusting.
 */
export function addressChainShape(req: express.Request, isPrivate: (addr: string) => boolean): Record<string, unknown> {
  const xff = req.headers['x-forwarded-for'];
  const entries = (Array.isArray(xff) ? xff.join(',') : xff ?? '').split(',').map(s => s.trim()).filter(Boolean).length;
  const peer = req.socket?.remoteAddress ?? '';
  const resolved = req.ip ?? '';
  return { xffEntries: entries, peerPrivate: isPrivate(peer), resolvedPrivate: isPrivate(resolved), resolvedIsPeer: resolved === peer };
}
