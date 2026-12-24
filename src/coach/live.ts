import { engine } from '../engine/client';
import { recordMistakes } from './mistakeLog';
import { reviewGame, type ReviewedMistake } from './review';

/** Enough to see a lost piece or a short mate, without a wait after every move. */
const LOOK = { depth: 9, timeMs: 350 };

/** Looks at one move just played. A costly one is remembered for the coach's practice and returned. */
export async function judgeMove(move: { before: string; san: string; color: 'w' | 'b' }, account: string, opponent: string, isCancelled: () => boolean): Promise<ReviewedMistake | null> {
  const [found] = await reviewGame(move.before, [move.san], move.color, fen => engine.search({ fen }, LOOK), { isCancelled }).catch(() => []);
  if (!found || isCancelled()) return null;
  recordMistakes(account, [found], opponent);
  return found;
}
