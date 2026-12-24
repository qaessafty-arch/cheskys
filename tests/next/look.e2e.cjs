/*
 * Cheskys 2.0 worlds as the look of the whole app: colours, flat board and pieces change and stay, readable
 * in every world; a theme bought with KÛRO becomes a world for its owner and for nobody else.
 * Needs the same servers as identity.e2e.cjs. E2E_APP=http://127.0.0.1:3200 node tests/next/look.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
const STORE = `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085'}/v1/projects`;
const DB = require('../../firebase-applet-config.json').firestoreDatabaseId;
const SHOTS = process.env.E2E_SHOTS;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const errors = [];
  try {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
    await c.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    await c.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
    const p = await c.newPage();
    p.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) errors.push(e.message); });
    const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const square = s => p.locator(`[data-square="${s}"]`).evaluate(e => getComputedStyle(e).backgroundColor);
    const world = name => p.getByRole('radio', { name: new RegExp(`^${name}`) });
    const identity = async () => { await p.goto(APP + '/next/identity'); await p.locator('section[aria-label=Look] h2').waitFor({ timeout: 30000 }); };

    await identity();
    check('five worlds for everyone, without an account', await p.locator('input[name=world]').count() === 5);
    check('and nothing from the shop is offered', await p.getByText('Yours, from the shop').count() === 0);
    const first = await bg(), seen = new Set([first]);
    for (const w of ['Circuit', 'Frost', 'Ember', 'The Salon']) { await world(w).check({ force: true }); seen.add(await bg()); }
    check('every world has its own colours', seen.size === 5, [...seen].join(' '));
    await p.getByLabel('Pieces on the 2D board').selectOption('vintage');
    const salon = await bg();
    if (SHOTS) await p.locator('section[aria-label=Look]').screenshot({ path: `${SHOTS}/look.png` });

    await p.goto(APP + '/next/analysis', { waitUntil: 'commit' });
    await p.waitForFunction(() => document.body && getComputedStyle(document.body).backgroundColor !== 'rgba(0, 0, 0, 0)');
    check('the colours are there from the first paint', await bg() === salon, await bg());
    await p.locator('[data-square="e2"]').waitFor();
    const dark = await square('a1');
    check('the browser bar takes the colour too', (await p.locator('meta[name="theme-color"]').getAttribute('content')) !== '#080D17');
    const carved = await p.locator('[data-square="e1"] svg').first().innerHTML();
    await p.getByRole('button', { name: 'World' }).click();
    await world('Obsidian Arena').check({ force: true });
    check('the World button works on the flat board and changes it', await square('a1') !== dark && await bg() === first, `${await square('a1')} ${await bg()}`);
    await p.getByLabel('Pieces on the 2D board').selectOption('classic');
    check('the pieces change at once', await p.locator('[data-square="e1"] svg').first().innerHTML() !== carved);
    await p.keyboard.press('Escape');
    check('Escape closes the panel and returns to its button', await p.locator('#worlds').count() === 0 && await p.evaluate(() => /World/.test(document.activeElement.textContent)));

    // A theme bought with KÛRO, through the real shop.
    const signIn = async uid => { await p.waitForFunction(() => window.__emulatorGoogleSignIn, null, { timeout: 30000 }); await p.evaluate(u => window.__emulatorGoogleSignIn(u, 'Look', `${u}@example.com`).then(() => 1), uid); };
    const stamp = Date.now().toString(36);
    const asked = p.waitForRequest(r => /academy\/entitlements/.test(r.url()), { timeout: 30000 });
    await identity(); await signIn(`look${stamp}`);
    const auth = (await asked).headers().authorization, claims = JSON.parse(Buffer.from(auth.split('.')[1], 'base64url'));
    const buy = () => p.evaluate(async a => { const r = await fetch('/api/academy/shop/buy', { method: 'POST', headers: { authorization: a, 'content-type': 'application/json' }, body: JSON.stringify({ itemId: 'theme-ocean', expectedPrice: 120 }) }); return [r.status, await r.text()]; }, auth);
    check('without KÛRO the shop refuses', (await buy())[0] >= 400);
    const paid = await fetch(`${STORE}/${claims.aud}/databases/${DB}/documents/academy/${claims.user_id}?updateMask.fieldPaths=kuro`, { method: 'PATCH', headers: { authorization: 'Bearer owner', 'content-type': 'application/json' }, body: JSON.stringify({ fields: { kuro: { integerValue: '500' } } }) });
    const bought = await buy();
    check('with KÛRO the theme is bought', paid.ok && bought[0] === 200, `${paid.status} ${bought}`);
    await identity();
    const yours = p.getByRole('group', { name: 'Yours, from the shop' });
    await yours.waitFor({ timeout: 20000 });
    check('it is now a world, and only that one', await yours.getByRole('radio').count() === 1 && await yours.getByText('Ocean', { exact: true }).isVisible());
    await yours.getByRole('radio').check({ force: true });
    const ocean = await bg();
    check('with its own colours', !seen.has(ocean));
    await p.reload(); await p.locator('section[aria-label=Look] h2').waitFor(); await yours.waitFor({ timeout: 20000 });
    check('kept after a refresh', await bg() === ocean && await yours.getByRole('radio').isChecked());

    // The server answers for the cookie's account, and the new cookie comes late.
    await p.route('**/api/auth/session-login', async r => { await new Promise(k => setTimeout(k, 2500)); await r.continue(); });
    await signIn(`other${stamp}`);
    check('another account on this device does not keep it', await p.waitForFunction(c => getComputedStyle(document.body).backgroundColor === c, first, { timeout: 20000 }).then(() => true, () => false), await bg());
    await p.unroute('**/api/auth/session-login');

    for (const [w, h] of [[320, 640], [360, 800], [844, 390], [768, 1024]]) {
      await p.setViewportSize({ width: w, height: h });
      await identity();
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      await p.goto(APP + '/next/analysis'); await p.locator('[data-square="e2"]').waitFor();
      await p.getByRole('button', { name: 'World' }).click();
      if (h < 500) check(`${w}x${h}: the switches do not cover the text beside the board`, await p.evaluate(() => { const k = document.querySelector('[aria-controls=worlds]').parentElement.getBoundingClientRect(); return ![...document.querySelectorAll('main .slab')].some(e => { const r = e.getBoundingClientRect(); return r.left < k.right && r.right > k.left && r.top < k.bottom && r.bottom > k.top; }); }));
      const last = p.getByLabel('Detail of the 3D board'); await last.scrollIntoViewIfNeeded(); await last.click({ trial: true });
      if (SHOTS) { await p.locator('#worlds').evaluate(e => e.scrollTo(0, 0)); await p.screenshot({ path: `${SHOTS}/look-${w}.png` }); }
      if (w < 700 || h < 500) check(`${w}x${h}: the board stays in view while choosing`, await p.evaluate(() => { const b = document.querySelector('[role=grid]').getBoundingClientRect(), s = document.querySelector('#worlds').getBoundingClientRect(); return s.left >= b.right || s.top >= b.top + b.height * 0.7; }));
      check(`${w}x${h}: fits, and every choice in the panel can be reached`, wide <= 0 && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  } catch (e) { check('finished without stopping', false, e.message.slice(0, 600)); }
  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
