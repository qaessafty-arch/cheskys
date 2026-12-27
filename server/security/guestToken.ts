/**
 * Guest identity tokens.
 *
 * A player who is not signed in plays under a guest id ("guest_…"). Guest ids appear in game
 * records, so knowing one must not be enough to act as that guest. The server picks the id and
 * hands the browser a token signed with the server secret; every guest action (creating or
 * joining a game, lobby writes, chat, the game socket) proves the id with that token.
 *
 * Format: g1.<guest id>.<base64url HMAC-SHA256 of "guest:<guest id>">
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const GUEST_TOKEN_HEADER = 'x-guest-token';
const PREFIX = 'g1';
const GUEST_ID = /^guest_[A-Za-z0-9_-]{1,80}$/;
export const isGuestId = (id: string) => GUEST_ID.test(id);
const MAX_TOKEN = 200;

function sign(secret: string, guestId: string): string {
  return createHmac('sha256', secret).update(`guest:${guestId}`).digest('base64url');
}

/** A new random guest id. */
export function newGuestId(): string {
  return 'guest_' + randomBytes(16).toString('base64url');
}

/** The token for a guest id. */
export function guestTokenFor(secret: string, guestId: string): string {
  if (!secret) throw new Error('guest tokens need a secret');
  if (!GUEST_ID.test(guestId)) throw new Error('not a guest id');
  return `${PREFIX}.${guestId}.${sign(secret, guestId)}`;
}

/** The guest id a token proves, or null when it is missing, malformed or not signed by this server. */
export function verifyGuestToken(secret: string, token: unknown): string | null {
  if (!secret || typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== PREFIX) return null;
  const [, guestId, sig] = parts;
  if (!GUEST_ID.test(guestId)) return null;
  const want = Buffer.from(sign(secret, guestId));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return guestId;
}
