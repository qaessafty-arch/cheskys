/**
 * A player's display profile as staff edit it in the Command Center (Users → player →
 * Profile): title, badge, status, rating and respect. Titles are badges only; staff
 * powers come from staff/{uid}. firestore.rules (keepsTitleRules) refuses owner titles,
 * badge #0 and throne seats, and requires a super admin with an audit entry.
 */
import { doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../utils/firebase';
import { auditedBatch, type Actor } from './audit';
import { displayRoleOf, profileChanges, profileProblem, type PlayerProfileFields } from './profileRules';
export { PROFILE_LIMITS, TITLE_OPTIONS, profileChanges, profileProblem, type PlayerProfileFields } from './profileRules';

export interface PlayerProfileState extends PlayerProfileFields {
  /** A founder's profile: read-only here. */
  isOwner: boolean;
  /** The stored role, when it is an old power title that now shows as 'member'. */
  staleTitle: string | null;
}

const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export async function loadPlayerProfile(uid: string): Promise<PlayerProfileState | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  const d = snap.data();
  const isOwner = d.role === 'owner' && num(d.throneSeat, 0) >= 1;
  const role = displayRoleOf(d.role);
  return {
    role,
    badgeNumber: Math.max(1, num(d.badgeNumber, 10)),
    customBadge: typeof d.customBadge === 'string' ? d.customBadge : '',
    customStatus: typeof d.customStatus === 'string' ? d.customStatus : '',
    elo: num(d.elo, 800),
    respectPoints: num(d.respectPoints, 100),
    isOwner,
    staleTitle: !isOwner && typeof d.role === 'string' && d.role !== role ? d.role : null,
  };
}

export async function savePlayerProfile(
  actor: Actor, target: { uid: string; displayName: string },
  before: PlayerProfileFields, after: PlayerProfileFields, reason: string,
) {
  const problem = profileProblem(after);
  if (problem) throw new Error(problem);
  const changes = profileChanges(before, after);
  if (!Object.keys(changes).length) throw new Error('Nothing changed.');
  const write: Record<string, unknown> = { ...changes };
  if ('customBadge' in changes) write.customBadge = after.customBadge.trim() || null;
  if ('customStatus' in changes) write.customStatus = after.customStatus.trim() || null;
  await auditedBatch(actor, {
    action: 'user.edit_profile', category: 'staff', target: `users/${target.uid}`,
    targetLabel: target.displayName, reason, before: pick(before, changes), after: changes,
  }, (batch, auditId) => {
    batch.update(doc(db, 'users', target.uid), { ...write, updatedAt: serverTimestamp(), auditId });
  });
}

function pick(from: PlayerProfileFields, keys: Partial<PlayerProfileFields>) {
  const out: Record<string, unknown> = {};
  Object.keys(keys).forEach(k => { out[k] = from[k as keyof PlayerProfileFields]; });
  return out;
}
