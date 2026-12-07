#!/usr/bin/env node
/**
 * One-time cleanup: moves the `email` field of every public profile (users/{uid}) into
 * users/{uid}/private/contact, then removes it from the profile. Public profiles are readable
 * by every signed-in account, so an email there is visible to anyone.
 *
 * Players who sign in again are moved by the app itself; this script covers everyone else.
 *
 *   Dry run (lists what would change, changes nothing):
 *     node scripts/migrate-private-emails.mjs
 *   Apply, with your own Google Cloud credentials (project owner or Firestore admin):
 *     ACCESS_TOKEN=$(gcloud auth print-access-token) node scripts/migrate-private-emails.mjs --apply
 *   Against the local emulator:
 *     FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 node scripts/migrate-private-emails.mjs --apply
 *
 * Uses the Firestore REST API, so it needs no extra packages. The token is read from the
 * environment and never printed.
 */
import { readFileSync } from 'node:fs';

const apply = process.argv.includes('--apply');
const config = JSON.parse(readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8'));
const projectId = process.env.FIREBASE_PROJECT_ID || config.projectId;
const databaseId = process.env.FIRESTORE_DATABASE_ID || config.firestoreDatabaseId || '(default)';
const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const base = emulator ? `http://${emulator}/v1` : 'https://firestore.googleapis.com/v1';
const root = `projects/${projectId}/databases/${databaseId}/documents`;

// The emulator accepts "owner" as an administrator token; production needs a real one.
const token = emulator ? 'owner' : process.env.ACCESS_TOKEN;
if (!token && apply) {
  console.error('Set ACCESS_TOKEN (for example: ACCESS_TOKEN=$(gcloud auth print-access-token)).');
  process.exit(1);
}
const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };

async function call(method, path, body) {
  const res = await fetch(`${base}/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`${method} ${path.split('?')[0]}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

let pageToken = '';
let found = 0;
let moved = 0;
do {
  const q = new URLSearchParams({ pageSize: '300', 'mask.fieldPaths': 'email' });
  if (pageToken) q.set('pageToken', pageToken);
  const page = await call('GET', `${root}/users?${q}`);
  for (const d of page.documents ?? []) {
    const email = d.fields?.email?.stringValue;
    if (!('email' in (d.fields ?? {}))) continue;
    found++;
    const uid = d.name.split('/').pop();
    if (!apply) { console.log(`would move: ${uid}`); continue; }
    if (email) {
      await call('PATCH', `${root}/users/${uid}/private/contact?updateMask.fieldPaths=email`, {
        fields: { email: { stringValue: email } },
      });
    }
    // A mask naming a field the body leaves out deletes that field, and only that field.
    await call('PATCH', `${d.name}?updateMask.fieldPaths=email&currentDocument.exists=true`, { fields: {} });
    moved++;
  }
  pageToken = page.nextPageToken ?? '';
} while (pageToken);

console.log(apply
  ? `Moved ${moved} of ${found} email(s) into private contact documents.`
  : `${found} public profile(s) still carry an email. Run again with --apply to move them.`);
