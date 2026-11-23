/**
 * The data behind a shareable game card: the final position, the outcome from
 * the player's side and the opening. Pure functions, no DOM, so they can be
 * tested. The image itself is drawn in shareCard.ts.
 */
import { Chess } from 'chess.js';
import { detectOpening } from './openings';

export type Outcome = 'victory' | 'defeat' | 'draw';

export interface GameCardData {
  /** 8 rows from rank 8 down to rank 1; each cell is a FEN piece letter or '' for empty. */
  rows: string[][];
  /** The board is shown from the player's side. */
  flipped: boolean;
  outcome: Outcome;
  /** "White wins" / "Black wins" / "Draw", for games without a player colour. */
  headline: string;
  opening: string;
  moves: number;
}

/** Outcome from the player's side; a game without a player colour (pass and play) reads as the winner's colour. */
export function outcomeFor(winner: 'w' | 'b' | 'draw' | null, playerColor: 'w' | 'b' | null): Outcome {
  if (winner === 'draw' || winner === null) return 'draw';
  if (playerColor === null) return 'victory';
  return winner === playerColor ? 'victory' : 'defeat';
}

export function buildGameCard(pgn: string, winner: 'w' | 'b' | 'draw' | null, playerColor: 'w' | 'b' | null): GameCardData {
  const game = new Chess();
  try {
    if (pgn) game.loadPgn(pgn);
  } catch {
    // A game that cannot be read still gets a card, showing the start position
  }
  const board = game.board(); // row 0 is rank 8
  const rows = board.map(row => row.map(cell => (cell ? (cell.color === 'w' ? cell.type.toUpperCase() : cell.type) : '')));
  const history = game.history();
  const flipped = playerColor === 'b';
  const opening = history.length ? detectOpening(history)?.name ?? '' : '';
  const outcome = outcomeFor(winner, playerColor);
  const headline = winner === 'draw' || winner === null ? 'Draw' : winner === 'w' ? 'White wins' : 'Black wins';
  return { rows: flipped ? rows.slice().reverse().map(r => r.slice().reverse()) : rows, flipped, outcome, headline, opening, moves: Math.ceil(history.length / 2) };
}

/** Unicode chess symbols: white pieces are the outlined glyphs, black the filled ones. */
export const GLYPH: Record<string, string> = {
  K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙',
  k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟',
};
