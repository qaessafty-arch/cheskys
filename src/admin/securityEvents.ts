import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, auth } from '../utils/firebase';

/**
 * The app reports a few security-relevant events about itself (refused privileged
 * actions, attempts to open the command center). They are low-trust: a browser
 * can send anything, so they only feed the review queue. The rules allow one per
 * player per minute (the document id is "<uid>_<minute>").
 */
export type ClientEventKind = 'permission_denied' | 'admin_route_denied' | 'client_error_burst';

let lastMinute = -1;

export async function reportSecurityEvent(kind: ClientEventKind, detail: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const minute = Math.floor(Date.now() / 60000);
  if (minute === lastMinute) return;
  lastMinute = minute;
  try {
    await setDoc(doc(db, 'security_events', `${uid}_${minute}`), {
      reporterUid: uid, kind, detail: detail.slice(0, 500), page: (window.location.pathname || '/').slice(0, 200), at: serverTimestamp(),
    });
  } catch { /* already reported this minute, or offline */ }
}
