/**
 * Session facts for the Postgres API, read from the signed session cookie.
 *
 * The cookie carries the Firebase sign-in time (`authTimeMs`, from the token's auth_time claim).
 * loadCaller compares it with the player's revoke time, so a session started before a revoke
 * is refused. A cookie without that time (issued before this change) is treated as signed out,
 * so the player signs in again once.
 */
export interface ApiSession {
  uid: string;
  authTimeMs: number;
}

export function apiSessionFromCookie(raw: unknown, now = Date.now()): ApiSession | null {
  if (!raw) return null;
  try {
    const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!s || typeof s !== 'object') return null;
    if (typeof s.uid !== 'string' || s.uid.length === 0 || s.uid.length > 128) return null;
    if (typeof s.authTimeMs !== 'number' || !Number.isFinite(s.authTimeMs)) return null;
    if (typeof s.expiresAt === 'number' && now > s.expiresAt) return null;
    return { uid: s.uid, authTimeMs: s.authTimeMs };
  } catch {
    return null;
  }
}

/**
 * The auth_time claim of a Firebase ID token, in milliseconds, or null.
 * Only call this after the token has been verified with Firebase (accounts:lookup);
 * this reads the claim without checking the signature again.
 */
export function authTimeFromIdToken(idToken: string): number | null {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return typeof payload.auth_time === 'number' ? payload.auth_time * 1000 : null;
  } catch {
    return null;
  }
}
