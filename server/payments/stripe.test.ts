// Buying KÛRO: Stripe signatures, what gets credited and the Checkout request.
// Run with: npx tsx server/payments/stripe.test.ts
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifySignature, decide, formEncode, createCheckout, checkoutParams, paymentsEnabled, PaymentError } from './stripe';
import { KURO_PACKS, kuroPack } from '../../src/academy/economy';

let passed = 0;
const t = async (name: string, fn: () => void | Promise<void>) => { await fn(); passed++; console.log(`PASS: ${name}`); };
const SECRET = 'whsec_test';
const sign = (body: string, ts: number, secret = SECRET) => `t=${ts},v1=${createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex')}`;
const NOW = 1_800_000_000;
const pack = KURO_PACKS[1];
const session = (over: Record<string, unknown> = {}) => ({
  type: 'checkout.session.completed',
  data: { object: { object: 'checkout.session', id: 'cs_test_abc', payment_status: 'paid', amount_total: pack.priceCents, currency: 'usd', client_reference_id: 'user1', metadata: { uid: 'user1', packId: pack.id }, ...over } },
});

(async () => {
  await t('a correctly signed body is accepted', () => {
    const body = JSON.stringify(session());
    assert.equal(verifySignature(body, sign(body, NOW), SECRET, NOW), true);
  });
  await t('a changed body is rejected', () => {
    const body = JSON.stringify(session());
    assert.equal(verifySignature(body.replace('user1', 'user2'), sign(body, NOW), SECRET, NOW), false);
  });
  await t('the wrong secret is rejected', () => {
    const body = '{}';
    assert.equal(verifySignature(body, sign(body, NOW, 'whsec_other'), SECRET, NOW), false);
  });
  await t('an old event cannot be replayed', () => {
    const body = '{}';
    assert.equal(verifySignature(body, sign(body, NOW - 3600), SECRET, NOW), false);
  });
  await t('a missing or malformed header is rejected', () => {
    assert.equal(verifySignature('{}', undefined, SECRET, NOW), false);
    assert.equal(verifySignature('{}', 't=abc,v1=zz', SECRET, NOW), false);
    assert.equal(verifySignature('{}', `t=${NOW}`, SECRET, NOW), false);
  });
  await t('a paid session credits its pack to its account', () => {
    assert.deepEqual(decide(session()), { action: 'credit', uid: 'user1', kuro: pack.kuro, ref: 'cs_test_abc', paymentIntent: null });
    assert.equal((decide(session({ payment_intent: 'pi_123' })) as any).paymentIntent, 'pi_123');
    assert.equal((decide(session({ payment_intent: 'evil/../x' })) as any).paymentIntent, null);
  });
  const charge = (over: Record<string, unknown> = {}) => ({ type: 'charge.refunded', data: { object: { object: 'charge', payment_intent: 'pi_123', amount: 499, amount_refunded: 499, ...over } } });
  await t('a refund names its payment and how much was refunded', () => {
    assert.deepEqual(decide(charge()), { action: 'refund', paymentIntent: 'pi_123', refundedCents: 499, chargedCents: 499 });
    assert.deepEqual(decide(charge({ amount_refunded: 200 })), { action: 'refund', paymentIntent: 'pi_123', refundedCents: 200, chargedCents: 499 });
    assert.equal(decide(charge({ payment_intent: { id: 'pi_456' } })).action, 'refund');
  });
  await t('a refund with odd amounts or no payment changes nothing', () => {
    assert.equal(decide(charge({ amount_refunded: 600 })).action, 'ignore');
    assert.equal(decide(charge({ amount: 0 })).action, 'ignore');
    assert.equal(decide(charge({ payment_intent: null })).action, 'ignore');
  });
  await t('a dispute takes back until the seller wins it', () => {
    const d = (type: string, status?: string) => decide({ type, data: { object: { object: 'dispute', payment_intent: 'pi_123', status } } });
    assert.deepEqual(d('charge.dispute.created', 'needs_response'), { action: 'dispute', paymentIntent: 'pi_123', open: true });
    assert.deepEqual(d('charge.dispute.closed', 'lost'), { action: 'dispute', paymentIntent: 'pi_123', open: true });
    assert.deepEqual(d('charge.dispute.closed', 'won'), { action: 'dispute', paymentIntent: 'pi_123', open: false });
  });
  await t('an unpaid session credits nothing', () => {
    assert.equal(decide(session({ payment_status: 'unpaid' })).action, 'ignore');
  });
  await t('a session whose amount does not match the pack credits nothing', () => {
    assert.equal(decide(session({ amount_total: 1 })).action, 'ignore');
    assert.equal(decide(session({ currency: 'eur' })).action, 'ignore');
  });
  await t('an unknown pack or a mismatched account credits nothing', () => {
    assert.equal(decide(session({ metadata: { uid: 'user1', packId: 'pack-free' } })).action, 'ignore');
    assert.equal(decide(session({ metadata: { uid: 'someone-else', packId: pack.id } })).action, 'ignore');
    assert.equal(decide(session({ client_reference_id: '../x' })).action, 'ignore');
  });
  await t('other event types are ignored', () => {
    assert.equal(decide({ type: 'payment_intent.created' }).action, 'ignore');
  });
  await t('form encoding nests keys the way Stripe expects', () => {
    assert.equal(formEncode({ a: 1, b: { c: 'x y', d: [{ e: 2 }] } }), 'a=1&b%5Bc%5D=x%20y&b%5Bd%5D%5B0%5D%5Be%5D=2');
  });
  await t('the Checkout request carries the server price and the account', () => {
    const p = checkoutParams(pack, 'user1', 'https://cheskys.online');
    assert.equal(p.line_items[0].price_data.unit_amount, pack.priceCents);
    assert.equal(p.client_reference_id, 'user1');
    assert.deepEqual(p.metadata, { uid: 'user1', packId: pack.id });
    assert.equal(p.success_url, 'https://cheskys.online/academy?topup=success');
  });
  await t('without keys, buying is reported as switched off', async () => {
    assert.equal(paymentsEnabled({ appOrigin: 'x' }), false);
    await assert.rejects(createCheckout({ appOrigin: 'x' }, pack.id, 'user1'), (e: any) => e instanceof PaymentError && e.status === 503);
  });
  await t('with keys, Checkout is opened on Stripe with the secret key', async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fake = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response(JSON.stringify({ url: 'https://checkout.stripe.com/c/pay/cs_1' }), { status: 200 }); }) as unknown as typeof fetch;
    const r = await createCheckout({ secretKey: 'sk_test_1', webhookSecret: SECRET, appOrigin: 'https://cheskys.online' }, pack.id, 'user1', fake);
    assert.equal(r.url, 'https://checkout.stripe.com/c/pay/cs_1');
    assert.equal(seen!.url, 'https://api.stripe.com/v1/checkout/sessions');
    assert.equal((seen!.init.headers as Record<string, string>).authorization, 'Bearer sk_test_1');
    assert.match(String(seen!.init.body), new RegExp(`unit_amount%5D=${pack.priceCents}`));
  });
  await t('an unknown pack is refused before calling Stripe', async () => {
    await assert.rejects(createCheckout({ secretKey: 'k', webhookSecret: 's', appOrigin: 'x' }, 'pack-free', 'u'), (e: any) => e.status === 404);
  });
  await t('every pack has a positive price and amount', () => {
    assert.ok(KURO_PACKS.every(p => p.kuro > 0 && p.priceCents >= 50 && kuroPack(p.id) === p));
  });
  console.log(`\n${passed} passed, 0 failed`);
})().catch(e => { console.error('FAIL:', e); process.exit(1); });
