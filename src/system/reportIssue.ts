import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../utils/firebase';

/** A short reference the player can quote; the full error stays in the console. */
export function newErrorReference(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
}

/**
 * Files a report in the staff feedback inbox (feedbacks collection, readable by
 * staff only). Sends what helps triage, never stack traces to the player.
 */
export async function reportIssue(input: { stateId: string; reference?: string; note?: string; technical?: string }): Promise<void> {
  const user = auth.currentUser;
  await addDoc(collection(db, 'feedbacks'), {
    category: 'bug',
    rating: 0,
    title: `Problem report: ${input.stateId}${input.reference ? ` (${input.reference})` : ''}`,
    message: (input.note || '(no description)').slice(0, 2000),
    technical: (input.technical || '').slice(0, 2000),
    page: window.location.pathname,
    userAgent: navigator.userAgent.slice(0, 300),
    userId: user?.uid ?? 'guest',
    userEmail: user?.email ?? null,
    userName: user?.displayName || 'Anonymous player',
    status: 'pending',
    createdAt: serverTimestamp(),
  });
}
