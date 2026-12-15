// Online results copied to Postgres after the Firestore save (step 1 of leaving Firestore).
// Needs the Firestore emulator and a throwaway Postgres:
// FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 TEST_DATABASE_URL=postgres://... npx tsx server/ratings/postgresMirror.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { Pool } from 'pg';
import path from 'node:path';
import { loadMigrations, migrate } from '../db/migrate';
import { firestoreRatings } from './firestoreRatings';
import { withPostgresMirror } from './postgresMirror';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.TEST_DATABASE_URL) {
  console.log('SKIP: needs FIRESTORE_EMULATOR_HOST and TEST_DATABASE_URL.');
  process.exit(0);
}
const cfg = JSON.parse(readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf8'));
const db = getFirestore(initializeApp({ projectId: cfg.projectId }, 'mirror-test'), cfg.firestoreDatabaseId);
const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });

let passed = 0;
const t = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`PASS: ${name}`); };
const run = Date.now().toString(36);
const W = `mw-${run}`, B = `mb-${run}`, F = `mf-${run}`;
const row = async (uid: string) => (await pool.query(
  `SELECT elo_rapid, elo_blitz, wins, losses, draws, games_played, respect_points, display_name, profile->>'honorRank' AS rank
     FROM users WHERE uid = $1`, [uid])).rows[0];

await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
await migrate(pool, loadMigrations(path.join(import.meta.dirname, '..', 'db', 'migrations')));

await db.doc(`users/${W}`).set({ uid: W, displayName: 'White', elo: 800, gamesPlayed: 0, respectPoints: 100 });
await db.doc(`users/${B}`).set({ uid: B, displayName: 'Black', elo: 800, gamesPlayed: 0, respectPoints: 100 });
await db.doc(`users/${F}`).set({ uid: F, displayName: 'Founder', elo: 9999, gamesPlayed: 5 });
// White already has a Postgres row with a profile; Black has none yet.
await pool.query(`INSERT INTO users (uid, display_name, username) VALUES ($1, 'White PG', 'whitepg')`, [W]);

const logs: string[] = [];
const writer = withPostgresMirror(firestoreRatings(db, async (uid) => uid === F), pool, (m) => logs.push(m));

await t('a result lands in Postgres with the same numbers as Firestore', async () => {
  const r = await writer.save({ matchId: `g1-${run}`, whiteUid: W, blackUid: B, winner: 'w', ending: 'resign' });
  assert.ok(r && !r.alreadySaved);
  for (const uid of [W, B]) {
    const f = (await db.doc(`users/${uid}`).get()).data()!;
    const p = await row(uid);
    assert.ok(p, `${uid} has a Postgres row`);
    assert.deepEqual([p.elo_rapid, p.elo_blitz, p.wins, p.losses, p.games_played, p.respect_points, p.rank],
      [f.elo, f.elo, f.wins ?? 0, f.losses ?? 0, f.gamesPlayed, f.respectPoints, f.honorRank], uid);
  }
  assert.equal((await row(W)).display_name, 'White PG');   // an existing profile is kept
  assert.equal((await row(B)).display_name, 'Black');      // a new row takes the Firestore name
});

await t('the same game saved again changes nothing in either store', async () => {
  const before = await row(W);
  const r = await writer.save({ matchId: `g1-${run}`, whiteUid: W, blackUid: B, winner: 'w', ending: 'resign' });
  assert.ok(r?.alreadySaved);
  assert.deepEqual(await row(W), before);
});

await t('a founder keeps fixed stats in Postgres too; the opponent is copied', async () => {
  await writer.save({ matchId: `g2-${run}`, whiteUid: F, blackUid: B, winner: 'b', ending: 'execute' });
  assert.equal(await row(F), undefined);
  const f = (await db.doc(`users/${B}`).get()).data()!;
  assert.equal((await row(B)).elo_rapid, f.elo);
  assert.equal((await row(B)).games_played, 2);
});

await t('a Postgres failure is logged and the Firestore result still stands', async () => {
  const broken = { query: async () => { throw Object.assign(new Error('down'), { code: 'ECONNREFUSED' }); } };
  const w2 = withPostgresMirror(firestoreRatings(db), broken, (m) => logs.push(m));
  const r = await w2.save({ matchId: `g3-${run}`, whiteUid: W, blackUid: B, winner: 'draw', ending: 'draw' });
  assert.ok(r && !r.alreadySaved);
  assert.equal((await db.doc(`users/${W}`).get()).get('draws'), 1);
  assert.ok(logs.some((l) => l.includes('Postgres copy failed') && l.includes('ECONNREFUSED')), logs.join('\n'));
});

await pool.end();
console.log(`postgresMirror: ${passed} passed`);
