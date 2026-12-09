import assert from 'node:assert/strict';
import path from 'node:path';
import { Pool } from 'pg';
import { loadMigrations, migrate } from '../migrate';
import { AccessDenied, type Caller } from './access';
import { getPublicProfile, updateOwnProfile, claimUsername, getPrivateEmail } from './users';
import { saveGameLog, listGameLogs, deleteGameLog } from './gameLogs';

const alice: Caller = { uid: 'alice' };
const bob: Caller = { uid: 'bob' };
const staff: Caller = { uid: 'mod1', role: 'moderator' };
const admin: Caller = { uid: 'adm1', role: 'admin' };

async function expectDenied(p: Promise<unknown>) {
  await assert.rejects(p, (err: unknown) => err instanceof AccessDenied);
}

async function run(pool: Pool) {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, loadMigrations(path.join(import.meta.dirname, '..', 'migrations')));
  await pool.query("INSERT INTO users (uid, display_name, is_guest) VALUES ('alice','Alice',false), ('bob','Bob',false), ('mod1','Mod',false)");
  await pool.query("INSERT INTO user_private (uid, email) VALUES ('alice','alice@example.test')");

  // Public profile: readable, and never carries an email.
  const profile = await getPublicProfile(pool, 'alice');
  assert.equal(profile?.displayName, 'Alice');
  assert.equal('email' in (profile as object), false);

  // Own profile edits: owner only, allow-listed fields only.
  await updateOwnProfile(pool, alice, 'alice', { displayName: 'Alicia' });
  assert.equal((await getPublicProfile(pool, 'alice'))?.displayName, 'Alicia');
  await expectDenied(updateOwnProfile(pool, bob, 'alice', { displayName: 'Hacked' }));
  await assert.rejects(updateOwnProfile(pool, alice, 'alice', { role: 'admin' }), /not editable/);
  await assert.rejects(updateOwnProfile(pool, alice, 'alice', { eloBlitz: 3000 }), /not editable/);
  await assert.rejects(updateOwnProfile(pool, alice, 'alice', { email: 'x@y.z' }), /not a profile field/);

  // Usernames: claimed once, reserved names refused.
  await claimUsername(pool, alice, 'alice', 'alice_1');
  assert.equal((await getPublicProfile(pool, 'alice'))?.username, 'alice_1');
  await assert.rejects(claimUsername(pool, bob, 'bob', 'alice_1'), /unique|duplicate/i);
  await assert.rejects(claimUsername(pool, bob, 'bob', 'admin'), /invalid username/);
  await expectDenied(claimUsername(pool, bob, 'alice', 'bob_1'));

  // Private email: owner and staff only.
  assert.equal(await getPrivateEmail(pool, alice, 'alice'), 'alice@example.test');
  assert.equal(await getPrivateEmail(pool, staff, 'alice'), 'alice@example.test');
  await expectDenied(getPrivateEmail(pool, bob, 'alice'));

  // Game history: owner writes and reads own; nobody writes for someone else.
  const log = { id: 'g1', userId: 'alice', date: new Date('2026-12-01T10:00:00Z'), result: 'win', pgn: '1. e4 e5' };
  await saveGameLog(pool, alice, log);
  await saveGameLog(pool, alice, log); // same id again: ignored, not duplicated
  assert.equal((await listGameLogs(pool, alice, 'alice')).length, 1);
  await expectDenied(saveGameLog(pool, bob, { ...log, id: 'g2' }));
  await expectDenied(saveGameLog(pool, bob, { ...log, id: 'g3', userId: 'alice' }));
  await expectDenied(listGameLogs(pool, bob, 'alice'));
  // Moderators are not isOwnerOf; admins are (firestore.rules isDeveloper).
  await expectDenied(listGameLogs(pool, staff, 'alice'));
  assert.equal((await listGameLogs(pool, admin, 'alice')).length, 1);
  await expectDenied(updateOwnProfile(pool, admin, 'alice', { displayName: 'Admin edit' }));
  assert.equal(await deleteGameLog(pool, bob, 'alice', 'g1').catch((e) => e.constructor.name), 'AccessDenied');
  assert.equal(await deleteGameLog(pool, alice, 'alice', 'g1'), true);
  assert.equal(await deleteGameLog(pool, alice, 'alice', 'g1'), false);
}

async function main() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    console.log('repo tests: skipped, set TEST_DATABASE_URL to run database checks');
    return;
  }
  const pool = new Pool({ connectionString: url, ssl: false });
  try {
    await run(pool);
    console.log('repo tests passed');
  } finally {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;').catch(() => undefined);
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
