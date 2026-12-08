/**
 * Which side of an online match a player sits on.
 *
 * The match document is the source of truth. A player who is not in either seat
 * takes the seat nobody holds yet (a room waiting for its guest). Anyone else is a
 * spectator: never a guess, because guessing "the other side" gave both players the
 * same colour when neither ID matched.
 */
export type Seat = 'w' | 'b';

interface SeatPlayer { uid?: string | null }
export interface SeatSession {
  whiteId?: string | null;
  blackId?: string | null;
  whitePlayer?: SeatPlayer | null;
  blackPlayer?: SeatPlayer | null;
  hostId?: string | null;
  guestId?: string | null;
}

/** Stand-ins written for a seat that has no player yet. */
const OPEN_SEAT_IDS = new Set(['guest_white', 'guest_black']);

const realUid = (uid?: string | null): string =>
  uid && !OPEN_SEAT_IDS.has(uid) ? uid : '';

export function resolveSeat(session: SeatSession | null | undefined, myUid: string | null | undefined): Seat | null {
  if (!session || !myUid) return null;

  // The ID fields win over the player objects, as they did before: both change
  // together on a rematch, and the IDs are what the database rules check.
  const whiteUid = realUid(session.whiteId) || realUid(session.whitePlayer?.uid);
  const blackUid = realUid(session.blackId) || realUid(session.blackPlayer?.uid);

  if (whiteUid === myUid) return 'w';
  if (blackUid === myUid) return 'b';
  if (realUid(session.whitePlayer?.uid) === myUid) return 'w';
  if (realUid(session.blackPlayer?.uid) === myUid) return 'b';

  // A room waiting for its guest: take the seat that is still empty.
  if (!whiteUid && blackUid) return 'w';
  if (!blackUid && whiteUid) return 'b';

  // The recorded guest whose seat was not written yet sits opposite the host.
  const hostId = realUid(session.hostId);
  if (hostId && session.guestId === myUid && hostId !== myUid) {
    if (hostId === whiteUid) return 'b';
    if (hostId === blackUid) return 'w';
  }

  return null;
}
