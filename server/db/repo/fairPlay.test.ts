import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Pool } from 'pg';
import { loadMigrations, migrate } from '../migrate';
import { FairPlayService, type FairPlayRecord } from '../../security/fairPlayService';
import { fairPlayStore } from './fairPlay';
import { deleteAccountRows } from '../../account/deleteAccount';

async function run(pool: Pool) {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, loadMigrations(path.join(import.meta.dirname, '..', 'migrations')));
  const store = fairPlayStore(pool);
  const record = (uid: string, verdict: FairPlayRecord['verdict'], at: number, matchId: string): FairPlayRecord => ({
    type: 'game', at, matchId, uid, color: 'w', rating: 1500, verdict, engineScore: 0.9, z: 3.2, reasons: ['engine agreement'],
    stats: { analysed: 30, engineEquivalentRate: 0.95, topMoveRate: 0.8, acpl: 8, timingCv: null, meanMoveMs: null },
  });

  const first = record('cheat', 'review', 1_000_000, 'm1');
  await store.save(first);
  await store.save(record('cheat', 'watch', 2_000_000, 'm2'));
  await store.save(record('honest', 'none', 3_000_000, 'm3'));
  assert.deepEqual((await store.recent('cheat', 50)).map(r => r.matchId), ['m1', 'm2']);
  assert.deepEqual((await store.recent('cheat', 1)).map(r => r.matchId), ['m2']);
  assert.deepEqual(await store.flagged(50), [first]);

  // A new server with no files of its own still sees the history and the review queue.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fairplay-'));
  const service = new FairPlayService(dir);
  service.useStore(store);
  assert.equal(service.storage, 'database');
  assert.deepEqual((await service.review(50)).map(r => r.matchId), ['m1']);
  assert.equal((await service.player('cheat')).length, 2);

  // A database that is down does not lose a result: it goes to the file instead.
  const down = new FairPlayService(dir);
  down.useStore(fairPlayStore(pool, Promise.resolve(false)));
  down.recordGame('m4', { whiteUid: 'a', blackUid: 'b', whiteRating: 1200, blackRating: 1200 },
    { w: first.stats, b: first.stats, plies: 60, skipped: { opening: 0, forcedOrDecided: 0, timedOut: 0 } });
  await new Promise(r => setTimeout(r, 200));
  assert.equal(new FairPlayService(dir).historyOf('a').length, 1);

  // Deleting an account removes that player's rows only.
  await deleteAccountRows(pool as any, 'cheat');
  assert.equal((await store.recent('cheat', 50)).length, 0);
  assert.equal((await store.recent('honest', 50)).length, 1);
  console.log('fair play store: ok');
}

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  console.log('fair play store: skipped (TEST_DATABASE_URL is not set)');
} else {
  const pool = new Pool({ connectionString: url, ssl: false });
  run(pool).then(() => pool.end()).catch(async e => { console.error(e); await pool.end(); process.exit(1); });
}
