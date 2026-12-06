// How a finished game changes a player's rating (Elo) and Respect.
// One place for the rules, used by bot games, online games and the screens that explain them.
//
// Rating (Elo)
// - Everyone starts at STARTING_RATING. New players move fast (K 40 for their first 30 games),
//   then slower (K 30, then K 20 from 50 games), and the rating never drops below RATING_FLOOR.
// - Beating a stronger player gains more than beating a weaker one; losing to a weaker player
//   costs more. A single game moves the rating by at most MAX_RATING_CHANGE.
// - Sparing a checkmated opponent softens the result for both players: each gets SPARE_STAKE
//   of the normal change.
//
// Respect
// - Execute after checkmate: +10. Spare after checkmate: +25 (mercy is the honourable choice).
// - A win by resignation: +5. A win on time or because the opponent left: nothing extra.
// - A draw: +3. A loss never costs Respect.

export const STARTING_RATING = 800;
export const STARTING_RESPECT = 100;
export const RATING_FLOOR = 100;
export const MAX_RATING_CHANGE = 50;
/** Games before a rating counts as settled (shown as provisional until then). */
export const PROVISIONAL_GAMES = 30;
/** Share of the normal rating change when the winner spares the checkmated player. */
export const SPARE_STAKE = 0.75;

export const RESPECT_FOR = {
  execute: 10,
  spare: 25,
  resign: 5,
  draw: 3,
} as const;

/** Seconds the winner has to choose Execute or Spare online; then Execute happens on its own. */
export const FATE_SECONDS = 30;

/** How a game ended, from the point of view of the result (not of one player). */
export type GameEnding = 'execute' | 'spare' | 'resign' | 'timeout' | 'abandon' | 'draw';
export type GameScore = 0 | 0.5 | 1;

export function kFactor(gamesPlayed = 0): number {
  const games = Number.isFinite(gamesPlayed) ? gamesPlayed : 0;
  if (games < 30) return 40;
  if (games < 50) return 30;
  return 20;
}

export const isProvisional = (gamesPlayed = 0) => (gamesPlayed || 0) < PROVISIONAL_GAMES;

/** Expected score (0 to 1) of a player rated `own` against `opponent`. */
export function expectedScore(own: number, opponent: number): number {
  return 1 / (1 + 10 ** ((opponent - own) / 400));
}

const clampChange = (n: number) => Math.max(-MAX_RATING_CHANGE, Math.min(MAX_RATING_CHANGE, n));
const validRating = (n: unknown, fallback: number) => (typeof n === 'number' && Number.isFinite(n) ? n : fallback);

/** The plain Elo change for one game, before the ending is taken into account. */
export function baseRatingChange(own: number, opponent: number, score: GameScore, gamesPlayed = 0): number {
  const me = validRating(own, STARTING_RATING);
  const them = validRating(opponent, STARTING_RATING);
  return clampChange(Math.round(kFactor(gamesPlayed) * (score - expectedScore(me, them))));
}

/** Reads the ending from a result's reason text (bot and online games word them differently). */
export function endingFromReason(reason: string | null | undefined, status?: string | null): GameEnding {
  const r = `${status || ''} ${reason || ''}`.toLowerCase();
  if (r.includes('spare') || r.includes('merc')) return 'spare';
  if (r.includes('execut') || r.includes('checkmate')) return 'execute';
  if (r.includes('resign')) return 'resign';
  if (r.includes('time') || r.includes('flag')) return 'timeout';
  if (r.includes('abandon') || r.includes('left') || r.includes('disconnect')) return 'abandon';
  return 'draw';
}

export interface GameOutcome {
  elo: number;
  respectPoints: number;
  executions: 0 | 1;
  merciesGranted: 0 | 1;
}

/**
 * What one player gets from a finished game.
 * `serverDelta` is the server's rating change when it sent one; the ending still applies to it.
 */
export function gameOutcome(args: {
  own: number;
  opponent: number;
  score: GameScore;
  gamesPlayed?: number;
  ending: GameEnding;
  serverDelta?: number | null;
}): GameOutcome {
  const { score, ending } = args;
  let elo = typeof args.serverDelta === 'number' && Number.isFinite(args.serverDelta)
    ? clampChange(Math.round(args.serverDelta))
    : baseRatingChange(args.own, args.opponent, score, args.gamesPlayed);
  // A win never costs rating and a loss never gains it.
  if (score === 1) elo = Math.max(0, elo);
  if (score === 0) elo = Math.min(0, elo);

  const decisive = score !== 0.5;
  if (decisive && ending === 'spare') elo = Math.round(elo * SPARE_STAKE);

  let respectPoints = 0;
  if (score === 1) {
    if (ending === 'execute') respectPoints = RESPECT_FOR.execute;
    else if (ending === 'spare') respectPoints = RESPECT_FOR.spare;
    else if (ending === 'resign') respectPoints = RESPECT_FOR.resign;
  } else if (score === 0.5) {
    respectPoints = RESPECT_FOR.draw;
  }

  return {
    elo: elo === 0 ? 0 : elo, // no -0
    respectPoints,
    executions: score === 1 && ending === 'execute' ? 1 : 0,
    merciesGranted: score === 1 && ending === 'spare' ? 1 : 0,
  };
}

/** The stats write for a finished game: one result, one game, and the outcome above. */
export function resultMetrics(score: GameScore, outcome: GameOutcome) {
  return {
    ...(score === 1 ? { wins: 1 } : score === 0 ? { losses: 1 } : { draws: 1 }),
    gamesPlayed: 1,
    elo: outcome.elo,
    ...(outcome.respectPoints ? { respectPoints: outcome.respectPoints } : {}),
    ...(outcome.executions ? { executions: 1 } : {}),
    ...(outcome.merciesGranted ? { merciesGranted: 1 } : {}),
  };
}
