/**
 * Who is calling the game REST API.
 *
 * The browser proves who it is with the signed session cookie that /api/auth/session-login sets
 * after a verified Firebase sign-in. Anything the request body says about the caller's identity
 * is only trusted with that cookie. Without it, a caller may only play as the guest its
 * server-signed guest token proves (see guestToken.ts); a guest id claimed in the body is
 * never trusted on its own, since guest ids are visible in game records.
 */

export interface Caller {
  uid: string;
  name: string;
  /** True only when the uid came from a valid signed session. */
  verified: boolean;
}

export type CallerResult = { ok: true; caller: Caller } | { ok: false; status: 401; error: string };

const GUEST_ID = /^guest_[A-Za-z0-9_-]{1,80}$/;
const MAX_NAME = 60;

/** The session the signed cookie holds, or null when it is missing, malformed or expired. */
export function sessionFromCookie(raw: unknown, now = Date.now()): { uid: string; displayName?: string } | null {
  if (!raw) return null;
  try {
    const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!s || typeof s !== 'object' || typeof s.uid !== 'string' || s.uid.length === 0 || s.uid.length > 128) return null;
    if (typeof s.expiresAt === 'number' && now > s.expiresAt) return null;
    return { uid: s.uid, displayName: typeof s.displayName === 'string' ? s.displayName : undefined };
  } catch {
    return null;
  }
}

export const GUEST_TOKEN_REQUIRED = 'Reload the page to play as a guest.';

/**
 * Decides the caller for a request that may create or join a game.
 * `verifiedGuest` is the guest id the request's guest token proves (null without a valid one).
 */
export function resolveCaller(
  rawCookie: unknown,
  claimed: { uid?: unknown; name?: unknown } | undefined,
  now = Date.now(),
  verifiedGuest: string | null = null,
): CallerResult {
  const claimedName = typeof claimed?.name === 'string' && claimed.name.trim() ? claimed.name.trim().slice(0, MAX_NAME) : 'Player';
  const session = sessionFromCookie(rawCookie, now);
  if (session) {
    return { ok: true, caller: { uid: session.uid, name: session.displayName?.slice(0, MAX_NAME) || claimedName, verified: true } };
  }
  const claimedUid = typeof claimed?.uid === 'string' ? claimed.uid : '';
  // An account uid with no session: the sign-in lapsed.
  if (claimedUid && !GUEST_ID.test(claimedUid)) return { ok: false, status: 401, error: 'Sign in again to play online.' };
  if (verifiedGuest && GUEST_ID.test(verifiedGuest)) {
    return { ok: true, caller: { uid: verifiedGuest, name: claimedName, verified: false } };
  }
  return { ok: false, status: 401, error: GUEST_TOKEN_REQUIRED };
}

/** Whether a verified caller is one of the two players of a game (used to allow cancelling). */
export function playsIn(match: { whiteUid?: string; blackUid?: string }, caller: { uid: string; verified: boolean }): boolean {
  return caller.verified && (match.whiteUid === caller.uid || match.blackUid === caller.uid);
}
