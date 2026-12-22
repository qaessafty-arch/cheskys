/** What a saved game needs for its film. Small on purpose: Home and the profile load it with their lists. */
import type { Outcome } from '../utils/profileStats';

export type Side = 'w' | 'b';
export type Winner = Side | 'draw' | null;

/** Same as MIN_PLIES in story.ts, kept here so lists do not pull the film code in; a test keeps them equal. */
export const MIN_FILM_PLIES = 6;

export interface FilmSource { pgn: string; winner: Winner; reason?: string; playerColor: Side | null }

/** The result written in the game's own headers. */
export function winnerFromPgn(pgn: string): Winner {
  const r = /\[Result\s+"([^"]+)"\]/.exec(pgn)?.[1];
  return r === '1-0' ? 'w' : r === '0-1' ? 'b' : r === '1/2-1/2' ? 'draw' : null;
}

/** The film of a game from the history, or null when there is not enough saved to make one. */
export function filmOf(g: { pgn?: string; result: Outcome; playerColor?: Side; mode?: string; moves?: number; reason?: string }): FilmSource | null {
  if (!g.pgn || (g.moves ?? 0) < MIN_FILM_PLIES) return null;
  // Two people shared the device: the film takes neither side.
  if (g.mode === 'pass_and_play') return { pgn: g.pgn, winner: winnerFromPgn(g.pgn), reason: g.reason, playerColor: null };
  const own: Side = g.playerColor === 'b' ? 'b' : 'w';
  const winner = g.result === 'draw' ? 'draw' : g.result === 'win' ? own : own === 'w' ? 'b' : 'w';
  return { pgn: g.pgn, winner, reason: g.reason, playerColor: own };
}
