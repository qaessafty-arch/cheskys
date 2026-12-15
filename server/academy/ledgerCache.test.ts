import assert from 'node:assert/strict';
import type { AcademyLedger } from './ledger';
import { cachedLedger } from './ledgerCache';

let pass = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); pass++; console.log('PASS', name); };

function fake() {
  const kuro = new Map<string, number>();
  const calls = { summary: 0, balance: 0 };
  const inner = {
    async summary(uid: string) { calls.summary++; return { kuro: kuro.get(uid) ?? 0 } as any; },
    async balance(uid: string) { calls.balance++; return { kuro: kuro.get(uid) ?? 0 }; },
    async buy(uid: string, _item: unknown) { kuro.set(uid, (kuro.get(uid) ?? 0) - 10); return { ok: true } as any; },
    async answer(uid: string) { kuro.set(uid, (kuro.get(uid) ?? 0) + 1); throw new Error('boom'); },
    async completeLesson() { return {} as any; }, async claimLevel() { return {} as any; },
    async adjust(uid: string, amount: number) { kuro.set(uid, (kuro.get(uid) ?? 0) + amount); return {} as any; },
    async equip() { return {} as any; },
    async topUp(uid: string, amount: number) { kuro.set(uid, (kuro.get(uid) ?? 0) + amount); return { credited: true, kuro: kuro.get(uid)! }; },
    async reconcilePayment() { kuro.set('a', 0); return { found: true, uid: 'a' }; },
    async history() { return { entries: [], more: false }; },
    async entitlements() { return { themes: [] }; },
  } as unknown as AcademyLedger;
  return { inner, kuro, calls };
}

(async () => {
  await test('a second look at the wallet is served from memory', async () => {
    const f = fake(); f.kuro.set('a', 50);
    const l = cachedLedger(f.inner);
    assert.equal((await l.summary('a')).kuro, 50);
    assert.equal((await l.summary('a')).kuro, 50);
    assert.equal((await l.balance('a')).kuro, 50);
    assert.equal(f.calls.summary, 1);
    assert.equal(f.calls.balance, 0);
  });
  await test('a purchase, top-up or adjustment shows at once', async () => {
    const f = fake(); f.kuro.set('a', 50);
    const l = cachedLedger(f.inner);
    await l.summary('a');
    await l.buy('a', 'x');
    assert.equal((await l.summary('a')).kuro, 40);
    await l.topUp('a', 100, 'cs_1');
    assert.equal((await l.balance('a')).kuro, 140);
    await l.adjust('a', -40, 'note');
    assert.equal((await l.summary('a')).kuro, 100);
  });
  await test('a failed write still forgets the view', async () => {
    const f = fake(); f.kuro.set('a', 5);
    const l = cachedLedger(f.inner);
    await l.summary('a');
    await assert.rejects(l.answer('a', 'q', 'x'));
    assert.equal((await l.summary('a')).kuro, 6);
  });
  await test('a refund found by payment forgets that player', async () => {
    const f = fake(); f.kuro.set('a', 70);
    const l = cachedLedger(f.inner);
    await l.summary('a');
    await l.reconcilePayment('pi_1', { disputeOpen: true });
    assert.equal((await l.summary('a')).kuro, 0);
  });
  await test('forget() is for changes made elsewhere (KÛRO from online games)', async () => {
    const f = fake(); f.kuro.set('a', 1);
    const l = cachedLedger(f.inner);
    await l.summary('a');
    f.kuro.set('a', 9);
    assert.equal((await l.summary('a')).kuro, 1);
    l.forget('a');
    assert.equal((await l.summary('a')).kuro, 9);
  });
  await test('views expire after the time limit; players do not share views', async () => {
    const f = fake(); f.kuro.set('a', 1); f.kuro.set('b', 2);
    let t = 0;
    const l = cachedLedger(f.inner, 1000, () => t);
    await l.summary('a');
    assert.equal((await l.summary('b')).kuro, 2);
    f.kuro.set('a', 3);
    t = 1500;
    assert.equal((await l.summary('a')).kuro, 3);
  });
  console.log(`ledgerCache: ${pass} passed`);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
