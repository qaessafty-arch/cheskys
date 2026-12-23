/**
 * The shared settings documents (maintenance, platform switches, locks, stickers, About Us)
 * come from the game server, which watches them once for everybody (server/system/configRelay.ts).
 * The app re-reads them each minute, when the tab comes back, and at once when the server says
 * one changed. If the server cannot answer, the app falls back to its own Firestore listener,
 * as before, so nobody is left without settings.
 */
import { socketService } from '../utils/socket';

export type RelayedConfig = 'maintenance' | 'platform' | 'locks' | 'stickers' | 'aboutUs';

const POLL_MS = 30_000;

// Open subscriptions by document, so a change made on this page shows at once.
const active = new Map<RelayedConfig, Set<() => void>>();

/** Re-reads a settings document now (after staff on this page changed it). */
export function refreshConfig(name: RelayedConfig): void {
  // The server hears of the change a moment after the write lands, so read a few times.
  for (const ms of [200, 700, 1500, 4000]) setTimeout(() => active.get(name)?.forEach(read => read()), ms);
}

// What this page saved last. The server hears of a save a moment later, so until then its
// older copy must not come back: the next save would start from it and be refused, or undo this one.
const saved = new Map<RelayedConfig, { data: Record<string, unknown>; at: number }>();
const shows = new Map<RelayedConfig, Set<(data: Record<string, unknown>) => void>>();

/** Shows settings this page just saved at once, then re-reads them from the server. */
export function showSaved(name: RelayedConfig, data: Record<string, unknown>): void {
  saved.set(name, { data, at: Date.now() });
  shows.get(name)?.forEach(show => show(data));
  refreshConfig(name);
}

/** True when `data` from the server is older than what this page just saved. */
export function isStale(name: RelayedConfig, data: Record<string, unknown> | null, now = Date.now()): boolean {
  const mine = saved.get(name);
  if (!mine) return false;
  const age = now - mine.at;
  if (typeof mine.data.version === 'number') return age < 10_000 && Number(data?.version ?? 0) < mine.data.version;
  return age < 3_500; // no version to compare: wait for the server to catch up
}

/** Turns { __ts: ms } back into something that reads like a Firestore timestamp. */
export function reviveTimestamps(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(reviveTimestamps);
  const v = value as Record<string, unknown>;
  const keys = Object.keys(v);
  if (keys.length === 1 && keys[0] === '__ts' && typeof v.__ts === 'number') {
    const ms = v.__ts;
    return { toMillis: () => ms, toDate: () => new Date(ms), seconds: Math.floor(ms / 1000), nanoseconds: (ms % 1000) * 1e6 };
  }
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = reviveTimestamps(v[k]);
  return out;
}

/** Reads one settings document from the server: its data (null when missing), or undefined if the server cannot answer. */
export async function fetchConfig(name: RelayedConfig): Promise<Record<string, unknown> | null | undefined> {
  try {
    const res = await fetch(`/api/system-config/${name}`, { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) return undefined;
    const body = await res.json().catch(() => null);
    if (!body || typeof body !== 'object' || typeof body.exists !== 'boolean') return undefined;
    return body.exists ? (reviveTimestamps(body.data) as Record<string, unknown>) : null;
  } catch {
    return undefined;
  }
}

/**
 * Calls `onData` with the document now and whenever it changes. `firestore` starts the old
 * direct listener; it is used only if the server cannot answer. Returns a function that stops.
 */
export function subscribeConfig(
  name: RelayedConfig,
  onData: (data: Record<string, unknown> | null) => void,
  firestore: () => () => void,
): () => void {
  let stopped = false;
  let fallback: (() => void) | null = null;
  let last = '';
  const read = async () => {
    if (stopped || fallback) return;
    attach();
    const data = await fetchConfig(name);
    if (stopped || fallback) return;
    if (data === undefined) {
      fallback = firestore();
      return;
    }
    if (isStale(name, data)) return;
    const key = JSON.stringify(data);
    if (key === last) return;
    last = key;
    onData(data);
  };
  const show = (data: Record<string, unknown>) => { if (!stopped && !fallback) { last = JSON.stringify(data); onData(data); } };
  const onNudge = (msg: { name?: string } | undefined) => { if (msg?.name === name) read(); };
  const onVisible = () => { if (!document.hidden) read(); };
  // The app opens its socket when it needs one; hear change notices once it exists.
  let socket: ReturnType<typeof socketService.getSocket> = null;
  const attach = (s = socketService.getSocket()) => {
    if (s && s !== socket) { socket?.off('system:config', onNudge); socket = s; s.on('system:config', onNudge); }
  };
  const stopWatchingSocket = socketService.onSocket(s => attach(s));
  document.addEventListener('visibilitychange', onVisible);
  const timer = setInterval(read, POLL_MS);
  if (!active.has(name)) active.set(name, new Set());
  active.get(name)!.add(read);
  if (!shows.has(name)) shows.set(name, new Set());
  shows.get(name)!.add(show);
  read();
  return () => {
    stopped = true;
    active.get(name)?.delete(read);
    shows.get(name)?.delete(show);
    stopWatchingSocket();
    clearInterval(timer);
    socket?.off('system:config', onNudge);
    document.removeEventListener('visibilitychange', onVisible);
    fallback?.();
  };
}
