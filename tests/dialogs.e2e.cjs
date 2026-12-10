// Dialog behaviour across the app: dialog semantics, focus moves in, stays in, and comes
// back; Escape closes only the top dialog; the game's shortcuts stay quiet behind a dialog.
// Needs the dev server with emulators (see home.e2e.cjs). Run: node tests/dialogs.e2e.cjs
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;
let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; failures.push(`  - ${name} :: ${extra}`); console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };

async function newPage(browser, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
}
const settle = (p, ms = 700) => p.waitForTimeout(ms);
// The top open dialog: its role, modality, name, and whether focus is inside it.
const top = page => page.evaluate(() => {
  const ds = [...document.querySelectorAll('[aria-modal="true"]')].filter(d => d.getClientRects().length);
  const d = ds[ds.length - 1];
  if (!d) return null;
  const by = d.getAttribute('aria-labelledby');
  const name = d.getAttribute('aria-label') || (by && document.getElementById(by)?.textContent.trim()) || '';
  return { count: ds.length, role: d.getAttribute('role'), name, focusInside: d.contains(document.activeElement) };
});
const flipped = page => page.evaluate(() => JSON.parse(localStorage.getItem('chess_settings') || '{}').flipBoard === true);

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const { ctx, page, errors } = await newPage(browser);
  await page.goto(APP + '/', { waitUntil: 'load' }); await settle(page, 2500);

  // Settings: a named modal dialog that takes the focus and keeps it.
  const opener = page.locator('[data-testid=rail-settings]');
  await opener.click(); await settle(page);
  let d = await top(page);
  check('settings: is a modal dialog', d && d.role === 'dialog', JSON.stringify(d));
  check('settings: has a name', d && d.name.length > 0, JSON.stringify(d));
  check('settings: focus moves inside', d && d.focusInside, JSON.stringify(d));
  for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
  check('settings: Tab stays inside', (await top(page))?.focusInside === true);
  for (let i = 0; i < 15; i++) await page.keyboard.press('Shift+Tab');
  check('settings: Shift+Tab stays inside', (await top(page))?.focusInside === true);

  // A dialog on top of a dialog: Escape closes only the top one.
  await page.getByRole('button', { name: /feedback/i }).first().click(); await settle(page);
  d = await top(page);
  check('nested: second dialog on top', d && d.count === 2 && d.focusInside, JSON.stringify(d));
  await page.keyboard.press('Escape'); await settle(page);
  d = await top(page);
  check('nested: Escape closes only the top dialog', d && d.count === 1 && /settings/i.test(d.name), JSON.stringify(d));
  check('nested: focus returns to the dialog below', d && d.focusInside, JSON.stringify(d));
  await page.keyboard.press('Escape'); await settle(page);
  check('settings: Escape closes it', (await top(page)) === null);
  check('settings: focus returns to the button that opened it', await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'rail-settings'));

  // The full menu (More) is a dialog too.
  await page.locator('[data-testid=rail-more]').click(); await settle(page);
  d = await top(page);
  check('menu: is a modal dialog with focus inside', d && d.role === 'dialog' && d.focusInside, JSON.stringify(d));
  await page.keyboard.press('Escape'); await settle(page);
  check('menu: Escape closes it', (await top(page)) === null);

  // Friends from the rail.
  await page.locator('[data-testid=rail-friends]').click(); await settle(page, 1000);
  d = await top(page);
  check('friends: is a named modal dialog', d && d.role === 'dialog' && d.name.length > 0 && d.focusInside, JSON.stringify(d));
  await page.keyboard.press('Escape'); await settle(page);
  check('friends: Escape closes it', (await top(page)) === null);

  // The game's shortcuts work on the board, and stay quiet behind a dialog.
  await page.goto(APP + '/local', { waitUntil: 'load' }); await settle(page, 2500);
  const before = await flipped(page);
  await page.keyboard.press('f'); await settle(page, 500);
  check('shortcut: F flips the board with no dialog open', (await flipped(page)) !== before);
  await page.keyboard.press('f'); await settle(page, 500);
  await page.keyboard.press('Shift+?'); await settle(page);
  d = await top(page);
  check('shortcuts guide: opens as a dialog', d && d.role === 'dialog' && d.focusInside, JSON.stringify(d));
  const b2 = await flipped(page);
  await page.keyboard.press('f'); await settle(page, 500);
  check('shortcut: F does nothing while a dialog is open', (await flipped(page)) === b2);
  await page.keyboard.press('Escape'); await settle(page);
  check('shortcuts guide: Escape closes it', (await top(page)) === null);

  // The new-game dialog on /ai.
  await page.goto(APP + '/', { waitUntil: 'load' }); await settle(page, 2500);
  await page.locator('[data-testid=home-tile-ai]').click(); await settle(page, 1500);
  d = await top(page);
  check('new game: is a named modal dialog', d && d.role === 'dialog' && /new match|new game/i.test(d.name) && d.focusInside, JSON.stringify(d));
  await page.keyboard.press('Escape'); await settle(page);
  check('new game: Escape closes it', (await top(page)) === null);

  // Phone: the side menu from the header burger.
  const phone = await newPage(browser, { width: 390, height: 844 });
  await phone.page.goto(APP + '/', { waitUntil: 'load' }); await settle(phone.page, 2500);
  await phone.page.locator('button[aria-label="Open Navigation Menu"]').click(); await settle(phone.page);
  d = await top(phone.page);
  check('phone menu: modal dialog with focus inside', d && d.role === 'dialog' && d.focusInside, JSON.stringify(d));
  await phone.page.keyboard.press('Escape'); await settle(phone.page);
  check('phone menu: Escape closes it', (await top(phone.page)) === null);
  check('phone: no page errors', phone.errors.length === 0, phone.errors.join(' | '));
  await phone.ctx.close();

  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close(); await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log(failures.join('\n')); process.exit(1); }
})();
