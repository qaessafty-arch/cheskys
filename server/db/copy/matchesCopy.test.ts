// Run with: TEST_DATABASE_URL=postgres://... npx tsx server/db/copy/matchesCopy.test.ts
import assert from 'node:assert/strict';
import path from 'node:path';
import { Pool } from 'pg';
import { loadMigrations, migrate } from '../migrate';
import { copyMatchesToPostgres, toLiveJson, type MatchesSource } from './matchesCopy';

const ts = (ms: number) => ({ toMillis: () => ms });

function pure() {
  assert.deepEqual(toLiveJson({ a: ts(5), b: [ts(6), { c: ts(7) }], d: undefined, e: NaN, f: 'x', g: null, h: new Date(8) }),
    { a: { __ts: 5 }, b: [{ __ts: 6 }, { c: { __ts: 7 } }], e: null, f: 'x', g: null, h: { __ts: 8 } });
}

function fakeSource(docs: Record<string, Record<string, unknown>>): MatchesSource & { reads: number } {
  const ids = Object.keys(docs).sort();
  const src = {
    reads: 0,
    async page(after: string | null, size: number) {
      const start = after ? ids.indexOf(after) + 1 : 0;
      const out = ids.slice(start, start + size).map((id) => ({ id, data: docs[id] }));
      src.reads += out.length;
      return out;
    },
  };
  return src;
}

async function run(pool: Pool) {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, loadMigrations(path.join(import.meta.dirname, '..', 'migrations')));
  // A game the server already saved in Postgres is newer than Firestore's copy.
  await pool.query(
    "INSERT INTO live_docs (path, parent, id, data) VALUES ('online_matches/G2', 'online_matches', 'G2', $1)",
    [{ status: 'in_progress', serverVersion: 9 }],
  );
  const source = fakeSource({
    G1: { status: 'completed', createdAt: ts(1000), whitePlayer: { uid: 'a' } },
    G2: { status: 'in_progress', serverVersion: 3 },
    G3: { status: 'in_progress', serverVersion: 1, serverUpdatedAt: ts(2000) },
    'bad id': { status: 'x' },
    G4: { status: 'waiting' },
  });
  const quiet = () => {};
  const r = await copyMatchesToPostgres(pool, source, { pageSize: 2, log: quiet });
  assert.deepEqual(r, { status: 'done', copied: 3, kept: 1, skipped: 1 });
  const get = async (id: string) => (await pool.query('SELECT data FROM live_docs WHERE path = $1', [`online_matches/${id}`])).rows[0]?.data;
  assert.deepEqual(await get('G1'), { status: 'completed', createdAt: { __ts: 1000 }, whitePlayer: { uid: 'a' } }, 'timestamps arrive as browsers read them');
  assert.equal((await get('G2')).serverVersion, 9, 'a game already in Postgres is never overwritten');
  assert.deepEqual((await get('G3')).serverUpdatedAt, { __ts: 2000 });
  assert.equal(await get('G4') !== undefined, true, 'every page is read');

  const again = await copyMatchesToPostgres(pool, source, { log: quiet });
  assert.equal(again.status, 'already-done', 'it runs once');
  assert.equal(source.reads, 5, 'the second start reads nothing from Firestore');
}

async function main() {
  pure();
  const url = process.env.TEST_DATABASE_URL;
  if (!url) { console.log('matches copy tests: database part skipped (set TEST_DATABASE_URL)'); return; }
  const pool = new Pool({ connectionString: url, ssl: false });
  try {
    await run(pool);
    console.log('matches copy tests passed');
  } finally {
    await pool.end();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
