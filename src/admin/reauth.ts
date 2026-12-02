import { GoogleAuthProvider, reauthenticateWithPopup } from 'firebase/auth';
import { auth } from '../utils/firebase';

/** How recent a sign-in the rules require for critical actions (15 minutes, kept a bit shorter here). */
const FRESH_MS = 12 * 60 * 1000;

export async function signInAgeMs(): Promise<number | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const token = await user.getIdTokenResult();
  const authTime = Number(token.claims.auth_time);
  return Number.isFinite(authTime) ? Date.now() - authTime * 1000 : null;
}

/**
 * Asks the developer to confirm their Google sign-in again if it is older than
 * the rules allow for critical actions (emergency mode, roles, ending sessions).
 */
export async function ensureRecentSignIn(): Promise<void> {
  const age = await signInAgeMs();
  if (age !== null && age < FRESH_MS) return;
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error('Sign in first.'), { code: 'unauthenticated' });
  await reauthenticateWithPopup(user, new GoogleAuthProvider());
  await user.getIdToken(true);
}
