/**
 * Milestones: what a player has done, read from their own records. Nothing is
 * awarded or stored here. Every milestone is worked out again from the game
 * history, the daily puzzles solved and the coach's exercise record, and an
 * unlock date is shown only when a record says when it happened.
 */
import type { MatchLogRecord } from '../types/chess';
import type { CoachMemory } from '../services/coachMemory';
import { Achievement, ProfileStats, computeAchievements, isGameLog, outcomeOf } from './profileStats';

export type MilestoneCategory = 'competitive' | 'tactics' | 'learning' | 'consistency' | 'community';

export interface Milestone extends Achievement {
  category: MilestoneCategory;
  /** When it was reached, if a record says so (ISO date or YYYY-MM-DD day). */
  earnedAt?: string;
}

export const MILESTONE_CATEGORIES: { id: MilestoneCategory; label: string; source: string }[] = [
  { id: 'competitive', label: 'Competitive', source: 'From your finished games and rating.' },
  { id: 'tactics', label: 'Tactics', source: 'From daily puzzles solved on this device.' },
  { id: 'learning', label: 'Learning', source: 'From coach exercises solved on this device.' },
  { id: 'consistency', label: 'Consistency', source: 'From the days you played or solved a puzzle.' },
  { id: 'community', label: 'Community', source: 'From your friends list.' },
];

export interface MilestoneInput {
  /** Every log entry, any order. */
  logs: MatchLogRecord[];
  stats: ProfileStats;
  respectPoints: number;
  /** Days (YYYY-MM-DD) a daily puzzle was solved. */
  puzzleDays: string[];
  /** Days (YYYY-MM-DD) with a finished game or a solved puzzle. */
  activeDays: Iterable<string>;
  coach: CoachMemory;
  friends: number;
}

const count = (have: number, need: number) => ({ earned: have >= need, progress: `${Math.min(have, need)} / ${need}`, current: Math.min(have, need), target: need });

/** The day a run of `n` consecutive active days was first completed, and the longest run. */
export function longestRun(days: Iterable<string>): { longest: number; reachedOn: (n: number) => string | undefined } {
  const sorted = [...new Set(days)].sort();
  const firstReach = new Map<number, string>();
  let run = 0;
  let prev: string | null = null;
  let longest = 0;
  for (const d of sorted) {
    run = prev && dayAfter(prev) === d ? run + 1 : 1;
    prev = d;
    if (run > longest) { longest = run; if (!firstReach.has(run)) firstReach.set(run, d); }
  }
  return { longest, reachedOn: n => firstReach.get(n) };
}

function dayAfter(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d, 12) + 86400000);
  return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}-${String(x.getUTCDate()).padStart(2, '0')}`;
}

/** When each competitive milestone was reached, walking the games oldest first. */
function competitiveDates(logs: MatchLogRecord[], stats: ProfileStats): Record<string, string> {
  const games = logs.filter(isGameLog).filter(l => l.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const at: Record<string, string> = {};
  let wins = 0, streak = 0;
  games.forEach((g, i) => {
    const o = outcomeOf(g.result);
    if (o === 'win') { wins++; streak++; } else streak = 0;
    if (wins === 1 && !at.first_win) at.first_win = g.date;
    if (i + 1 === 10) at.games_10 = g.date;
    if (i + 1 === 50) at.games_50 = g.date;
    if (streak === 5 && !at.streak_5) at.streak_5 = g.date;
    if (o === 'win' && (g.opponentElo ?? 0) >= 1800 && !at.giant_slayer) at.giant_slayer = g.date;
  });
  // A rating milestone is dated by the game after which the rating first reached it.
  for (const [id, need] of [['rating_1600', 1600], ['rating_2000', 2000]] as const) {
    const p = stats.history.find(h => h.change !== undefined && h.rating >= need);
    if (p) at[id] = p.date;
  }
  return at;
}

export function computeMilestones(input: MilestoneInput): Milestone[] {
  const { logs, stats, respectPoints, puzzleDays, activeDays, coach, friends } = input;
  const dates = competitiveDates(logs, stats);
  const competitive: Milestone[] = computeAchievements(stats, respectPoints).map(a => ({
    ...a, category: 'competitive' as const, earnedAt: a.earned ? dates[a.id] : undefined,
  }));

  const solvedDays = [...new Set(puzzleDays.filter(Boolean))].sort();
  const puzzle = (id: string, name: string, n: number, icon: string): Milestone => ({
    id, name, desc: n === 1 ? 'Solve a daily puzzle' : `Solve ${n} daily puzzles`, icon, category: 'tactics',
    ...count(solvedDays.length, n), earnedAt: solvedDays.length >= n ? solvedDays[n - 1] : undefined,
  });

  // Exercises solved, from the coach's per-exercise record; the dated history is capped,
  // so a date is given only while it still holds every solve.
  const solvedExercises = Object.values(coach.exercises || {}).reduce((n, e) => n + (e.solved || 0), 0);
  const solveTimes = (coach.history || []).filter(h => h.solved).map(h => h.at).sort((a, b) => a - b);
  const complete = solveTimes.length === solvedExercises;
  const exercise = (id: string, name: string, n: number, icon: string): Milestone => ({
    id, name, desc: n === 1 ? 'Solve a coach exercise' : `Solve ${n} coach exercises`, icon, category: 'learning',
    ...count(solvedExercises, n),
    earnedAt: solvedExercises >= n && complete ? new Date(solveTimes[n - 1]).toISOString() : undefined,
  });

  const run = longestRun(activeDays);
  const days = (id: string, name: string, n: number, icon: string): Milestone => ({
    id, name, desc: `Play or solve a puzzle ${n} days in a row`, icon, category: 'consistency',
    ...count(run.longest, n), earnedAt: run.longest >= n ? run.reachedOn(n) : undefined,
  });

  const friend = (id: string, name: string, n: number, icon: string): Milestone => ({
    id, name, desc: n === 1 ? 'Add a friend' : `Have ${n} friends`, icon, category: 'community', ...count(friends, n),
  });

  return [
    ...competitive,
    puzzle('puzzles_1', 'Puzzle Solver', 1, '🧩'),
    puzzle('puzzles_7', 'Puzzle Week', 7, '🗓️'),
    puzzle('puzzles_30', 'Puzzle Month', 30, '🎯'),
    exercise('coach_1', 'First Lesson', 1, '📘'),
    exercise('coach_25', 'Studious', 25, '🎓'),
    days('days_3', 'Warming Up', 3, '🌱'),
    days('days_7', 'Week Streak', 7, '📅'),
    days('days_30', 'Month Streak', 30, '🏔️'),
    friend('friends_1', 'Friendly', 1, '🤝'),
    friend('friends_5', 'Circle of Friends', 5, '👥'),
  ];
}
