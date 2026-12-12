// Restore drill for the Firestore backup tool, against the emulator with synthetic data.
// Run with: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 npx tsx scripts/backup/backup.test.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, GeoPoint } from 'firebase-admin/firestore';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.log('SKIP: FIRESTORE_EMULATOR_HOST is not set (needs the Firestore emulator).');
  process.exit(0);
}
const cfg = JSON.parse(readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf8'));
const db = getFirestore(initializeApp({ projectId: cfg.projectId }, 'backup-test'), cfg.firestoreDatabaseId);
const script = path.join(path.dirname(new URL(import.meta.url).pathname), 'firestore-backup.ts');
const dir = mkdtempSync(path.join(tmpdir(), 'cheskys-backup-'));
const run = Date.now().toString(36);
const root = `zz_backup_test_${run}`;

const cli = (...args: string[]) => execFileSync('npx', ['tsx', script, ...args], { encoding: 'utf8', env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
const cliFails = (...args: string[]) => { try { cli(...args); return false; } catch { return true; } };

let passed = 0;
const t = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`PASS: ${name}`); };

(async () => {
  const when = Timestamp.fromMillis(1_765_000_000_123);
  const seeded: Record<string, any> = {
    [`${root}/alice`]: { name: 'Alice', kuro: 1200, at: when, place: new GeoPoint(36.19, 44.01), friend: db.doc(`${root}/bob`),
      raw: Buffer.from([1, 2, 3, 250]), nested: { list: [1, 'two', { three: true }], none: null } },
    [`${root}/bob`]: { name: 'Bob', kuro: 0 },
    [`${root}/alice/ledger/e1`]: { kind: 'earn', amount: 1200, at: when },
    // A subcollection under a document that has no fields of its own.
    [`${root}/ghost/notes/n1`]: { text: 'parent document does not exist' },
  };
  for (const [p, d] of Object.entries(seeded)) await db.doc(p).set(d);
  const file = path.join(dir, 'fs.ndjson.gz');

  await t('export writes every document, subcollections included, with a complete trailer', async () => {
    cli('export', file);
    const out = JSON.parse(cli('digest', file).trim());
    assert.equal(out.ok, true);
    const paths = gunzipSync(readFileSync(file)).toString('utf8').trim().split('\n').map(l => JSON.parse(l).path).filter(Boolean);
    for (const p of Object.keys(seeded)) assert.ok(paths.includes(p), `missing ${p}`);
  });

  await t('restore brings back the exact values and types', async () => {
    for (const p of Object.keys(seeded)) await db.doc(p).delete();
    assert.equal((await db.doc(`${root}/alice`).get()).exists, false);
    cli('restore', file);
    const a = (await db.doc(`${root}/alice`).get()).data()!;
    assert.ok(a.at instanceof Timestamp && a.at.toMillis() === when.toMillis());
    assert.ok(a.place instanceof GeoPoint && a.place.latitude === 36.19);
    assert.equal(a.friend.path, `${root}/bob`);
    assert.deepEqual([...a.raw], [1, 2, 3, 250]);
    assert.deepEqual(a.nested, { list: [1, 'two', { three: true }], none: null });
    assert.equal((await db.doc(`${root}/alice/ledger/e1`).get()).data()!.amount, 1200);
    assert.equal((await db.doc(`${root}/ghost/notes/n1`).get()).data()!.text, 'parent document does not exist');
  });

  await t('a re-export after the restore has the same content hash', async () => {
    const again = path.join(dir, 'fs2.ndjson.gz');
    cli('export', again);
    assert.equal(JSON.parse(cli('digest', again)).sha256, JSON.parse(cli('digest', file)).sha256);
  });

  await t('a cut-off or edited backup is reported as damaged and is not restored', async () => {
    const all = gunzipSync(readFileSync(file)).toString('utf8').trim().split('\n');
    const cut = path.join(dir, 'cut.ndjson.gz');
    writeFileSync(cut, gzipSync(all.slice(0, -1).join('\n') + '\n'));
    assert.ok(cliFails('digest', cut));
    assert.ok(cliFails('restore', cut));
    const edited = path.join(dir, 'edited.ndjson.gz');
    writeFileSync(edited, gzipSync(all.map(l => l.replace('"kuro":1200', '"kuro":999999')).join('\n') + '\n'));
    assert.ok(cliFails('digest', edited));
  });

  await t('the export stops instead of using up the daily read quota', async () => {
    assert.ok(cliFails('export', path.join(dir, 'capped.ndjson.gz'), '--max-docs=1'));
    assert.ok(cliFails('digest', path.join(dir, 'capped.ndjson.gz')));
  });

  await t('restore refuses to write anywhere but the emulator', async () => {
    let refused = false;
    try {
      execFileSync('npx', ['tsx', script, 'restore', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, FIRESTORE_EMULATOR_HOST: '' } });
    } catch (e: any) { refused = /emulator/.test(String(e.stderr)); }
    assert.ok(refused);
  });

  await t('restore splits large documents into batches under the 4 MiB message limit', async () => {
    // 12 documents of ~600 KB: one 400-document batch would be ~7 MB, over the limit.
    const big = Array.from({ length: 12 }, (_, i) => `${root}_big/d${i}`);
    for (const p of big) await db.doc(p).set({ blob: 'x'.repeat(600_000) });
    const bigFile = path.join(dir, 'big.ndjson.gz');
    cli('export', bigFile);
    for (const p of big) await db.doc(p).delete();
    cli('restore', bigFile);
    for (const p of big) assert.equal(((await db.doc(p).get()).data()!.blob as string).length, 600_000, p);
    for (const p of big) await db.doc(p).delete();
  });

  for (const p of Object.keys(seeded)) await db.doc(p).delete();
  console.log(`backup: ${passed} passed`);
  process.exit(0);
})().catch(e => { console.error('FAIL:', e); process.exit(1); });
