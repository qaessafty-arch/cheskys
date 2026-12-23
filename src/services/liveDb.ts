/**
 * A Firestore-shaped front for the live parts of online play: online_matches (with chat and
 * typing), matchmaking_queue and rooms (with invites, chat and messages).
 *
 * When the matches switch is on (VITE_PG_MATCHES=1, or localStorage "cheskys.pg.matches" = "1")
 * these paths are read and written through /api/v2/live on the Render server, which checks the
 * same rules as firestore.rules, and changes arrive over the socket. online_matches follows the
 * game server: it moves to Postgres only when the server saves games there (MATCH_STORE=postgres,
 * built in). Every other path, and every path while the switch is off, goes to Firestore
 * unchanged, so the callers only swap imports.
 */
import * as fs from 'firebase/firestore';
import {
  safeSetDoc as fsSafeSetDoc,
  safeUpdateDoc as fsSafeUpdateDoc,
  safeAddDoc as fsSafeAddDoc,
  safeDeleteDoc as fsSafeDeleteDoc,
} from '../utils/firebase';
import { apiV2, ApiError, listenRoomEvent, onSocketConnect, pgMatchesEnabled, pgMatchRecordsEnabled } from './pgApi';
import { guestHeaders } from './guestSession';

export { Timestamp } from 'firebase/firestore';

const ROOTS = new Set(['matchmaking_queue', 'rooms']);

const joinPath = (parts: string[]): string =>
  parts.flatMap((p) => String(p).split('/')).filter(Boolean).join('/');

// online_matches (with its chat and typing) goes wherever the game server saves the match record.
export const isLivePath = (path: string): boolean => {
  const root = path.split('/')[0];
  if (root === 'online_matches') return pgMatchRecordsEnabled();
  return pgMatchesEnabled() && ROOTS.has(root);
};

function autoId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  let id = '';
  for (const b of bytes) id += chars[b % chars.length];
  return id;
}

// ---------- references ----------

export class LiveCollectionRef {
  readonly type = 'collection';
  readonly id: string;
  constructor(readonly path: string) {
    this.id = path.split('/').pop() as string;
  }
}

export class LiveDocRef {
  readonly type = 'document';
  readonly id: string;
  readonly parent: LiveCollectionRef;
  constructor(readonly path: string) {
    const segs = path.split('/');
    this.id = segs[segs.length - 1];
    this.parent = new LiveCollectionRef(segs.slice(0, -1).join('/'));
  }
}

type Where = ['where', string, string, unknown];
type Order = ['orderBy', string, 'asc' | 'desc'];
type Limit = ['limit', number];
interface Constraint { live: Where | Order | Limit; fs: fs.QueryConstraint }

export class LiveQuery {
  readonly type = 'query';
  constructor(readonly ref: LiveCollectionRef, readonly constraints: Constraint[]) {}
}

const isLive = (r: unknown): r is LiveDocRef | LiveCollectionRef | LiveQuery =>
  r instanceof LiveDocRef || r instanceof LiveCollectionRef || r instanceof LiveQuery;

export function doc(parent: any, ...segments: string[]): any {
  if (parent instanceof LiveCollectionRef) {
    return new LiveDocRef(joinPath([parent.path, ...(segments.length ? segments : [autoId()])]));
  }
  if (parent instanceof LiveDocRef) return new LiveDocRef(joinPath([parent.path, ...segments]));
  if (parent instanceof fs.CollectionReference || parent instanceof fs.DocumentReference) {
    return (fs.doc as any)(parent, ...segments);
  }
  const path = joinPath(segments);
  return isLivePath(path) ? new LiveDocRef(path) : fs.doc(parent, path);
}

export function collection(parent: any, ...segments: string[]): any {
  if (parent instanceof LiveDocRef) return new LiveCollectionRef(joinPath([parent.path, ...segments]));
  if (parent instanceof fs.DocumentReference || parent instanceof fs.CollectionReference) {
    return (fs.collection as any)(parent, ...segments);
  }
  const path = joinPath(segments);
  return isLivePath(path) ? new LiveCollectionRef(path) : fs.collection(parent, path);
}

export function where(field: string, op: fs.WhereFilterOp, value: unknown): Constraint {
  return { live: ['where', field, op, value], fs: fs.where(field, op, value) };
}
export function orderBy(field: string, dir: 'asc' | 'desc' = 'asc'): Constraint {
  return { live: ['orderBy', field, dir], fs: fs.orderBy(field, dir) };
}
export function limit(n: number): Constraint {
  return { live: ['limit', n], fs: fs.limit(n) };
}

export function query(ref: any, ...constraints: Constraint[]): any {
  if (ref instanceof LiveCollectionRef) return new LiveQuery(ref, constraints);
  if (ref instanceof LiveQuery) return new LiveQuery(ref.ref, [...ref.constraints, ...constraints]);
  return fs.query(ref, ...constraints.map((c) => c.fs));
}

// ---------- values ----------

const sentinels = new WeakMap<object, Record<string, unknown>>();

export function serverTimestamp(): any {
  const s = fs.serverTimestamp();
  sentinels.set(s, { __op: 'serverTimestamp' });
  return s;
}
export function deleteField(): any {
  const s = fs.deleteField();
  sentinels.set(s, { __op: 'delete' });
  return s;
}
export function increment(by: number): any {
  const s = fs.increment(by);
  sentinels.set(s, { __op: 'increment', by });
  return s;
}

/** Turns app values into the JSON the server stores (timestamps as {__ts}). */
export function encode(v: any): any {
  if (v === null || typeof v !== 'object') return v;
  const s = sentinels.get(v);
  if (s) return s;
  if (v instanceof fs.Timestamp) return { __ts: v.toMillis() };
  if (v instanceof Date) return { __ts: v.getTime() };
  if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : encode(x)));
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = encode(x);
  return out;
}

/** Turns stored JSON back into app values ({__ts} becomes a Firestore Timestamp). */
export function decode(v: any): any {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(decode);
  const keys = Object.keys(v);
  if (keys.length === 1 && keys[0] === '__ts' && typeof v.__ts === 'number') return fs.Timestamp.fromMillis(v.__ts);
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = decode(v[k]);
  return out;
}

function getField(data: any, field: string): any {
  let t = data;
  for (const k of field.split('.')) {
    if (!t || typeof t !== 'object') return undefined;
    t = t[k];
  }
  return t;
}

// ---------- snapshots ----------

const METADATA = Object.freeze({ hasPendingWrites: false, fromCache: false, isEqual: () => true });

export class LiveDocSnapshot {
  readonly id: string;
  readonly metadata = METADATA;
  constructor(readonly ref: LiveDocRef, private readonly raw: Record<string, unknown> | null, readonly version: number) {
    this.id = ref.id;
  }
  exists(): boolean { return this.raw !== null; }
  data(): any { return this.raw === null ? undefined : decode(this.raw); }
  get(field: string): any { return this.raw === null ? undefined : getField(this.data(), field); }
}

export interface LiveDocChange { type: 'added' | 'modified' | 'removed'; doc: LiveDocSnapshot; oldIndex: number; newIndex: number }

export class LiveQuerySnapshot {
  readonly metadata = METADATA;
  constructor(readonly docs: LiveDocSnapshot[], private readonly changes: LiveDocChange[]) {}
  get empty(): boolean { return this.docs.length === 0; }
  get size(): number { return this.docs.length; }
  forEach(fn: (d: LiveDocSnapshot) => void): void { this.docs.forEach(fn); }
  docChanges(): LiveDocChange[] { return this.changes; }
}

// ---------- errors ----------

/** Errors carry Firestore's codes so the callers' existing checks keep working. */
export class LiveError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'FirebaseError';
  }
}

function asLiveError(e: unknown): LiveError {
  if (e instanceof LiveError) return e;
  if (e instanceof ApiError) {
    const code = e.status === 403 ? 'permission-denied'
      : e.status === 404 ? 'not-found'
      : e.status === 409 ? 'aborted'
      : e.status === 400 ? 'invalid-argument'
      : e.status === 0 ? 'unavailable'
      : e.status === 429 ? 'resource-exhausted'
      : 'internal';
    return new LiveError(code, e.message);
  }
  return new LiveError('unknown', e instanceof Error ? e.message : String(e));
}

// ---------- reads ----------

interface WireDoc { path: string; id: string; data: Record<string, unknown>; version: number }

async function fetchDoc(ref: LiveDocRef): Promise<LiveDocSnapshot> {
  try {
    const d = await apiV2<{ exists: boolean; data?: Record<string, unknown>; version: number }>(
      'GET', `/live/doc?path=${encodeURIComponent(ref.path)}`);
    return new LiveDocSnapshot(ref, d.exists ? (d.data ?? {}) : null, d.version ?? 0);
  } catch (e) {
    throw asLiveError(e);
  }
}

function wireQuery(q: LiveQuery | LiveCollectionRef) {
  const ref = q instanceof LiveQuery ? q.ref : q;
  const cs = q instanceof LiveQuery ? q.constraints : [];
  const body: { collection: string; where: unknown[]; orderBy: unknown[]; limit?: number } = {
    collection: ref.path, where: [], orderBy: [],
  };
  for (const { live } of cs) {
    if (live[0] === 'where') body.where.push([live[1], live[2], encode(live[3])]);
    else if (live[0] === 'orderBy') body.orderBy.push([live[1], live[2]]);
    else body.limit = live[1];
  }
  return { ref, body };
}

async function fetchQuery(q: LiveQuery | LiveCollectionRef): Promise<LiveDocSnapshot[]> {
  const { body } = wireQuery(q);
  try {
    const rows = await apiV2<WireDoc[]>('POST', '/live/query', body);
    return rows.map((r) => new LiveDocSnapshot(new LiveDocRef(r.path), r.data, r.version));
  } catch (e) {
    throw asLiveError(e);
  }
}

const added = (docs: LiveDocSnapshot[]): LiveDocChange[] =>
  docs.map((d, i) => ({ type: 'added', doc: d, oldIndex: -1, newIndex: i }));

export async function getDoc(ref: any): Promise<any> {
  return ref instanceof LiveDocRef ? fetchDoc(ref) : fs.getDoc(ref);
}
export const getDocFromServer = getDoc;

export async function getDocs(q: any): Promise<any> {
  if (q instanceof LiveQuery || q instanceof LiveCollectionRef) {
    const docs = await fetchQuery(q);
    return new LiveQuerySnapshot(docs, added(docs));
  }
  return fs.getDocs(q);
}

/** Firestore's count aggregation, for live collections too ({ data: () => ({ count }) }). */
export async function getCountFromServer(q: any): Promise<{ data: () => { count: number } }> {
  if (q instanceof LiveQuery || q instanceof LiveCollectionRef) {
    const { body } = wireQuery(q);
    try {
      const r = await apiV2<{ count: number }>('POST', '/live/count', { collection: body.collection, where: body.where });
      return { data: () => ({ count: r.count }) };
    } catch (e) {
      throw asLiveError(e);
    }
  }
  return fs.getCountFromServer(q);
}

/**
 * One page of a collection in document-id order, after `afterId` (admin exports). Works for live
 * and Firestore collections alike; returns plain records.
 */
export async function getPageById(collectionPath: string, afterId: string | null, size: number): Promise<Array<{ id: string; data: Record<string, any> }>> {
  if (isLivePath(collectionPath)) {
    try {
      const body: Record<string, unknown> = { collection: collectionPath, limit: size };
      if (afterId) body.afterPath = `${collectionPath}/${afterId}`;
      const rows = await apiV2<WireDoc[]>('POST', '/live/query', body);
      return rows.map((r) => ({ id: r.path.split('/').pop() as string, data: decode(r.data) }));
    } catch (e) {
      throw asLiveError(e);
    }
  }
  const { db } = await import('../utils/firebase');
  const parts: fs.QueryConstraint[] = [fs.orderBy(fs.documentId()), fs.limit(size)];
  if (afterId) parts.push(fs.startAfter(afterId));
  const snap = await fs.getDocs(fs.query(fs.collection(db, collectionPath), ...parts));
  return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
}

// ---------- writes ----------

type WireOp =
  | { op: 'set'; path: string; data: unknown; merge?: boolean }
  | { op: 'update'; path: string; data: unknown }
  | { op: 'delete'; path: string };

async function commit(ops: WireOp[], expect?: Record<string, number>): Promise<void> {
  try {
    await apiV2('POST', '/live/write', expect ? { ops, expect } : { ops });
  } catch (e) {
    throw asLiveError(e);
  }
  // Show our own write at once, even if the socket is slow or down.
  for (const o of ops) nudge(o.path);
}

const setOp = (ref: LiveDocRef, data: any, options?: fs.SetOptions): WireOp =>
  ({ op: 'set', path: ref.path, data: encode(data), ...(options && (options as any).merge ? { merge: true } : {}) });
const updateOp = (ref: LiveDocRef, data: any): WireOp => ({ op: 'update', path: ref.path, data: encode(data) });

export async function setDoc(ref: any, data: any, options?: fs.SetOptions): Promise<void> {
  if (ref instanceof LiveDocRef) return commit([setOp(ref, data, options)]);
  return options ? fs.setDoc(ref, data, options) : fs.setDoc(ref, data);
}
export async function updateDoc(ref: any, data: any): Promise<void> {
  if (ref instanceof LiveDocRef) return commit([updateOp(ref, data)]);
  return fs.updateDoc(ref, data);
}
export async function deleteDoc(ref: any): Promise<void> {
  if (ref instanceof LiveDocRef) return commit([{ op: 'delete', path: ref.path }]);
  return fs.deleteDoc(ref);
}
/** Deletes a document while the page is closing: the browser finishes this request after the page
 *  is gone. Firestore has no such call, so there the document waits for its usual clean-up. */
export function deleteDocOnLeave(ref: any): void {
  if (!(ref instanceof LiveDocRef)) return;
  void fetch('/api/v2/live/write', {
    method: 'POST',
    keepalive: true,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...guestHeaders() },
    body: JSON.stringify({ ops: [{ op: 'delete', path: ref.path }] }),
  }).catch(() => {});
}
export async function addDoc(ref: any, data: any): Promise<any> {
  if (ref instanceof LiveCollectionRef) {
    const d = doc(ref);
    await commit([{ op: 'set', path: d.path, data: encode(data) }]);
    return d;
  }
  return fs.addDoc(ref, data);
}

// The safe* helpers never throw: they log and carry on, as the Firestore ones do.
const warn = (what: string, e: unknown) => console.warn(`[live] ${what} notice:`, asLiveError(e).message);

export async function safeSetDoc(ref: any, data: any, options?: fs.SetOptions): Promise<void> {
  if (!(ref instanceof LiveDocRef)) return fsSafeSetDoc(ref, data, options);
  try { await setDoc(ref, data, options); } catch (e) { warn('safeSetDoc', e); }
}
export async function safeUpdateDoc(ref: any, data: any): Promise<void> {
  if (!(ref instanceof LiveDocRef)) return fsSafeUpdateDoc(ref, data);
  try { await updateDoc(ref, data); } catch (e) { warn('safeUpdateDoc', e); }
}
export async function safeAddDoc(ref: any, data: any): Promise<any> {
  if (!(ref instanceof LiveCollectionRef)) return fsSafeAddDoc(ref, data);
  try { return await addDoc(ref, data); } catch (e) { warn('safeAddDoc', e); return null; }
}
export async function safeDeleteDoc(ref: any): Promise<void> {
  if (!(ref instanceof LiveDocRef)) return fsSafeDeleteDoc(ref);
  try { await deleteDoc(ref); } catch (e) { warn('safeDeleteDoc', e); }
}

/** Optimistic transactions: reads note each document's version, and the writes are sent with
 *  those versions; if any document changed meanwhile the server refuses and we run again. */
export async function runTransaction<T>(db: fs.Firestore, fn: (tx: any) => Promise<T>): Promise<T> {
  if (!pgMatchesEnabled()) return fs.runTransaction(db, fn as any);
  for (let attempt = 0; attempt < 5; attempt++) {
    const expect: Record<string, number> = {};
    const ops: WireOp[] = [];
    const tx = {
      async get(ref: any) {
        if (!(ref instanceof LiveDocRef)) throw new LiveError('invalid-argument', 'Only live documents can be read in this transaction.');
        const snap = await fetchDoc(ref);
        if (!(ref.path in expect)) expect[ref.path] = snap.exists() ? snap.version : 0;
        return snap;
      },
      set(ref: LiveDocRef, data: any, options?: fs.SetOptions) { ops.push(setOp(ref, data, options)); return tx; },
      update(ref: LiveDocRef, data: any) { ops.push(updateOp(ref, data)); return tx; },
      delete(ref: LiveDocRef) { ops.push({ op: 'delete', path: ref.path }); return tx; },
    };
    const result = await fn(tx);
    if (ops.length === 0) return result;
    try {
      await commit(ops, expect);
      return result;
    } catch (e) {
      if ((e as LiveError).code !== 'aborted') throw e;
      await new Promise((r) => setTimeout(r, 50 + Math.random() * 150 * (attempt + 1)));
    }
  }
  throw new LiveError('aborted', 'Too much contention on this document. Try again.');
}

// ---------- listeners ----------

const nudgers = new Map<string, Set<() => void>>();
function addNudger(key: string, fn: () => void): () => void {
  let set = nudgers.get(key);
  if (!set) nudgers.set(key, (set = new Set()));
  set.add(fn);
  return () => { set!.delete(fn); if (set!.size === 0) nudgers.delete(key); };
}
function nudge(path: string): void {
  const parent = path.split('/').slice(0, -1).join('/');
  for (const key of [`doc:${path}`, `col:${parent}`]) nudgers.get(key)?.forEach((f) => f());
}

type Next = (snap: any) => void;
type Fail = (err: any) => void;

/** Accepts the same argument shapes as Firestore's onSnapshot. */
function listenerArgs(args: any[]): { next: Next; error?: Fail } {
  const rest = args.length && typeof args[0] === 'object' && !('next' in args[0]) && typeof args[1] === 'function'
    ? args.slice(1) // options such as { includeMetadataChanges }
    : args;
  if (typeof rest[0] === 'function') return { next: rest[0], error: rest[1] };
  return { next: (s) => rest[0]?.next?.(s), error: (e) => rest[0]?.error?.(e) };
}

// A check for events missed while the connection was down; changes themselves arrive as events.
const POLL_MS = 45_000;
// A list is read again at most this often, plus a random part so that everyone watching the
// same list does not ask at the same moment.
const LIST_GAP_MS = 2_000;
const LIST_JITTER_MS = 1_500;

function watchDoc(ref: LiveDocRef, next: Next, error?: Fail): () => void {
  let stopped = false;
  let version = -1; // what the listener last saw; -1 before the first answer
  let existed: boolean | null = null;
  const emit = (snap: LiveDocSnapshot) => {
    if (stopped) return;
    const exists = snap.exists();
    if (exists && existed && snap.version <= version) return; // stale or repeated
    if (!exists && existed === false) return;
    version = exists ? snap.version : -1;
    existed = exists;
    next(snap);
  };
  let failed = false;
  const refetch = () => {
    fetchDoc(ref).then((s) => { failed = false; emit(s); }).catch((e) => {
      if (!failed && !stopped) { failed = true; error?.(e); }
    });
  };
  const offEvent = listenRoomEvent<{ path: string; data: Record<string, unknown> | null; version: number }>(
    `livedoc:${ref.path}`, 'live:doc', (p) => {
      if (p?.path === ref.path) emit(new LiveDocSnapshot(ref, p.data, p.version));
    });
  const offConnect = onSocketConnect(refetch);
  const offNudge = addNudger(`doc:${ref.path}`, refetch);
  const poll = setInterval(refetch, POLL_MS);
  refetch();
  return () => { stopped = true; clearInterval(poll); offEvent(); offConnect(); offNudge(); };
}

function watchQuery(q: LiveQuery | LiveCollectionRef, next: Next, error?: Fail): () => void {
  const { ref } = wireQuery(q);
  let stopped = false;
  let prev: Map<string, { version: number; index: number; snap: LiveDocSnapshot }> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let again = false;
  let failed = false;

  const run = async () => {
    if (running) { again = true; return; }
    running = true;
    try {
      const docs = await fetchQuery(q);
      failed = false;
      if (stopped) return;
      const changes: LiveDocChange[] = [];
      const now = new Map<string, { version: number; index: number; snap: LiveDocSnapshot }>();
      docs.forEach((d, i) => {
        now.set(d.ref.path, { version: d.version, index: i, snap: d });
        const old = prev?.get(d.ref.path);
        if (!old) changes.push({ type: 'added', doc: d, oldIndex: -1, newIndex: i });
        else if (old.version !== d.version || old.index !== i) changes.push({ type: 'modified', doc: d, oldIndex: old.index, newIndex: i });
      });
      prev?.forEach((old, path) => {
        if (!now.has(path)) changes.push({ type: 'removed', doc: old.snap, oldIndex: old.index, newIndex: -1 });
      });
      const first = prev === null;
      prev = now;
      if (first || changes.length) next(new LiveQuerySnapshot(docs, changes));
    } catch (e) {
      if (!failed && !stopped) { failed = true; error?.(e); }
    } finally {
      running = false;
      lastRun = Date.now();
      if (again && !stopped) { again = false; soon(); }
    }
  };
  // A change waits its turn but never puts the read off: restarting the wait on each change
  // would leave the list frozen whenever games are being played somewhere all the time.
  let lastRun = 0;
  const schedule = (ms: number) => {
    if (stopped) return;
    const at = Date.now() + ms;
    if (timer) {
      if (at >= dueAt) return;
      clearTimeout(timer);
    }
    dueAt = at;
    timer = setTimeout(() => { timer = null; void run(); }, ms);
  };
  let dueAt = 0;
  const soon = () => schedule(120); // this page's own write, or a new connection
  const onNotice = () => schedule(Math.max(120, lastRun + LIST_GAP_MS - Date.now()) + Math.random() * LIST_JITTER_MS);

  const offEvent = listenRoomEvent<{ parent: string; path: string }>(`live:${ref.path}`, 'live:col', (p) => {
    if (p?.parent === ref.path) onNotice();
  });
  const offConnect = onSocketConnect(soon);
  const offNudge = addNudger(`col:${ref.path}`, soon);
  const poll = setInterval(soon, POLL_MS);
  void run();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    clearInterval(poll);
    offEvent(); offConnect(); offNudge();
  };
}

export function onSnapshot(ref: any, ...args: any[]): () => void {
  if (!isLive(ref)) return (fs.onSnapshot as any)(ref, ...args);
  const { next, error } = listenerArgs(args);
  return ref instanceof LiveDocRef ? watchDoc(ref, next, error) : watchQuery(ref, next, error);
}
