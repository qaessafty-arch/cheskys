/* Saving chain locks and grants (super admins only; every change audited). Kept out of the
 * app's startup code, which only reads locks. */
import { reviveTimestamps, showSaved } from '../system/configFeed';
import { doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../utils/firebase';
import { auditedBatch, listAudit, type Actor, type AuditEntry } from './audit';
import { diffLocks, validateGrant, validateTargets, lockTarget, type LockConfig, type TargetLock } from './chainLocks';

/**
 * Saves a new version of system_configs/locks with its audit entry in one batch. The rules
 * check the version number, so two people saving at once cannot overwrite each other.
 */
export async function saveLocks(actor: Actor, current: LockConfig, targets: Record<string, TargetLock>, reason: string): Promise<number> {
  const problems = validateTargets(targets);
  if (problems.length) throw Object.assign(new Error(problems.join(' ')), { code: 'invalid' });
  const changes = diffLocks(current.targets, targets);
  if (!changes.length) throw Object.assign(new Error('Nothing changed.'), { code: 'unchanged' });
  const version = current.version + 1;
  const stored: Record<string, TargetLock> = {};
  for (const [id, t] of Object.entries(targets)) {
    const was = current.targets[id];
    stored[id] = {
      locked: t.locked,
      roles: [...t.roles],
      note: t.note.trim(),
      // Keep when and by whom it was first locked; stamp a new lock.
      lockedAt: t.locked ? (was?.locked ? was.lockedAt : Date.now()) : null,
      lockedBy: t.locked ? (was?.locked ? was.lockedBy : actor.uid) : null,
    };
  }
  await auditedBatch(actor, {
    action: 'locks.save',
    category: 'config',
    target: 'system_configs/locks',
    targetLabel: `Chain locks v${version}`,
    reason,
    before: { version: current.version, targets: current.targets },
    after: { version, targets: stored },
    details: { changes },
  }, (batch, auditId) => {
    batch.set(doc(db, 'system_configs', 'locks'), {
      version, targets: stored, updatedAt: serverTimestamp(), updatedBy: actor.uid, auditId,
    });
  });
  showSaved('locks', reviveTimestamps({ version, targets: stored, updatedAt: { __ts: Date.now() }, updatedBy: actor.uid }) as Record<string, unknown>);
  return version;
}

export async function readGrant(uid: string): Promise<string[]> {
  const snap = await getDoc(doc(db, 'lock_grants', uid));
  const t = snap.exists() ? snap.data().targets : [];
  return Array.isArray(t) ? t.filter((x: unknown): x is string => typeof x === 'string') : [];
}

/** Replaces the targets one person may open while they are locked. An empty list removes access. */
export async function saveGrant(actor: Actor, uid: string, label: string, before: string[], targets: string[], reason: string): Promise<void> {
  const problems = validateGrant(targets);
  if (problems.length) throw Object.assign(new Error(problems.join(' ')), { code: 'invalid' });
  const unique = [...new Set(targets)];
  const added = unique.filter(t => !before.includes(t)).map(t => lockTarget(t)?.label ?? t);
  const removed = before.filter(t => !unique.includes(t)).map(t => lockTarget(t)?.label ?? t);
  await auditedBatch(actor, {
    action: 'locks.grant',
    category: 'config',
    target: `lock_grants/${uid}`,
    targetLabel: label.slice(0, 200),
    reason,
    before: { targets: before },
    after: { targets: unique },
    details: { added, removed },
  }, (batch, auditId) => {
    batch.set(doc(db, 'lock_grants', uid), {
      uid, targets: unique, grantedBy: actor.uid, grantedAt: serverTimestamp(), auditId,
    });
  });
}

/** Recent lock and grant changes, newest first (from the config entries of the audit log). */
export async function listLockAudit(): Promise<AuditEntry[]> {
  const page = await listAudit({ category: 'config' }, 100);
  return page.entries.filter(e => e.target === 'system_configs/locks' || e.target.startsWith('lock_grants/'));
}
