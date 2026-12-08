/**
 * The part of a FEN that decides the position: placement, side to move, castling and
 * en passant. The move clocks (the last two fields) change without changing the position,
 * so they are left out of the comparison.
 */
export function positionKey(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}

/** Whether a stored match position is the position a move was made from. */
export function isSamePosition(stored: string | null | undefined, expected: string): boolean {
  return !!stored && positionKey(stored) === positionKey(expected);
}
