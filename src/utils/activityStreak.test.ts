// Run with: npx tsx src/utils/activityStreak.test.ts
import { activeDaysFrom, computeActivityStreak, daysBetween, shiftDay } from './activityStreak';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

const TODAY = '2026-11-20';
const days = (...offsets: number[]) => offsets.map(o => shiftDay(TODAY, o));

check('day arithmetic crosses month and year ends', shiftDay('2026-01-01', -1) === '2025-12-31' && shiftDay('2026-02-28', 1) === '2026-03-01');
check('daysBetween counts whole days', daysBetween('2026-11-13', '2026-11-20') === 7);

check('no activity: no streak', computeActivityStreak([], TODAY).length === 0);

check('active today, nothing before: streak of 1', computeActivityStreak(days(0), TODAY).length === 1);

const run5 = computeActivityStreak(days(0, -1, -2, -3, -4), TODAY);
check('five days in a row: streak of 5', run5.length === 5 && run5.graceDay === null);

check('today empty does not break a streak yet', computeActivityStreak(days(-1, -2, -3), TODAY).length === 3);
check('today empty: the player can still keep it (daysToKeep 1)', computeActivityStreak(days(-1), TODAY).daysToKeep === 1);
check('active today: nothing left to do today', computeActivityStreak(days(0), TODAY).daysToKeep === 0);

// A single missed day between two active days is forgiven
const gap = computeActivityStreak(days(0, -1, -3, -4), TODAY); // -2 missed
check('one missed day in a streak is forgiven', gap.length === 5 && gap.graceDay === days(-2)[0], JSON.stringify(gap));
check('after using the grace day, the next one is not available for a week', gap.graceAvailable === false);

// Two missed days in a row end the streak
const two = computeActivityStreak(days(0, -1, -4, -5), TODAY); // -2, -3 missed
check('two missed days in a row end the streak', two.length === 2, JSON.stringify(two));

// A second miss within seven days of a forgiven one ends the streak
const tooClose = computeActivityStreak(days(0, -1, -3, -5, -6), TODAY); // misses at -2 and -4 (two apart)
check('second miss within a week of the first ends the streak', tooClose.length === 4 && tooClose.graceDay === days(-2)[0], JSON.stringify(tooClose));

// A second miss exactly a week after the first is forgiven
const exactlyWeek = computeActivityStreak(days(0, -1, -3, -4, -5, -6, -7, -8, -10, -11), TODAY); // misses at -2 and -9
check('misses exactly seven days apart: both forgiven', exactlyWeek.length === 12, JSON.stringify(exactlyWeek));

// Grace is available again once the forgiven day is over a week old
const aged = computeActivityStreak(days(0, -1, -2, -3, -4, -5, -6, -7, -9, -10, -11, -12), TODAY); // miss at -8, eight days before today
check('a forgiven day eight days ago leaves the grace available', aged.graceAvailable === true && aged.graceDay === days(-8)[0], JSON.stringify(aged));
const fresh = computeActivityStreak(days(0, -1, -3), TODAY); // miss at -2, two days ago
check('a forgiven day two days ago means no grace right now', fresh.graceAvailable === false && fresh.graceDay === days(-2)[0], JSON.stringify(fresh));
check('no recent grace: available', computeActivityStreak(days(-8, -9, -10), TODAY).graceAvailable === true);

// Only yesterday is empty: the streak continues because today is not over
check('a single old day with nothing since is no streak', computeActivityStreak(days(-9), TODAY).length === 0);

// Activity sources
const fromLogs = activeDaysFrom([new Date(2026, 10, 20, 9).getTime(), new Date(2026, 10, 20, 22).getTime(), new Date(2026, 10, 18, 12).getTime()], ['2026-11-19']);
check('two games on one day count as one day', fromLogs.size === 3 && fromLogs.has('2026-11-20') && fromLogs.has('2026-11-19') && fromLogs.has('2026-11-18'));

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
