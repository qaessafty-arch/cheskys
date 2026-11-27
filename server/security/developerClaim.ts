import crypto from 'crypto';
import { cert, getApps, initializeApp, App } from 'firebase-admin/app';
import { getAuth, Auth } from 'firebase-admin/auth';

/**
 * Developer access is granted by a Firebase custom claim, `developer: true`,
 * set on the server after the developer passphrase is checked. Nothing in the
 * browser bundle can grant it.
 *
 * Configuration (server environment variables, never committed):
 *   FIREBASE_SERVICE_ACCOUNT_JSON  Service account key JSON, as one string.
 *   DEVELOPER_PASSPHRASE_SHA256    SHA-256 hex digest of the passphrase.
 *
 * If either is missing, the feature stays off and every request is refused.
 */

let adminApp: App | null = null;

function getAdminAuth(): Auth | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  if (!adminApp) {
    const existing = getApps()[0];
    adminApp = existing ?? initializeApp({ credential: cert(JSON.parse(raw)) });
  }
  return getAuth(adminApp);
}

export function developerUnlockConfigured(): boolean {
  return !!process.env.FIREBASE_SERVICE_ACCOUNT_JSON && !!process.env.DEVELOPER_PASSPHRASE_SHA256;
}

/** Compares digests of both values, so the check takes the same time whatever the input. */
export function passphraseMatches(input: unknown): boolean {
  const expected = process.env.DEVELOPER_PASSPHRASE_SHA256 ?? '';
  if (typeof input !== 'string' || !expected) return false;
  const given = crypto.createHash('sha256').update(input.trim()).digest();
  const want = Buffer.from(expected.trim().toLowerCase(), 'hex');
  return want.length === given.length && crypto.timingSafeEqual(given, want);
}

/** Verifies the caller's Firebase ID token and grants the developer claim if the passphrase is right. */
export async function grantDeveloperClaim(idToken: string, passphrase: unknown): Promise<{ ok: true; uid: string } | { ok: false; status: number; error: string }> {
  const auth = getAdminAuth();
  if (!auth || !developerUnlockConfigured()) {
    return { ok: false, status: 503, error: 'Developer unlock is not configured on this server.' };
  }
  let uid: string;
  try {
    uid = (await auth.verifyIdToken(idToken)).uid;
  } catch {
    return { ok: false, status: 401, error: 'Sign in again to unlock developer mode.' };
  }
  if (!passphraseMatches(passphrase)) {
    return { ok: false, status: 403, error: 'Incorrect passphrase.' };
  }
  const user = await auth.getUser(uid);
  await auth.setCustomUserClaims(uid, { ...(user.customClaims ?? {}), developer: true });
  return { ok: true, uid };
}
