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

/** How recent the server wants a sign-in for KÛRO and price changes (5 minutes, kept a bit shorter here). */
const ECONOMY_FRESH_MS = 4 * 60 * 1000;

/**
 * A Firebase ID token from a sign-in made in the last few minutes, for owner and admin
 * economy actions. Asks the developer to confirm their Google sign-in when it is older.
 * The server checks the token and the sign-in time itself; this only avoids a refused request.
 */
export async function freshIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error('Sign in first.'), { code: 'unauthenticated' });
  const age = await signInAgeMs();
  if (age === null || age >= ECONOMY_FRESH_MS) await reauthenticateWithPopup(user, new GoogleAuthProvider());
  return user.getIdToken(true);
}
