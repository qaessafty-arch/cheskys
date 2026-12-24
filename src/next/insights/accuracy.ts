import { Chess } from 'chess.js';
import { reviewGame, type ReviewedMistake, type SearchFn } from '../../coach/review';
import type { EngineSearchResponse } from '../../engine/protocol';
import { isEndgame } from '../../utils/chessDna';
import { winningChance } from '../../utils/chessEngine';
import type { PieceColor } from '../../types/chess';

export const PHASES = ['opening', 'middle', 'end'] as const;
export type Phase = (typeof PHASES)[number];
/** What is kept of a checked game: for each phase, the sum of its moves' accuracy and how many moves. */
export type Checked = Record<Phase, [sum: number, moves: number]>;

const OPENING_MOVES = 10;
/** The usual public formula: 100 for a move that gives nothing away, falling with the winning chances lost. */
export const moveAccuracy = (drop: number) => Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * Math.max(0, drop)) - 3.1669));
export const averageOf = (parts: [number, number][]): number | null => {
  const moves = parts.reduce((n, p) => n + p[1], 0);
  return moves ? Math.round(parts.reduce((n, p) => n + p[0], 0) / moves) : null;
};
export const gameAccuracy = (c: Checked) => averageOf(PHASES.map(p => c[p]));
export const phaseAccuracy = (all: Checked[], p: Phase) => ({ accuracy: averageOf(all.map(c => c[p])), moves: all.reduce((n, c) => n + c[p][1], 0) });

/** Goes through a finished game with the engine: the player's costly moves, and how exact every move was. */
export async function checkGame(start: string, sans: string[], side: PieceColor, search: SearchFn, isCancelled: () => boolean, onProgress?: (share: number) => void): Promise<{ checked: Checked; mistakes: ReviewedMistake[] }> {
  const seen = new Map<string, EngineSearchResponse>();
  const mistakes = await reviewGame(start, sans, side, async fen => { const r = seen.get(fen) ?? await search(fen); seen.set(fen, r); return r; },
    { isCancelled, onProgress: (n, of) => onProgress?.(n / of) });
  const checked: Checked = { opening: [0, 0], middle: [0, 0], end: [0, 0] };
  const pawns = (r: EngineSearchResponse) => (r.mateIn !== null ? Math.sign(r.mateIn || 1) * 50 : r.score / 100);
  const game = new Chess(start);
  for (const san of sans) {
    const mine = game.turn() === side, number = game.moveNumber(), fen = game.fen(), before = seen.get(fen);
    const m = game.move(san);
    if (!mine || !before) continue;
    const best = before.bestMove === m.from + m.to + (m.promotion ?? '');
    const after = best || game.isCheckmate() ? null : game.isGameOver() ? 0 : seen.has(game.fen()) ? -pawns(seen.get(game.fen())!) : undefined;
    if (after === undefined) continue;
    const drop = after === null ? 0 : winningChance(pawns(before)) - winningChance(after);
    const part = checked[isEndgame(fen) ? 'end' : number <= OPENING_MOVES ? 'opening' : 'middle'];
    part[0] += moveAccuracy(drop); part[1]++;
  }
  return { checked, mistakes };
}

const key = (uid: string) => `cheskys_next_checked_${uid}`;
const MAX = 200;
/** Kept on this device, by game. */
export const checkedGames = {
  get(uid: string): Record<string, Checked> {
    try { const x = JSON.parse(localStorage.getItem(key(uid)) ?? '{}'); return x && typeof x === 'object' ? x : {}; } catch { return {}; }
  },
  add(uid: string, id: string, c: Checked): Record<string, Checked> {
    const next = Object.fromEntries([...Object.entries(checkedGames.get(uid)).filter(([k]) => k !== id), [id, c]].slice(-MAX)) as Record<string, Checked>;
    try { localStorage.setItem(key(uid), JSON.stringify(next)); } catch { /* storage blocked: kept for this visit */ }
    return next;
  },
};
