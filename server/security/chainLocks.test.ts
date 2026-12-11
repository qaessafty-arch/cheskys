// Chain locks on the game server: who gets past a locked feature, and the lock rule itself.
// Run with: npx tsx server/security/chainLocks.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chainLockGuard, LOCK_TTL_MS } from './chainLocks';
import {
  canOpen, blockingTarget, lockView, parseLocks, validateTargets, validateGrant, diffLocks,
  LOCK_TARGET_IDS, EMPTY_LOCKS, type LockConfig,
} from '../../src/admin/chainLocksCore';

let passed = 0;
const t = async (name: string, fn: () => void | Promise<void>) => { await fn(); passed++; console.log(`PASS: ${name}`); };

/** A tiny stand-in for the Admin Firestore: doc(path).get() over a map, counting reads. */
function fakeDb(docs: Record<string, any>) {
  const reads: string[] = [];
  const db = {
    doc(path: string) {
      return {
        async get() {
          reads.push(path);
          const d = docs[path];
          return { exists: d !== undefined, data: () => d, get: (k: string) => d?.[k] };
        },
      };
    },
  };
  return { db: db as any, reads, docs };
}

const lockDoc = (targets: Record<string, any>) => ({ version: 1, targets });
const locked = (roles: string[] = [], note = '') => ({ locked: true, roles, note, lockedAt: 1, lockedBy: 'owner' });

(async () => {
  // --- the shared rule ---
  const cfg: LockConfig = parseLocks(lockDoc({ learn: locked(['moderator'], 'Being rebuilt'), analysis: locked() }));
  await t('an open target opens for everyone', () => {
    assert.equal(canOpen(cfg, 'puzzles', { role: null, grants: [] }), true);
  });
  await t('a locked target stays shut to a normal player', () => {
    assert.equal(canOpen(cfg, 'learn', { role: null, grants: [] }), false);
  });
  await t('a super admin opens every lock', () => {
    assert.equal(canOpen(cfg, 'analysis', { role: 'super_admin', grants: [] }), true);
  });
  await t('an allowed role opens it, another role does not', () => {
    assert.equal(canOpen(cfg, 'learn', { role: 'moderator', grants: [] }), true);
    assert.equal(canOpen(cfg, 'learn', { role: 'admin', grants: [] }), false);
  });
  await t('a personal grant opens only the target it names', () => {
    assert.equal(canOpen(cfg, 'analysis', { role: null, grants: ['analysis'] }), true);
    assert.equal(canOpen(cfg, 'learn', { role: null, grants: ['analysis'] }), false);
  });
  await t('a mode is blocked by its section lock', () => {
    assert.equal(blockingTarget(cfg, 'academy', { role: null, grants: [] })?.id, 'learn');
    assert.equal(blockingTarget(cfg, 'ai', { role: null, grants: [] }), null);
  });
  await t('lockView tells open, unlocked-for-you and locked apart', () => {
    assert.equal(lockView(cfg, 'puzzles', { role: null, grants: [] }), 'open');
    assert.equal(lockView(cfg, 'learn', { role: 'moderator', grants: [] }), 'unlocked-for-you');
    assert.equal(lockView(cfg, 'learn', { role: null, grants: [] }), 'locked');
  });
  await t('parseLocks drops unknown targets, roles and broken values', () => {
    const p = parseLocks({ version: 3, targets: { nope: locked(), learn: { locked: 'yes', roles: ['super_admin', 'admin'], note: 5 } } });
    assert.equal(p.version, 3);
    assert.deepEqual(Object.keys(p.targets), ['learn']);
    assert.equal(p.targets.learn.locked, false);
    assert.deepEqual(p.targets.learn.roles, ['admin']);
    assert.equal(p.targets.learn.note, '');
    assert.deepEqual(parseLocks(null), EMPTY_LOCKS);
  });
  await t('validation names bad targets, roles, notes and grants', () => {
    assert.equal(validateTargets({ learn: locked(['admin']) as any }).length, 0);
    assert.ok(validateTargets({ nope: locked() as any }).length);
    assert.ok(validateTargets({ learn: locked(['super_admin']) as any }).length);
    assert.ok(validateTargets({ learn: { ...locked(), note: 'x'.repeat(201) } as any }).length);
    assert.deepEqual(validateGrant(['learn', 'analysis']), []);
    assert.ok(validateGrant(['learn', 'nope']).length);
    assert.ok(validateGrant('learn').length);
  });
  await t('diffLocks describes each change in words', () => {
    const d = diffLocks({}, { learn: locked(['admin']) as any });
    assert.deepEqual(d, ['Learn: open → locked']);
    assert.deepEqual(diffLocks({ learn: locked() as any }, { learn: locked(['admin'], 'n') as any }), ['Learn: roles allowed none → admin', 'Learn: note changed']);
  });
  await t('firestore.rules lists exactly the lockable targets', () => {
    const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
    const m = rules.match(/function lockTargetIds\(\)\s*\{\s*return\s*\[([^\]]*)\]/);
    assert.ok(m, 'lockTargetIds() not found in firestore.rules');
    const ids = [...m![1].matchAll(/'([^']+)'/g)].map(x => x[1]);
    assert.deepEqual([...ids].sort(), [...LOCK_TARGET_IDS].sort());
  });

  // --- the server guard ---
  const founders = new Set(['founder1']);
  const isFounder = async (uid: string) => founders.has(uid);
  const base = () => fakeDb({
    'system_configs/locks': lockDoc({ learn: locked(['admin'], 'Back soon'), 'panel.leaderboard': locked() }),
    'staff/adm': { role: 'admin' },
    'staff/mod': { role: 'moderator' },
    'staff/dev': { role: 'developer' },
    'lock_grants/friend': { targets: ['panel.leaderboard'] },
  });

  await t('a signed-out caller is kept out of a locked feature, with the note', async () => {
    const g = chainLockGuard(base().db, isFounder);
    assert.deepEqual(await g.blocking(null, ['learn', 'screen.academy']), { id: 'learn', label: 'Learn', note: 'Back soon' });
  });
  await t('a normal player is kept out; an open feature lets them in', async () => {
    const g = chainLockGuard(base().db, isFounder);
    assert.equal((await g.blocking('p1', ['panel.leaderboard']))?.id, 'panel.leaderboard');
    assert.equal(await g.blocking('p1', ['puzzles']), null);
  });
  await t('founders and developer staff pass every lock', async () => {
    const g = chainLockGuard(base().db, isFounder);
    assert.equal(await g.blocking('founder1', ['learn', 'panel.leaderboard']), null);
    assert.equal(await g.blocking('dev', ['learn', 'panel.leaderboard']), null);
  });
  await t('staff pass only where their role is allowed', async () => {
    const g = chainLockGuard(base().db, isFounder);
    assert.equal(await g.blocking('adm', ['learn']), null);
    assert.equal((await g.blocking('mod', ['learn']))?.id, 'learn');
    assert.equal((await g.blocking('adm', ['panel.leaderboard']))?.id, 'panel.leaderboard');
  });
  await t('a grant lets that one person through', async () => {
    const g = chainLockGuard(base().db, isFounder);
    assert.equal(await g.blocking('friend', ['panel.leaderboard']), null);
    assert.equal((await g.blocking('friend', ['learn']))?.id, 'learn');
  });
  await t('the lock config is cached, then read again after the TTL', async () => {
    let now = 1000;
    const f = base();
    const g = chainLockGuard(f.db, isFounder, () => now);
    await g.blocking(null, ['learn']);
    await g.blocking(null, ['learn']);
    assert.equal(f.reads.filter(r => r === 'system_configs/locks').length, 1);
    f.docs['system_configs/locks'] = lockDoc({});
    now += LOCK_TTL_MS + 1;
    assert.equal(await g.blocking(null, ['learn']), null);
    assert.equal(f.reads.filter(r => r === 'system_configs/locks').length, 2);
  });
  await t('with no lock document everything is open and no viewer is read', async () => {
    const f = fakeDb({});
    const g = chainLockGuard(f.db, isFounder);
    assert.equal(await g.blocking('p1', ['learn']), null);
    assert.deepEqual(f.reads, ['system_configs/locks']);
  });
  await t('a failed lock read keeps the last known locks', async () => {
    let now = 0, fail = false;
    const f = base();
    const db = { doc: (p: string) => ({ get: () => (fail && p === 'system_configs/locks' ? Promise.reject(new Error('down')) : f.db.doc(p).get()) }) } as any;
    const g = chainLockGuard(db, isFounder, () => now);
    assert.ok(await g.blocking('p1', ['learn']));
    fail = true; now += LOCK_TTL_MS + 1;
    const orig = console.error; console.error = () => {};
    try { assert.equal((await g.blocking('p1', ['learn']))?.id, 'learn'); } finally { console.error = orig; }
  });

  console.log(`\n${passed} passed`);
})().catch(e => { console.error(e); process.exit(1); });
