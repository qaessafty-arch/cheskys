// Elo change recorded after an online game. Kept for callers that only need the number;
// src/utils/rating.ts holds the rules (including how the ending changes the result).
import { baseRatingChange, MAX_RATING_CHANGE, type GameScore } from './rating';

/** The server's figure when it sent one, else standard Elo. Kept within ±50. */
export function onlineEloDelta(own: number, opponent: number, score: GameScore, gamesPlayed: number, serverDelta: number | null): number {
  if (typeof serverDelta === 'number' && Number.isFinite(serverDelta)) {
    return Math.max(-MAX_RATING_CHANGE, Math.min(MAX_RATING_CHANGE, Math.round(serverDelta)));
  }
  return baseRatingChange(own, opponent, score, gamesPlayed);
}
