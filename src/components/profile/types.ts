import type { Outcome } from '../../utils/profileStats';

export type TabId = 'overview' | 'games' | 'statistics' | 'achievements' | 'friends';

export interface MatchItem {
  id: string;
  opponentName: string;
  opponentRating: number;
  result: Outcome;
  ratingChange: number;
  /** Null when the game was never analysed. */
  accuracy: number | null;
  timeControl: string;
  playerColor: 'w' | 'b';
  date: string;
  openingName: string;
  moves: number;
  pgn?: string;
  fen?: string;
}

export interface ChartPoint {
  date: string;
  fullDate: string;
  rating: number;
  change: string;
  opponent: string;
}

export interface FriendRow {
  id: string;
  name: string;
  rating: number;
  online: boolean;
  badge: string;
  avatar: string;
}

export const RESULT_LABEL: Record<Outcome, string> = { win: 'Win', loss: 'Loss', draw: 'Draw' };
export const RESULT_CLASS: Record<Outcome, string> = { win: 'w', loss: 'l', draw: 'd' };
