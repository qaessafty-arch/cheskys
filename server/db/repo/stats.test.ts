import assert from 'node:assert/strict';
import path from 'node:path';
import { Pool } from 'pg';
import { loadMigrations, migrate } from '../migrate';
import { InvalidInput } from './access';
import { applyOwnStats, getOwnStats, listLeaderboard, rankForScore, NotFound, TooSoon } from './stats';

const bad = (p: Promise<unknown>) => assert.rejects(p, (e: unknown) => e instanceof InvalidInput);
const back = (pool: Pool, uid: string) =>
  pool.query("UPDATE users SET stats_updated_at = now() - interval '6 seconds' WHERE uid = $1", [uid]);

async function run(pool: Pool) {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, loadMigrations(path.join(import.meta.dirname, '..', 'migrations')));
  await pool.query(`INSERT INTO users (uid, display_name, elo_blitz, elo_rapid, elo_bullet, respect_points) VALUES
    ('alice','Alice',1200,1200,1200,100), ('bob','Bob',1300,1300,1300,40), ('low','Low',120,120,120,10)`);
  const alice = { uid: 'alice' };

  // Reading and the shapes a step must have.
  const start = await getOwnStats(pool, alice);
  assert.equal(start.elo, 1200);
  assert.equal(start.gamesPlayed, 0);
  await assert.rejects(getOwnStats(pool, { uid: 'ghost' }), (e: unknown) => e instanceof NotFound);
  await bad(applyOwnStats(pool, alice, { elo: 51, wins: 1, gamesPlayed: 1 }));
  await bad(applyOwnStats(pool, alice, { elo: 10 }));
  await bad(applyOwnStats(pool, alice, { wins: 2, gamesPlayed: 1 }));
  await bad(applyOwnStats(pool, alice, { wins: 1, losses: 1, gamesPlayed: 1 }));
  await bad(applyOwnStats(pool, alice, { elo: -5, wins: 1, gamesPlayed: 1 }));
  await bad(applyOwnStats(pool, alice, { elo: 5, losses: 1, gamesPlayed: 1 }));
  await bad(applyOwnStats(pool, alice, { elo: 1.5, wins: 1, gamesPlayed: 1 }));
  await bad(applyOwnStats(pool, alice, { executions: -1 }));
  // The rating and record belong to the game server: even an honest one-game step is refused.
  await bad(applyOwnStats(pool, alice, { elo: 12, wins: 1, gamesPlayed: 1 }));
  await bad(applyOwnStats(pool, alice, { losses: 1, gamesPlayed: 1 }));
  await bad(applyOwnStats(pool, alice, { draws: 1, gamesPlayed: 1 }));

  // An Execute moves Respect and the counter, never the rating; a second step within 5 seconds waits.
  const won = await applyOwnStats(pool, alice, { respectPoints: 5, executions: 1 });
  assert.deepEqual([won.elo, won.respectPoints, won.wins, won.gamesPlayed, won.executions], [1200, 105, 0, 0, 1]);
  const { rows: [r] } = await pool.query("SELECT elo_blitz, elo_bullet, profile->>'honorRank' AS hr FROM users WHERE uid = 'alice'");
  assert.deepEqual([r.elo_blitz, r.elo_bullet], [1200, 1200]);
  assert.equal(r.hr, won.honorRank);
  await assert.rejects(applyOwnStats(pool, alice, { respectPoints: 1 }), (e: unknown) => e instanceof TooSoon);
  // A step with no change never waits and changes nothing.
  assert.equal((await applyOwnStats(pool, alice, {})).elo, 1200);
  await back(pool, 'alice');
  const spared = await applyOwnStats(pool, alice, { respectPoints: 25, merciesGranted: 1 });
  assert.deepEqual([spared.elo, spared.respectPoints, spared.gamesPlayed, spared.merciesGranted], [1200, 130, 0, 1]);

  // Floor: respect never below 0; the rating is untouched.
  const low = await applyOwnStats(pool, { uid: 'low' }, { respectPoints: -50 });
  assert.deepEqual([low.elo, low.respectPoints], [120, 0]);
  // Games reach the boards through the game server; stand in for it here.
  await pool.query("UPDATE users SET games_played = CASE uid WHEN 'alice' THEN 2 WHEN 'low' THEN 1 END WHERE uid IN ('alice','low')");

  // Boards: public, not guests, not built-in rows; the rating board needs a game.
  await pool.query(`INSERT INTO users (uid, display_name, respect_points, games_played, is_guest) VALUES ('guest','G',999,5,true)`);
  await pool.query(`INSERT INTO users (uid, display_name, respect_points, games_played, is_public) VALUES ('hidden','H',999,5,false)`);
  await pool.query(`INSERT INTO users (uid, display_name, respect_points, games_played) VALUES ('gm_x','GM',999,5)`);
  const byElo = await listLeaderboard(pool, 'elo', 50);
  assert.deepEqual(byElo.map((p) => p.uid), ['alice', 'low']);
  assert.equal(byElo[0].displayName, 'Alice');
  assert.equal(byElo[0].gamesPlayed, 2);
  const byRespect = await listLeaderboard(pool, 'respect', 50);
  assert.deepEqual(byRespect.map((p) => p.uid), ['alice', 'bob', 'low']);
  assert.equal((await listLeaderboard(pool, 'respect', 1)).length, 1);
  // Equal scores: uids in byte order ('Zed' before 'abe'), like Firestore, on any server locale.
  await pool.query(`INSERT INTO users (uid, display_name, respect_points, games_played) VALUES ('abe','A',7,1), ('Zed','Z',7,1)`);
  const tied = (await listLeaderboard(pool, 'respect', 50)).map((p) => p.uid).filter((u) => u === 'abe' || u === 'Zed');
  assert.deepEqual(tied, ['Zed', 'abe']);
  await pool.query(`DELETE FROM users WHERE uid IN ('abe','Zed')`);
  assert.equal(await rankForScore(pool, 'elo', 1212), 1);
  assert.equal(await rankForScore(pool, 'elo', 500), 2);
  assert.equal(await rankForScore(pool, 'respect', 50), 2);
  await bad(rankForScore(pool, 'elo', Number.NaN));
}

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  console.log('stats.test: TEST_DATABASE_URL not set, skipped');
} else {
  const pool = new Pool({ connectionString: url, ssl: process.env.PGSSL === 'disable' ? false : undefined });
  try {
    await run(pool);
    console.log('stats.test: ok');
  } finally {
    await pool.end();
  }
}
