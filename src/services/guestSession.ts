/**
 * Guest identity, proven by the server.
 *
 * A player who is not signed in plays under a guest id. The server picks that id and signs it
 * (POST /api/guest/token); the browser keeps the token and sends it with every guest action
 * (the game socket, /api/games, lobby writes and chat), so nobody can act as another guest just
 * by knowing their id. The id is kept across visits, so a guest can come back to a game.
 */
const TOKEN_KEY = 'cheskys.guest.token';
const UID_KEY = 'cheskys.guest.uid';
export const GUEST_TOKEN_HEADER = 'X-Guest-Token';
/** Sent on window when the guest id is known or changes. detail: the guest id. */
export const GUEST_ID_EVENT = 'cheskys:guest-id';

export interface GuestSession { uid: string; token: string }

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

/** The guest id the server signed for this browser, if it has one yet. */
export function storedGuestUid(): string | null {
  const uid = read(UID_KEY);
  return uid && /^guest_[A-Za-z0-9_-]{1,80}$/.test(uid) && read(TOKEN_KEY) ? uid : null;
}

/** Headers that prove the guest identity (empty without a token). */
export function guestHeaders(): Record<string, string> {
  const token = currentGuestSession()?.token;
  return token ? { [GUEST_TOKEN_HEADER]: token } : {};
}

let inflight: Promise<GuestSession | null> | null = null;

/**
 * The guest session, asking the server for one when this browser has none (or `renew` is set,
 * after the server refused the stored token). Resolves to null when the server cannot be reached.
 */
export function ensureGuestSession(renew = false): Promise<GuestSession | null> {
  const held = currentGuestSession();
  if (!renew && held) return Promise.resolve(held);
  const token = held?.token ?? null;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const res = await fetch('/api/guest/token', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(renew ? {} : { token }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (typeof data?.uid !== 'string' || typeof data?.token !== 'string') return null;
      try {
        localStorage.setItem(UID_KEY, data.uid);
        localStorage.setItem(TOKEN_KEY, data.token);
      } catch { /* private mode: kept for this page only */ }
      memory = { uid: data.uid, token: data.token };
      try { window.dispatchEvent(new CustomEvent(GUEST_ID_EVENT, { detail: data.uid })); } catch { /* no window */ }
      return memory;
    } catch {
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

// When storage is unavailable (private mode), the session lives for this page.
let memory: GuestSession | null = null;
/** The guest session known to this page, from storage or memory. */
export function currentGuestSession(): GuestSession | null {
  const uid = storedGuestUid();
  const token = read(TOKEN_KEY);
  return uid && token ? { uid, token } : memory;
}
