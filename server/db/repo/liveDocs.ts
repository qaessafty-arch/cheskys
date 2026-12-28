/**
 * Live game documents (online_matches, matchmaking_queue, rooms and their sub-collections),
 * stored whole under their Firestore paths.
 *
 * Reads are public, as they were in Firestore (spectators watch live games). Every write goes
 * through `writeLiveDocs`, which applies the same rules firestore.rules enforced for these paths;
 * the functions below are named after the rules so the two can be compared line by line.
 *
 * Values travel as JSON. A Firestore Timestamp is {"__ts": <ms>}. A write may carry field
 * transforms: {"__op":"serverTimestamp"}, {"__op":"delete"} and {"__op":"increment","by":n}.
 */
import type { Pool, PoolClient } from 'pg';
import { AccessDenied, InvalidInput, type Caller, isAdminOrAbove, isAnyStaff, blockedFrom } from './access';
import { switchOn } from './content';

export const LIVE_ROOTS = ['online_matches', 'matchmaking_queue', 'rooms'] as const;
const SUBCOLLECTIONS: Record<string, string[]> = {
  online_matches: ['chat', 'typing'],
  matchmaking_queue: [],
  rooms: ['invites', 'chat', 'messages'],
};
const SEGMENT = /^[^/\s]{1,200}$/;
const MAX_DOC_BYTES = 60_000;
const MAX_OPS = 20;

export class Conflict extends Error {
  readonly code = 'aborted';
  constructor() { super('the document changed; read it again'); this.name = 'Conflict'; }
}
export class NotFoundDoc extends Error {
  readonly code = 'not-found';
  constructor(path: string) { super(`no document at ${path}`); this.name = 'NotFoundDoc'; }
}

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type Doc = { [k: string]: Json };

// ---------- paths ----------

export interface DocPath { path: string; parent: string; id: string; root: string; segs: string[] }

/** A document path: root/id, or root/id/sub/id for an allowed sub-collection. */
export function parseDocPath(path: unknown): DocPath {
  if (typeof path !== 'string' || path.length > 400) throw new InvalidInput('bad path');
  const segs = path.split('/');
  if (!(segs.length === 2 || segs.length === 4) || !segs.every((s) => SEGMENT.test(s))) throw new InvalidInput('bad path');
  const root = segs[0];
  if (!(LIVE_ROOTS as readonly string[]).includes(root)) throw new InvalidInput('bad path');
  if (segs.length === 4 && !SUBCOLLECTIONS[root].includes(segs[2])) throw new InvalidInput('bad path');
  return { path, parent: segs.slice(0, -1).join('/'), id: segs[segs.length - 1], root, segs };
}

/** A collection path: a root, or root/id/sub. */
export function parseCollectionPath(path: unknown): string {
  if (typeof path !== 'string') throw new InvalidInput('bad collection');
  const segs = path.split('/');
  if (!(segs.length === 1 || segs.length === 3) || !segs.every((s) => SEGMENT.test(s))) throw new InvalidInput('bad collection');
  if (!(LIVE_ROOTS as readonly string[]).includes(segs[0])) throw new InvalidInput('bad collection');
  if (segs.length === 3 && !SUBCOLLECTIONS[segs[0]].includes(segs[2])) throw new InvalidInput('bad collection');
  return path;
}

// ---------- values ----------

const isMap = (v: unknown): v is Doc => !!v && typeof v === 'object' && !Array.isArray(v);

// Names that reach an object's prototype instead of a field of the document. A write naming one
// is refused before anything is applied: setPath would otherwise change every object in the server.
const RESERVED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
function refuseReservedKeys(v: unknown, depth = 0): void {
  if (depth > 32) throw new InvalidInput('data is nested too deeply');
  if (Array.isArray(v)) { for (const x of v) refuseReservedKeys(x, depth + 1); return; }
  if (!isMap(v)) return;
  for (const [k, x] of Object.entries(v)) {
    if (k.split('.').some((part) => RESERVED_KEYS.has(part))) throw new InvalidInput('bad field name');
    refuseReservedKeys(x, depth + 1);
  }
}
const op = (v: unknown): string | null => (isMap(v) && typeof v.__op === 'string' ? v.__op : null);

/** Resolves transforms inside a value written whole (set). Deletes are not allowed there. */
function resolveValue(v: Json, nowMs: number, prev: Json | undefined): Json {
  const o = op(v);
  if (o === 'serverTimestamp') return { __ts: nowMs };
  if (o === 'increment') {
    const by = (v as Doc).by;
    if (typeof by !== 'number' || !Number.isFinite(by)) throw new InvalidInput('bad increment');
    return (typeof prev === 'number' ? prev : 0) + by;
  }
  if (o === 'delete') throw new InvalidInput('delete is only allowed in an update');
  if (o) throw new InvalidInput('unknown transform');
  if (Array.isArray(v)) return v.map((x) => resolveValue(x, nowMs, undefined));
  if (isMap(v)) {
    const out: Doc = {};
    const p = isMap(prev) ? prev : {};
    for (const [k, x] of Object.entries(v)) out[k] = resolveValue(x, nowMs, p[k]);
    return out;
  }
  return v;
}

function setPath(target: Doc, keys: string[], value: Json | undefined): void {
  let t = target;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    if (!isMap(t[k])) t[k] = {};
    t = t[k] as Doc;
  }
  const last = keys[keys.length - 1];
  if (value === undefined) delete t[last];
  else t[last] = value;
}

function getPath(doc: Json | undefined, keys: string[]): Json | undefined {
  let t: Json | undefined = doc;
  for (const k of keys) {
    if (!isMap(t)) return undefined;
    t = t[k];
  }
  return t;
}

/** Deep merge for set(..., {merge: true}): maps merge, everything else replaces. */
function mergeInto(base: Doc, incoming: Doc, nowMs: number): Doc {
  const out: Doc = { ...base };
  for (const [k, v] of Object.entries(incoming)) {
    if (op(v) === 'delete') { delete out[k]; continue; }
    if (isMap(v) && !op(v) && isMap(out[k])) out[k] = mergeInto(out[k] as Doc, v, nowMs);
    else out[k] = resolveValue(v, nowMs, out[k]);
  }
  return out;
}

export type WriteOp =
  | { op: 'set'; path: string; data: Doc; merge?: boolean }
  | { op: 'update'; path: string; data: Doc }
  | { op: 'delete'; path: string };

/** The document after one write (null after a delete). Pure; `before` is null when missing. */
export function applyWrite(before: Doc | null, w: WriteOp, nowMs: number): Doc | null {
  if (w.op === 'delete') return null;
  if (!isMap(w.data)) throw new InvalidInput('data must be an object');
  refuseReservedKeys(w.data);
  if (w.op === 'set') {
    if (w.merge && before) return mergeInto(before, w.data, nowMs);
    return mergeInto({}, w.data, nowMs);
  }
  if (!before) throw new NotFoundDoc(w.path);
  // update: keys are field paths ("a.b"), applied in order.
  const out: Doc = structuredClone(before);
  for (const [field, v] of Object.entries(w.data)) {
    const keys = field.split('.');
    if (keys.some((k) => !k)) throw new InvalidInput('bad field path');
    if (op(v) === 'delete') setPath(out, keys, undefined);
    else setPath(out, keys, resolveValue(v, nowMs, getPath(out, keys)));
  }
  return out;
}

// ---------- rules (firestore.rules, for these paths) ----------

export interface RuleContext {
  caller: Caller | null; // null: a signed-out guest
  /** The guest id a signed-out caller's guest token proves (server/security/guestToken.ts), else null. */
  guestUid?: string | null;
  nowMs: number;
  switchOn(name: string): Promise<boolean>;
  profileElo(uid: string): Promise<number>;
  getDoc(path: string): Promise<Doc | null>;
}

const str = (v: Json | undefined): string => (typeof v === 'string' ? v : '');
const isGuestId = (id: Json | undefined) => typeof id === 'string' && /^guest_[A-Za-z0-9_-]{1,80}$/.test(id);
const isServerTime = (v: Json | undefined, nowMs: number) => isMap(v) && v.__ts === nowMs;

function guards(ctx: RuleContext) {
  const c = ctx.caller;
  const signedIn = !!c;
  const isDeveloper = !!c && isAdminOrAbove(c);
  const isRestricted = !!c?.isRestricted;
  const isOwnerOf = (uid: Json | undefined) => !!c && (c.uid === uid || isAdminOrAbove(c));
  const guestOk = async () => signedIn || (await ctx.switchOn('guestAccess'));
  const featureOpen = async (name: string) =>
    (!!c && (c.role === 'developer' || c.role === 'admin' || c.role === 'moderator')) || (await ctx.switchOn(name));
  const blocked = (scope: string) => !!c && blockedFrom(c, scope);
  // A signed-out caller acts only as the guest its token proves; a guest id alone proves nothing.
  const guest = !c && isGuestId(ctx.guestUid ?? undefined) ? (ctx.guestUid as string) : null;
  const isMyGuestId = (id: Json | undefined) => !!guest && id === guest;
  return { c, signedIn, isDeveloper, isRestricted, isOwnerOf, guestOk, featureOpen, blocked, guest, isMyGuestId };
}

const MATCH_STATUSES = ['waiting', 'ready', 'active', 'in_progress', 'completed', 'aborted', 'checkmate', 'resigned', 'draw', 'timeout', 'abandoned', 'awaiting_fate'];

export function isValidOnlineMatch(d: Doc): boolean {
  return typeof d.id === 'string' && d.id.length <= 128 && 'fen' in d
    && typeof d.status === 'string' && MATCH_STATUSES.includes(d.status)
    && (d.turn === 'w' || d.turn === 'b');
}

const seatIds = (d: Doc) => [
  str(getPath(d, ['whitePlayer', 'uid'])), str(getPath(d, ['blackPlayer', 'uid'])),
  str(d.guestId), str(d.hostId), str(d.whiteId), str(d.blackId),
];
const isOpenMatch = (d: Doc) => d.status === 'waiting' || d.status === 'ready';

// Stand-ins the app writes for a seat nobody has taken yet.
const FREE_SEATS = new Set(['', 'guest', 'guest_white', 'guest_black', 'host_server']);
/** Whether everyone who held a seat (or hosted) before still does. */
function takenSeatsKept(before: Doc, after: Doc): boolean {
  const was = seatIds(before), is = seatIds(after);
  return was.every((id, i) => FREE_SEATS.has(id) || is[i] === id);
}

function changedKeys(before: Doc, after: Doc): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
}
const onlyChanged = (before: Doc, after: Doc, allowed: string[]) => changedKeys(before, after).every((k) => allowed.includes(k));

// The game itself is written only by the game server; browsers write the lobby (as firestore.rules).
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const GAME_STATE_KEYS = ['fen', 'pgn', 'turn', 'moves', 'ucis', 'moveCount', 'winner', 'result',
  'whiteSecondsRemaining', 'blackSecondsRemaining', 'lastMoveFrom', 'lastMoveTo', 'lastMoveTimestamp',
  'fateDeadline', 'drawOfferFrom', 'rematchOfferFrom', 'serverVersion', 'serverUpdatedAt', 'serverMeta'];
function gameStateUntouched(before: Doc, after: Doc): boolean {
  const changed = changedKeys(before, after);
  if (changed.some((k) => GAME_STATE_KEYS.includes(k))) return false;
  if (changed.includes('timeControl') && !isOpenMatch(before)) return false;
  if (changed.includes('status') || changed.includes('reason')) {
    return isOpenMatch(before) && ['waiting', 'ready', 'in_progress', 'aborted'].includes(str(after.status));
  }
  return true;
}
function isNewLobbyRecord(d: Doc): boolean {
  const moves = d.moves;
  return (d.fen === undefined || d.fen === START_FEN)
    && (d.pgn === undefined || d.pgn === '')
    && (moves === undefined || (Array.isArray(moves) && moves.length === 0))
    && (d.moveCount === undefined || d.moveCount === 0)
    && (d.winner === undefined || d.winner === null)
    && ['waiting', 'ready', 'in_progress'].includes(str(d.status))
    && !['serverVersion', 'serverMeta', 'serverUpdatedAt', 'fateDeadline', 'drawOfferFrom', 'rematchOfferFrom',
      'result', 'lastMoveFrom', 'lastMoveTo', 'lastMoveTimestamp', 'ucis'].some((k) => k in d);
}

async function checkOnlineMatch(ctx: RuleContext, before: Doc | null, after: Doc | null): Promise<boolean> {
  const g = guards(ctx);
  if (!after) {
    if (!before) return true;
    return g.isDeveloper || (g.signedIn && g.isOwnerOf(before.hostId) && (before.status === 'waiting' || before.status === 'aborted'));
  }
  if (!before) {
    // The creator takes one of the seats: nobody opens a room in another player's name.
    const me = g.signedIn ? g.c!.uid : g.guest;
    const seated = !!me && seatIds(after).includes(me);
    return (g.signedIn || !!g.guest) && (seated || g.isDeveloper) && (await g.guestOk()) && !g.blocked('matchmaking')
      && (await g.featureOpen('onlinePlay')) && isValidOnlineMatch(after) && isNewLobbyRecord(after);
  }
  if (g.isRestricted || !isValidOnlineMatch(after)) return false;
  if (g.isDeveloper) return true;
  if (!gameStateUntouched(before, after)) return false;
  const isMatchPlayer = g.signedIn && seatIds(before).includes(g.c!.uid);
  const seatsKept = str(getPath(after, ['whitePlayer', 'uid'])) === str(getPath(before, ['whitePlayer', 'uid']))
    && str(getPath(after, ['blackPlayer', 'uid'])) === str(getPath(before, ['blackPlayer', 'uid']));
  const isGuestPlayer = !g.signedIn && seatIds(before).some(g.isMyGuestId);
  if ((isMatchPlayer || isGuestPlayer) && (isOpenMatch(before) || seatsKept)) return true;
  // Someone who is not in the game yet may take a free seat, never one that is taken.
  const joining = isOpenMatch(before) && g.signedIn && takenSeatsKept(before, after)
    && [str(after.guestId), str(getPath(after, ['blackPlayer', 'uid'])), str(getPath(after, ['whitePlayer', 'uid']))].includes(g.c!.uid);
  if (joining) return true;
  if (!g.signedIn && isOpenMatch(before) && takenSeatsKept(before, after)
    && [after.guestId, getPath(after, ['blackPlayer', 'uid']), getPath(after, ['whitePlayer', 'uid'])].some(g.isMyGuestId)) return true;
  return g.signedIn && isOpenMatch(before) && onlyChanged(before, after, ['tournamentId', 'tournamentMatchId']);
}

function speaksAs(ctx: RuleContext, senderUid: Json | undefined): boolean {
  return ctx.caller ? senderUid === ctx.caller.uid : guards(ctx).isMyGuestId(senderUid);
}

async function checkMatchChat(ctx: RuleContext, before: Doc | null, after: Doc | null): Promise<boolean> {
  const g = guards(ctx);
  if (!after) return !!before ? g.isDeveloper : true;
  if (before) return false; // never edited
  const keysOk = Object.keys(after).every((k) => ['senderUid', 'senderName', 'text', 'type', 'timestamp'].includes(k));
  const text = after.text;
  const name = after.senderName ?? '';
  return (await g.guestOk()) && !g.blocked('chat') && (await g.featureOpen('chat')) && keysOk
    && speaksAs(ctx, after.senderUid)
    && typeof text === 'string' && text.length > 0 && text.length <= 500
    && typeof name === 'string' && name.length <= 60
    && ['text', 'canned', 'emote'].includes(str(after.type ?? 'text'))
    && (after.timestamp === undefined || isServerTime(after.timestamp, ctx.nowMs));
}

async function isOwnTypingId(ctx: RuleContext, id: string): Promise<boolean> {
  return ctx.caller ? id === ctx.caller.uid : guards(ctx).isMyGuestId(id) && (await ctx.switchOn('guestAccess'));
}

async function checkTyping(ctx: RuleContext, id: string, after: Doc | null): Promise<boolean> {
  if (!(await isOwnTypingId(ctx, id))) return false;
  if (!after) return true;
  return Object.keys(after).every((k) => k === 'isTyping' || k === 'updatedAt')
    && typeof after.isTyping === 'boolean'
    && (after.updatedAt === undefined || isServerTime(after.updatedAt, ctx.nowMs));
}

async function checkQueueTicket(ctx: RuleContext, before: Doc | null, after: Doc | null): Promise<boolean> {
  const g = guards(ctx);
  const ownerUid = (d: Doc | null) => (d ? getPath(d, ['player', 'uid']) : undefined);
  if (!after) {
    if (!before) return true; // deleting a ticket that is already gone
    const lastPing = before.lastPing;
    const stale = typeof lastPing === 'number' && lastPing < ctx.nowMs - 120_000;
    return (g.signedIn && g.isOwnerOf(ownerUid(before)))
      || (!g.signedIn && g.isMyGuestId(ownerUid(before)))
      || before.status === 'matched' || stale;
  }
  if (!before) {
    const p = after.player;
    if (!isMap(p) || typeof p.elo !== 'number') return false;
    const honest = g.signedIn
      ? p.uid === g.c!.uid && Math.abs(p.elo - (await ctx.profileElo(g.c!.uid))) <= 50
      : g.isMyGuestId(p.uid) && p.elo >= 100 && p.elo <= 3000;
    return (await g.guestOk()) && !g.blocked('matchmaking') && (await g.featureOpen('matchmaking'))
      && (await g.featureOpen('onlinePlay')) && after.status === 'waiting' && honest;
  }
  if (g.isRestricted) return false;
  if (g.signedIn && g.isOwnerOf(ownerUid(before))) return true;
  const handOff = before.status === 'waiting' && after.status === 'matched'
    && onlyChanged(before, after, ['status', 'matchId', 'matchedOpponent']);
  const guestHeartbeat = !g.signedIn && g.isMyGuestId(ownerUid(before)) && onlyChanged(before, after, ['lastPing']);
  return handOff || guestHeartbeat;
}

async function checkRoom(ctx: RuleContext, before: Doc | null, after: Doc | null): Promise<boolean> {
  const g = guards(ctx);
  const isMeAsPlayer = (id: Json | undefined) => (g.signedIn ? id === g.c!.uid : g.isMyGuestId(id));
  if (!after) {
    if (!before) return true;
    return g.isDeveloper || (g.signedIn && before.creatorId === g.c!.uid) || (!g.signedIn && g.isMyGuestId(before.creatorId));
  }
  if (!before) {
    return (await g.guestOk()) && !g.blocked('matchmaking') && (await g.featureOpen('onlinePlay'))
      && (isMeAsPlayer(after.creatorId ?? '') || isMeAsPlayer(after.opponentId ?? ''));
  }
  if (g.isRestricted) return false;
  if (g.isDeveloper) return true;
  const creator = str(before.creatorId);
  const opponent = str(before.opponentId);
  const isRoomMember = (g.signedIn && (creator === g.c!.uid || opponent === g.c!.uid))
    || (!g.signedIn && (g.isMyGuestId(creator) || g.isMyGuestId(opponent)));
  const takesFreeSeat = !opponent && isMeAsPlayer(after.opponentId ?? '');
  return str(after.creatorId) === creator && (isRoomMember || takesFreeSeat);
}

async function checkRoomChild(ctx: RuleContext, p: DocPath): Promise<boolean> {
  const g = guards(ctx);
  if (g.isDeveloper) return true;
  if (p.segs[2] !== 'invites' || g.isRestricted || !g.signedIn) return false;
  const room = await ctx.getDoc(p.segs.slice(0, 2).join('/'));
  return !!room && room.creatorId === g.c!.uid;
}

/** Whether firestore.rules allowed this change. `before`/`after` are null when missing/deleted. */
export async function allowedWrite(ctx: RuleContext, p: DocPath, before: Doc | null, after: Doc | null): Promise<boolean> {
  if (p.segs.length === 2) {
    if (p.root === 'online_matches') return checkOnlineMatch(ctx, before, after);
    if (p.root === 'matchmaking_queue') return checkQueueTicket(ctx, before, after);
    return checkRoom(ctx, before, after);
  }
  if (p.root === 'online_matches') {
    return p.segs[2] === 'chat' ? checkMatchChat(ctx, before, after) : checkTyping(ctx, p.id, after);
  }
  return checkRoomChild(ctx, p);
}

// ---------- reads ----------

export interface LiveDoc { path: string; id: string; data: Doc; version: number }

const toLive = (r: { path: string; id: string; data: Doc; version: string | number }): LiveDoc =>
  ({ path: r.path, id: r.id, data: r.data, version: Number(r.version) });

export async function getLiveDoc(pool: Pool, path: string): Promise<LiveDoc | null> {
  const p = parseDocPath(path);
  const { rows } = await pool.query('SELECT path, id, data, version FROM live_docs WHERE path = $1', [p.path]);
  return rows[0] ? toLive(rows[0]) : null;
}

export type WhereOp = '==' | '!=' | '<' | '<=' | '>' | '>=' | 'in' | 'not-in' | 'array-contains' | 'array-contains-any';
const WHERE_OPS: WhereOp[] = ['==', '!=', '<', '<=', '>', '>=', 'in', 'not-in', 'array-contains', 'array-contains-any'];
export interface LiveQuery {
  collection: string;
  where?: [string, WhereOp, Json][];
  orderBy?: [string, 'asc' | 'desc'][];
  limit?: number;
  /** Paging in document-id order: only documents after this path (no orderBy allowed with it). */
  afterPath?: string;
}

const fieldKeys = (f: unknown): string[] => {
  if (typeof f !== 'string' || !f || f.length > 200) throw new InvalidInput('bad field');
  const keys = f.split('.');
  if (keys.some((k) => !k)) throw new InvalidInput('bad field');
  return keys;
};

/** The WHERE part of a query (shared by queryLiveDocs and countLiveDocs). */
function whereSql(q: LiveQuery): { conds: string[]; params: unknown[]; arg: (v: unknown) => string } {
  const parent = parseCollectionPath(q.collection);
  const params: unknown[] = [parent];
  const conds: string[] = ['parent = $1'];
  const arg = (v: unknown) => { params.push(v); return `$${params.length}`; };
  for (const w of q.where ?? []) {
    if (!Array.isArray(w) || w.length !== 3) throw new InvalidInput('bad where');
    const [field, opName, value] = w;
    if (!WHERE_OPS.includes(opName)) throw new InvalidInput('bad where operator');
    const f = `(data #> ${arg(fieldKeys(field))}::text[])`;
    if (opName === 'in' || opName === 'not-in' || opName === 'array-contains-any') {
      if (!Array.isArray(value) || value.length > 30) throw new InvalidInput('bad where list');
    }
    // One parameter per value, so an index on the field can be used (a subquery would read every row).
    if (opName === 'in') {
      conds.push(`${f} = ANY(ARRAY[${(value as unknown[]).map((x) => `${arg(JSON.stringify(x ?? null))}::jsonb`).join(', ')}]::jsonb[])`);
      continue;
    }
    const v = arg(JSON.stringify(value));
    switch (opName) {
      case '==': conds.push(`${f} = ${v}::jsonb`); break;
      case '!=': conds.push(`${f} IS NOT NULL AND ${f} <> ${v}::jsonb`); break;
      case 'not-in': conds.push(`${f} IS NOT NULL AND ${f} NOT IN (SELECT jsonb_array_elements(${v}::jsonb))`); break;
      case 'array-contains': conds.push(`jsonb_typeof(${f}) = 'array' AND ${f} @> jsonb_build_array(${v}::jsonb)`); break;
      case 'array-contains-any': conds.push(`jsonb_typeof(${f}) = 'array' AND EXISTS (SELECT 1 FROM jsonb_array_elements(${v}::jsonb) x WHERE ${f} @> jsonb_build_array(x))`); break;
      default: conds.push(`jsonb_typeof(${f}) = jsonb_typeof(${v}::jsonb) AND ${f} ${opName} ${v}::jsonb`);
    }
  }
  return { conds, params, arg };
}

/** How many documents a query matches (Firestore's count aggregation). */
export async function countLiveDocs(pool: Pool, q: LiveQuery, viewer?: LiveViewer): Promise<number> {
  const { conds, params, arg } = whereSql(q);
  const hidePrivate = privateRoomFilter(q, viewer, arg);
  if (hidePrivate) conds.push(hidePrivate);
  const { rows } = await pool.query(`SELECT count(*)::int AS n FROM live_docs WHERE ${conds.join(' AND ')}`, params);
  return Number(rows[0].n);
}

/** Who runs a list query (for private rooms). Server code that passes none sees everything. */
/** Who is reading. `staff` is staff known outside Postgres (the Firestore staff list or the founder). */
export interface LiveViewer { caller: Caller | null; guestUid: string | null; staff?: boolean }

// The fields that name a seat in a game record and in a private-room record.
const MATCH_SEAT_FIELDS = [['hostId'], ['guestId'], ['whiteId'], ['blackId'], ['whitePlayer', 'uid'], ['blackPlayer', 'uid']];
const ROOM_SEAT_FIELDS = [['creatorId'], ['opponentId']];
// A query that names the room code already holds the invitation.
const CODE_FIELDS: Record<string, string[]> = { online_matches: ['code', 'id'], rooms: ['roomCode', 'code'] };

/**
 * Private rooms stay out of list queries. A game created as a private room (visibility
 * "private") and every private-room record (rooms/…) are listed only for their own players and
 * staff, or for a query that already names the room code (the code is the invitation). Reading
 * one room by its path stays open, as joining and watching by code need it.
 */
function privateRoomFilter(q: LiveQuery, viewer: LiveViewer | undefined, arg: (v: unknown) => string): string | null {
  if (!viewer) return null;
  const parent = q.collection;
  if (parent !== 'online_matches' && parent !== 'rooms') return null;
  if (viewer.staff || (viewer.caller && isAnyStaff(viewer.caller))) return null;
  const namesCode = (q.where ?? []).some((w) => Array.isArray(w) && w[1] === '==' && typeof w[0] === 'string'
    && CODE_FIELDS[parent].includes(w[0]) && typeof w[2] === 'string' && w[2].length > 0);
  if (namesCode) return null;
  const me = viewer.caller?.uid ?? viewer.guestUid ?? null;
  const fields = parent === 'rooms' ? ROOM_SEAT_FIELDS : MATCH_SEAT_FIELDS;
  const mine = me ? fields.map((f) => `(data #>> ${arg(f)}::text[]) = ${arg(me)}`).join(' OR ') : 'false';
  if (parent === 'rooms') return `(${mine})`;
  // A game paired by the server has no visibility at all: only the word "private" hides one.
  return `((data ->> 'visibility') IS DISTINCT FROM 'private' OR ${mine})`;
}

// Fields with an index of their own (migration 0013).
const INDEXED_FIELDS = new Set(['status', 'code', 'roomCode', 'hostId', 'creatorId']);

/**
 * Runs a Firestore-style query over one collection. `newestFirst` is for the lists people browse:
 * in id order a full list would keep the oldest games and never show a new one.
 */
export async function queryLiveDocs(pool: Pool, q: LiveQuery, viewer?: LiveViewer, newestFirst = false): Promise<LiveDoc[]> {
  const { conds, params, arg } = whereSql(q);
  const hidePrivate = privateRoomFilter(q, viewer, arg);
  if (hidePrivate) conds.push(hidePrivate);
  if (q.afterPath !== undefined) {
    if (q.orderBy?.length) throw new InvalidInput('afterPath pages in document order only');
    conds.push(`(path COLLATE "C") > ${arg(String(q.afterPath))}`); // byte order, like Firestore ids
  }
  const order: string[] = [];
  for (const o of q.orderBy ?? []) {
    if (!Array.isArray(o)) throw new InvalidInput('bad orderBy');
    const f = `(data #> ${arg(fieldKeys(o[0]))}::text[])`;
    conds.push(`${f} IS NOT NULL`); // Firestore leaves out documents without the field
    order.push(`${f} ${o[1] === 'desc' ? 'DESC' : 'ASC'}`);
  }
  if (newestFirst && !order.length && q.afterPath === undefined) order.push('updated_at DESC');
  // Ties and id pages in byte order, like Firestore. When a filter names an indexed field the
  // order is written so that the id index cannot serve it: for a short list Postgres would
  // otherwise walk every stored game in id order, looking for the few that match.
  const narrowed = q.afterPath === undefined && (q.where ?? []).some((w) => (w[1] === '==' || w[1] === 'in') && INDEXED_FIELDS.has(w[0]));
  order.push(narrowed ? `(path || '') COLLATE "C"` : '(path COLLATE "C")');
  const lim = Math.min(Math.max(Math.trunc(Number(q.limit ?? 100)) || 100, 1), 500);
  const { rows } = await pool.query(
    `SELECT path, id, data, version FROM live_docs WHERE ${conds.join(' AND ')} ORDER BY ${order.join(', ')} LIMIT ${lim}`,
    params,
  );
  return rows.map(toLive);
}

// ---------- writes ----------

export interface WriteResult { path: string; parent: string; data: Doc | null; version: number }

async function profileElo(c: PoolClient, uid: string): Promise<number> {
  const { rows } = await c.query('SELECT elo_rapid FROM users WHERE uid = $1', [uid]);
  return rows[0] ? Number(rows[0].elo_rapid) : 1200;
}

/**
 * Applies a batch of writes atomically. `expect` maps paths to the version the caller read
 * (0: the document must not exist); a mismatch rejects the whole batch with Conflict, which is
 * how the app's transactions retry. Every write is checked against the rules.
 */
export async function writeLiveDocs(
  pool: Pool, caller: Caller | null, input: { ops?: unknown; expect?: unknown }, guestUid: string | null = null,
): Promise<WriteResult[]> {
  const ops = input.ops;
  if (!Array.isArray(ops) || ops.length === 0 || ops.length > MAX_OPS) throw new InvalidInput(`1 to ${MAX_OPS} writes`);
  const writes = ops.map((o): WriteOp & { p: DocPath } => {
    if (!isMap(o) || !['set', 'update', 'delete'].includes(String(o.op))) throw new InvalidInput('bad write');
    const p = parseDocPath(o.path);
    if (o.op === 'delete') return { op: 'delete', path: p.path, p };
    if (!isMap(o.data)) throw new InvalidInput('data must be an object');
    if (o.op === 'update') return { op: 'update', path: p.path, data: o.data, p };
    return { op: 'set', path: p.path, data: o.data, merge: o.merge === true, p };
  });
  const expect = isMap(input.expect) ? input.expect : {};
  const switchCache = new Map<string, Promise<boolean>>();

  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const nowMs = Number((await c.query('SELECT (extract(epoch FROM clock_timestamp()) * 1000)::bigint AS ms')).rows[0].ms);
    const paths = [...new Set([...writes.map((w) => w.path), ...Object.keys(expect)])].sort();
    for (const path of Object.keys(expect)) parseDocPath(path);
    const { rows } = await c.query('SELECT path, data, version FROM live_docs WHERE path = ANY($1) ORDER BY path FOR UPDATE', [paths]);
    const current = new Map<string, { data: Doc; version: number }>(rows.map((r) => [r.path, { data: r.data, version: Number(r.version) }]));
    for (const [path, v] of Object.entries(expect)) {
      if (Number(v) !== (current.get(path)?.version ?? 0)) throw new Conflict();
    }
    const ctx: RuleContext = {
      caller, nowMs, guestUid: caller ? null : guestUid,
      switchOn: (name) => {
        let p = switchCache.get(name);
        if (!p) { p = switchOn(pool, name); switchCache.set(name, p); }
        return p;
      },
      profileElo: (uid) => profileElo(c, uid),
      getDoc: async (path) => {
        const cur = current.get(path);
        if (cur) return cur.data;
        const r = await c.query('SELECT data FROM live_docs WHERE path = $1', [path]);
        return r.rows[0]?.data ?? null;
      },
    };
    const touched = new Map<string, WriteResult>();
    for (const w of writes) {
      const cur = current.get(w.path) ?? null;
      const before = cur?.data ?? null;
      const after = applyWrite(before, w, nowMs);
      if (after && Buffer.byteLength(JSON.stringify(after)) > MAX_DOC_BYTES) throw new InvalidInput('document too large');
      if (!(await allowedWrite(ctx, w.p, before, after))) throw new AccessDenied();
      let version = 0;
      if (after) {
        const r = await c.query(
          `INSERT INTO live_docs (path, parent, id, data) VALUES ($1, $2, $3, $4)
           ON CONFLICT (path) DO UPDATE SET data = EXCLUDED.data, version = live_docs.version + 1, updated_at = now()
           RETURNING version`,
          [w.path, w.p.parent, w.p.id, after],
        );
        version = Number(r.rows[0].version);
        current.set(w.path, { data: after, version });
      } else {
        await c.query('DELETE FROM live_docs WHERE path = $1', [w.path]);
        current.delete(w.path);
      }
      touched.set(w.path, { path: w.path, parent: w.p.parent, data: after, version });
    }
    await c.query('COMMIT');
    return [...touched.values()];
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/**
 * The game server's own write: merges `fields` into one document, like the Admin SDK's
 * set(..., {merge: true}). It is trusted, so the rules are not applied (they refuse game-state
 * fields from browsers precisely because only the server writes them). Values must be JSON;
 * transforms ({"__op": ...}) work as in writeLiveDocs.
 */
export async function serverMergeLiveDoc(pool: Pool, path: string, fields: Doc): Promise<WriteResult> {
  const p = parseDocPath(path);
  if (!isMap(fields)) throw new InvalidInput('data must be an object');
  refuseReservedKeys(fields);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const nowMs = Number((await c.query('SELECT (extract(epoch FROM clock_timestamp()) * 1000)::bigint AS ms')).rows[0].ms);
    const { rows } = await c.query('SELECT data FROM live_docs WHERE path = $1 FOR UPDATE', [p.path]);
    const after = mergeInto(rows[0]?.data ?? {}, fields, nowMs);
    if (Buffer.byteLength(JSON.stringify(after)) > MAX_DOC_BYTES) throw new InvalidInput('document too large');
    const r = await c.query(
      `INSERT INTO live_docs (path, parent, id, data) VALUES ($1, $2, $3, $4)
       ON CONFLICT (path) DO UPDATE SET data = EXCLUDED.data, version = live_docs.version + 1, updated_at = now()
       RETURNING version`,
      [p.path, p.parent, p.id, after],
    );
    await c.query('COMMIT');
    return { path: p.path, parent: p.parent, data: after, version: Number(r.rows[0].version) };
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/**
 * Removes leftovers: matchmaking tickets untouched for a day (closed tabs) and rooms, with their
 * chat, untouched for a week. Games are kept, as they were in Firestore.
 */
export async function cleanupLiveDocs(pool: Pool): Promise<number> {
  const r = await pool.query(
    `DELETE FROM live_docs WHERE
        (parent = 'matchmaking_queue' AND updated_at < now() - interval '1 day')
     OR (path LIKE 'rooms/%' AND updated_at < now() - interval '7 days')`,
  );
  return r.rowCount ?? 0;
}
