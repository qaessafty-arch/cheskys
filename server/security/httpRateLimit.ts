import type express from 'express';
import { clientIpHeader, forwardedClientIp } from './gameServerAccess';

/**
 * Fixed-window per-client rate limiting for the HTTP API.
 *
 * The client is `req.ip`, which Express derives from X-Forwarded-For only for
 * proxies allowed by the app's `trust proxy` setting. Keying on the raw header
 * let any client pick a new "address" per request and skip every limit.
 * Expired windows are swept so the stores do not grow without bound.
 */
export type RateLimitCategory = 'auth' | 'chat' | 'friend' | 'move' | 'telemetry' | 'ai' | 'aiAccount' | 'academy' | 'feedback' | 'shop';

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
};

const forwardedHeader = clientIpHeader();

/**
 * The player's address. Behind Vercel's rewrite the connection comes from Vercel,
 * so the address Vercel forwards is used (see gameServerAccess.clientIpHeader).
 */
export function clientKey(req: express.Request, headerName: string | null = forwardedHeader): string {
  return forwardedClientIp(req.headers, headerName) || req.ip || req.socket?.remoteAddress || 'unknown';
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

/** Express `trust proxy` value from TRUST_PROXY, defaulting to private/loopback peers only. */
export function trustProxySetting(value: string | undefined): boolean | number | string {
  if (value === undefined || value.trim() === '') return 'loopback, linklocal, uniquelocal';
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^\d+$/.test(value)) return Number(value);
  return value;
}
