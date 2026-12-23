// Account deletion against the Firestore emulator (synthetic players only).
// Run with: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 npx tsx server/account/deleteAccount.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { deleteAccountData, deleteAccountRows, DELETED_NAME } from './deleteAccount';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.log('SKIP: FIRESTORE_EMULATOR_HOST is not set (needs the Firestore emulator).');
  process.exit(0);
}
const cfg = JSON.parse(readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf8'));
const db = getFirestore(initializeApp({ projectId: cfg.projectId }, 'delete-test'), cfg.firestoreDatabaseId);

let passed = 0;
const t = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`PASS: ${name}`); };
const run = Date.now().toString(36);
const A = `zzdel_a_${run}`, B = `zzdel_b_${run}`, C = `zzdel_c_${run}`;
const has = async (path: string) => (await db.doc(path).get()).exists;

async function seed() {
  const player = (uid: string) => ({ uid, displayName: uid.toUpperCase(), photoURL: 'https://x/p.png', elo: 900 });
  await db.doc(`users/${A}`).set({ uid: A, displayName: 'Alice', elo: 900 });
  await db.doc(`users/${A}/private/contact`).set({ email: 'a@example.com' });
  await db.doc(`users/${A}/friends/${B}`).set({ since: 1 });
  await db.doc(`users/${B}`).set({ uid: B, displayName: 'Bob' });
  await db.doc(`users/${B}/friends/${A}`).set({ since: 1 });
  await db.doc(`users/${B}/friends/${C}`).set({ since: 1 });
  await db.doc(`usernames/zzdel${run}`).set({ uid: A, createdAt: 1 });
  await db.doc(`academy/${A}`).set({ kuro: 120 });
  await db.doc(`avatar_images/${A}`).set({ type: 'image/webp', base64: 'AAAA', bytes: 3, version: 1 });
  await db.doc(`academy/${A}/ledger/e1`).set({ amount: 120 });
  await db.doc(`academy_topups/pay_${run}`).set({ uid: A, amount: 100, paymentIntent: 'pi_x' });
  await db.doc(`friend_requests/fr_${run}`).set({ fromUserId: A, toUserId: C });
  await db.doc(`friend_requests/fr2_${run}`).set({ fromUserId: C, toUserId: A });
  await db.doc(`friend_requests/fr3_${run}`).set({ fromUserId: B, toUserId: C });
  await db.doc(`direct_messages/${A}_${B}`).set({ last: 'hi' });
  await db.doc(`direct_messages/${A}_${B}/messages/m1`).set({ text: 'hi' });
  await db.doc(`game_logs/gl_${run}`).set({ userId: A, pgn: '1. e4' });
  await db.doc(`feedbacks/fb_${run}`).set({ userId: A, userEmail: 'a@example.com', message: 'x' });
  await db.doc(`authored_puzzles/pz_${run}`).set({ authorUid: A, fen: '8/8/8/8/8/8/8/8 w - - 0 1' });
  await db.doc(`matchmaking_queue/ticket_${A}_${run}`).set({ player: player(A), status: 'waiting' });
  await db.doc(`rooms/room_${run}`).set({ creatorId: A, opponentId: B });
  await db.doc(`online_matches/om_${run}`).set({ status: 'completed', whiteId: A, blackId: B, whitePlayer: player(A), blackPlayer: player(B), moves: ['e4', 'e5'] });
  await db.doc(`tournaments/tn_${run}`).set({ status: 'completed', players: [player(A), player(B)], matches: [{ id: 'm1', player1: player(A), player2: player(B), winner: A }] });
}

await seed();
const summary = await deleteAccountData(db, A);

await t('the profile and its private contact are gone', async () => {
  assert.equal(await has(`users/${A}`), false);
  assert.equal(await has(`users/${A}/private/contact`), false);
  assert.equal(await has(`users/${A}/friends/${B}`), false);
});
await t('the uploaded profile picture is gone', async () => {
  assert.equal(await has(`avatar_images/${A}`), false);
  assert.equal(summary.deleted.avatar, 1);
});
await t('the KÛRO wallet and its ledger are gone', async () => {
  assert.equal(await has(`academy/${A}`), false);
  assert.equal(await has(`academy/${A}/ledger/e1`), false);
});
await t('the username, requests, logs, feedback, puzzles, tickets and rooms are gone', async () => {
  for (const p of [`usernames/zzdel${run}`, `friend_requests/fr_${run}`, `friend_requests/fr2_${run}`, `game_logs/gl_${run}`,
    `feedbacks/fb_${run}`, `authored_puzzles/pz_${run}`, `matchmaking_queue/ticket_${A}_${run}`, `rooms/room_${run}`]) {
    assert.equal(await has(p), false, p);
  }
});
await t('the friend no longer lists the player; the conversation is gone', async () => {
  assert.equal(await has(`users/${B}/friends/${A}`), false);
  assert.equal(await has(`direct_messages/${A}_${B}`), false);
  assert.equal(await has(`direct_messages/${A}_${B}/messages/m1`), false);
});
await t('other players keep their own data', async () => {
  assert.equal(await has(`users/${B}`), true);
  assert.equal(await has(`users/${B}/friends/${C}`), true);
  assert.equal(await has(`friend_requests/fr3_${run}`), true);
});
await t('the finished game stays for the opponent, without the name or picture', async () => {
  const g = (await db.doc(`online_matches/om_${run}`).get()).data()!;
  assert.equal(g.whitePlayer.displayName, DELETED_NAME);
  assert.equal(g.whitePlayer.photoURL, undefined);
  assert.equal(g.blackPlayer.displayName, B.toUpperCase());
  assert.deepEqual(g.moves, ['e4', 'e5']);
});
await t('the tournament keeps its bracket, without the name', async () => {
  const tn = (await db.doc(`tournaments/tn_${run}`).get()).data()!;
  assert.equal(tn.players[0].displayName, DELETED_NAME);
  assert.equal(tn.players[1].displayName, B.toUpperCase());
  assert.equal(tn.matches[0].player1.displayName, DELETED_NAME);
  assert.equal(tn.matches[0].winner, A);
});
await t('payment records are kept for accounting (no name or email in them)', async () => {
  const p = (await db.doc(`academy_topups/pay_${run}`).get()).data()!;
  assert.equal(p.amount, 100);
  assert.equal(Object.keys(p).some(k => /name|email/i.test(k)), false);
});
await t('the summary counts what happened', async () => {
  assert.equal(summary.deleted.profile, 1);
  assert.equal(summary.deleted.academy, 1);
  assert.equal(summary.anonymized.onlineGames, 1);
  assert.equal(summary.anonymized.tournaments, 1);
});
await t('running it again is harmless', async () => {
  const again = await deleteAccountData(db, A);
  assert.equal(again.deleted.profile, 0);
  assert.equal(await has(`users/${B}`), true);
});
await t('a bad uid is refused', async () => {
  await assert.rejects(deleteAccountData(db, ''));
  await assert.rejects(deleteAccountData(db, 'a/b'));
});
await t('the Postgres copy is cleaned in one transaction', async () => {
  const calls: string[] = [];
  const client = { query: async (sql: string) => { calls.push(sql.split(' ')[0] + (sql.includes('users') ? ' users' : sql.includes('feedbacks') ? ' feedbacks' : sql.includes('fair_play') ? ' fair_play' : '')); return { rowCount: 1 }; }, release: () => calls.push('release') };
  assert.equal(await deleteAccountRows({ connect: async () => client }, A), 1);
  assert.deepEqual(calls, ['BEGIN', 'DELETE feedbacks', 'DELETE fair_play', 'DELETE', 'DELETE', 'UPDATE', 'UPDATE', 'DELETE users', 'COMMIT', 'release']);
  const failing = { query: async (sql: string) => { calls.push(sql); if (sql.includes('users')) throw new Error('boom'); return { rowCount: 0 }; }, release: () => calls.push('release') };
  calls.length = 0;
  await assert.rejects(deleteAccountRows({ connect: async () => failing }, A));
  assert.ok(calls.includes('ROLLBACK') && calls.at(-1) === 'release');
});

// clean up the other synthetic players
for (const p of [`users/${B}`, `online_matches/om_${run}`, `tournaments/tn_${run}`, `academy_topups/pay_${run}`, `friend_requests/fr3_${run}`]) {
  await db.recursiveDelete(db.doc(p));
}
console.log(`\n${passed} passed, 0 failed`);
process.exit(0);
