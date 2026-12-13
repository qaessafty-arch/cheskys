/**
 * Logical backup of the Cheskys Firestore database (Spark plan: managed backups and
 * point-in-time recovery need Blaze, which is not available, so this reads every document
 * through the Admin SDK instead).
 *
 *   export  <file.ndjson.gz>   read every document (subcollections included) into one file
 *   restore <file.ndjson.gz>   write a backup into the FIRESTORE EMULATOR only (restore drill)
 *   digest  <file.ndjson.gz>   print the document count and a content hash
 *
 * Production credentials: FIREBASE_SERVICE_ACCOUNT_JSON. With FIRESTORE_EMULATOR_HOST set the
 * emulator is used instead. `restore` refuses to run without FIRESTORE_EMULATOR_HOST: putting a
 * backup back into production is a deliberate, manual decision (docs/operations/BACKUP-AND-RESTORE.md).
 *
 * Each read counts against the Spark daily quota (50,000 reads). The export stops with an error
 * (and no "complete" trailer) past --max-docs (default 25,000), so it can never use up the
 * quota the live app needs. A file without the trailer is incomplete and `digest` says so.
 */
import { createReadStream, createWriteStream, readFileSync } from 'node:fs';
import { createGzip, createGunzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, Timestamp, GeoPoint, DocumentReference, type Firestore, type CollectionReference } from 'firebase-admin/firestore';

const FORMAT = 'cheskys-firestore-backup';
const cfg = JSON.parse(readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf8')) as { projectId: string; firestoreDatabaseId: string };

function database(): Firestore {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!process.env.FIRESTORE_EMULATOR_HOST && !raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not set (or set FIRESTORE_EMULATOR_HOST for the emulator).');
  const app = process.env.FIRESTORE_EMULATOR_HOST
    ? initializeApp({ projectId: cfg.projectId }, `backup-${Date.now()}`)
    : initializeApp({ credential: cert(JSON.parse(raw!)), projectId: cfg.projectId }, `backup-${Date.now()}`);
  return getFirestore(app, cfg.firestoreDatabaseId);
}

/** Firestore values to JSON that keeps their type, and back. */
export function encode(v: unknown): unknown {
  if (v === null || typeof v !== 'object') return v;
  if (v instanceof Timestamp) return { __t: 'ts', s: v.seconds, n: v.nanoseconds };
  if (v instanceof GeoPoint) return { __t: 'geo', lat: v.latitude, lng: v.longitude };
  if (v instanceof DocumentReference) return { __t: 'ref', path: v.path };
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return { __t: 'bytes', b64: Buffer.from(v as Uint8Array).toString('base64') };
  if (Array.isArray(v)) return v.map(encode);
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(v as object).sort()) out[k] = encode((v as Record<string, unknown>)[k]);
  return out;
}
export function decode(v: unknown, db: Firestore): unknown {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(x => decode(x, db));
  const o = v as Record<string, any>;
  switch (o.__t) {
    case 'ts': return new Timestamp(o.s, o.n);
    case 'geo': return new GeoPoint(o.lat, o.lng);
    case 'ref': return db.doc(o.path);
    case 'bytes': return Buffer.from(o.b64, 'base64');
  }
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(o)) out[k] = decode(o[k], db);
  return out;
}

async function exportAll(file: string, maxDocs: number) {
  const db = database();
  const gz = createGzip();
  const out = createWriteStream(file, { mode: 0o600 });
  gz.pipe(out);
  const write = async (obj: unknown) => { if (!gz.write(JSON.stringify(obj) + '\n')) await once(gz, 'drain'); };
  const hash = createHash('sha256');
  let docs = 0;
  const perCollection: Record<string, number> = {};
  await write({ format: FORMAT, version: 1, project: cfg.projectId, database: cfg.firestoreDatabaseId, startedAt: new Date().toISOString() });

  async function walk(col: CollectionReference) {
    let last: FirebaseFirestore.QueryDocumentSnapshot | null = null;
    // A page of large documents can pass the 4 MiB message limit (one page of 26 MB was
    // seen). Firestore allows 1 MiB per document, so when a page is refused, halve it and retry.
    let pageSize = 300;
    for (;;) {
      let q = col.orderBy('__name__').limit(pageSize);
      if (last) q = q.startAfter(last);
      let snap: FirebaseFirestore.QuerySnapshot;
      try {
        snap = await q.get();
      } catch (e: any) {
        const tooBig = e?.code === 8 || /RESOURCE_EXHAUSTED|exceeds maximum size/.test(String(e?.message ?? ''));
        if (tooBig && pageSize > 1) { pageSize = Math.max(1, Math.floor(pageSize / 2)); continue; }
        throw e;
      }
      for (const d of snap.docs) {
        if (++docs > maxDocs) throw new Error(`stopped at --max-docs ${maxDocs}: backup incomplete (raise the limit on a quiet day)`);
        const line = JSON.stringify({ path: d.ref.path, data: encode(d.data()) });
        hash.update(line + '\n');
        perCollection[col.id] = (perCollection[col.id] ?? 0) + 1;
        if (!gz.write(line + '\n')) await once(gz, 'drain');
        for (const sub of await d.ref.listCollections()) await walk(sub);
      }
      if (snap.size < pageSize) break;
      last = snap.docs[snap.docs.length - 1];
    }
  }
  // Documents that exist only as parents of subcollections have no data and are not listed;
  // their subcollections are still reached through listDocuments on each root collection.
  for (const root of await db.listCollections()) {
    await walk(root);
    for (const ref of await root.listDocuments()) {
      const snap = await ref.get();
      if (snap.exists) continue;
      for (const sub of await ref.listCollections()) await walk(sub);
    }
  }
  await write({ complete: true, documents: docs, sha256: hash.digest('hex'), collections: perCollection, finishedAt: new Date().toISOString() });
  gz.end();
  await once(out, 'finish');
  console.log(JSON.stringify({ documents: docs, collections: perCollection }));
}

async function* lines(file: string): AsyncGenerator<any> {
  const rl = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const l of rl) if (l.trim()) yield JSON.parse(l);
}

/** Count and hash of the document lines, and whether the file ends with its "complete" trailer. */
export async function digest(file: string) {
  const hash = createHash('sha256');
  let header: any = null, trailer: any = null, documents = 0;
  const docLines: string[] = [];
  for await (const o of lines(file)) {
    if (o.format) { header = o; continue; }
    if (o.complete) { trailer = o; continue; }
    documents++;
    const line = JSON.stringify({ path: o.path, data: o.data });
    hash.update(line + '\n');
    docLines.push(line);
  }
  const sha256 = hash.digest('hex');
  // The same documents in any order: a restored copy is read back in the emulator's order,
  // which need not match production's, so the drill compares this one.
  const content = createHash('sha256');
  for (const l of docLines.sort()) content.update(l + '\n');
  const contentSha256 = content.digest('hex');
  const ok = !!header && header.format === FORMAT && !!trailer && trailer.documents === documents && trailer.sha256 === sha256;
  return { ok, documents, sha256, contentSha256, header, trailer };
}

async function restore(file: string) {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('restore only writes to the Firestore emulator (set FIRESTORE_EMULATOR_HOST). See docs/operations/BACKUP-AND-RESTORE.md.');
  const d = await digest(file);
  if (!d.ok) throw new Error('the backup is incomplete or damaged; not restoring');
  const db = database();
  // A commit is one gRPC message, capped at 4 MiB. A count alone is not enough (400 large
  // documents once made a 26 MB message), so a batch also closes before it passes ~3 MB.
  // One Firestore document is at most 1 MiB, so a single document always fits.
  const MAX_BATCH_BYTES = 3 * 1024 * 1024;
  let batch = db.batch(), n = 0, bytes = 0, total = 0;
  for await (const o of lines(file)) {
    if (!o.path) continue;
    const size = JSON.stringify(o.data ?? null).length + o.path.length;
    if (n > 0 && (n === 400 || bytes + size > MAX_BATCH_BYTES)) { await batch.commit(); batch = db.batch(); n = 0; bytes = 0; }
    batch.set(db.doc(o.path), decode(o.data, db) as Record<string, unknown>);
    n++; bytes += size; total++;
  }
  if (n) await batch.commit();
  console.log(JSON.stringify({ restored: total }));
}

const [cmd, file, ...rest] = process.argv.slice(2);
const maxArg = rest.find(a => a.startsWith('--max-docs='));
const maxDocs = maxArg ? Number(maxArg.split('=')[1]) : 25_000;
(async () => {
  if (!file) throw new Error('usage: firestore-backup.ts export|restore|digest|diff <file.ndjson.gz> [second.ndjson.gz] [--max-docs=N]');
  if (cmd === 'export') await exportAll(file, maxDocs);
  else if (cmd === 'restore') await restore(file);
  else if (cmd === 'digest') {
    const d = await digest(file);
    console.log(JSON.stringify({ ok: d.ok, documents: d.documents, sha256: d.sha256, contentSha256: d.contentSha256, collections: d.trailer?.collections ?? null }));
    if (!d.ok) process.exit(2);
  } else if (cmd === 'diff') {
    // Which documents differ between two backups: paths and field names only, never values.
    const read = async (f: string) => {
      const m = new Map<string, any>();
      for await (const o of lines(f)) if (o.path) m.set(o.path, o.data);
      return m;
    };
    const [a, b] = [await read(file), await read(rest[0])];
    let shown = 0;
    for (const [path, da] of a) {
      if (shown >= 20) break;
      if (!b.has(path)) { console.log(`only in first: ${path}`); shown++; continue; }
      const db2 = b.get(path);
      if (JSON.stringify(da) === JSON.stringify(db2)) continue;
      const keys = new Set([...Object.keys(da ?? {}), ...Object.keys(db2 ?? {})]);
      const changed = [...keys].filter(k => JSON.stringify(da?.[k]) !== JSON.stringify(db2?.[k]));
      console.log(`differs: ${path} fields: ${changed.join(',')}`);
      shown++;
    }
    for (const path of b.keys()) if (!a.has(path) && shown++ < 20) console.log(`only in second: ${path}`);
    console.log(`diff done (${shown} shown)`);
  } else throw new Error(`unknown command ${cmd}`);
  process.exit(0);
})().catch(e => { console.error(`[backup] ${e?.message ?? e}`); process.exit(1); });
