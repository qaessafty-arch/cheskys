/**
 * Chess DNA: a few measured percentages about how the player plays, each from a real
 * record and shown only once there is enough of it. No score is estimated or invented:
 * an area without enough data is reported as missing, with what it still needs.
 *
 *   Tactics     coach exercises solved / attempted                  (coach memory)
 *   Calculation reviewed moves that matched the engine's best move  (coach memory)
 *   Accuracy    average accuracy of analysed games                   (game history)
 *   Openings    points scored in games with a recognised opening     (game history)
 *   Endgames    points scored in games that reached an endgame       (game history)
 *
 * "Points" counts a win as 1 and a draw as 1/2. Strategy is not measured separately:
 * no record in Cheskys isolates it, so it is not shown rather than guessed.
 */
import type { MatchLogRecord } from '../types/chess';
import type { CoachMemory } from '../services/coachMemory';
import { isGameLog, outcomeOf } from './profileStats';

export type DnaAreaId = 'tactics' | 'calculation' | 'accuracy' | 'openings' | 'endgames';

export interface DnaArea {
  id: DnaAreaId;
  label: string;
  /** Whole percent, or null while there is not enough data. */
  score: number | null;
  /** How much data the score rests on, e.g. "38 exercises". */
  sample: string;
  /** What the number means. */
  source: string;
  /** While score is null: what is still needed. */
  needs?: string;
}

export interface ChessDna {
  areas: DnaArea[];
  measured: DnaArea[];
  strongest: DnaArea | null;
  weakest: DnaArea | null;
  /** True when enough areas are measured to compare them on a radar. */
  radar: boolean;
}

export const DNA_MIN = { exercises: 5, moves: 50, analysed: 3, openingGames: 5, endgameGames: 3 } as const;

/** A position counts as an endgame when the queens are off or few pieces remain. */
export function isEndgame(fen: string | undefined): boolean {
  if (!fen) return false;
  const board = fen.split(' ')[0] || '';
  if (!/^[pnbrqkPNBRQK1-8/]+$/.test(board) || board.split('/').length !== 8) return false;
  const count = (re: RegExp) => (board.match(re) || []).length;
  const queens = count(/[qQ]/g);
  const minorsAndRooks = count(/[nbrNBR]/g);
  return queens === 0 ? minorsAndRooks <= 6 : queens + minorsAndRooks <= 3;
}

const points = (logs: MatchLogRecord[]) => {
  let p = 0;
  for (const l of logs) { const o = outcomeOf(l.result); p += o === 'win' ? 1 : o === 'draw' ? 0.5 : 0; }
  return logs.length ? Math.round((p / logs.length) * 100) : 0;
};
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function computeChessDna(logs: MatchLogRecord[], coach: CoachMemory, openingOf: (pgn: string) => string): ChessDna {
  const games = logs.filter(isGameLog);

  const ex = Object.values(coach.exercises || {});
  const attempts = ex.reduce((n, e) => n + (e.attempts || 0), 0);
  const solved = ex.reduce((n, e) => n + (e.solved || 0), 0);
  const tactics: DnaArea = {
    id: 'tactics', label: 'Tactics', source: 'Coach exercises solved out of those attempted.',
    score: attempts >= DNA_MIN.exercises ? Math.round((solved / attempts) * 100) : null,
    sample: plural(attempts, 'exercise attempt'),
    needs: attempts >= DNA_MIN.exercises ? undefined : `Try ${DNA_MIN.exercises - attempts} more coach exercises.`,
  };

  const moves = coach.movesAnalysed || 0;
  const calculation: DnaArea = {
    id: 'calculation', label: 'Calculation', source: "Reviewed moves that matched the engine's best move.",
    score: moves >= DNA_MIN.moves ? Math.round(((coach.movesMatchingEngine || 0) / moves) * 100) : null,
    sample: plural(moves, 'reviewed move'),
    needs: moves >= DNA_MIN.moves ? undefined : `Review games until ${DNA_MIN.moves} moves are checked (${moves} so far).`,
  };

  const analysed = games.filter(g => typeof g.accuracy === 'number');
  const accuracy: DnaArea = {
    id: 'accuracy', label: 'Accuracy', source: 'Average accuracy of your analysed games.',
    score: analysed.length >= DNA_MIN.analysed ? Math.round(analysed.reduce((s, g) => s + (g.accuracy as number), 0) / analysed.length) : null,
    sample: plural(analysed.length, 'analysed game'),
    needs: analysed.length >= DNA_MIN.analysed ? undefined : `Analyse ${DNA_MIN.analysed - analysed.length} more finished games.`,
  };

  const withOpening = games.filter(g => g.pgn && !/unknown|starting position/i.test(openingOf(g.pgn)));
  const openings: DnaArea = {
    id: 'openings', label: 'Openings', source: 'Points scored in games with a recognised opening (win 1, draw ½).',
    score: withOpening.length >= DNA_MIN.openingGames ? points(withOpening) : null,
    sample: plural(withOpening.length, 'game'),
    needs: withOpening.length >= DNA_MIN.openingGames ? undefined : `Finish ${DNA_MIN.openingGames - withOpening.length} more games past the opening.`,
  };

  const endgameGames = games.filter(g => isEndgame(g.finalFen));
  const endgames: DnaArea = {
    id: 'endgames', label: 'Endgames', source: 'Points scored in games that reached an endgame (win 1, draw ½).',
    score: endgameGames.length >= DNA_MIN.endgameGames ? points(endgameGames) : null,
    sample: plural(endgameGames.length, 'endgame'),
    needs: endgameGames.length >= DNA_MIN.endgameGames ? undefined : `Play ${DNA_MIN.endgameGames - endgameGames.length} more games into an endgame.`,
  };

  const areas = [tactics, calculation, accuracy, openings, endgames];
  const measured = areas.filter(a => a.score !== null);
  const sorted = [...measured].sort((a, b) => (b.score as number) - (a.score as number));
  return {
    areas,
    measured,
    strongest: measured.length >= 2 ? sorted[0] : null,
    weakest: measured.length >= 2 ? sorted[sorted.length - 1] : null,
    radar: measured.length >= 4,
  };
}
