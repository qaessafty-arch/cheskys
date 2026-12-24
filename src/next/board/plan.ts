import { Chess, type Move, type Square } from 'chess.js';

/** The position as it would be if `side` were to move now, or null when that makes no sense. */
function asIfMyTurn(fen: string, side: 'w' | 'b'): Chess | null {
  const f = fen.split(' ');
  if (f[1] === side) return null;
  f[1] = side; f[3] = '-';
  try { return new Chess(f.join(' ')); } catch { return null; }
}

const FILES = 'abcdefgh';

/**
 * Squares a piece may be sent to in advance, while the other side thinks. Its moves now, and also
 * squares held by its own side: the piece there may be taken first, and then this takes back.
 */
export function plannedTargets(fen: string, from: string, side: 'w' | 'b'): string[] {
  const now = asIfMyTurn(fen, side), piece = now?.get(from as Square);
  if (!now || piece?.color !== side) return [];
  const to = new Set((now.moves({ square: from as Square, verbose: true }) as Move[]).map(m => m.to as string));
  for (const row of now.board()) for (const mine of row) {
    if (!mine || mine.color !== side || mine.type === 'k' || mine.square === from) continue;
    now.remove(mine.square); now.put({ type: 'n', color: side === 'w' ? 'b' : 'w' }, mine.square);
    if ((now.moves({ square: from as Square, verbose: true }) as Move[]).some(m => m.to === mine.square)) to.add(mine.square);
    now.remove(mine.square); now.put({ type: mine.type, color: mine.color }, mine.square);
  }
  // A pawn may also take where nothing stands yet.
  if (piece.type === 'p') { const r = Number(from[1]) + (side === 'w' ? 1 : -1); for (const d of [-1, 1]) { const f = FILES[FILES.indexOf(from[0]) + d]; if (f && r >= 1 && r <= 8) to.add(`${f}${r}`); } }
  return [...to];
}
