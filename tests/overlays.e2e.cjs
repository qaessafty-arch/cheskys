// Run with the emulators and the game server on 3100 (see shop.e2e.cjs). Opens real pop-ups on a Pixel 7 and checks the top and bottom of the screen belong to the pop-up, not the header or tab bar.
const { chromium, devices } = require('playwright');
const B = 'http://127.0.0.1:3100';
const results = [];
const rec = (name, ok, info) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
const cover = (p, sel) => p.evaluate(sel => {
  const o = document.querySelector(sel); if (!o) return { missing: true };
  const hit = (x, y) => { const e = document.elementFromPoint(x, y); return o.contains(e) ? 'popup' : e.closest('header') ? 'HEADER' : e.closest('nav') ? 'TABBAR' : e.tagName + '.' + String(e.className).slice(0, 30); };
  return { top: hit(innerWidth - 30, 28), bottom: hit(innerWidth / 2, innerHeight - 20), parentIsBody: o.parentElement === document.body || o.closest('body > *') === o };
}, sel);
(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ ...devices['Pixel 7'], bypassCSP: true });
  await c.route(/^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//, r => r.abort());
  await c.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(B + '/', { waitUntil: 'load' }); await p.waitForTimeout(2500);
  await p.evaluate(() => window.__emulatorGoogleSignIn('overlaycheck1', 'Overlay Check', 'overlay@example.test')); await p.waitForTimeout(2500);

  // 1. Shop product sheet
  await p.goto(B + '/shop', { waitUntil: 'load' }); await p.waitForTimeout(3500);
  if (!(await p.locator('[data-testid^=shop-card-]').count())) { await p.locator('[data-testid^=shop-collection-]').first().click(); await p.waitForTimeout(800); }
  await p.locator('[data-testid^=shop-card-]').first().click(); await p.waitForTimeout(900);
  let r = await cover(p, 'aside[aria-label="Product details"]');
  rec('shop product sheet covers header and tab bar', r.top === 'popup' && r.bottom === 'popup', JSON.stringify(r));
  const closeHit = await p.evaluate(() => { const b = document.querySelector('[aria-label="Close details"]'); const q = b.getBoundingClientRect(); return document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2) === b || b.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)); });
  rec('shop close button is tappable (not under the header)', closeHit);
  await p.locator('[aria-label="Close details"]').tap(); await p.waitForTimeout(600);
  const sheetGone = await p.evaluate(() => { const a = document.querySelector('aside[aria-label="Product details"]'); return !a || getComputedStyle(a).display === 'none'; });
  const menuOpen = await p.locator('[role=menu]').count();
  rec('tapping close closes the sheet, account menu stays shut', sheetGone && !menuOpen, `sheetGone=${sheetGone} menus=${menuOpen}`);

  // 2. Shop Get KÛRO dialog (portal)
  if (await p.locator('[data-testid=shop-get-kuro]').count()) {
    await p.locator('[data-testid=shop-get-kuro]').click(); await p.waitForTimeout(800);
    r = await cover(p, 'body > div:has([aria-labelledby=shop-packs-title])');
    rec('shop Get KÛRO dialog covers header and tab bar', r.top === 'popup' && r.bottom === 'popup', JSON.stringify(r));
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  } else console.log('SKIP Get KÛRO button not shown');

  // 3. Analysis: FEN import dialog, then a promotion on the board
  await p.goto(B + '/analysis', { waitUntil: 'load' }); await p.waitForTimeout(3500);
  await p.getByText('Import FEN').first().click(); await p.waitForTimeout(600);
  r = await cover(p, 'body > div:has(textarea)');
  rec('analysis FEN dialog covers header and tab bar', r.top === 'popup' && r.bottom === 'popup', JSON.stringify(r));
  await p.locator('textarea').fill('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  await p.getByText('Load Position').click(); await p.waitForTimeout(900);
  const sq = s => p.locator(`#square-${s}`);
  await sq('a7').click(); await p.waitForTimeout(300); await sq('a8').click(); await p.waitForTimeout(800);
  r = await cover(p, '[data-testid=promotion-modal]');
  rec('promotion dialog covers header and tab bar', r.top === 'popup' && r.bottom === 'popup', JSON.stringify(r));
  const promoBtns = p.locator('[data-testid=promotion-modal] button');
  if (await promoBtns.count()) { await promoBtns.first().click(); await p.waitForTimeout(800); }
  const afterPromo = await p.evaluate(() => ({ modal: !!document.querySelector('[data-testid=promotion-modal]'), a8: document.querySelector("#square-a8")?.getAttribute("aria-label")?.includes("white") ? 'white piece' : 'empty' }));
  rec('choosing a piece closes the dialog and the piece lands on a8', !afterPromo.modal && afterPromo.a8 === 'white piece', JSON.stringify(afterPromo));

  // 4. Daily puzzle calendar
  await p.goto(B + '/daily', { waitUntil: 'load' }); await p.waitForTimeout(3500);
  const calBtn = p.locator('button:has(svg.lucide-calendar), button:has(svg.lucide-calendar-days)').first();
  if (await calBtn.count()) {
    await calBtn.click(); await p.waitForTimeout(700);
    r = await cover(p, 'body > div.fixed.inset-0');
    rec('daily puzzle calendar covers header and tab bar', r.top === 'popup' && r.bottom === 'popup', JSON.stringify(r));
  } else console.log('SKIP calendar button not found');

  console.log('page errors:', errs.length ? errs.slice(0, 3).join(' | ') : 'none');
  console.log(`${results.filter(Boolean).length}/${results.length} passed`);
  await b.close();
  process.exit(results.every(Boolean) && !errs.length ? 0 : 1);
})();
