import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { Pool } from 'pg';
import { loadMigrations, migrate } from './migrate';

const MIGRATIONS = path.join(import.meta.dirname, 'migrations');

function testLoadRejectsBadOrder() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
  fs.writeFileSync(path.join(dir, '0001_a.sql'), 'SELECT 1;');
  fs.writeFileSync(path.join(dir, '0003_c.sql'), 'SELECT 1;');
  assert.throws(() => loadMigrations(dir), /contiguous/);
  fs.rmSync(dir, { recursive: true, force: true });
}

function testRealMigrationsLoad() {
  const list = loadMigrations(MIGRATIONS);
  assert.deepEqual(list.map((m) => m.version), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  assert.ok(list.every((m) => m.checksum.length === 64));
}

async function testAgainstDatabase(url: string) {
  const pool = new Pool({ connectionString: url, ssl: false });
  try {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    const list = loadMigrations(MIGRATIONS);
    const first = await migrate(pool, list);
    assert.deepEqual(first.applied, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    const second = await migrate(pool, list);
    assert.deepEqual(second.applied, [], 'second run must apply nothing');
    const tables = await pool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1",
    );
    const names = tables.rows.map((r) => r.table_name);
    for (const t of ['users', 'user_private', 'usernames', 'matches', 'game_logs', 'friend_requests', 'friendships', 'blocks', 'notifications', 'staff', 'admin_audit', 'system_configs', 'config_history', 'security_events', 'matchmaking', 'match_chat', 'direct_chats', 'dm_messages', 'tournaments', 'tournament_players', 'authored_puzzles', 'puzzle_likes', 'feedbacks', 'announcements', 'schema_migrations']) {
      assert.ok(names.includes(t), `missing table ${t}`);
    }
    // A changed, already-applied file must refuse to run.
    const tampered = [{ ...list[0], checksum: 'x'.repeat(64) }];
    await assert.rejects(migrate(pool, tampered), /changed after it was applied/);
    // Foreign key: a private row cannot exist without its user.
    await assert.rejects(pool.query("INSERT INTO user_private (uid, email) VALUES ('nobody', 'a@b.c')"), /foreign key/);
  } finally {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;').catch(() => undefined);
    await pool.end();
  }
}

async function main() {
  testLoadRejectsBadOrder();
  testRealMigrationsLoad();
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    console.log('db migrate tests: file checks passed; set TEST_DATABASE_URL to run database checks');
    return;
  }
  await testAgainstDatabase(url);
  console.log('db migrate tests passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
