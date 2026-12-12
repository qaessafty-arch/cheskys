/**
 * Recent sign-in for owner and admin economy actions (Stage D1, H3).
 *
 * Changing a product's price or granting KÛRO needs more than a session cookie, which lives
 * for days: the browser must send a Firebase ID token in `X-Fresh-Id-Token` from a sign-in made
 * in the last five minutes. The server checks the token itself with the Admin SDK (signature,
 * audience, issuer, expiry, revocation and disabled account), checks it belongs to the session's
 * player, and measures the sign-in age with its own clock from the token's signed `auth_time`.
 * Nothing the request says about time is used.
 */
import type express from 'express';

export const FRESH_TOKEN_HEADER = 'x-fresh-id-token';
export const FRESH_AUTH_MAX_AGE_MS = 5 * 60_000;
/** A sign-in time this far ahead of the server clock is clock skew; further than that is refused. */
const MAX_FUTURE_SKEW_MS = 60_000;

export interface DecodedIdToken { uid: string; auth_time?: unknown }

export type FreshAuthResult =
  | { ok: true; authTimeMs: number }
  | { ok: false; status: 401 | 403; error: string; reason: string };

export async function checkFreshAuth(opts: {
  token: unknown;
  sessionUid: string | null;
  /** Verifies signature and claims, and checks revocation (Admin SDK verifyIdToken(token, true)). */
  verify: (token: string) => Promise<DecodedIdToken>;
  now?: () => number;
  maxAgeMs?: number;
}): Promise<FreshAuthResult> {
  const now = opts.now ?? Date.now;
  const maxAge = opts.maxAgeMs ?? FRESH_AUTH_MAX_AGE_MS;
  const again = 'Confirm your sign-in again to do this.';
  if (!opts.sessionUid) return { ok: false, status: 401, error: 'Sign in first.', reason: 'no-session' };
  if (typeof opts.token !== 'string' || opts.token.length < 20 || opts.token.length > 8192) {
    return { ok: false, status: 401, error: again, reason: 'missing-token' };
  }
  let decoded: DecodedIdToken;
  try {
    decoded = await opts.verify(opts.token);
  } catch {
    return { ok: false, status: 401, error: again, reason: 'invalid-token' };
  }
  if (!decoded || decoded.uid !== opts.sessionUid) return { ok: false, status: 403, error: 'That sign-in belongs to another account.', reason: 'uid-mismatch' };
  const authTimeSec = typeof decoded.auth_time === 'number' ? decoded.auth_time : NaN;
  if (!Number.isFinite(authTimeSec)) return { ok: false, status: 401, error: again, reason: 'no-auth-time' };
  const authTimeMs = authTimeSec * 1000;
  const age = now() - authTimeMs;
  if (age < -MAX_FUTURE_SKEW_MS) return { ok: false, status: 401, error: again, reason: 'auth-time-in-future' };
  if (age > maxAge) return { ok: false, status: 401, error: again, reason: 'stale-sign-in' };
  return { ok: true, authTimeMs };
}

/** Express guard. Runs after the staff check, which sets the session player. */
export function requireFreshAuth(
  verify: (token: string) => Promise<DecodedIdToken>,
  sessionUidOf: (req: express.Request) => string | null,
  now: () => number = Date.now,
): express.RequestHandler {
  return async (req, res, next) => {
    const r = await checkFreshAuth({ token: req.headers[FRESH_TOKEN_HEADER], sessionUid: sessionUidOf(req), verify, now });
    if (r.ok === true) return next();
    const fail = r as Extract<FreshAuthResult, { ok: false }>;
    res.status(fail.status).json({ error: fail.error, reauthRequired: true, reason: fail.reason });
  };
}
