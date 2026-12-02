import { collection, doc, getDoc, getDocs, limit, query, serverTimestamp } from 'firebase/firestore';
import { db } from '../utils/firebase';
import { auditedBatch, type Actor } from './audit';

/** Staff roles granted in staff/{uid}. Founders are fixed in the rules and not listed. */
export type GrantRole = 'developer' | 'admin' | 'moderator' | 'none';

export interface StaffMember { uid: string; role: GrantRole; displayName: string; grantedBy: string; grantedAt: Date | null }

export async function getStaffDocRole(uid: string): Promise<string | null> {
  try {
    const s = await getDoc(doc(db, 'staff', uid));
    return s.exists() ? String(s.data().role || '') : null;
  } catch { return null; }
}

export async function listStaff(): Promise<StaffMember[]> {
  const snap = await getDocs(query(collection(db, 'staff'), limit(200)));
  return snap.docs.map(d => ({ uid: d.id, role: d.data().role, displayName: d.data().displayName || d.id, grantedBy: d.data().grantedBy || '', grantedAt: d.data().grantedAt?.toDate?.() ?? null }))
    .filter(m => m.role !== 'none');
}

/** Grants or removes a role. The rules require a super admin who signed in within 15 minutes. */
export async function setStaffRole(actor: Actor, target: { uid: string; displayName: string }, role: GrantRole, reason: string, previous: GrantRole | null) {
  await auditedBatch(actor, {
    action: role === 'none' ? 'staff.remove' : `staff.grant.${role}`, category: 'staff', target: `staff/${target.uid}`,
    targetLabel: target.displayName, reason, before: { role: previous }, after: { role },
  }, (batch, auditId) => {
    batch.set(doc(db, 'staff', target.uid), {
      uid: target.uid, role, displayName: target.displayName.slice(0, 100), grantedBy: actor.uid, grantedAt: serverTimestamp(), auditId,
    });
  });
}
