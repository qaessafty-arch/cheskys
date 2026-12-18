/**
 * The app's way into the Postgres API (/api/v2 on the Render server, reached through the
 * same-origin /api rewrite). Each area of the app moves over behind its own switch, which is
 * off unless turned on for a build (VITE_PG_SOCIAL=1) or for one browser
 * (localStorage "cheskys.pg.social" = "1"), so testers can try it without affecting anyone else.
 */
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../utils/firebase';
import { establishSecureSession } from '../utils/security';
import { socketService } from '../utils/socket';
import { ensureGuestSession, guestHeaders } from './guestSession';

const SOCIAL_KEY = 'cheskys.pg.social';

/** True when friends (and later notifications and DMs) should use Postgres for this browser. */
export function pgSocialEnabled(): boolean {
  try {
    if ((import.meta as any).env?.VITE_PG_SOCIAL === '1') return true;
    return typeof localStorage !== 'undefined' && localStorage.getItem(SOCIAL_KEY) === '1';
  } catch {
    return false;
  }
}

const GAMES_KEY = 'cheskys.pg.games';

/** True when ratings, game history and leaderboards should use Postgres for this browser. */
export function pgGamesEnabled(): boolean {
  try {
    if ((import.meta as any).env?.VITE_PG_GAMES === '1') return true;
    return typeof localStorage !== 'undefined' && localStorage.getItem(GAMES_KEY) === '1';
  } catch {
    return false;
  }
}

const MATCHES_KEY = 'cheskys.pg.matches';

/**
 * True when the game server saves online games in Postgres (MATCH_STORE=postgres at build time).
 * Then games, the matchmaking queue and rooms all live there. There is no per-browser override:
 * a browser reading games anywhere else than where the server writes them could not play.
 */
export function pgMatchRecordsEnabled(): boolean {
  // Written out in full so the build can replace it (vite.config.ts); absent outside a Vite build.
  try {
    return import.meta.env.VITE_MATCH_STORE === 'postgres';
  } catch {
    return false;
  }
}

/** True when the matchmaking queue and rooms (and, with pgMatchRecordsEnabled, games) use Postgres for this browser. */
export function pgMatchesEnabled(): boolean {
  if (pgMatchRecordsEnabled()) return true;
  try {
    if ((import.meta as any).env?.VITE_PG_MATCHES === '1') return true;
    return typeof localStorage !== 'undefined' && localStorage.getItem(MATCHES_KEY) === '1';
  } catch {
    return false;
  }
}

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

let refreshing: Promise<boolean> | null = null;
/** Re-creates the session cookie from a fresh Firebase ID token (one at a time). */
export function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    const user = auth.currentUser;
    refreshing = (user ? user.getIdToken(true).then(establishSecureSession) : Promise.resolve(false))
      .catch(() => false)
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

/** Calls /api/v2 and returns the parsed JSON. Retries once with a fresh session after a 401. */
export async function apiV2<T = any>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
  let res: Response;
  // Signed out: lobby writes and chat need the guest token (services/guestSession.ts).
  if (!auth.currentUser) await ensureGuestSession();
  try {
    res = await fetch(`/api/v2${path}`, {
      method,
      credentials: 'same-origin',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...guestHeaders() },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'You seem to be offline. Try again when connected.');
  }
  if (res.status === 401 && !retried && (await refreshSession())) return apiV2<T>(method, path, body, true);
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // An HTML page here means the API is not deployed behind this address yet.
    throw new ApiError(503, 'The server is not ready. Try again in a moment.');
  }
  if (!res.ok) {
    const msg = res.status === 401 ? 'Sign in with Google to continue.'
      : res.status === 403 ? 'Not allowed.'
      : typeof data?.error === 'string' ? data.error : 'Something went wrong.';
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

const ensured = new Map<string, Promise<void>>();
/**
 * Makes sure the signed-in player has a Postgres row before other calls (once per uid per page load).
 * `again` repeats the call when the server says the row is gone, for a page that stayed open.
 */
export function ensureMe(again = false): Promise<void> {
  const user = auth.currentUser;
  if (!user) return Promise.resolve();
  if (again) ensured.delete(user.uid);
  let p = ensured.get(user.uid);
  if (!p) {
    p = apiV2('PUT', '/me', { displayName: user.displayName || '', photoURL: user.photoURL || '' }).then(() => undefined);
    p.catch(() => ensured.delete(user.uid));
    ensured.set(user.uid, p);
  }
  return p;
}

// Rooms are shared: several watchers may listen to one room, and the socket leaves it only
// when the last one stops. The socket re-joins every open room after a reconnect.
const roomUsers = new Map<string, number>();
let wiredSocket: ReturnType<typeof socketService.connect> | null = null;

// A socket opened before sign-in finished has no token, so the server refuses every room
// subscription and live updates never arrive until a refresh. When a player signs in, reconnect
// the open socket so the next connection carries the token.
let signInWatched = false;
function watchSignIn() {
  if (signInWatched) return;
  signInWatched = true;
  onAuthStateChanged(auth, (user) => {
    if (user && wiredSocket) { wiredSocket.disconnect(); wiredSocket.connect(); }
  });
}

function socketFor() {
  const socket = socketService.connect(auth.currentUser?.uid);
  if (wiredSocket !== socket) {
    wiredSocket = socket;
    socket.on('connect', () => { for (const room of roomUsers.keys()) socket.emit('db:subscribe', room, () => {}); });
  }
  watchSignIn();
  return socket;
}

function joinRoom(room: string) {
  const n = roomUsers.get(room) || 0;
  roomUsers.set(room, n + 1);
  if (n === 0) socketFor().emit('db:subscribe', room, () => {});
}

function leaveRoom(room: string) {
  const n = roomUsers.get(room) || 0;
  if (n <= 1) {
    roomUsers.delete(room);
    socketFor().emit('db:unsubscribe', room);
  } else {
    roomUsers.set(room, n - 1);
  }
}

/** Calls `refetch` now, whenever the server says something changed in `room` (debounced),
 *  and every minute in case a live event was missed. Returns a function that stops watching. */
export function watchRoom(room: string, events: string[], refetch: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const soon = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; refetch(); }, 250);
  };
  const socket = socketFor();
  joinRoom(room);
  socket.on('connect', soon); // anything missed while disconnected
  for (const e of events) socket.on(e, soon);
  const poll = setInterval(refetch, 60_000);
  refetch();
  return () => {
    if (timer) clearTimeout(timer);
    clearInterval(poll);
    socket.off('connect', soon);
    for (const e of events) socket.off(e, soon);
    leaveRoom(room);
  };
}

/** Calls `cb` each time the socket (re)connects, so a watcher can catch up on missed events. */
export function onSocketConnect(cb: () => void): () => void {
  const socket = socketFor();
  socket.on('connect', cb);
  return () => { socket.off('connect', cb); };
}

/** Calls `handler` with each payload of one event in `room` (for example typing). */
export function listenRoomEvent<T = unknown>(room: string, event: string, handler: (payload: T) => void): () => void {
  const socket = socketFor();
  const listener = (payload: T) => handler(payload);
  socket.on(event, listener);
  joinRoom(room);
  return () => {
    socket.off(event, listener);
    leaveRoom(room);
  };
}
