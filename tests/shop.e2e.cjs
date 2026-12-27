// End-to-end checks of the Shop (/shop) and its admin section, against the real game server
// and its KÛRO ledger: guests can look but not buy, a purchase is confirmed with the exact
// price and balance and only counts once the server confirms it, the server refuses a price
// the player did not see, items land in the inventory and history, included looks equip into
// settings, staff controls are checked on the server, and the phone layout fits the screen.
//
// Needs, all local (the real Firebase hosts are blocked):
//   1. Firebase emulators: auth on 9099, firestore on 8085, loaded with firestore.rules
//   2. The game server against them:
//      FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
//      VITE_USE_FIREBASE_EMULATORS=true PORT=3100 npx tsx server.ts
// Then:  node tests/shop.e2e.cjs
const { chromium } = require('playwright');
const os = require('os');
const fs = require('fs');
const APP = process.env.E2E_SERVER || 'http://127.0.0.1:3100';
const OUT = process.env.E2E_OUT || os.tmpdir() + '/chesskys-shop-e2e';
fs.mkdirSync(OUT, { recursive: true });
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;

let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (!ok && extra ? ' :: ' + extra : '')); };

const fromValue = v => 'nullValue' in v ? null : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'stringValue' in v ? v.stringValue : 'timestampValue' in v ? v.timestampValue : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromValue(x)])) : 'arrayValue' in v ? (v.arrayValue.values || []).map(fromValue) : v;
async function patchREST(path, fields) {
  const toValue = v => typeof v === 'number' ? { integerValue: String(v) } : { stringValue: String(v) };
  const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await fetch(`${FS}/${path}?${mask}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toValue(v)])) }) });
  if (!r.ok) throw new Error('patch ' + path + ' ' + r.status);
}
async function listREST(col) {
  const r = await fetch(`${FS}/${col}?pageSize=300`, { headers: { Authorization: 'Bearer owner' } });
  const j = await r.json(); return (j.documents || []).map(d => ({ id: d.name.split('/').pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, fromValue(v)])) }));
}
const deleteREST = path => fetch(`${FS}/${path}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });

async function session(browser, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
}
// fresh: send a token from the recent emulator sign-in, as the admin screens do (server/security/freshAuth.ts).
const api = (page, path, body, fresh = false) => page.evaluate(async ([p, b, f]) => {
  const headers = { 'content-type': 'application/json' };
  if (f) headers['x-fresh-id-token'] = await window.__emulatorIdToken();
  const r = await fetch('/api/shop/' + p, b === undefined ? {} : { method: 'POST', headers, body: JSON.stringify(b) });
  let data = null; try { data = await r.json(); } catch { /* empty */ }
  return { status: r.status, data };
}, [path, body, fresh]);
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const balance = async page => Number((await page.locator('[data-testid=shop-balance]').innerText()).replace(/[^\d]/g, ''));

(async () => {
  const browser = await chromium.launch();
  // Prices left over from an earlier run.
  for (const d of await listREST('shop_catalog')) await deleteREST('shop_catalog/' + d.id);

  /* ---------- guest ---------- */
  {
    const { ctx, page, errors } = await session(browser);
    await page.goto(APP + '/shop', { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=shop-grid]', { timeout: 30000 });
    await page.waitForTimeout(1500);
    check('guest: featured items are shown', await page.locator('[data-testid^=shop-card-]').count() >= 6);
    await page.locator('[data-testid=shop-filter-boards]').click();
    check('guest: Boards lists every board', await page.locator('[data-testid^=shop-card-board-]').count() >= 15);
    await page.locator('[data-testid^=shop-card-board-]').first().click();
    check('guest: a 2D preview is drawn', await page.locator('[data-testid=shop-preview-2d]').count() === 1);
    await page.locator('[data-testid=shop-filter-themes]').click();
    await page.locator('[data-testid=shop-card-theme-aot]').click();
    check('guest: Purchase is disabled', await page.locator('[data-testid=shop-purchase]').isDisabled());
    check('guest: told to sign in', /Sign in to buy/.test(await page.locator('[data-testid=shop-detail]').innerText()));
    const buy = await api(page, 'buy', { productId: 'theme-aot', expectedPrice: 0 });
    check('guest: the server refuses a purchase', buy.status === 401, String(buy.status));
    for (const f of ['pieces', 'environments', 'effects', 'profiles', 'collections', 'pro']) {
      await page.locator(`[data-testid=shop-filter-${f}]`).click(); await page.waitForTimeout(150);
    }
    check('guest: the PRO card is shown', await page.locator('[data-testid=shop-pro]').count() === 1);
    await page.locator('[data-testid=shop-filter-collections]').click();
    await page.locator('[data-testid=shop-collection-kurdish-heritage]').click();
    check('guest: a collection lists its items', await page.locator('[data-testid^=shop-card-]').count() >= 5);
    await page.locator('[data-testid=shop-filter-featured]').click();
    await page.locator('[data-testid=shop-search]').fill('kurdish');
    check('guest: search finds items in every section', await page.locator('[data-testid^=shop-card-]').count() >= 2);
    check('guest: no page errors', errors.length === 0, errors.join(' | '));
    await shot(page, 'shop-guest');
    await ctx.close();
  }

  /* ---------- signed in ---------- */
  const { ctx, page, errors } = await session(browser);
  // Home shows Academy progress, and the server remembers a balance it has read. The test money
  // below goes straight into the database, so nothing may ask for the balance before that.
  await page.route('**/api/academy/**', r => r.abort());
  await page.goto(APP + '/', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 30000 });
  const tag = 'shop' + Date.now().toString(36);
  await page.evaluate(([u]) => window.__emulatorGoogleSignIn(u, 'Shopper', `${u}@example.com`), [tag]);
  await page.waitForFunction(async () => !!(await import('/src/utils/firebase.ts')).auth.currentUser, null, { timeout: 15000 });
  await page.waitForTimeout(3000);
  const uid = await page.evaluate(async () => (await import('/src/utils/firebase.ts')).auth.currentUser.uid);
  await patchREST(`academy/${uid}`, { kuro: 500 }); // test money, on the emulator only
  await page.unroute('**/api/academy/**');
  await page.goto(APP + '/shop', { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=shop-balance]', { timeout: 30000 });
  check('signed in: the balance comes from the server', await balance(page) === 500, String(await balance(page)));
  await page.waitForSelector('[data-testid=header-kuro]', { timeout: 10000 }).catch(() => {});
  check('header: the top bar shows the balance', /500/.test(await page.locator('[data-testid=header-kuro]').innerText().catch(() => '')));

  // Get KÛRO: the free ways to earn, each with a button that takes the player there
  await page.locator('[data-testid=shop-get-kuro]').click();
  await page.waitForSelector('[data-testid=shop-packs]');
  check('get kuro: shows the Academy way to earn', await page.locator('[data-testid=shop-earn-academy]').isVisible());
  check('get kuro: shows the online games way to earn', await page.locator('[data-testid=shop-earn-multiplayer]').isVisible());
  check('get kuro: no sign-in prompt when signed in', await page.locator('[data-testid=shop-earn-signin]').count() === 0);
  await page.locator('[data-testid=shop-earn-academy] button').click();
  await page.waitForSelector('[data-testid=academy]', { timeout: 15000 }).catch(() => {});
  check('get kuro: Open Academy goes to the Academy', await page.locator('[data-testid=academy]').isVisible().catch(() => false));
  await page.goto(APP + '/shop', { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=shop-balance]', { timeout: 30000 });

  // The server never trusts the page
  const spoof = await api(page, 'buy', { productId: 'theme-aot', expectedPrice: 1, price: 1 });
  check('server: a price the player did not see is refused', spoof.status === 409, JSON.stringify(spoof));
  check('server: nothing charged for the refused price', (await api(page, 'me')).data.kuro === 500);
  check('server: included items cannot be bought', (await api(page, 'buy', { productId: 'board-ivory', expectedPrice: 0 })).status === 400);
  check('server: unknown items are refused', (await api(page, 'buy', { productId: 'free-gold', expectedPrice: 0 })).status === 404);

  // A purchase through the page
  await page.locator('[data-testid=shop-filter-profiles]').click();
  await page.locator('[data-testid=shop-card-emblem-sun]').click();
  await page.locator('[data-testid=shop-purchase]').click();
  await page.waitForSelector('[data-testid=shop-confirm]');
  const priceText = await page.locator('[data-testid=shop-confirm-price]').innerText();
  const afterText = await page.locator('[data-testid=shop-confirm-after]').innerText();
  check('confirm: shows the price', /60/.test(priceText), priceText);
  check('confirm: shows the balance after buying', /440/.test(afterText), afterText);
  await shot(page, 'shop-confirm');
  await page.keyboard.press('Escape');
  check('confirm: Escape cancels without buying', await page.locator('[data-testid=shop-confirm]').count() === 0 && (await api(page, 'me')).data.kuro === 500);
  await page.locator('[data-testid=shop-purchase]').click();
  await page.locator('[data-testid=shop-confirm-buy]').click();
  await page.waitForSelector('[data-testid=shop-confirm]', { state: 'detached', timeout: 15000 });
  check('buy: success is reported', /is yours/.test(await page.locator('[data-testid=shop-notice]').innerText()));
  check('buy: the balance drops by the price', await balance(page) === 440, String(await balance(page)));
  await page.waitForTimeout(800);
  const header = await page.locator('[data-testid=header-kuro]').innerText().catch(() => '');
  check('header: the top bar shows the new balance', /440/.test(header), header);
  check('buy: the item is equippable', /Equip/.test(await page.locator('[data-testid=shop-equip]').innerText()));
  const again = await api(page, 'buy', { productId: 'emblem-sun', expectedPrice: 60 });
  check('buy: buying twice charges once', again.status === 200 && again.data.already === true && again.data.kuro === 440, JSON.stringify(again.data));
  await page.locator('[data-testid=shop-equip]').click(); await page.waitForTimeout(800);
  check('equip: the emblem is equipped on the server', (await api(page, 'me')).data.equipped.emblem === 'emblem-sun');

  // Locked behind an Academy level
  const locked = await api(page, 'buy', { productId: 'title-grand-scholar', expectedPrice: (await api(page, 'catalog')).data.prices['title-grand-scholar'].price });
  check('server: refuses an item whose level is not mastered', locked.status === 403, String(locked.status));
  check('server: refused purchases are logged', (await listREST('shop_failures')).some(f => f.uid === uid && f.status === 403));

  // Included looks equip into settings
  await page.locator('[data-testid=shop-filter-boards]').click();
  await page.locator('[data-testid=shop-card-board-marble]').click();
  await page.locator('[data-testid=shop-equip]').click(); await page.waitForTimeout(600);
  check('equip: an included board is now in use', /In use/.test(await page.locator('[data-testid=shop-equip]').innerText()));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('chess_settings') || '{}').boardTheme);
  check('equip: the board is saved in settings', saved === 'marble', String(saved));
  await page.locator('[data-testid=shop-filter-environments]').click();
  await page.locator('[data-testid=shop-card-room-terrace]').click();
  check('preview: rooms open in 3D', await page.waitForSelector('[data-testid=shop-preview-3d]', { timeout: 20000 }).then(() => true, () => false));

  // Inventory and history
  await page.getByRole('tab', { name: /My inventory/ }).click(); await page.waitForTimeout(500);
  const inv = await page.locator('[data-testid=inventory-emblem-sun]').innerText();
  check('inventory: the bought item has its date', /Bought/.test(inv), inv);
  check('inventory: the equipped board is listed', await page.locator('[data-testid=inventory-board-marble]').count() === 1);
  await page.getByRole('tab', { name: /Purchase history/ }).click();
  await page.waitForSelector('[data-testid=shop-history]', { timeout: 10000 });
  check('history: the purchase is listed', /Bought Sun emblem|Bought .*[Ss]un/.test(await page.locator('[data-testid=shop-history]').innerText()));
  check('signed in: no page errors', errors.length === 0, errors.join(' | '));
  await shot(page, 'shop-history');

  /* ---------- admin controls, checked on the server ---------- */
  const notStaff = await api(page, 'admin/overview');
  check('admin: a player cannot open the overview', notStaff.status === 403, String(notStaff.status));
  check('admin: a player cannot change prices', (await api(page, 'admin/product', { productId: 'theme-aot', patch: { price: 1 }, reason: 'cheap' })).status === 403);
  check('admin: a player cannot add KÛRO', (await api(page, 'admin/grant', { uid, amount: 9999, reason: 'free' })).status === 403);
  await patchREST(`staff/${uid}`, { role: 'admin' });
  const asAdmin = await api(page, 'admin/overview');
  check('admin: an admin can see the overview', asAdmin.status === 200 && asAdmin.data.stats.some(s => s.id === 'emblem-sun'), String(asAdmin.status));
  check('admin: an admin cannot change prices', (await api(page, 'admin/product', { productId: 'theme-aot', patch: { price: 1 }, reason: 'cheap' })).status === 403);
  await patchREST(`staff/${uid}`, { role: 'developer' });
  const noFresh = await api(page, 'admin/product', { productId: 'emblem-mountain', patch: { price: 70 }, reason: 'e2e price test' });
  check('admin: a price change without a recent sign-in token is refused', noFresh.status === 401 && noFresh.data?.reauthRequired === true, String(noFresh.status));
  check('admin: a reason is required', (await api(page, 'admin/product', { productId: 'emblem-mountain', patch: { price: 70 } }, true)).status === 400);
  check('admin: a bad price is refused', (await api(page, 'admin/product', { productId: 'emblem-mountain', patch: { price: -5 }, reason: 'test' }, true)).status === 400);
  const changed = await api(page, 'admin/product', { productId: 'emblem-mountain', patch: { price: 70 }, reason: 'e2e price test' }, true);
  check('admin: a super admin changes a price', changed.status === 200, JSON.stringify(changed.data));
  check('admin: the new price is public', (await api(page, 'catalog')).data.prices['emblem-mountain'].price === 70);
  check('admin: the old price is refused at checkout', (await api(page, 'buy', { productId: 'emblem-mountain', expectedPrice: 60 })).status === 409);
  const audit = (await listREST('admin_audit')).filter(a => a.action === 'shop.product.update' && a.actorUid === uid);
  check('admin: the change is in the audit log with its reason', audit.some(a => a.reason === 'e2e price test'));
  check('admin: only the owner can add KÛRO', (await api(page, 'admin/grant', { uid, amount: 10, reason: 'test' })).status === 403);
  await deleteREST(`staff/${uid}`);
  await deleteREST('shop_catalog/emblem-mountain');

  /* ---------- phone ---------- */
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('tab', { name: /Store/ }).click();
  await page.locator('[data-testid=shop-filter-pieces]').click(); await page.waitForTimeout(500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('phone: no sideways scroll', overflow <= 1, String(overflow));
  const cols = await page.locator('[data-testid=shop-grid]').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  check('phone: two cards per row', cols === 2, String(cols));
  await page.locator('[data-testid^=shop-card-pieces-]').first().click(); await page.waitForTimeout(400);
  check('phone: details open over the page', await page.locator('[data-testid=shop-detail]').isVisible());
  await shot(page, 'shop-phone-detail');
  await page.getByRole('button', { name: 'Close details' }).click();
  check('phone: details close', !(await page.locator('[data-testid=shop-detail]').isVisible()));
  await shot(page, 'shop-phone');

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log(failures.join('\n')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
