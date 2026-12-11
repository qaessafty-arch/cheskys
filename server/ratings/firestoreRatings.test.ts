// Saving online results with the Admin SDK, against the Firestore emulator.
// Run with: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 npx tsx server/ratings/firestoreRatings.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { firestoreRatings } from './firestoreRatings';
import { PLAY_REWARD, DAILY_PLAY_CAP } from '../../src/academy/economy';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.log('SKIP: FIRESTORE_EMULATOR_HOST is not set (needs the Firestore emulator).');
  process.exit(0);
}
const cfg = JSON.parse(readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf8'));
const db = getFirestore(initializeApp({ projectId: cfg.projectId }, 'ratings-test'), cfg.firestoreDatabaseId);

let passed = 0;
const t = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`PASS: ${name}`); };
const run = Date.now().toString(36);
const W = `rw-${run}`, B = `rb-${run}`, F = `rf-${run}`;

(async () => {
  await db.doc(`users/${W}`).set({ uid: W, displayName: 'White', elo: 800, gamesPlayed: 0, wins: 0, respectPoints: 100 });
  await db.doc(`users/${B}`).set({ uid: B, displayName: 'Black', elo: 800, gamesPlayed: 0, losses: 0, respectPoints: 100 });
  await db.doc(`users/${F}`).set({ uid: F, displayName: 'Founder', elo: 9999, gamesPlayed: 5 });
  const writer = firestoreRatings(db, async (uid) => uid === F);

  await t('a win is saved for both players from their stored ratings', async () => {
    const r = await writer.save({ matchId: `m1-${run}`, whiteUid: W, blackUid: B, winner: 'w', ending: 'resign' });
    assert.ok(r && !r.alreadySaved);
    assert.equal(r!.white.ratingDelta, 20);
    const w = (await db.doc(`users/${W}`).get()).data()!;
    const b = (await db.doc(`users/${B}`).get()).data()!;
    assert.deepEqual([w.elo, w.wins, w.gamesPlayed, w.respectPoints], [820, 1, 1, 105]);
    assert.deepEqual([b.elo, b.losses, b.gamesPlayed, b.respectPoints], [780, 1, 1, 100]);
  });
  await t('the same game is never counted twice', async () => {
    const r = await writer.save({ matchId: `m1-${run}`, whiteUid: W, blackUid: B, winner: 'w', ending: 'resign' });
    assert.ok(r?.alreadySaved);
    assert.equal((await db.doc(`users/${W}`).get()).get('elo'), 820);
  });
  await t('a game record is kept, server-side', async () => {
    const g = (await db.doc(`rated_games/m1-${run}`).get()).data()!;
    assert.equal(g.winner, 'w');
    assert.equal(g.white.uid, W);
  });
  await t('two saves at once still count once', async () => {
    const id = `m2-${run}`;
    const before = (await db.doc(`users/${B}`).get()).get('elo');
    await Promise.all([1, 2, 3].map(() => writer.save({ matchId: id, whiteUid: W, blackUid: B, winner: 'b', ending: 'execute' })));
    const after = (await db.doc(`users/${B}`).get()).get('elo');
    assert.ok(after > before && after - before <= 50, `${before} -> ${after}`);
    assert.equal((await db.doc(`users/${B}`).get()).get('gamesPlayed'), 2);
  });
  await t('a founder keeps fixed stats; the opponent is still saved', async () => {
    const r = await writer.save({ matchId: `m3-${run}`, whiteUid: F, blackUid: W, winner: 'w', ending: 'execute' });
    assert.equal(r!.white.saved, false);
    assert.equal((await db.doc(`users/${F}`).get()).get('elo'), 9999);
    assert.equal((await db.doc(`users/${W}`).get()).get('gamesPlayed'), 3);
  });
  await t('rated games pay KÛRO with the game: a win, a draw, never twice', async () => {
    const acad = async (uid: string) => (await db.doc(`academy/${uid}`).get()).data() ?? { kuro: 0 };
    // W won m1 (+10), lost m2 and m3 (a loss pays nothing); B won m2, saved once.
    assert.equal((await acad(W)).kuro, PLAY_REWARD.win);
    assert.equal((await acad(B)).kuro, PLAY_REWARD.win);
    const r = await writer.save({ matchId: `md-${run}`, whiteUid: W, blackUid: B, winner: 'draw', ending: 'draw' });
    assert.equal(r!.white.kuro, PLAY_REWARD.draw);
    assert.equal((await acad(W)).kuro, PLAY_REWARD.win + PLAY_REWARD.draw);
    const again = await writer.save({ matchId: `md-${run}`, whiteUid: W, blackUid: B, winner: 'draw', ending: 'draw' });
    assert.ok(again!.alreadySaved);
    assert.equal((await acad(W)).kuro, PLAY_REWARD.win + PLAY_REWARD.draw);
    const entries = await db.collection(`academy/${W}/ledger`).where('reason', '==', 'game').get();
    assert.equal(entries.size, 2);
  });
  await t('play pay stops at the daily cap', async () => {
    const X = `rx-${run}`, Y = `ry-${run}`;
    await db.doc(`users/${X}`).set({ uid: X, elo: 800 });
    await db.doc(`users/${Y}`).set({ uid: Y, elo: 800 });
    let paid = 0;
    for (let i = 0; i < 10; i++) paid += (await writer.save({ matchId: `cap${i}-${run}`, whiteUid: X, blackUid: Y, winner: 'w', ending: 'resign' }))!.white.kuro ?? 0;
    assert.equal(paid, DAILY_PLAY_CAP);
    assert.equal((await db.doc(`academy/${X}`).get()).get('kuro'), DAILY_PLAY_CAP);
  });
  await t('a missing profile saves nothing', async () => {
    assert.equal(await writer.save({ matchId: `m4-${run}`, whiteUid: W, blackUid: `nobody-${run}`, winner: 'w', ending: 'resign' }), null);
    assert.equal((await db.doc(`rated_games/m4-${run}`).get()).exists, false);
  });
  await t('bad ids and guests are refused before any read', async () => {
    assert.equal(await writer.save({ matchId: 'a/b', whiteUid: W, blackUid: B, winner: 'w', ending: 'resign' }), null);
    assert.equal(await writer.save({ matchId: `m5-${run}`, whiteUid: W, blackUid: 'guest_x', winner: 'w', ending: 'resign' }), null);
    assert.equal(await writer.save({ matchId: `m6-${run}`, whiteUid: W, blackUid: W, winner: 'w', ending: 'resign' }), null);
  });
  console.log(`\nResults: ${passed} passed, 0 failed.`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
