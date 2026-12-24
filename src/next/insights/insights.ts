import type { MatchLogRecord } from '../../types/chess';
import { detectOpening } from '../../utils/openings';
import { computeProfileStats, outcomeOf, type RatingPoint } from '../../utils/profileStats';

export interface Score { won: number; drawn: number; lost: number; games: number }
export type Kind = 'all' | 'online' | 'bots';
export interface Named { name: string; score: Score; last: string }

/** The moves of a saved game without replaying it: a hundred games are read at once. */
export const sansOf = (pgn: string): string[] =>
  pgn.replace(/^\s*\[.*\]\s*$/gm, '').replace(/\{[^}]*\}|\([^)]*\)/g, ' ').split(/\s+/)
    .map(t => t.replace(/^\d+\.+/, '')).filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*|\$\d+)$/.test(t));

const empty = (): Score => ({ won: 0, drawn: 0, lost: 0, games: 0 });
function count(s: Score, g: MatchLogRecord) {
  s.games++;
  const o = outcomeOf(g.result);
  if (o === 'win') s.won++; else if (o === 'loss') s.lost++; else s.drawn++;
}
export const scoreOf = (games: MatchLogRecord[]): Score => { const s = empty(); games.forEach(g => count(s, g)); return s; };
/** Points taken, a draw being half, in whole percent. */
export const pointsOf = (s: Score): number => (s.games ? Math.round(((s.won + s.drawn / 2) / s.games) * 100) : 0);

export const ofKind = (games: MatchLogRecord[], kind: Kind): MatchLogRecord[] =>
  kind === 'all' ? games : games.filter(g => (kind === 'online' ? g.mode === 'online_match' : g.mode === 'ai'));

/** Most played first; the newest breaks a tie. */
function grouped(games: MatchLogRecord[], key: (g: MatchLogRecord) => string | undefined): Named[] {
  const all = new Map<string, Named>();
  for (const g of games) {
    const name = key(g);
    if (!name) continue;
    const row = all.get(name) ?? { name, score: empty(), last: g.date };
    count(row.score, g);
    if (g.date > row.last) row.last = g.date;
    all.set(name, row);
  }
  return [...all.values()].sort((a, b) => b.score.games - a.score.games || b.last.localeCompare(a.last));
}
export const openingsOf = (games: MatchLogRecord[]) => grouped(games, g => (g.pgn ? detectOpening(sansOf(g.pgn))?.name : undefined));
/** The history knows opponents by the name they had, so that is what they are counted by. */
export const rivalsOf = (games: MatchLogRecord[]) => grouped(games.filter(g => g.mode !== 'pass_and_play'), g => g.opponentName);

/** The rating after each rated game, ending at today's. */
export const ratingsOf = (games: MatchLogRecord[], now: number): RatingPoint[] => computeProfileStats(games.filter(g => g.mode === 'online_match'), now, [], () => '').history;

/** Round numbers around the values, three to five of them. */
export function ticksOf(low: number, high: number): number[] {
  const step = [10, 20, 25, 50, 100, 200, 250, 500, 1000].find(s => Math.ceil((high + 1) / s) - Math.floor((low - 1) / s) <= 4) ?? 2000;
  const from = Math.floor((low - 1) / step) * step, to = Math.ceil((high + 1) / step) * step;
  return Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
}
