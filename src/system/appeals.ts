import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db } from '../utils/firebase';
import type { AccountRestriction } from './restrictions';

export const APPEAL_MIN = 20;
export const APPEAL_MAX = 2000;

/**
 * Files an appeal: a message in the staff feedback inbox, and restrictionAppeal on
 * the player's profile (the one field a restricted player may still write) so the
 * pending state survives reloads. Staff decide by editing the restriction.
 */
export async function submitAppeal(restriction: AccountRestriction, message: string): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error('Sign in to appeal.'), { code: 'unauthenticated' });
  const text = message.trim();
  if (text.length < APPEAL_MIN) throw new Error(`Please write at least ${APPEAL_MIN} characters.`);
  const submittedAt = new Date().toISOString();
  await addDoc(collection(db, 'feedbacks'), {
    category: 'general',
    rating: 0,
    title: `Appeal: ${restriction.type} (${restriction.category}) issued ${restriction.issuedAt}`,
    message: text.slice(0, APPEAL_MAX),
    appealFor: restriction.issuedAt,
    userId: user.uid,
    userEmail: user.email ?? null,
    userName: user.displayName || 'Player',
    status: 'pending',
    createdAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'users', user.uid), { restrictionAppeal: { submittedAt, message: text.slice(0, APPEAL_MAX) } });
  return submittedAt;
}

/** Records that the player read a warning (so it is not shown again). */
export async function acknowledgeWarning(uid: string, issuedAt: string) {
  await updateDoc(doc(db, 'users', uid), { restrictionAck: issuedAt });
}

/** An appeal counts for the current restriction only if filed after it was issued. */
export function appealIsPending(restriction: AccountRestriction | null | undefined, appeal: { submittedAt: string } | null | undefined): boolean {
  if (!restriction || !appeal?.submittedAt) return false;
  if (restriction.appeal?.status === 'accepted' || restriction.appeal?.status === 'rejected') return false;
  return Date.parse(appeal.submittedAt) >= Date.parse(restriction.issuedAt);
}
