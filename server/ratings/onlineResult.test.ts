// Run with: npx tsx server/ratings/onlineResult.test.ts
import assert from 'node:assert/strict';
import { onlineResult, ratingEligible, endingFor, isAccountUid } from './onlineResult';
import { gameOutcome, SPARE_STAKE } from '../../src/utils/rating';

let passed = 0;
const t = (name: string, fn: () => void) => { fn(); passed++; console.log(`PASS: ${name}`); };

const fresh = {};
t('a new pair: the winner gains what the loser loses', () => {
  const r = onlineResult({ white: fresh, black: fresh, winner: 'w', ending: 'execute' });
  assert.equal(r.white.ratingDelta, 20);
  assert.equal(r.black.ratingDelta, -20);
  assert.equal(r.white.fields.elo, 820);
  assert.equal(r.black.fields.elo, 780);
  assert.deepEqual([r.white.fields.wins, r.white.fields.losses, r.white.fields.gamesPlayed], [1, 0, 1]);
  assert.deepEqual([r.black.fields.wins, r.black.fields.losses, r.black.fields.gamesPlayed], [0, 1, 1]);
});
t('ratings come from the stored numbers, not from anything a player sent', () => {
  const r = onlineResult({ white: { elo: 1500, gamesPlayed: 80 }, black: { elo: 900, gamesPlayed: 80 }, winner: 'b', ending: 'resign' });
  const expected = gameOutcome({ own: 900, opponent: 1500, score: 1, gamesPlayed: 80, ending: 'resign' }).elo;
  assert.equal(r.black.ratingDelta, expected);
  assert.ok(r.black.ratingDelta > 15);
});
t('sparing softens both changes', () => {
  const ex = onlineResult({ white: fresh, black: fresh, winner: 'w', ending: 'execute' });
  const sp = onlineResult({ white: fresh, black: fresh, winner: 'w', ending: 'spare' });
  assert.equal(sp.white.ratingDelta, Math.round(ex.white.ratingDelta * SPARE_STAKE));
  assert.equal(sp.white.fields.merciesGranted, 1);
  assert.equal(sp.white.respectDelta, 25);
  assert.equal(ex.white.fields.executions, 1);
});
t('a draw: one draw each, +3 respect, no swing between equals', () => {
  const r = onlineResult({ white: fresh, black: fresh, winner: 'draw', ending: 'draw' });
  assert.equal(r.white.fields.draws, 1);
  assert.equal(r.black.fields.draws, 1);
  assert.equal(r.white.ratingDelta, 0);
  assert.equal(r.white.respectDelta, 3);
});
t('the rating never drops below 100', () => {
  const r = onlineResult({ white: { elo: 110 }, black: { elo: 110 }, winner: 'b', ending: 'execute' });
  assert.equal(r.white.fields.elo, 100);
  assert.equal(r.white.ratingDelta, -10);
});
t('counters add to what is stored; bad stored values are read as zero', () => {
  const r = onlineResult({ white: { wins: 4, gamesPlayed: 9, respectPoints: 140 }, black: { wins: 'x', gamesPlayed: -3 }, winner: 'w', ending: 'timeout' });
  assert.equal(r.white.fields.wins, 5);
  assert.equal(r.white.fields.gamesPlayed, 10);
  assert.equal(r.white.fields.respectPoints, 140);
  assert.equal(r.black.fields.gamesPlayed, 1);
  assert.ok(r.white.fields.honorRank.length > 0);
});
t('endings', () => {
  assert.equal(endingFor('checkmate', 'w'), 'execute');
  assert.equal(endingFor('spare', 'w'), 'spare');
  assert.equal(endingFor('resignation', 'b'), 'resign');
  assert.equal(endingFor('timeout', 'b'), 'timeout');
  assert.equal(endingFor('abandoned', 'w'), 'abandon');
  assert.equal(endingFor('stalemate', 'draw'), 'draw');
});
t('only real accounts', () => {
  assert.ok(isAccountUid('abc123'));
  for (const u of ['', 'guest_1', 'bot_ali', undefined, 'a/b', 'x'.repeat(200)]) assert.ok(!isAccountUid(u));
});
const ok = { whiteUid: 'a', blackUid: 'b', verifiedJoined: new Set(['a', 'b']), fromOpening: true, pliesPlayed: 2 };
t('eligible: two signed-in players who both joined and both moved', () => assert.ok(ratingEligible(ok)));
t('not eligible: a seat named by a browser without that player joining', () =>
  assert.ok(!ratingEligible({ ...ok, verifiedJoined: new Set(['a']) })));
t('not eligible: a game rebuilt mid-way from a browser\'s position', () => assert.ok(!ratingEligible({ ...ok, fromOpening: false })));
t('not eligible: fewer than one move each', () => assert.ok(!ratingEligible({ ...ok, pliesPlayed: 1 })));
t('not eligible: playing yourself, guests', () => {
  assert.ok(!ratingEligible({ ...ok, blackUid: 'a' }));
  assert.ok(!ratingEligible({ ...ok, blackUid: 'guest_x', verifiedJoined: new Set(['a', 'guest_x']) }));
});
console.log(`\nResults: ${passed} passed, 0 failed.`);
