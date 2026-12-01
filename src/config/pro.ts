/**
 * Chesskys PRO supporter plans.
 *
 * Payments go through Stripe Payment Links, so there is no backend or secret key:
 * create one Payment Link per plan in the Stripe dashboard and set its URL in the
 * matching environment variable (Vercel → Project → Settings → Environment Variables):
 *
 *   VITE_PRO_MONTHLY_URL   e.g. https://buy.stripe.com/xxxx
 *   VITE_PRO_YEARLY_URL
 *   VITE_PRO_LIFETIME_URL
 *
 * A plan without a link is shown as "Coming soon" and cannot be clicked.
 * Keep the prices below the same as the prices on the Stripe links.
 */

export type ProPlanId = 'monthly' | 'yearly' | 'lifetime';

export interface ProPlan {
  id: ProPlanId;
  name: string;
  /** Price in US dollars, shown on the card. */
  price: number;
  /** Shown after the price, e.g. "/ month". */
  period: string;
  description: string;
  url: string;
  highlight?: boolean;
}

const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};

export const PRO_PLANS: ProPlan[] = [
  {
    id: 'monthly',
    name: 'Monthly',
    price: 3.99,
    period: '/ month',
    description: 'Support Chesskys month to month.',
    url: env.VITE_PRO_MONTHLY_URL ?? '',
  },
  {
    id: 'yearly',
    name: 'Yearly',
    price: 29.99,
    period: '/ year',
    description: 'One payment a year, lowest price per month.',
    url: env.VITE_PRO_YEARLY_URL ?? '',
    highlight: true,
  },
  {
    id: 'lifetime',
    name: 'Founding Supporter',
    price: 79,
    period: 'once',
    description: 'Pay once and keep PRO for good.',
    url: env.VITE_PRO_LIFETIME_URL ?? '',
  },
];

/** Percent saved by paying yearly instead of twelve monthly payments. */
export function yearlySavingsPercent(plans: ProPlan[] = PRO_PLANS): number {
  const monthly = plans.find(p => p.id === 'monthly');
  const yearly = plans.find(p => p.id === 'yearly');
  if (!monthly || !yearly || monthly.price <= 0) return 0;
  return Math.max(0, Math.floor((1 - yearly.price / (monthly.price * 12)) * 100));
}

export function formatPrice(price: number): string {
  return Number.isInteger(price) ? `$${price}` : `$${price.toFixed(2)}`;
}

/**
 * Adds the buyer to a Stripe Payment Link so each payment in the Stripe dashboard
 * shows which player paid: `client_reference_id` is the player's account id and
 * `prefilled_email` fills the checkout form. Returns '' for a missing or non-https link.
 */
export function buildCheckoutUrl(baseUrl: string, buyer?: { uid?: string | null; email?: string | null }): string {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return '';
  }
  if (url.protocol !== 'https:') return '';
  // Stripe accepts letters, digits, '-' and '_' (up to 200 characters) as a reference id.
  if (buyer?.uid && /^[A-Za-z0-9_-]{1,200}$/.test(buyer.uid)) {
    url.searchParams.set('client_reference_id', buyer.uid);
  }
  if (buyer?.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email)) {
    url.searchParams.set('prefilled_email', buyer.email);
  }
  return url.toString();
}
