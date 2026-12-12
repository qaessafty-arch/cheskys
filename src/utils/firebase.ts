import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signOut as firebaseSignOut, connectAuthEmulator, signInWithCredential } from 'firebase/auth';
import { 
  initializeFirestore, 
  persistentLocalCache,
  persistentMultipleTabManager,
  getFirestore, 
  connectFirestoreEmulator,
  doc, 
  getDocFromServer,
  setDoc as fbSetDoc,
  updateDoc as fbUpdateDoc,
  addDoc as fbAddDoc,
  deleteDoc as fbDeleteDoc,
  setLogLevel,
  DocumentReference,
  CollectionReference,
  SetOptions,
  UpdateData
} from 'firebase/firestore';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import firebaseConfig from '../../firebase-applet-config.json';

export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

/*
 * App Check: proves requests come from this site, so a script cannot drain the
 * database allowance with the public config. Off until VITE_RECAPTCHA_SITE_KEY
 * (a reCAPTCHA v3 site key registered in Firebase App Check) is set at build time.
 * Turn on enforcement in the Firebase console only after the site has run with
 * the key for a while and the console shows its requests as verified.
 */
const appCheckSiteKey = import.meta.env?.VITE_RECAPTCHA_SITE_KEY as string | undefined;
if (appCheckSiteKey && typeof window !== 'undefined') {
  try {
    initializeAppCheck(app, { provider: new ReCaptchaV3Provider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
  } catch (err) {
    console.warn('App Check did not start:', (err as Error)?.message);
  }
}

export const auth = getAuth(app);
export { firebaseSignOut };

// Silence verbose internal Firebase SDK backoff errors & stream retry warnings
try {
  setLogLevel('silent');
} catch {}

// Use initializeFirestore with experimentalForceLongPolling to fix "Could not reach Cloud Firestore backend"
// which is a common issue in some sandboxed environments.
//
// Documents are cached on the device (IndexedDB, shared by all tabs). A reload or a
// reconnect resumes listeners instead of downloading everything again, which keeps the
// daily read count down. Node (tests) and browsers without IndexedDB use memory as before.
const firestoreSettings = {
  experimentalForceLongPolling: true,
  ...(typeof indexedDB !== 'undefined' ? { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) } : {}),
};
export const db = firebaseConfig.firestoreDatabaseId
  ? initializeFirestore(app, firestoreSettings, firebaseConfig.firestoreDatabaseId)
  : initializeFirestore(app, firestoreSettings);

export const googleProvider = new GoogleAuthProvider();

// Local development only (never in a production build): `VITE_USE_FIREBASE_EMULATORS=true npm run dev`
// talks to the Auth and Firestore emulators, and window.__emulatorGoogleSignIn(uid, name) signs in
// a fake Google account there (optionally with a given email), so two browser windows can be two real players.
if (import.meta.env?.DEV && import.meta.env?.VITE_USE_FIREBASE_EMULATORS === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8085);
  (window as any).__emulatorGoogleSignIn = (uid: string, name: string, email = `${uid}@example.com`) =>
    signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: uid, email, name, email_verified: true })));
  // A fresh ID token for tests of owner/admin actions that need a recent sign-in.
  (window as any).__emulatorIdToken = () => auth.currentUser?.getIdToken(true) ?? Promise.resolve(null);
}
/** Firebase Storage, loaded on first use (avatar uploads) so it is not part of startup. */
export async function getAppStorage() {
  const { getStorage } = await import('firebase/storage');
  return getStorage(app);
}

export default { app, auth, db, googleProvider };

/**
 * Validates the connection to Firestore by attempting to fetch a document directly from the server.
 */
export async function testFirestoreConnection() {
  try {
    if (isFirestoreQuotaExhausted()) return true;
    // Try to fetch a dummy document from the server to verify connectivity
    await getDocFromServer(doc(db, '_system_health_', 'ping'));
    return true;
  } catch (error) {
    if (isFirestoreQuotaExhaustedError(error)) {
      setFirestoreQuotaExhausted(true);
      return true;
    }
    if (error instanceof Error && (error.message.includes('unavailable') || error.message.includes('offline'))) {
      console.warn('Firestore connection notice (using resilient local mode).');
    }
    return false;
  }
}

// Perform initial connection test
testFirestoreConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function isFirestoreQuotaExhaustedError(error: unknown): boolean {
  if (!error) return false;
  const msg = error instanceof Error ? error.message : String(error);
  const code = (error as any)?.code || '';
  return (
    code === 'resource-exhausted' ||
    code.includes('resource-exhausted') ||
    msg.includes('resource-exhausted') ||
    msg.includes('Quota limit exceeded') ||
    msg.includes('quota metric') ||
    msg.includes('Free daily write units')
  );
}

const TODAY = new Date().toISOString().slice(0, 10);
const QUOTA_KEY = 'firestore_write_quota_exhausted_day';

// Quota exhaustion flag - default to false so writes operate normally
let quotaExhaustedNoticeShown = false;

export function isFirestoreQuotaExhausted(): boolean {
  return quotaExhaustedNoticeShown;
}

export function setFirestoreQuotaExhausted(exhausted = true): void {
  quotaExhaustedNoticeShown = exhausted;
  try {
    if (exhausted) {
      localStorage.setItem(QUOTA_KEY, TODAY);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('firestore_quota_exhausted'));
      }
    } else {
      localStorage.removeItem(QUOTA_KEY);
    }
  } catch {}
}

/**
 * Safe write wrappers that check quota beforehand and catch errors gracefully,
 * completely preventing Firestore SDK from triggering retry loops or backoff errors.
 */
export async function safeSetDoc<T = any>(
  reference: DocumentReference<T>,
  data: any,
  options?: SetOptions
): Promise<void> {
  if (isFirestoreQuotaExhausted()) return;
  try {
    if (options) {
      await fbSetDoc(reference, data, options);
    } else {
      await fbSetDoc(reference, data);
    }
  } catch (error: any) {
    if (isFirestoreQuotaExhaustedError(error)) {
      setFirestoreQuotaExhausted(true);
      return;
    }
    console.warn('[Firestore] safeSetDoc notice:', error?.message);
  }
}

export async function safeUpdateDoc<T = any>(
  reference: DocumentReference<T>,
  data: UpdateData<any> | Record<string, any>
): Promise<void> {
  if (isFirestoreQuotaExhausted()) return;
  try {
    await fbUpdateDoc(reference, data as any);
  } catch (error: any) {
    if (isFirestoreQuotaExhaustedError(error)) {
      setFirestoreQuotaExhausted(true);
      return;
    }
    console.warn('[Firestore] safeUpdateDoc notice:', error?.message);
  }
}

export async function safeAddDoc<T = any>(
  reference: CollectionReference<T>,
  data: any
): Promise<DocumentReference<T> | null> {
  if (isFirestoreQuotaExhausted()) return null;
  try {
    return await fbAddDoc(reference, data);
  } catch (error: any) {
    if (isFirestoreQuotaExhaustedError(error)) {
      setFirestoreQuotaExhausted(true);
      return null;
    }
    console.warn('[Firestore] safeAddDoc notice:', error?.message);
    return null;
  }
}

export async function safeDeleteDoc<T = any>(
  reference: DocumentReference<T>
): Promise<void> {
  if (isFirestoreQuotaExhausted()) return;
  try {
    await fbDeleteDoc(reference);
  } catch (error: any) {
    if (isFirestoreQuotaExhaustedError(error)) {
      setFirestoreQuotaExhausted(true);
      return;
    }
    console.warn('[Firestore] safeDeleteDoc notice:', error?.message);
  }
}

/**
 * Safely executes a Firestore write operation. If Firestore's free daily write
 * quota is exhausted or an error occurs, it falls back to the provided fallback value
 * without crashing or locking up user interactions.
 */
export async function safeFirestoreWrite<T>(
  writeFn: () => Promise<T>,
  fallbackValue: T,
  operationName = 'write'
): Promise<T> {
  if (isFirestoreQuotaExhausted()) {
    return fallbackValue;
  }
  try {
    return await writeFn();
  } catch (error: any) {
    if (isFirestoreQuotaExhaustedError(error)) {
      setFirestoreQuotaExhausted(true);
      return fallbackValue;
    }
    console.warn(`[Firestore Write Notice] ${operationName} write warning:`, error?.message);
    return fallbackValue;
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): void {
  if (isFirestoreQuotaExhaustedError(error)) {
    setFirestoreQuotaExhausted(true);
    return;
  }

  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.warn('Firestore Notice: ', JSON.stringify(errInfo));
}
