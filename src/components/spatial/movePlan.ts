/**
 * Turns two chess positions into a plan for how the pieces on screen should move.
 *
 * The chess engine is the only authority on what happened. The renderer never looks at the
 * move that was played: it compares the position it is showing with the position the engine now
 * reports, and animates the difference. So a move, a castle, en passant, a promotion, an undo or a
 * redo all animate correctly, and a position that cannot be explained simply snaps.
 */
export interface Occupant { type: string; color: 'w' | 'b' }
export type Occupancy = Map<string, Occupant>;

export interface TransitionPlan {
  /** Pieces that travel from one square to another (a move, a castling rook, an undo). */
  slides: { from: string; to: string }[];
  /** Squares whose piece left the board (captures, including en passant). */
  captures: string[];
  /** Squares where a piece appears (an undone capture). */
  appears: string[];
  /** A pawn that slides to the back rank and is then replaced by the promoted piece. */
  promotions: { from: string; to: string }[];
  /** True when the change is too large to explain as a move, so the board should just redraw. */
  snap: boolean;
}

const FILES = 'abcdefgh';
const dist = (a: string, b: string) => Math.max(Math.abs(FILES.indexOf(a[0]) - FILES.indexOf(b[0])), Math.abs(Number(a[1]) - Number(b[1])));
const same = (a?: Occupant, b?: Occupant) => !!a && !!b && a.type === b.type && a.color === b.color;

/** The most pieces one legal move, or one undo of it, can slide (castling moves two). */
export const MAX_SLIDES = 2;

export function planTransition(prev: Occupancy, next: Occupancy): TransitionPlan {
  const removed = [...prev.keys()].filter(sq => !same(prev.get(sq), next.get(sq)));
  const added = [...next.keys()].filter(sq => !same(prev.get(sq), next.get(sq)));

  // Pair every new square with the nearest vacated square holding the same piece
  const pairs: { from: string; to: string; d: number }[] = [];
  for (const to of added) for (const from of removed) if (same(prev.get(from), next.get(to))) pairs.push({ from, to, d: dist(from, to) });
  pairs.sort((a, b) => a.d - b.d || a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  const usedFrom = new Set<string>(), usedTo = new Set<string>();
  const slides: { from: string; to: string }[] = [];
  for (const p of pairs) {
    if (usedFrom.has(p.from) || usedTo.has(p.to)) continue;
    usedFrom.add(p.from); usedTo.add(p.to);
    slides.push({ from: p.from, to: p.to });
  }

  let leftRemoved = removed.filter(sq => !usedFrom.has(sq));
  let leftAdded = added.filter(sq => !usedTo.has(sq));

  // A pawn that reached the last rank and became something else
  const promotions: { from: string; to: string }[] = [];
  for (const to of [...leftAdded]) {
    const piece = next.get(to)!;
    if (piece.type === 'p') continue;
    const lastRank = piece.color === 'w' ? '8' : '1';
    if (to[1] !== lastRank) continue;
    const from = leftRemoved.find(sq => {
      const old = prev.get(sq)!;
      return old.type === 'p' && old.color === piece.color && dist(sq, to) === 1 && Math.abs(FILES.indexOf(sq[0]) - FILES.indexOf(to[0])) <= 1;
    });
    if (from) {
      promotions.push({ from, to });
      leftRemoved = leftRemoved.filter(s => s !== from);
      leftAdded = leftAdded.filter(s => s !== to);
    }
  }

  const snap = slides.length + promotions.length > MAX_SLIDES || leftRemoved.length > 2 || leftAdded.length > 2;
  return { slides, captures: leftRemoved, appears: leftAdded, promotions, snap };
}

/** Builds an occupancy map from chess.js's `board()` output. */
export function occupancyFromBoard(board: ({ square: string; type: string; color: 'w' | 'b' } | null)[][]): Occupancy {
  const m: Occupancy = new Map();
  for (const row of board) for (const cell of row) if (cell) m.set(cell.square, { type: cell.type, color: cell.color });
  return m;
}
