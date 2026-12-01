// Run with: npx tsx src/config/pro.test.ts
import { buildCheckoutUrl, formatPrice, PRO_PLANS, yearlySavingsPercent } from './pro';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

const base = 'https://buy.stripe.com/test_123';

const full = new URL(buildCheckoutUrl(base, { uid: 'AbC123_x-y', email: 'player@example.com' }));
check('keeps the Stripe link', full.origin + full.pathname === base);
check('adds the account id', full.searchParams.get('client_reference_id') === 'AbC123_x-y');
check('prefills the email', full.searchParams.get('prefilled_email') === 'player@example.com');

const guest = new URL(buildCheckoutUrl(base));
check('works without a buyer', guest.search === '');

const badUid = new URL(buildCheckoutUrl(base, { uid: 'bad id/with spaces', email: 'not-an-email' }));
check('skips an id Stripe would reject', !badUid.searchParams.has('client_reference_id'));
check('skips an invalid email', !badUid.searchParams.has('prefilled_email'));

const existing = new URL(buildCheckoutUrl(`${base}?locale=ar`, { uid: 'u1' }));
check('keeps query already on the link', existing.searchParams.get('locale') === 'ar' && existing.searchParams.get('client_reference_id') === 'u1');

check('empty link gives no URL', buildCheckoutUrl('') === '');
check('non-https link gives no URL', buildCheckoutUrl('http://buy.stripe.com/x') === '');
check('script link gives no URL', buildCheckoutUrl('javascript:alert(1)') === '');

check('yearly saving is 37%', yearlySavingsPercent() === 37, String(yearlySavingsPercent()));
check('no saving without a monthly plan', yearlySavingsPercent(PRO_PLANS.filter(p => p.id !== 'monthly')) === 0);
check('price format', formatPrice(3.99) === '$3.99' && formatPrice(79) === '$79');
check('one highlighted plan', PRO_PLANS.filter(p => p.highlight).length === 1);
check('unset links are empty in tests', PRO_PLANS.every(p => p.url === ''));

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
