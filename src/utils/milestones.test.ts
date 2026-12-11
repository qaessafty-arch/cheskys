// Run with: npx tsx src/utils/milestones.test.ts
import { MatchLogRecord } from '../types/chess';
import { emptyMemory } from '../services/coachMemory';
import { TIME_CONTROLS } from './chessEngine';
import { computeProfileStats } from './profileStats';
import { computeMilestones, longestRun } from './milestones';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

const day = (i: number) => new Date(Date.UTC(2026, 0, i + 1, 12)).toISOString();
const log = (i: number, result: MatchLogRecord['result'], eloChange: number, extra: Partial<MatchLogRecord> = {}): MatchLogRecord => ({
  id: `log-${i}`, date: day(i), mode: 'ai', opponentName: 'Bot', opponentElo: 1500,
  playerColor: 'w', result, reason: '', movesCount: 40, timeControlName: '5 | 3', pgn: '1. e4 e5', finalFen: '',
  respectChange: 0, eloChange, ...extra,
});
const base = { respectPoints: 0, puzzleDays: [] as string[], activeDays: [] as string[], coach: emptyMemory(), friends: 0 };
const by = (ms: ReturnType<typeof computeMilestones>, id: string) => ms.find(m => m.id === id)!;

// Nothing done: every milestone locked, no dates, progress from zero.
const none = computeMilestones({ ...base, logs: [], stats: computeProfileStats([], 800, TIME_CONTROLS, () => 'x') });
check('nothing done: nothing earned', none.every(m => !m.earned && !m.earnedAt));
check('every category is present', ['competitive', 'tactics', 'learning', 'consistency', 'community'].every(c => none.some(m => m.category === c)));
check('the existing achievements are all kept', ['first_win', 'games_10', 'games_50', 'streak_5', 'giant_slayer', 'rating_1600', 'rating_2000', 'respect_150'].every(id => by(none, id)));

// A loss, then five wins in a row, one against an 1850 player; 12 games in all.
const logs = [log(0, 'loss', -10), ...[1, 2, 3, 4, 5].map(i => log(i, 'win', 10, i === 3 ? { opponentElo: 1850 } : {})),
  ...[6, 7, 8, 9, 10, 11].map(i => log(i, 'draw', 0))];
const stats = computeProfileStats([...logs].reverse(), 840, TIME_CONTROLS, () => 'x');
const ms = computeMilestones({ ...base, logs: [...logs].reverse(), stats });
check('first win is dated by the first won game', by(ms, 'first_win').earnedAt === day(1), by(ms, 'first_win').earnedAt);
check('streak is dated by the fifth win in a row', by(ms, 'streak_5').earnedAt === day(5), by(ms, 'streak_5').earnedAt);
check('giant slayer is dated by that win', by(ms, 'giant_slayer').earnedAt === day(3), by(ms, 'giant_slayer').earnedAt);
check('10 games is dated by the tenth game', by(ms, 'games_10').earnedAt === day(9), by(ms, 'games_10').earnedAt);
check('50 games is not earned', !by(ms, 'games_50').earned && by(ms, 'games_50').progress === '12 / 50');
check('puzzle games are not games', computeMilestones({ ...base, logs: [log(0, 'win', 0, { mode: 'daily_puzzle' })], stats: computeProfileStats([], 800, TIME_CONTROLS, () => 'x') }).find(m => m.id === 'first_win')!.earned === false);

// Rating milestones: dated by the game after which the rating reached it, never the starting point.
const climb = [log(0, 'win', 30), log(1, 'win', 30)];
const climbStats = computeProfileStats([...climb].reverse(), 1610, TIME_CONTROLS, () => 'x');
check('rating 1600 is dated by the game that reached it', by(computeMilestones({ ...base, logs: climb, stats: climbStats }), 'rating_1600').earnedAt === day(1));

// Puzzles: counted by distinct solved days, dated by the nth.
const pz = computeMilestones({ ...base, logs: [], stats, puzzleDays: ['2026-02-03', '2026-02-01', '2026-02-01', '2026-02-02', '', '2026-02-05', '2026-02-04', '2026-02-06', '2026-02-07'] });
check('puzzles: first is the earliest day', by(pz, 'puzzles_1').earnedAt === '2026-02-01');
check('puzzles: a week is the seventh distinct day', by(pz, 'puzzles_7').earned && by(pz, 'puzzles_7').earnedAt === '2026-02-07');
check('puzzles: a month is not earned yet', by(pz, 'puzzles_30').progress === '7 / 30');

// Coach exercises: dated only while the capped history still holds every solve.
const coach = emptyMemory();
coach.exercises = { a: { attempts: 2, solved: 1, mistakes: 1, bestTimeMs: 1, lastAttemptAt: 2, lastSolvedAt: 2 } };
coach.history = [{ id: 'a', theme: 't', solved: true, mistakes: 0, at: Date.UTC(2026, 2, 1) }, { id: 'a', theme: 't', solved: false, mistakes: 1, at: Date.UTC(2026, 1, 1) }];
check('coach: first exercise dated by the solve', by(computeMilestones({ ...base, logs: [], stats, coach }), 'coach_1').earnedAt === new Date(Date.UTC(2026, 2, 1)).toISOString());
const trimmed = { ...coach, exercises: { a: { ...coach.exercises.a, solved: 3 } } };
const tm = by(computeMilestones({ ...base, logs: [], stats, coach: trimmed }), 'coach_1');
check('coach: earned but undated when the history no longer holds every solve', tm.earned && tm.earnedAt === undefined);

// Consecutive days.
const run = longestRun(['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08']);
check('longest run of days', run.longest === 4);
check('a 3-day run is dated by its third day', run.reachedOn(3) === '2026-03-03');
check('runs cross month ends', longestRun(['2026-02-27', '2026-02-28', '2026-03-01']).longest === 3);
const cd = computeMilestones({ ...base, logs: [], stats, activeDays: ['2026-03-01', '2026-03-02', '2026-03-03'] });
check('days: 3 in a row earned, 7 not', by(cd, 'days_3').earned && !by(cd, 'days_7').earned && by(cd, 'days_7').progress === '3 / 7');

// Friends: earned from the count; no date is claimed.
const fr = computeMilestones({ ...base, logs: [], stats, friends: 2 });
check('friends: one earned, undated', by(fr, 'friends_1').earned && by(fr, 'friends_1').earnedAt === undefined && by(fr, 'friends_5').progress === '2 / 5');

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
