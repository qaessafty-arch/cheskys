import { auth } from '../utils/firebase';

/**
 * Files a report in the staff feedback inbox. The server validates it and writes it; sends
 * what helps triage, never stack traces to the player.
 */
export async function reportIssue(input: { stateId: string; reference?: string; note?: string; technical?: string }): Promise<void> {
  const user = auth.currentUser;
  const res = await fetch('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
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
    }),
  });
  if (!res.ok) throw new Error(`report failed: ${res.status}`);
}
