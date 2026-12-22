/** Game Film, the engine work: judges every position, then looks wider at the few that may be special. */
import { engine } from '../engine/client';
import { winningChance } from '../utils/chessEngine';
import { buildFilm, evalFrom, Film, FilmGame, onlyMoveCandidates, PositionEval, Side, terminalEval, Winner } from './story';

export interface AnalyseOptions {
  /** Called with every new evaluation, so the player sees the graph being drawn. */
  onProgress?: (evals: PositionEval[], total: number) => void;
  isCancelled?: () => boolean;
}

/** Whole-game budget: long games get less time per move, so the wait stays around ten seconds. */
export const timePerPosition = (positions: number) => Math.round(Math.max(50, Math.min(200, 8000 / positions)));

export async function analyseFilm(game: FilmGame, winner: Winner, playerColor: Side | null, options: AnalyseOptions = {}): Promise<Film | null> {
  const fens = [game.startFen, ...game.plies.map(p => p.fenAfter)];
  const timeMs = timePerPosition(fens.length);
  const evals: PositionEval[] = [];
  for (const fen of fens) {
    if (options.isCancelled?.()) return null;
    const turn = fen.split(' ')[1] as Side;
    evals.push(terminalEval(fen) ?? evalFrom(await engine.search({ fen }, { timeMs }), turn));
    options.onProgress?.(evals.slice(), fens.length);
  }
  const gaps = new Map<number, number>();
  for (const ply of onlyMoveCandidates(game, evals)) {
    if (options.isCancelled?.()) return null;
    const res = await engine.analyze({ fen: game.plies[ply].fenBefore }, { timeMs: timeMs * 2 }, 2);
    const [first, second] = res.lines;
    if (!first || !second || first.uci !== game.plies[ply].uci) continue;
    const pawns = (l: typeof first) => (l.mateIn !== null ? Math.sign(l.mateIn || 1) * 50 : l.score / 100);
    gaps.set(ply, winningChance(pawns(first)) - winningChance(pawns(second)));
  }
  if (options.isCancelled?.()) return null;
  return buildFilm(game, evals, gaps, winner, playerColor);
}
