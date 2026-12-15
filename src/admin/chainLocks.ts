/**
 * Chain locks in the app: the live lock config and the viewer's grants. The rules themselves
 * (targets, who may open what) are in chainLocksCore.ts, shared with the game server.
 */
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../utils/firebase';
import { subscribeConfig } from '../system/configFeed';
import { EMPTY_LOCKS, parseLocks, type LockConfig } from './chainLocksCore';

export * from './chainLocksCore';

/** Live lock config; on a read error everything is drawn open (the server still enforces). */
export function subscribeLocks(callback: (c: LockConfig) => void): () => void {
  return subscribeConfig('locks', data => callback(data ? parseLocks(data) : EMPTY_LOCKS), () => onSnapshot(
    doc(db, 'system_configs', 'locks'),
    snap => callback(snap.exists() ? parseLocks(snap.data()) : EMPTY_LOCKS),
    () => callback(EMPTY_LOCKS),
  ));
}

/** The targets granted to one person; empty when none or unreadable. */
export function subscribeGrants(uid: string, callback: (targets: string[]) => void): () => void {
  return onSnapshot(
    doc(db, 'lock_grants', uid),
    snap => {
      const t = snap.exists() ? snap.data().targets : [];
      callback(Array.isArray(t) ? t.filter((x: unknown): x is string => typeof x === 'string') : []);
    },
    () => callback([]),
  );
}
