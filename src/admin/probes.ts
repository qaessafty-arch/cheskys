import { ONLINE_WINDOW_MS } from '../services/friendService';
import { collection, doc, getCountFromServer, getDocFromServer, query, where, type Query } from 'firebase/firestore';
import * as live from '../services/liveDb';
import { db, auth } from '../utils/firebase';

/**
 * Health measurements taken from the developer's browser. They are real round
 * trips to the real services, so they show what a player would see from this
 * network, not server-side CPU or memory (those need Cloud Monitoring).
 */

export type ProbeStatus = 'healthy' | 'degraded' | 'down' | 'not_deployed';

export interface ProbeResult { id: string; label: string; status: ProbeStatus; latencyMs: number | null; detail: string; at: number }

const WARN_MS = 800;

async function timed<T>(fn: () => Promise<T>): Promise<{ ms: number; value?: T; error?: unknown }> {
  const t0 = performance.now();
  try { const value = await fn(); return { ms: Math.round(performance.now() - t0), value }; }
  catch (error) { return { ms: Math.round(performance.now() - t0), error }; }
}

const statusFor = (ms: number, ok: boolean): ProbeStatus => (!ok ? 'down' : ms > WARN_MS ? 'degraded' : 'healthy');

export async function probeFirestore(): Promise<ProbeResult> {
  const r = await timed(() => getDocFromServer(doc(db, 'system_configs', 'platform')));
  const code = (r.error as any)?.code;
  // permission-denied still proves the database answered.
  const ok = !r.error || code === 'permission-denied';
  return { id: 'firestore', label: 'Database (Firestore)', status: statusFor(r.ms, ok), latencyMs: r.ms, detail: ok ? 'Read from server' : `Error: ${code || 'unreachable'}`, at: Date.now() };
}

export async function probeAuth(): Promise<ProbeResult> {
  const user = auth.currentUser;
  if (!user) return { id: 'auth', label: 'Sign-in (Firebase Auth)', status: 'degraded', latencyMs: null, detail: 'Not signed in', at: Date.now() };
  const r = await timed(() => user.getIdToken(true));
  const ok = !r.error;
  return { id: 'auth', label: 'Sign-in (Firebase Auth)', status: statusFor(r.ms, ok), latencyMs: r.ms, detail: ok ? 'Token refreshed' : `Error: ${(r.error as any)?.code || 'failed'}`, at: Date.now() };
}

export async function probeStatic(): Promise<ProbeResult> {
  const r = await timed(() => fetch(new URL('boot.js', document.querySelector<HTMLScriptElement>('script[src*="boot.js"]')?.src || window.location.href).toString(), { cache: 'no-store' }));
  const ok = !r.error && (r.value as Response).ok;
  return { id: 'static', label: 'Website hosting', status: statusFor(r.ms, ok), latencyMs: r.ms, detail: ok ? 'Static files served' : 'Could not load site files', at: Date.now() };
}

/**
 * The Express API (server.ts) runs only in the Docker deployment. On static
 * hosting /api/health returns the app's 404 page or nothing, reported as such.
 */
export async function probeApi(): Promise<ProbeResult> {
  const r = await timed(() => fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(6000) }));
  const res = r.value as Response | undefined;
  const json = res && (res.headers.get('content-type') || '').includes('application/json');
  if (r.error || !res || !json) {
    return { id: 'api', label: 'Game API server (/api)', status: 'not_deployed', latencyMs: r.error ? null : r.ms, detail: 'No API server answers on this host (static hosting).', at: Date.now() };
  }
  return { id: 'api', label: 'Game API server (/api)', status: statusFor(r.ms, res.ok), latencyMs: r.ms, detail: `HTTP ${res.status}`, at: Date.now() };
}

export async function runProbes(): Promise<ProbeResult[]> {
  return Promise.all([probeFirestore(), probeAuth(), probeStatic(), probeApi()]);
}

export interface PlatformCounts {
  users: number | null;
  onlineNow: number | null;
  activeMatches: number | null;
  waitingInQueue: number | null;
  tournaments: number | null;
  openReports: number | null;
  activeRestrictions: number | null;
  at: number;
}

const count = async (q: Query) => {
  try { return (await getCountFromServer(q)).data().count; } catch { return null; }
};
const liveCount = async (q: unknown) => {
  try { return (await live.getCountFromServer(q)).data().count; } catch { return null; }
};

/**
 * Real counts from Firestore aggregation queries (each costs one read per 1,000
 * matching documents). "Online now" counts profiles whose presence heartbeat
 * is inside the friends' online window; the app sends one every three minutes.
 */
export async function loadCounts(): Promise<PlatformCounts> {
  const twoMinAgo = new Date(Date.now() - ONLINE_WINDOW_MS).toISOString();
  const [users, onlineNow, activeMatches, waitingInQueue, tournaments, openReports, activeRestrictions] = await Promise.all([
    count(collection(db, 'users')),
    count(query(collection(db, 'users'), where('presence.lastSeen', '>=', twoMinAgo))),
    // Games and the queue are read wherever they are kept (Firestore, or Postgres after the switch).
    liveCount(live.query(live.collection(db, 'online_matches'), live.where('status', 'in', ['active', 'in_progress']))),
    liveCount(live.query(live.collection(db, 'matchmaking_queue'), live.where('status', '==', 'waiting'))),
    count(collection(db, 'tournaments')),
    count(query(collection(db, 'feedbacks'), where('status', 'in', ['pending', 'new', 'open']))),
    count(query(collection(db, 'users'), where('restriction.type', 'in', ['suspension', 'ban', 'limit']))),
  ]);
  return { users, onlineNow, activeMatches, waitingInQueue, tournaments, openReports, activeRestrictions, at: Date.now() };
}

/** Build information baked in at build time (vite.config.ts define). */
export const BUILD_INFO = {
  commit: (import.meta.env.VITE_BUILD_COMMIT as string | undefined) || 'local build',
  builtAt: (import.meta.env.VITE_BUILD_TIME as string | undefined) || null,
  mode: import.meta.env.MODE,
};
