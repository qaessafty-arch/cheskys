import type { MatchLogRecord } from '../../types/chess';
import { isGameLog } from '../../utils/profileStats';

const WORD: Record<MatchLogRecord['result'], string> = { win: 'Won', executed: 'Won', mercied: 'Won', loss: 'Lost', draw: 'Draw' };

/** The player's games, newest first, without puzzles and imported games. */
export const gamesOf = (logs: MatchLogRecord[]): MatchLogRecord[] =>
  logs.filter(l => l && l.date && isGameLog(l)).sort((a, b) => b.date.localeCompare(a.date));

/** A game in words. A bot game moves the practice rating, so its change is not shown as a rating change. */
export function gameLine(l: MatchLogRecord) {
  const details = [l.mode === 'ai' ? 'Bot game' : l.mode === 'online_match' ? 'Online' : 'Local game', l.timeControlName, l.reason?.replace(/\.$/, ''), l.movesCount ? `${Math.ceil(l.movesCount / 2)} moves` : ''];
  const change = l.mode === 'online_match' && l.eloChange ? `${l.eloChange > 0 ? '+' : ''}${l.eloChange}` : null;
  return { result: WORD[l.result] ?? 'Finished', details: details.filter(Boolean).join(', '), change };
}

/** Share of games won, in whole percent; null before the first game. */
export const winRate = (wins: number, games: number): number | null => (games > 0 ? Math.round((wins / games) * 100) : null);
