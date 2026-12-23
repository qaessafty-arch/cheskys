/**
 * Live updates over Socket.IO, for data stored in Postgres.
 *
 * The socket only says that something changed ("a new message in dm:…"). It carries ids, not
 * content, and the client reads the data through the REST API, which checks the caller again.
 * A subscription is allowed only when the verified player may see that room:
 *   user:<uid>      that player only
 *   dm:<chatId>     one of the two players in the direct chat
 *   match:<id>      one of the four players seated in the match
 *   live:<collection>, livedoc:<path>
 *                   live game documents (matches, matchmaking, rooms), public as in Firestore,
 *                   so signed-out guests may watch them too; these events carry the document
 */
import type { Pool } from 'pg';
import { parseCollectionPath, parseDocPath } from './repo/liveDocs';

export type RoomKind = 'user' | 'dm' | 'match' | 'live' | 'livedoc';
const PUBLIC_KINDS: RoomKind[] = ['live', 'livedoc'];
const MAX_ROOM = 200;
// More rooms than any screen watches; a page asking for more is refused, not served.
const MAX_ROOMS_PER_SOCKET = 100;
// Collection listeners (the open-games and live-games lists) are told of a change at most this
// often. Every move in every game changes the games collection, so without this each list
// watcher would get one message per move played anywhere: players times watchers.
export const COLLECTION_NOTICE_MS = 2000;
const TOP_COLLECTION = /^live:[^/]+$/;

export interface ParsedRoom { kind: RoomKind; id: string }

export function parseRoom(room: unknown): ParsedRoom | null {
  if (typeof room !== 'string' || room.length === 0 || room.length > MAX_ROOM) return null;
  const i = room.indexOf(':');
  if (i <= 0) return null;
  const kind = room.slice(0, i);
  const id = room.slice(i + 1);
  if (!id || !['user', 'dm', 'match', 'live', 'livedoc'].includes(kind)) return null;
  try {
    if (kind === 'live') parseCollectionPath(id);
    if (kind === 'livedoc') parseDocPath(id);
  } catch {
    return null;
  }
  return { kind: kind as RoomKind, id };
}

/** Whether the verified player may subscribe to the room. Database errors mean no. */
export async function maySubscribe(pool: Pool, uid: string | null, room: ParsedRoom): Promise<boolean> {
  if (PUBLIC_KINDS.includes(room.kind)) return true;
  if (!uid) return false;
  if (room.kind === 'user') return room.id === uid;
  if (room.kind === 'dm') {
    const { rowCount } = await pool.query('SELECT 1 FROM direct_chats WHERE id = $1 AND (user_a = $2 OR user_b = $2)', [room.id, uid]);
    return (rowCount ?? 0) > 0;
  }
  const { rowCount } = await pool.query(
    'SELECT 1 FROM matches WHERE id = $1 AND $2 IN (host_uid, guest_uid, white_uid, black_uid)',
    [room.id, uid],
  );
  return (rowCount ?? 0) > 0;
}

/** The socket.io parts this module uses, so it can be tested without a server. */
export interface SocketLike {
  data: { verifiedUid?: string | null };
  join(room: string): void | Promise<void>;
  leave(room: string): void | Promise<void>;
  on(event: string, handler: (...args: any[]) => void): unknown;
}
export interface IoLike {
  to(room: string): { emit(event: string, payload: unknown): unknown };
  on(event: 'connection', handler: (socket: SocketLike) => void): unknown;
}

type Ack = (result: { ok: boolean; error?: string }) => void;

export class RealtimeHub {
  private io?: IoLike;
  private pool?: Pool;
  private held = new Map<string, { payload: unknown; event: string } | null>();

  constructor(private noticeMs = COLLECTION_NOTICE_MS) {}

  setPool(pool: Pool): void {
    this.pool = pool;
  }

  /** Starts handling sockets. Safe to call before or after setPool. */
  attach(io: IoLike): void {
    this.io = io;
    io.on('connection', (socket) => this.handleSocket(socket));
  }

  /** Sends an event to everyone subscribed to a room. Does nothing before attach(). */
  publish(room: string, event: string, payload: unknown): void {
    if (!this.io) return;
    if (!TOP_COLLECTION.test(room) || this.noticeMs <= 0) {
      this.io.to(room).emit(event, payload);
      return;
    }
    // The first change goes out at once; the ones that follow within the window become one more.
    if (this.held.has(room)) {
      this.held.set(room, { event, payload });
      return;
    }
    this.io.to(room).emit(event, payload);
    this.hold(room);
  }

  private hold(room: string): void {
    this.held.set(room, null);
    const timer = setTimeout(() => {
      const waiting = this.held.get(room);
      this.held.delete(room);
      if (!waiting) return;
      this.io?.to(room).emit(waiting.event, waiting.payload);
      this.hold(room);
    }, this.noticeMs);
    (timer as { unref?: () => void }).unref?.();
  }

  handleSocket(socket: SocketLike): void {
    const rooms = new Set<string>();
    socket.on('db:subscribe', async (room: unknown, ack?: Ack) => {
      const reply: Ack = (r) => { if (typeof ack === 'function') ack(r); };
      const uid = socket.data.verifiedUid;
      const parsed = parseRoom(room);
      if (!parsed || !this.pool || (!uid && !PUBLIC_KINDS.includes(parsed.kind))) return reply({ ok: false, error: 'not allowed' });
      if (!rooms.has(String(room)) && rooms.size >= MAX_ROOMS_PER_SOCKET) return reply({ ok: false, error: 'too many' });
      try {
        if (!(await maySubscribe(this.pool, uid ?? null, parsed))) return reply({ ok: false, error: 'not allowed' });
        rooms.add(String(room));
        await socket.join(String(room));
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'try again' });
      }
    });
    socket.on('db:unsubscribe', (room: unknown) => {
      if (typeof room !== 'string' || !parseRoom(room)) return;
      rooms.delete(room);
      socket.leave(room);
    });
  }
}
