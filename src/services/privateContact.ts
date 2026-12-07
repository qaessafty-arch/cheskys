/**
 * A player's email lives in users/{uid}/private/contact, which only the player and staff can
 * read. Public profiles (users/{uid}) are readable by every signed-in account, so they must
 * never carry it.
 */
import { collectionGroup, deleteField, doc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../utils/firebase';

export const contactRef = (uid: string) => doc(db, 'users', uid, 'private', 'contact');

/**
 * Keeps the signed-in player's email in their private contact document, and removes an email
 * that an older version of the app wrote onto the public profile.
 */
export async function syncPrivateContact(uid: string, email: string | null | undefined, publicProfile?: Record<string, unknown>): Promise<void> {
  if (email) {
    await setDoc(contactRef(uid), { email, updatedAt: serverTimestamp() }, { merge: true });
  }
  if (publicProfile && 'email' in publicProfile) {
    await updateDoc(doc(db, 'users', uid), { email: deleteField() });
  }
}

/** Staff only: every player's email, by uid (one collection-group read). */
export async function loadContactEmails(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const snap = await getDocs(collectionGroup(db, 'private'));
  for (const d of snap.docs) {
    const uid = d.ref.parent.parent?.id;
    const email = d.data().email;
    if (d.id === 'contact' && uid && typeof email === 'string') out.set(uid, email);
  }
  return out;
}

/** The public profile without its email: what may be written to users/{uid}. */
export function withoutEmail<T extends { email?: unknown }>(profile: T): Omit<T, 'email'> {
  const { email: _email, ...rest } = profile;
  return rest;
}
