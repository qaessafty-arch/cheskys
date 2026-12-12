/**
 * Chain locks, enforced by the game server for the features it serves.
 *
 * The same rule as the app (src/admin/chainLocksCore.ts): a locked target opens only for super
 * admins, for the staff roles the lock names, and for people with a grant in lock_grants/{uid}.
 * The lock config is cached for a minute and each caller's role and grant for two minutes, so a
 * new lock reaches the server within LOCK_TTL_MS without a database read on every request.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { canOpen, parseLocks, EMPTY_LOCKS, lockTarget, type LockConfig, type Viewer } from '../../src/admin/chainLocksCore';
import type { StaffRole } from '../../src/admin/roles';

export const LOCK_TTL_MS = 60_000;
export const VIEWER_TTL_MS = 120_000;

export interface ChainLockGuard {
  /** The first of these targets that keeps this caller out, or null when they may enter. */
  blocking(uid: string | null, targets: string[]): Promise<{ id: string; label: string; note: string } | null>;
}

/**
 * `isFounder(uid)`: whether the account is a founder (a verified founder email); founders are
 * super admins, as in firestore.rules.
 */
export function chainLockGuard(db: Firestore, isFounder: (uid: string) => Promise<boolean>, now: () => number = Date.now): ChainLockGuard {
  let cfg: { at: number; value: Promise<LockConfig> } | null = null;
  let lastGood: LockConfig = EMPTY_LOCKS;
  const viewers = new Map<string, { at: number; value: Promise<Viewer> }>();

  const locks = (): Promise<LockConfig> => {
    if (cfg && now() - cfg.at < LOCK_TTL_MS) return cfg.value;
    const last = lastGood;
    const value = db.doc('system_configs/locks').get()
      .then(s => (lastGood = s.exists ? parseLocks(s.data()) : EMPTY_LOCKS))
      // If the lock config cannot be read, keep the last known one rather than opening everything.
      .catch(e => { console.error('[Locks] read failed:', e?.message ?? e); return last; });
    cfg = { at: now(), value };
    return value;
  };

  const roleOf = (staffRole: unknown): StaffRole | null =>
    staffRole === 'developer' ? 'super_admin' : staffRole === 'admin' ? 'admin' : staffRole === 'moderator' ? 'moderator' : null;

  const viewer = (uid: string): Promise<Viewer> => {
    const hit = viewers.get(uid);
    if (hit && now() - hit.at < VIEWER_TTL_MS) return hit.value;
    const value = Promise.all([
      isFounder(uid).catch(() => false),
      db.doc(`staff/${uid}`).get().then(s => s.get('role')).catch(() => null),
      db.doc(`lock_grants/${uid}`).get().then(s => s.get('targets')).catch(() => []),
    ]).then(([founder, staff, grants]) => ({
      role: founder ? 'super_admin' as StaffRole : roleOf(staff),
      grants: Array.isArray(grants) ? grants.filter((g: unknown): g is string => typeof g === 'string') : [],
    }));
    viewers.set(uid, { at: now(), value });
    if (viewers.size > 5000) viewers.delete(viewers.keys().next().value as string);
    return value;
  };

  return {
    async blocking(uid, targets) {
      const c = await locks();
      const locked = targets.filter(t => c.targets[t]?.locked);
      if (!locked.length) return null;
      const v: Viewer = uid ? await viewer(uid) : { role: null, grants: [] };
      const id = locked.find(t => !canOpen(c, t, v));
      if (!id) return null;
      return { id, label: lockTarget(id)?.label ?? id, note: c.targets[id]?.note ?? '' };
    },
  };
}
