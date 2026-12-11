// The shop's price overrides and staff roles against the Firestore emulator.
// Run with: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 npx tsx server/shop/store.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { shopStore, staffRoleResolver, ShopError } from './store';
import { productById } from '../../src/shop/catalog';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.log('SKIP: FIRESTORE_EMULATOR_HOST is not set (needs the Firestore emulator).');
  process.exit(0);
}
const cfg = JSON.parse(readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf8'));
const db = getFirestore(initializeApp({ projectId: cfg.projectId }, 'shop-test'), cfg.firestoreDatabaseId);

let passed = 0;
const t = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`PASS: ${name}`); };
const rejects = async (p: Promise<unknown>, status: number) => {
  try { await p; } catch (e) { assert.ok(e instanceof ShopError, String(e)); assert.equal((e as ShopError).status, status, (e as Error).message); return; }
  assert.fail(`expected ${status}`);
};
let clock = Date.now(); // each run is newer than the last, so leftovers from earlier runs sort below
const store = shopStore(db, () => clock);

(async () => {
  const id = 'emblem-flame';
  const base = productById(id)!.price;
  await db.doc(`shop_catalog/${id}`).delete();

  await t('the catalogue price is used until an admin changes it', async () => {
    assert.equal((await store.priceFor(id)).price, base);
    assert.equal((await store.catalog()).prices[id].price, base);
  });
  await t('included and unknown products cannot be bought', async () => {
    await rejects(store.priceFor('board-ivory'), 400);
    await rejects(store.priceFor('nope'), 404);
    await rejects(store.priceFor(42), 400);
  });
  await t('an admin price change and a sale are applied, and the sale ends on time', async () => {
    const r = await store.setOverride(id, { price: base + 50 });
    assert.deepEqual(r.before, {});
    assert.equal((await store.priceFor(id)).price, base + 50);
    await store.setOverride(id, { salePrice: 10, saleEndsAt: clock + 60_000 });
    const q = (await store.catalog()).prices[id];
    assert.equal(q.price, 10);
    assert.equal(q.regular, base + 50);
    assert.equal(q.onSale, true);
    clock += 61_000;
    store.overrides(); // cache may still be warm; prices are computed at the current time
    assert.equal((await store.priceFor(id)).price, base + 50);
  });
  await t('bad changes are refused', async () => {
    await rejects(store.setOverride(id, { price: -1 }), 400);
    await rejects(store.setOverride(id, { price: 1.5 }), 400);
    await rejects(store.setOverride(id, { salePrice: base + 999, saleEndsAt: clock + 1000 }), 400);
    await rejects(store.setOverride(id, { owner: 'me' }), 400);
    await rejects(store.setOverride('board-ivory', { price: 5 }), 400);
  });
  await t('an unpublished product cannot be bought and leaves the featured list', async () => {
    await store.setOverride(id, { featured: true });
    assert.ok((await store.catalog()).featured.includes(id));
    await store.setOverride(id, { published: false });
    await rejects(store.priceFor(id), 410);
    assert.equal((await store.catalog()).prices[id].available, false);
    assert.ok(!(await store.catalog()).featured.includes(id));
    await store.setOverride(id, { published: true, featured: false, salePrice: null });
  });
  await t('failures are logged and listed newest first', async () => {
    await store.logFailure({ uid: 'u1', productId: id, status: 402, error: 'not enough KÛRO' });
    clock += 1000;
    await store.logFailure({ uid: 'u2', productId: id, status: 409, error: 'price changed' });
    const f = await store.failures(2);
    assert.deepEqual(f.map(x => x.status), [409, 402]);
  });
  await t('staff roles come from the server: founder, staff doc, or nothing', async () => {
    await db.doc('staff/dev-1').set({ role: 'developer' });
    await db.doc('staff/adm-1').set({ role: 'admin' });
    await db.doc('staff/mod-1').set({ role: 'moderator' });
    const roleOf = staffRoleResolver(db, async uid => uid === 'owner-1');
    assert.deepEqual(await roleOf('owner-1'), { role: 'super_admin', founder: true });
    assert.deepEqual(await roleOf('dev-1'), { role: 'super_admin', founder: false });
    assert.deepEqual(await roleOf('adm-1'), { role: 'admin', founder: false });
    assert.deepEqual(await roleOf('mod-1'), { role: 'moderator', founder: false });
    assert.deepEqual(await roleOf('player-1'), { role: null, founder: false });
  });

  console.log(`shop store: ${passed} passed`);
  process.exit(0);
})().catch(e => { console.error('FAIL:', e); process.exit(1); });
