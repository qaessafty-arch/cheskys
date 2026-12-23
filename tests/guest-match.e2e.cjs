/*
 * Two people without an account, both on their first visit, find each other and play.
 * Needs a running app (Postgres or Firestore mode). E2E_APP=http://127.0.0.1:3200 node tests/guest-match.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const guest = async () => {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, bypassCSP: true, reducedMotion: 'reduce' });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    const page = await context.newPage();
    page.refused = [];
    page.on('response', r => { if (/\/api\//.test(r.url()) && r.status() === 403) page.refused.push(r.url()); });
    await page.goto(APP + '/play');
    return page;
  };
  const label = (page, sq) => page.locator(`[aria-label^="${sq}"]`).first().getAttribute('aria-label', { timeout: 5000 }).catch(() => '');
  try {
    // A search that cannot start says so.
    const lost = await guest();
    await lost.route(/\/api\/v2\/live\/write|firestore.*(commit|Write)/i, r => r.abort());
    await lost.getByRole('button', { name: /find match/i }).click();
    check('a search that cannot start says so', await lost.getByText(/Could not start the search|Check your connection/).first().waitFor({ timeout: 15000 }).then(() => true, () => false));
    check('Find Match can be pressed again', await lost.getByRole('button', { name: /find match/i }).isVisible());
    await lost.context().close();

    const [a, b] = await Promise.all([guest(), guest()]);
    for (const p of [a, b]) await p.getByRole('button', { name: /find match/i }).click();
    const seated = await Promise.all([a, b].map(p => p.waitForURL(/\/match/, { timeout: 20000, waitUntil: 'commit' }).then(() => true, () => false)));
    check('two first-time guests are paired', seated.every(Boolean) && a.url() === b.url(), `${a.url()} ${b.url()}`);
    await a.locator('[aria-label^="e2"]').first().waitFor({ timeout: 15000 });
    await b.locator('[aria-label^="e2"]').first().waitFor({ timeout: 15000 });
    await a.waitForTimeout(2500);
    // Whoever plays White can move the pawn; the other guest must see it.
    for (const p of [a, b]) {
      await p.locator('[aria-label^="e2"]').first().click();
      await p.locator('[aria-label^="e4"]').first().click();
      await p.waitForTimeout(1500);
    }
    check('a move by one guest reaches the other', /white pawn/.test(await label(a, 'e4')) && /white pawn/.test(await label(b, 'e4')), `${await label(a, 'e4')} | ${await label(b, 'e4')}`);
    check('the server refused nothing', a.refused.length + b.refused.length === 0, [...a.refused, ...b.refused].join(' '));
  } catch (e) { check('finished', false, e.message); }
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
