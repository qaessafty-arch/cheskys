import assert from 'node:assert/strict';
import path from 'node:path';
import { Pool } from 'pg';
import { loadMigrations, migrate } from '../migrate';
import { AccessDenied, type Caller } from './access';
import { loadCaller, restrictionIsActive, recordAudit, listAudit, recordSecurityEvent, listSecurityEvents, runRetention } from './ops';

const denied = (p: Promise<unknown>) => assert.rejects(p, (e: unknown) => e instanceof AccessDenied);
const NOW = Date.now();

function testRestrictionRules() {
  assert.equal(restrictionIsActive(null), false);
  assert.equal(restrictionIsActive({ type: 'warning' }), false);
  assert.equal(restrictionIsActive({ type: 'ban' }), true);
  assert.equal(restrictionIsActive({ type: 'suspension', expiresAtMs: NOW + 60_000 }, NOW), true);
  assert.equal(restrictionIsActive({ type: 'suspension', expiresAtMs: NOW - 1 }, NOW), false);
  assert.equal(restrictionIsActive({ type: 'ban', appeal: { status: 'accepted' } }), false);
  assert.equal(restrictionIsActive({ type: 'ban', appeal: { status: 'pending' } }), true);
}

async function run(pool: Pool) {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, loadMigrations(path.join(import.meta.dirname, '..', 'migrations')));
  await pool.query(`INSERT INTO users (uid, restriction, sessions_revoked_at) VALUES
    ('player', NULL, NULL), ('banned', '{"type":"ban"}', NULL), ('revoked', NULL, now()),
    ('mod', NULL, NULL), ('adm', NULL, NULL), ('dev', NULL, NULL)`);
  await pool.query(`INSERT INTO staff (uid, role, granted_by) VALUES
    ('mod','moderator','dev'), ('adm','admin','dev'), ('dev','developer','founder')`);

  // Caller: role from the staff table, restriction and revoked sessions honoured.
  const session = { authTimeMs: NOW - 3_600_000 };
  assert.deepEqual(await loadCaller(pool, 'player', session), { uid: 'player', role: null, isRestricted: false, limits: [] });
  assert.equal((await loadCaller(pool, 'banned', session)).isRestricted, true);
  assert.equal((await loadCaller(pool, 'revoked', session)).isRestricted, true, 'signed in before the revoke');
  assert.equal((await loadCaller(pool, 'revoked', { authTimeMs: NOW + 60_000 })).isRestricted, false, 'signed in after the revoke');
  assert.equal((await loadCaller(pool, 'adm', session)).role, 'admin');
  assert.equal((await loadCaller(pool, 'player', { ...session, superAdminFromToken: true })).role, 'developer');
  assert.deepEqual(await loadCaller(pool, 'nobody', session), { uid: 'nobody', role: null, isRestricted: false, limits: [] });

  const player: Caller = { uid: 'player' };
  const mod: Caller = { uid: 'mod', role: 'moderator' };
  const adm: Caller = { uid: 'adm', role: 'admin' };
  const dev: Caller = { uid: 'dev', role: 'developer' };

  // Audit: staff write; super admins read all, other staff only their own; never edited or removed.
  await denied(recordAudit(pool, player, 'ban', 'users/x'));
  const auditId = await recordAudit(pool, mod, 'warn', 'users/player', { reason: 'spam' });
  await recordAudit(pool, adm, 'ban', 'users/banned');
  await denied(listAudit(pool, player));
  assert.deepEqual((await listAudit(pool, mod)).map((r) => r.actor_uid), ['mod']);
  assert.equal((await listAudit(pool, dev)).length, 2);
  await assert.rejects(pool.query('UPDATE admin_audit SET action = $1 WHERE id = $2', ['edited', auditId]), /append-only/);
  await assert.rejects(pool.query('DELETE FROM admin_audit WHERE id = $1', [auditId]), /append-only/);
  await pool.query("INSERT INTO config_history (key, value, changed_by) VALUES ('flags', '{}', 'dev')");
  await assert.rejects(pool.query('DELETE FROM config_history'), /append-only/);

  // Security events: one per minute per reporter; staff read.
  assert.equal(await recordSecurityEvent(pool, player, { kind: 'devtools', page: '/play' }), true);
  assert.equal(await recordSecurityEvent(pool, player, { kind: 'devtools' }), false);
  await denied(listSecurityEvents(pool, player));
  assert.equal((await listSecurityEvents(pool, mod)).length, 1);

  // Retention: 90 days for security events, 1 hour for matchmaking; audit untouched.
  await pool.query(`INSERT INTO security_events (reporter_uid, kind, created_at) VALUES
    ('adm', 'old', now() - interval '91 days'), ('adm', 'recent', now() - interval '89 days')`);
  await pool.query(`INSERT INTO matchmaking (uid, elo, last_ping) VALUES
    ('player', 800, now() - interval '2 hours'), ('adm', 1200, now() - interval '5 minutes')`);
  assert.deepEqual(await runRetention(pool), { securityEvents: 1, matchmaking: 1 });
  const kinds = (await pool.query('SELECT kind FROM security_events ORDER BY kind')).rows.map((r) => r.kind);
  assert.deepEqual(kinds, ['devtools', 'recent']);
  assert.deepEqual((await pool.query('SELECT uid FROM matchmaking')).rows.map((r) => r.uid), ['adm']);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM admin_audit')).rows[0].n, 2);
}

async function main() {
  testRestrictionRules();
  const url = process.env.TEST_DATABASE_URL;
  if (!url) { console.log('ops tests: rule checks passed; set TEST_DATABASE_URL to run database checks'); return; }
  const pool = new Pool({ connectionString: url, ssl: false });
  try {
    await run(pool);
    console.log('ops tests passed');
  } finally {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;').catch(() => undefined);
    await pool.end();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
