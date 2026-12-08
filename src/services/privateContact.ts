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
// The contact is saved on every sign-in; this device remembers a fingerprint of what it last
// saved (not the email itself) so an unchanged email is not written again on each visit.
const SYNCED_KEY = 'cheskys_contact_synced';
function fingerprint(uid: string, email: string): string {
  let h = 5381;
  for (const c of `${uid}|${email.toLowerCase()}`) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
  return `${uid}:${(h >>> 0).toString(36)}`;
}

export async function syncPrivateContact(uid: string, email: string | null | undefined, publicProfile?: Record<string, unknown>): Promise<void> {
  if (email) {
    const mark = fingerprint(uid, email);
    let saved: string | null = null;
    try { saved = localStorage.getItem(SYNCED_KEY); } catch { /* storage blocked */ }
    if (saved !== mark) {
      await setDoc(contactRef(uid), { email, updatedAt: serverTimestamp() }, { merge: true });
      try { localStorage.setItem(SYNCED_KEY, mark); } catch { /* storage blocked */ }
    }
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
