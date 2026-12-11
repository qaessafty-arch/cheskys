/**
 * Buying KÛRO with real money, through Stripe Checkout.
 *
 * Nothing here trusts the browser: it asks for a pack by id, this server looks up the pack's
 * KÛRO and price (src/academy/economy.ts) and opens a Checkout Session on Stripe. KÛRO is only
 * credited when Stripe calls the webhook with a signed `checkout.session.completed` event for a
 * paid session whose amount and currency match the pack, and each session is credited once.
 *
 * Switched off until the server has STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET. This module
 * calls Stripe's HTTP API with fetch and checks signatures with node:crypto, so it adds no
 * dependency.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { kuroPack, CURRENCY, type KuroPack } from '../../src/academy/economy';

export interface StripeConfig {
  secretKey?: string;
  webhookSecret?: string;
  /** Where Checkout sends the player back, e.g. https://cheskys.online */
  appOrigin: string;
}

export const paymentsEnabled = (c: StripeConfig) => !!c.secretKey && !!c.webhookSecret;

/** Stripe's form encoding, with nested keys like line_items[0][price_data][currency]. */
export function formEncode(obj: Record<string, unknown>, prefix = ''): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') parts.push(formEncode(v as Record<string, unknown>, key));
    else parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return parts.filter(Boolean).join('&');
}

/** The Checkout Session request for one pack and one account. */
export function checkoutParams(pack: KuroPack, uid: string, appOrigin: string) {
  return {
    mode: 'payment',
    client_reference_id: uid,
    success_url: `${appOrigin}/academy?topup=success`,
    cancel_url: `${appOrigin}/academy?topup=cancelled`,
    'line_items': [{
      quantity: 1,
      price_data: {
        currency: pack.currency,
        unit_amount: pack.priceCents,
        product_data: { name: `${pack.kuro} ${CURRENCY}`, description: `${pack.label}: ${pack.kuro} ${CURRENCY} for CHESKYS` },
      },
    }],
    metadata: { uid, packId: pack.id },
  };
}

export class PaymentError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Opens a Checkout Session and returns the page to send the player to. */
export async function createCheckout(cfg: StripeConfig, packId: unknown, uid: string, fetchImpl: typeof fetch = fetch): Promise<{ url: string }> {
  if (!paymentsEnabled(cfg)) throw new PaymentError(503, `Buying ${CURRENCY} is not switched on yet.`);
  const pack = kuroPack(packId);
  if (!pack) throw new PaymentError(404, 'No such pack.');
  const res = await fetchImpl('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { authorization: `Bearer ${cfg.secretKey}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: formEncode(checkoutParams(pack, uid, cfg.appOrigin)),
  });
  const body = await res.json().catch(() => null) as { url?: string; error?: { message?: string } } | null;
  if (!res.ok || !body?.url) {
    console.error('[Payments] Checkout failed:', res.status, body?.error?.message);
    throw new PaymentError(502, 'The payment page could not be opened. Please try again.');
  }
  return { url: body.url };
}

/**
 * Checks a Stripe-Signature header (t=…,v1=…) over the raw body. Rejects old timestamps, so a
 * captured event cannot be replayed later.
 */
export function verifySignature(raw: Buffer | string, header: unknown, secret: string, nowSeconds: number, toleranceSeconds = 300): boolean {
  if (typeof header !== 'string' || !secret) return false;
  let t = '';
  const sigs: string[] = [];
  for (const part of header.split(',')) {
    const [k, v] = part.split('=');
    if (k === 't') t = v ?? '';
    if (k === 'v1' && v) sigs.push(v);
  }
  const ts = Number(t);
  if (!t || !Number.isFinite(ts) || !sigs.length) return false;
  if (Math.abs(nowSeconds - ts) > toleranceSeconds) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${typeof raw === 'string' ? raw : raw.toString('utf8')}`).digest('hex');
  const exp = Buffer.from(expected, 'hex');
  return sigs.some(s => {
    const got = Buffer.from(s, 'hex');
    return got.length === exp.length && timingSafeEqual(got, exp);
  });
}

/** What to credit for a verified event, or why nothing is credited. */
export type WebhookDecision =
  | { action: 'credit'; uid: string; kuro: number; ref: string }
  | { action: 'ignore'; why: string };

export function decide(event: any): WebhookDecision {
  if (event?.type !== 'checkout.session.completed' && event?.type !== 'checkout.session.async_payment_succeeded') {
    return { action: 'ignore', why: `event ${event?.type}` };
  }
  const s = event.data?.object;
  if (!s || s.object !== 'checkout.session') return { action: 'ignore', why: 'not a session' };
  if (s.payment_status !== 'paid') return { action: 'ignore', why: `payment ${s.payment_status}` };
  const pack = kuroPack(s.metadata?.packId);
  if (!pack) return { action: 'ignore', why: 'unknown pack' };
  if (s.amount_total !== pack.priceCents || String(s.currency).toLowerCase() !== pack.currency) return { action: 'ignore', why: 'amount does not match the pack' };
  const uid = s.client_reference_id;
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) || s.metadata?.uid !== uid) return { action: 'ignore', why: 'no account' };
  if (typeof s.id !== 'string') return { action: 'ignore', why: 'no session id' };
  return { action: 'credit', uid, kuro: pack.kuro, ref: s.id };
}
