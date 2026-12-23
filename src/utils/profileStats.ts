/**
 * Profile statistics computed from the player's own game log, so the profile
 * shows what really happened: rating history, per-time-control records, peak
 * rating, favourite openings and achievements actually earned.
 * Pure functions over plain records; no storage or React.
 */
import { MatchLogRecord, TimeControl } from '../types/chess';

export type Outcome = 'win' | 'loss' | 'draw';
export type Category = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'unlimited' | 'other';

/** 'executed' and 'mercied' are wins the player chose how to finish. */
export const outcomeOf = (result: MatchLogRecord['result']): Outcome =>
  result === 'loss' ? 'loss' : result === 'draw' ? 'draw' : 'win';

export interface Record3 {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  /** Whole percent of games won; null with no games. */
  winRate: number | null;
}

export interface RatingPoint {
  /** ISO date of the game after which the player had this rating. */
  date: string;
  rating: number;
  /** The game that produced this rating; absent for the starting point. */
  opponent?: string;
  change?: number;
}

export interface ProfileStats {
  total: Record3;
  byCategory: Record<Category, Record3>;
  /** Records as White and as Black. */
  byColor: { w: Record3; b: Record3 };
  /** The last ten results, oldest first. */
  form: Outcome[];
  /** Games finished on each of the last 14 days, oldest first (days with none included). */
  activity: { date: string; games: number }[];
  /** Average number of moves in a finished game; null with no games. */
  avgMoves: number | null;
  /** Average accuracy over the games that were analysed; null when none was. */
  accuracy: { average: number | null; games: number };
  /** Rating after each rated game, oldest first, ending at the current rating. */
  history: RatingPoint[];
  peak: number;
  longestWinStreak: number;
  openings: { name: string; games: number; wins: number }[];
  bestWinAgainst: number | null;
}

const emptyRecord = (): Record3 => ({ games: 0, wins: 0, losses: 0, draws: 0, winRate: null });

const add = (r: Record3, o: Outcome) => {
  r.games++;
  if (o === 'win') r.wins++;
  else if (o === 'loss') r.losses++;
  else r.draws++;
  r.winRate = Math.round((r.wins / r.games) * 100);
};

export function categoryOf(timeControlName: string, controls: TimeControl[]): Category {
  const match = controls.find(c => c.name === timeControlName);
  if (match) return match.category;
  const name = timeControlName.toLowerCase();
  for (const c of ['bullet', 'blitz', 'rapid', 'classical', 'unlimited'] as const) if (name.includes(c)) return c;
  return 'other';
}

/** Puzzles and imported games are logged too, but they are not games this player played. */
export const isGameLog = (l: MatchLogRecord) => l.mode !== 'analysis' && l.mode !== 'daily_puzzle' && l.mode !== 'puzzle' && l.mode !== 'puzzle_practice';

const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function computeProfileStats(
  logs: MatchLogRecord[],
  currentRating: number,
  controls: TimeControl[],
  openingOf: (pgn: string) => string,
  now: number = Date.now()
): ProfileStats {
  const sorted = [...logs].filter(l => l && l.date && isGameLog(l)).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const total = emptyRecord();
  const byCategory = Object.fromEntries(
    (['bullet', 'blitz', 'rapid', 'classical', 'unlimited', 'other'] as Category[]).map(c => [c, emptyRecord()])
  ) as Record<Category, Record3>;
  const byColor = { w: emptyRecord(), b: emptyRecord() };
  const openings = new Map<string, { games: number; wins: number }>();
  const perDay = new Map<string, number>();
  let moveSum = 0;
  let moveGames = 0;
  let accSum = 0;
  let accGames = 0;
  let streak = 0;
  let longestWinStreak = 0;
  let bestWinAgainst: number | null = null;

  for (const log of sorted) {
    const outcome = outcomeOf(log.result);
    add(total, outcome);
    if (log.playerColor === 'w' || log.playerColor === 'b') add(byColor[log.playerColor], outcome);
    perDay.set(dayKey(new Date(log.date).getTime()), (perDay.get(dayKey(new Date(log.date).getTime())) ?? 0) + 1);
    if (typeof log.movesCount === 'number' && log.movesCount > 0) { moveSum += log.movesCount; moveGames++; }
    if (typeof log.accuracy === 'number' && log.accuracy > 0) { accSum += log.accuracy; accGames++; }
    add(byCategory[categoryOf(log.timeControlName || '', controls)], outcome);
    streak = outcome === 'win' ? streak + 1 : 0;
    longestWinStreak = Math.max(longestWinStreak, streak);
    if (outcome === 'win' && typeof log.opponentElo === 'number' && log.mode !== 'daily_puzzle') {
      bestWinAgainst = Math.max(bestWinAgainst ?? 0, log.opponentElo);
    }
    if (log.pgn) {
      const name = openingOf(log.pgn);
      if (name) {
        const o = openings.get(name) ?? { games: 0, wins: 0 };
        o.games++;
        if (outcome === 'win') o.wins++;
        openings.set(name, o);
      }
    }
  }

  // Walk back from the current rating through each rated game's change. Practice games
  // (against the computer) move the practice rating, not this one.
  const rated = sorted.filter(l => !l.practice && typeof l.eloChange === 'number' && l.eloChange !== 0);
  const history: RatingPoint[] = [];
  let rating = currentRating;
  for (let i = rated.length - 1; i >= 0; i--) {
    history.unshift({ date: rated[i].date, rating, opponent: rated[i].opponentName, change: rated[i].eloChange });
    rating -= rated[i].eloChange;
  }
  if (rated.length) history.unshift({ date: rated[0].date, rating });
  const peak = Math.max(currentRating, ...history.map(p => p.rating));

  const activity: { date: string; games: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const key = dayKey(now - i * 86400000);
    activity.push({ date: key, games: perDay.get(key) ?? 0 });
  }
  const form = sorted.slice(-10).map(l => outcomeOf(l.result));

  return {
    total,
    byCategory,
    byColor,
    form,
    activity,
    avgMoves: moveGames ? Math.round(moveSum / moveGames) : null,
    accuracy: { average: accGames ? Math.round((accSum / accGames) * 10) / 10 : null, games: accGames },
    history,
    peak,
    longestWinStreak,
    openings: [...openings.entries()].map(([name, o]) => ({ name, ...o })).sort((a, b) => b.games - a.games).slice(0, 5),
    bestWinAgainst,
  };
}

export interface Achievement {
  id: string;
  name: string;
  desc: string;
  icon: string;
  earned: boolean;
  /** e.g. "3 / 10", for achievements not earned yet. */
  progress?: string;
  /** What the player has, and what earns it, for a progress bar. */
  current?: number;
  target?: number;
}

/** Achievements that can be checked from the log and profile; nothing is granted without the facts. */
export function computeAchievements(stats: ProfileStats, respectPoints: number): Achievement[] {
  const count = (have: number, need: number) => ({ earned: have >= need, progress: `${Math.min(have, need)} / ${need}`, current: Math.min(have, need), target: need });
  return [
    { id: 'first_win', name: 'First Victory', desc: 'Win your first game', icon: '🏁', ...count(stats.total.wins, 1) },
    { id: 'games_10', name: 'Regular', desc: 'Finish 10 games', icon: '♟️', ...count(stats.total.games, 10) },
    { id: 'games_50', name: 'Dedicated', desc: 'Finish 50 games', icon: '🏰', ...count(stats.total.games, 50) },
    { id: 'streak_5', name: 'Hot Streak', desc: 'Win 5 games in a row', icon: '🔥', ...count(stats.longestWinStreak, 5) },
    { id: 'giant_slayer', name: 'Giant Slayer', desc: 'Beat an opponent rated 1800 or more', icon: '⚔️', ...count(stats.bestWinAgainst ?? 0, 1800) , progress: stats.bestWinAgainst ? `best ${stats.bestWinAgainst}` : 'not yet' },
    { id: 'rating_1600', name: 'Club Player', desc: 'Reach a 1600 rating', icon: '🛡️', ...count(stats.peak, 1600) },
    { id: 'rating_2000', name: 'Expert', desc: 'Reach a 2000 rating', icon: '👑', ...count(stats.peak, 2000) },
    { id: 'respect_150', name: 'Peshmerga Guardian', desc: 'Earn 150 respect points through fair play', icon: '☀️', ...count(respectPoints, 150) },
  ];
}
