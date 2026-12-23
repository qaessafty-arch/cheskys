import { Chess } from 'chess.js';
import type { MatchLogRecord, OnlineMatchSession, PieceColor } from '../types/chess';
import { RESPECT_FOR, endingFromReason } from '../utils/rating';

/** Each side's rating change, as the game server saved it. */
export interface SavedRatings { white: number; black: number }

const NOT_OVER = ['waiting', 'ready', 'active', 'in_progress', 'awaiting_fate'];

/** A finished game with a result. Cancelled games are not part of anyone's record. */
export const isDecided = (s: Pick<OnlineMatchSession, 'status' | 'winner'> | null | undefined): boolean =>
  !!s && !NOT_OVER.includes(s.status) && s.status !== 'aborted' && (s.winner === 'w' || s.winner === 'b' || s.winner === 'draw' || s.status === 'draw');

/** A rematch keeps the match id and counts up, so every game has one id however often it is saved. */
export const onlineLogId = (matchId: string, session: OnlineMatchSession, seat: PieceColor): string =>
  `online-${matchId}-${Number((session as any).serverMeta?.gameNumber) || 1}-${seat}`;

function plies(pgn: string): number {
  if (!pgn.trim()) return 0;
  try { const g = new Chess(); g.loadPgn(pgn); return g.history().length; } catch { return 0; }
}

/** One player's history entry for a finished online game: win, loss or draw. */
export function onlineLog(matchId: string, session: OnlineMatchSession, seat: PieceColor, saved: SavedRatings | null): Omit<MatchLogRecord, 'date'> {
  const rival = seat === 'w' ? session.blackPlayer : session.whitePlayer;
  const ending = endingFromReason(session.reason, session.status);
  const draw = session.winner !== 'w' && session.winner !== 'b';
  const won = session.winner === seat;
  const result = draw ? 'draw' : !won ? 'loss' : ending === 'spare' ? 'mercied' : ending === 'execute' ? 'executed' : 'win';
  // Respect is given with the rating, so an unrated game earns none.
  const respect = !saved ? 0 : draw ? RESPECT_FOR.draw : won && (ending === 'execute' || ending === 'spare' || ending === 'resign') ? RESPECT_FOR[ending] : 0;
  return {
    id: onlineLogId(matchId, session, seat),
    mode: 'online_match',
    opponentName: rival?.displayName || 'Opponent',
    ...(rival?.avatar ? { opponentAvatar: rival.avatar } : {}),
    ...(rival?.elo ? { opponentElo: rival.elo } : {}),
    playerColor: seat,
    result,
    reason: session.reason || '',
    movesCount: plies(session.pgn || ''),
    timeControlName: session.timeControl?.name || '',
    pgn: session.pgn || '',
    finalFen: session.fen,
    respectChange: respect,
    eloChange: saved ? (seat === 'w' ? saved.white : saved.black) : 0,
  };
}
