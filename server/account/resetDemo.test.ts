// The one-time demo reset, against the Firestore emulator and a test Postgres (synthetic data).
// It empties whole collections, so it only runs on the emulator and a throwaway database:
// FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 TEST_DATABASE_URL=postgres://... npx tsx server/account/resetDemo.test.ts
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { Pool } from 'pg';
import { loadMigrations, migrate } from '../db/migrate';
import { resetDemoData, resetDemoWithoutReads, type AuthLike } from './resetDemo';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.TEST_DATABASE_URL) {
  console.log('SKIP: needs FIRESTORE_EMULATOR_HOST and TEST_DATABASE_URL.');
  process.exit(0);
}
const cfg = JSON.parse(readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf8'));
const db = getFirestore(initializeApp({ projectId: cfg.projectId }, 'reset-test'), cfg.firestoreDatabaseId);
const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });

let passed = 0;
const t = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`PASS: ${name}`); };
const has = async (p: string) => (await db.doc(p).get()).exists;
const count = async (sql: string, args: unknown[] = []) => Number((await pool.query(sql, args)).rows[0].n);

const KEEP_EMAILS = ['Dev@Example.com', 'sky@example.com'];
const K = 'zz_keep_dev', S = 'zz_keep_sky', O1 = 'zz_other_1', O2 = 'zz_other_2', G = 'zz_orphan';

function fakeAuth(users: { uid: string; email?: string }[]): AuthLike & { left: () => string[] } {
  let list = [...users];
  return {
    async listUsers(max, token) {
      const start = token ? Number(token) : 0;
      const page = list.slice(start, start + Math.min(max, 2)); // small pages: paging is exercised
      return { users: page, pageToken: start + 2 < list.length ? String(start + 2) : undefined };
    },
    async deleteUser(uid) { list = list.filter(u => u.uid !== uid); },
    left: () => list.map(u => u.uid),
  };
}

async function seed() {
  await db.recursiveDelete(db.collection('academy_topups'));
  for (const uid of [K, S, O1, O2, G]) {
    await db.doc(`users/${uid}`).set({ uid, displayName: uid, elo: 1200, gamesPlayed: 3 });
    await db.doc(`academy/${uid}`).set({ kuro: 50 });
  }
  await db.doc(`users/${K}/friends/${O1}`).set({ since: 1 });
  await db.doc(`users/${O1}/friends/${K}`).set({ since: 1 });
  await db.doc(`game_logs/gl_keep`).set({ userId: K, pgn: '1. e4' });
  await db.doc(`game_logs/gl_other`).set({ userId: O1, pgn: '1. d4' });
  await db.doc('online_matches/m1').set({ whiteId: K, blackId: O1, status: 'completed' });
  await db.doc('online_matches/m2').set({ whiteId: O1, blackId: O2, status: 'in_progress' });
  await db.doc('matchmaking_queue/q1').set({ player: { uid: O2 } });
  await db.doc('rooms/r1').set({ creatorId: K });
  await db.doc('rooms/r1/chat/c1').set({ text: 'hi' });
  await db.doc('tournaments/t1').set({ players: [{ uid: O1 }] });
  await db.doc('admin_audit/a1').set({ action: 'kept' });

  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(pool, loadMigrations(path.join(import.meta.dirname, '..', 'db', 'migrations')));
  for (const uid of [K, S, O1, O2]) await pool.query('INSERT INTO users (uid, display_name) VALUES ($1, $1)', [uid]);
  await pool.query(`INSERT INTO matches (id, status, fen, white_uid, black_uid) VALUES ('m1', 'completed', 'start', $1, $2)`, [K, O1]);
  for (const [p, parent, id] of [['online_matches/m1', 'online_matches', 'm1'], ['rooms/r1', 'rooms', 'r1'], ['rooms/r1/chat/c1', 'rooms/r1/chat', 'c1'], ['other/x', 'other', 'x']]) {
    await pool.query('INSERT INTO live_docs (path, parent, id, data) VALUES ($1, $2, $3, $4)', [p, parent, id, { a: 1 }]);
  }
}

const allUsers = [
  { uid: K, email: 'dev@example.com' }, { uid: S, email: 'SKY@example.com' },
  { uid: O1, email: 'o1@example.com' }, { uid: O2 },
];

await t('refuses when no kept account signs in', async () => {
  await seed();
  const r = await resetDemoData({ db, auth: fakeAuth([{ uid: O1, email: 'o1@example.com' }]), pool, keepEmails: KEEP_EMAILS }, 't1');
  assert.equal(r.status, 'no-kept-account');
  assert.ok(await has(`users/${O1}`));
  assert.ok(await has('online_matches/m1'));
});

await t('refuses when a real payment exists', async () => {
  await db.doc('academy_topups/p1').set({ uid: O1, amount: 100 });
  const auth = fakeAuth(allUsers);
  const r = await resetDemoData({ db, auth, pool, keepEmails: KEEP_EMAILS }, 't2');
  assert.equal(r.status, 'payments-found');
  assert.equal(auth.left().length, 4);
  assert.ok(await has(`users/${O1}`));
  await db.recursiveDelete(db.collection('academy_topups'));
});

await t('keeps the developer and Sky accounts, removes everything else', async () => {
  await seed();
  const auth = fakeAuth(allUsers);
  const r = await resetDemoData({ db, auth, pool, keepEmails: KEEP_EMAILS }, 't3');
  assert.equal(r.status, 'done');
  assert.equal(r.kept, 2);
  assert.equal(r.accountsDeleted, 2);
  assert.ok(r.profilesDeleted >= 1); // the orphan profile (and any left by other tests)
  assert.deepEqual(auth.left().sort(), [K, S].sort());
  // Kept accounts untouched (apart from friend links to deleted players).
  for (const uid of [K, S]) {
    assert.ok(await has(`users/${uid}`));
    assert.equal((await db.doc(`academy/${uid}`).get()).data()?.kuro, 50);
    assert.equal((await db.doc(`users/${uid}`).get()).data()?.elo, 1200);
  }
  assert.ok(await has('game_logs/gl_keep'));
  assert.ok(!(await has(`users/${K}/friends/${O1}`)));
  // Everyone else gone.
  for (const uid of [O1, O2, G]) {
    assert.ok(!(await has(`users/${uid}`)), uid);
    assert.ok(!(await has(`academy/${uid}`)), uid);
  }
  assert.ok(!(await has('game_logs/gl_other')));
  // Games, queue, rooms, brackets gone; audit log kept.
  for (const c of ['online_matches', 'matchmaking_queue', 'rooms', 'tournaments']) {
    assert.equal((await db.collection(c).limit(1).get()).size, 0, c);
  }
  assert.ok(!(await has('rooms/r1/chat/c1')));
  assert.ok(await has('admin_audit/a1'));
  // Postgres.
  assert.equal(await count('SELECT count(*) n FROM users'), 2);
  assert.equal(await count('SELECT count(*) n FROM users WHERE uid = ANY($1)', [[K, S]]), 2);
  assert.equal(await count('SELECT count(*) n FROM matches'), 0);
  assert.equal(await count(`SELECT count(*) n FROM live_docs WHERE path <> 'other/x'`), 0);
  assert.equal(await count(`SELECT count(*) n FROM live_docs WHERE path = 'other/x'`), 1);
  assert.equal(await count(`SELECT count(*) n FROM copy_runs WHERE label = 'live-matches-1' AND finished_at IS NOT NULL`), 1);
});

await t('runs only once per label', async () => {
  await db.doc('online_matches/new').set({ status: 'in_progress' });
  const r = await resetDemoData({ db, auth: fakeAuth(allUsers), pool, keepEmails: KEEP_EMAILS }, 't3');
  assert.equal(r.status, 'already-done');
  assert.ok(await has('online_matches/new'));
  await db.doc('online_matches/new').delete();
});

await t('without reads: removes other sign-ins, profiles, wallets, usernames and games by path', async () => {
  await seed();
  await pool.query('INSERT INTO usernames (name, uid) VALUES ($1, $2), ($3, $4)', ['otherone', O1, 'devname', K]);
  await db.doc('usernames/otherone').set({ uid: O1 });
  await db.doc('usernames/devname').set({ uid: K });
  const auth = fakeAuth(allUsers);
  const r = await resetDemoWithoutReads({ db, auth, pool, keepEmails: KEEP_EMAILS }, 'nr1');
  assert.equal(r.status, 'done');
  assert.equal(r.kept, 2);
  assert.deepEqual(auth.left().sort(), [K, S].sort());
  for (const uid of [K, S]) {
    assert.ok(await has(`users/${uid}`));
    assert.equal((await db.doc(`academy/${uid}`).get()).data()?.kuro, 50);
  }
  for (const uid of [O1, O2]) { assert.ok(!(await has(`users/${uid}`)), uid); assert.ok(!(await has(`academy/${uid}`)), uid); }
  assert.ok(!(await has(`users/${K}/friends/${O1}`)));
  assert.ok(!(await has('usernames/otherone')));
  assert.ok(await has('usernames/devname'));
  assert.ok(!(await has('online_matches/m1')));   // known from Postgres
  assert.ok(await has('admin_audit/a1'));
  assert.equal(await count('SELECT count(*) n FROM users'), 2);
  assert.equal(await count(`SELECT count(*) n FROM live_docs WHERE path <> 'other/x'`), 0);
  // The full run still has work to do, so the marker stays open.
  assert.equal(await count(`SELECT count(*) n FROM copy_runs WHERE label = 'reset-demo-nr1' AND finished_at IS NULL`), 1);
  const full = await resetDemoData({ db, auth, pool, keepEmails: KEEP_EMAILS }, 'nr1');
  assert.equal(full.status, 'done');
  assert.ok(!(await has(`users/${G}`)));          // the orphan profile goes in the full run
  assert.ok(await has(`users/${K}`));
});

await t('without reads: a Firestore that never answers does not stop sign-ins and Postgres', async () => {
  await seed();
  const auth = fakeAuth(allUsers);
  const stuck = { batch: () => ({ delete() { return this; }, commit: () => new Promise(() => undefined) }), doc: (p: string) => db.doc(p) } as any;
  const logs: string[] = [];
  const r = await resetDemoWithoutReads({ db: stuck, auth, pool, keepEmails: KEEP_EMAILS, firestoreTimeoutMs: 200, log: m => logs.push(m) }, 'nr2');
  assert.equal(r.status, 'done');
  assert.deepEqual(auth.left().sort(), [K, S].sort());
  assert.equal(await count('SELECT count(*) n FROM users'), 2);
  assert.ok(logs.some(l => l.includes('Firestore step skipped')), logs.join('\n'));
});

await pool.end();
console.log(`resetDemo: ${passed} passed`);
