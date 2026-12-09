/**
 * Starts the Firestore → Postgres copy in the background when COPY_FROM_FIRESTORE is set on the
 * server (Render dashboard → Environment). "1" copies (and resumes after a stop); any other value,
 * such as "catchup1", re-copies everything once. Remove the setting when the copy is finished.
 */
import type { Pool } from 'pg';
import type { Firestore } from 'firebase-admin/firestore';
import { runCopy } from './firestoreCopy';
import { firestoreSource } from './firestoreSource';

export function startFirestoreCopy(pool: Pool, dbReady: Promise<boolean>, firestore: () => Firestore): void {
  const label = (process.env.COPY_FROM_FIRESTORE || '').trim();
  if (!label) return;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(label)) {
    console.error('[copy] COPY_FROM_FIRESTORE must be "1" or a short label like "catchup1"; not copying');
    return;
  }
  void (async () => {
    if (!(await dbReady)) { console.error('[copy] database not ready; not copying'); return; }
    let db: Firestore;
    try {
      db = firestore();
    } catch {
      console.error('[copy] FIREBASE_SERVICE_ACCOUNT_JSON is not set or not valid on the server; not copying');
      return;
    }
    console.log(`[copy] starting (COPY_FROM_FIRESTORE=${label})`);
    try {
      const r = await runCopy(pool, firestoreSource(db), { label });
      console.log(`[copy] result: ${r.status}`);
    } catch (e) {
      // Progress up to the last finished page is saved; the next start resumes from there.
      const err = e as { code?: unknown; message?: unknown; name?: unknown };
      console.error('[copy] stopped by an error; progress is saved:', err?.code ?? err?.name ?? 'error', typeof err?.message === 'string' ? err.message.slice(0, 300) : '');
    }
  })();
}
