// Run with: npx tsx server/leaderboard/params.test.ts
import assert from 'node:assert/strict';
import { leaderboardMode, leaderboardPeriod } from './params';

for (const m of ['bullet', 'blitz', 'rapid', 'classical', 'puzzle', 'daily']) assert.equal(leaderboardMode(m), m);
for (const bad of [undefined, '', 'x1', 'BLITZ', 'a'.repeat(5000), ['blitz', 'rapid'], { mode: 'blitz' }]) {
  assert.equal(leaderboardMode(bad), 'blitz', String(bad));
  assert.equal(leaderboardPeriod(bad), 'all', String(bad));
}
assert.equal(leaderboardPeriod('week'), 'week');
console.log('leaderboard params tests passed');
