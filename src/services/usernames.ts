/**
 * Unique usernames. Each taken name has a claim document usernames/<name> = { uid, createdAt }.
 * The claim and the profile's `username` field are written together in one batch, and the
 * security rules (firestore.rules) only accept a profile username its owner has claimed,
 * so two players can never end up with the same name.
 */
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../utils/firebase';
import { normalizeUsername, usernameProblem } from '../utils/username';

/** 'off': the database refuses to read claims, i.e. the username rules are not published. */
export type UsernameCheck = 'free' | 'yours' | 'taken' | 'invalid' | 'off' | 'error';

const claimRef = (name: string) => doc(db, 'usernames', name);

/** Asks the server whether a name is free (one document read). */
export async function checkUsername(input: string, myUid?: string, privileged = false): Promise<UsernameCheck> {
  const name = normalizeUsername(input);
  if (usernameProblem(name, { privileged })) return 'invalid';
  try {
    const snap = await getDoc(claimRef(name));
    if (!snap.exists()) return 'free';
    return snap.data()?.uid === myUid ? 'yours' : 'taken';
  } catch (e: any) {
    return e?.code === 'permission-denied' ? 'off' : 'error';
  }
}

/**
 * Whether the server accepts usernames at all (one read). Every signed-in player may
 * read a claim, so a refusal means the rules are missing; anything else counts as on.
 */
export async function usernamesAvailable(): Promise<boolean> {
  try {
    await getDoc(claimRef('cheskys'));
    return true;
  } catch (e: any) {
    return e?.code !== 'permission-denied';
  }
}

/** One username and one change: a player may claim a name twice in all. */
export const MAX_USERNAME_CLAIMS = 2;

/** Claims made so far. A name set before the count existed used the first claim. */
export function usernameClaimsOf(data: Record<string, unknown> | undefined): number {
  if (!data) return 0;
  if (typeof data.usernameClaims === 'number') return data.usernameClaims;
  return data.username ? 1 : 0;
}

export class UsernameError extends Error {
  constructor(message: string, public code: 'invalid' | 'taken' | 'denied' | 'offline' | 'failed') {
    super(message);
  }
}

/**
 * Takes `input` for player `uid` and releases their previous name, all at once.
 * Throws a UsernameError with a plain-language message if it cannot.
 */
export async function claimUsername(uid: string, input: string, previous?: string | null, privileged = false): Promise<string> {
  const name = normalizeUsername(input);
  const problem = usernameProblem(name, { privileged });
  if (problem) throw new UsernameError(problem, 'invalid');

  let readDenied = false;
  const existing = await getDoc(claimRef(name)).catch((e: any) => {
    if (e?.code === 'permission-denied') readDenied = true;
    return null;
  });
  // Every signed-in player may read claims, so a refusal here means the database
  // rules for usernames have not been published yet.
  if (readDenied) {
    throw new UsernameError('Usernames are not switched on yet: the database rules need to be published. Try again later.', 'denied');
  }
  if (existing?.exists() && existing.data()?.uid !== uid) {
    throw new UsernameError(`@${name} is already taken.`, 'taken');
  }

  const old = previous ? normalizeUsername(previous) : '';
  const changing = old !== name;
  const profileSnap = changing ? await getDoc(doc(db, 'users', uid)).catch(() => { throw new UsernameError('Could not save the username. Try again.', 'failed'); }) : null;
  const claims = usernameClaimsOf(profileSnap?.data());
  // Admin accounts are exempt, the same as in firestore.rules.
  if (changing && !privileged && claims >= MAX_USERNAME_CLAIMS) {
    throw new UsernameError('You have already chosen your username and used your one change. It cannot be changed again.', 'denied');
  }

  const batch = writeBatch(db);
  if (!existing?.exists()) batch.set(claimRef(name), { uid, createdAt: serverTimestamp() });
  const profileUpdate: Record<string, unknown> = { username: name, updatedAt: serverTimestamp() };
  if (changing) profileUpdate.usernameClaims = claims + 1;
  batch.set(doc(db, 'users', uid), profileUpdate, { merge: true });

  if (old && old !== name) {
    const oldSnap = await getDoc(claimRef(old)).catch(() => null);
    if (oldSnap?.exists() && oldSnap.data()?.uid === uid) batch.delete(claimRef(old));
  }

  try {
    await batch.commit();
  } catch (e: any) {
    // The claim exists now but did not a moment ago: someone else took it first.
    if (e?.code === 'permission-denied') {
      const again = await getDoc(claimRef(name)).catch(() => null);
      if (again?.exists() && again.data()?.uid !== uid) throw new UsernameError(`@${name} was just taken.`, 'taken');
      throw new UsernameError('The server refused this name. Try another one.', 'denied');
    }
    if (e?.code === 'unavailable') throw new UsernameError('You seem to be offline. Try again when connected.', 'offline');
    if (e?.code === 'resource-exhausted') throw new UsernameError('The app has reached its daily limit. Try again tomorrow.', 'failed');
    throw new UsernameError('Could not save the username. Try again.', 'failed');
  }
  return name;
}

/**
 * For players who set a username before names were claimed: claims it for them if it is
 * still free. Returns the name if they own it now, or null if they need to pick another.
 */
export async function adoptLegacyUsername(uid: string, current: string | undefined, privileged = false): Promise<string | null> {
  if (!current) return null;
  const name = normalizeUsername(current);
  // An old name the new rules don't allow: ask for a new one, once that can be saved.
  if (name !== current || usernameProblem(name, { privileged })) return (await usernamesAvailable()) ? null : current;
  const state = await checkUsername(name, uid, privileged);
  if (state === 'yours') return name;
  // Can't tell (offline, or usernames not switched on yet): leave the name alone.
  if (state === 'error' || state === 'off') return name;
  if (state !== 'free') return null;
  try {
    const batch = writeBatch(db);
    batch.set(claimRef(name), { uid, createdAt: serverTimestamp() });
    await batch.commit();
    return name;
  } catch {
    return null;
  }
}
