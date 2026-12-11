import { Chess } from 'chess.js';

/**
 * Graduated help for a training exercise: each level gives away a little more.
 *   1  the idea, in words (the exercise's own hint)
 *   2  which piece moves, marked on the board
 *   3  where it goes, marked too
 * Every level used is counted as a miss, so spaced repetition brings the exercise back.
 */
export const HINT_LEVELS = 3;

export interface HintStep {
  level: number;
  text: string;
  squares: string[];
}

const PIECE: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export function hintFor(fen: string, expectedSan: string, idea: string | undefined, level: number): HintStep | null {
  if (level < 1) return null;
  let from = '', to = '', piece = '';
  try {
    const move = new Chess(fen).move(expectedSan);
    from = move.from; to = move.to; piece = PIECE[move.piece] ?? 'piece';
  } catch {
    // A move that does not fit the position: only the idea can be given.
    return { level: 1, text: idea || 'Look for checks, captures and threats first.', squares: [] };
  }
  const l = Math.min(level, HINT_LEVELS);
  if (l === 1) return { level: 1, text: idea || 'Look for checks, captures and threats first.', squares: [] };
  if (l === 2) return { level: 2, text: `Move your ${piece} on ${from}.`, squares: [from] };
  return { level: 3, text: `Your ${piece} goes from ${from} to ${to}.`, squares: [from, to] };
}
