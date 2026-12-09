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
    this.io?.to(room).emit(event, payload);
  }

  handleSocket(socket: SocketLike): void {
    socket.on('db:subscribe', async (room: unknown, ack?: Ack) => {
      const reply: Ack = (r) => { if (typeof ack === 'function') ack(r); };
      const uid = socket.data.verifiedUid;
      const parsed = parseRoom(room);
      if (!parsed || !this.pool || (!uid && !PUBLIC_KINDS.includes(parsed.kind))) return reply({ ok: false, error: 'not allowed' });
      try {
        if (!(await maySubscribe(this.pool, uid ?? null, parsed))) return reply({ ok: false, error: 'not allowed' });
        await socket.join(String(room));
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'try again' });
      }
    });
    socket.on('db:unsubscribe', (room: unknown) => {
      if (typeof room === 'string' && parseRoom(room)) socket.leave(room);
    });
  }
}
