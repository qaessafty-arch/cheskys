// End-to-end checks of chain locks in a real browser: chains on locked menu items, tiles and
// panels; the "locked" screen; a personal grant opening a locked section; reduced motion.
//
// Needs, all local: the Firebase emulators (auth 9099, firestore 8085, with firestore.rules) and
//   VITE_USE_FIREBASE_EMULATORS=true npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/chain-locks.e2e.cjs   (screenshots go to E2E_OUT)
const { chromium } = require('playwright');
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
const OUT = process.env.E2E_OUT || require('os').tmpdir() + '/cheskys-locks-e2e';
require('fs').mkdirSync(OUT, { recursive: true });
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;

let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra && !ok ? ' :: ' + extra : '')); };
const toValue = v => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(toValue) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
async function put(path, data) {
  const r = await fetch(`${FS}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toValue(v)])) }) });
  if (!r.ok) throw new Error('put ' + path + ' ' + r.status + ' ' + await r.text());
}
const del = path => fetch(`${FS}/${path}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
const lock = (note = '', roles = []) => ({ locked: true, roles, note, lockedAt: Date.now(), lockedBy: 'owner' });

async function newPage(browser, { viewport = { width: 390, height: 844 }, reducedMotion = 'reduce' } = {}) {
  const ctx = await browser.newContext({ viewport, bypassCSP: true, reducedMotion });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
}
const settle = (page, ms = 2500) => page.waitForTimeout(ms);
const attr = (page, sel, name) => page.locator(sel).first().getAttribute(name).catch(() => null);
async function signIn(page, uid, name, email) {
  await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 20000 });
  await page.evaluate(([u, n, e]) => window.__emulatorGoogleSignIn(u, n, e), [uid, name, email]);
  await page.waitForTimeout(3000);
  return page.evaluate(async () => (await import('/src/utils/firebase.ts')).auth.currentUser?.uid);
}

(async () => {
  await put('system_configs/locks', {
    version: 7,
    targets: {
      learn: lock('The Academy is being rebuilt. Back on Friday.'),
      analysis: lock(),
      friends: lock(),
      'panel.home.stats': lock(),
    },
  });
  const browser = await chromium.launch();
  try {
    // --- phone, signed out ---
    {
      const { ctx, page, errors } = await newPage(browser);
      await page.goto(APP + '/', { waitUntil: 'load' }); await settle(page, 4000);
      check('phone: Learn tab is still shown, with chains', await attr(page, '[data-testid="tab-learn"]', 'data-locked') === 'locked');
      check('phone: Learn tab has two chains and a padlock', await page.locator('[data-testid="tab-learn"] .chain').count() === 2 && await page.locator('[data-testid="tab-learn"] .padlock').count() === 1);
      check('phone: open tabs have no chains', await page.locator('[data-testid="tab-puzzles"] .chain-layer').count() === 0);
      check('phone: locked stats panel is chained and inert', await attr(page, '[data-testid="home-panel-stats"]', 'data-locked') === 'locked' && await page.locator('[data-testid="home-panel-stats"][inert]').count() === 1);
      check('phone: stats panel says "Locked by admin"', (await page.locator('[data-testid="home-panel-stats"] .chain-label').textContent().catch(() => '')).trim().toLowerCase() === 'locked by admin');
      check('phone: open panels are not chained', await page.locator('[data-testid="home-panel-recent"] .chain-layer').count() === 0);
      check('phone: Learn and Friends tiles are chained', await attr(page, '[data-testid="home-tile-learn"]', 'data-locked') === 'locked' && await attr(page, '[data-testid="home-tile-friends"]', 'data-locked') === 'locked');
      await page.screenshot({ path: OUT + '/phone-home.png', fullPage: true });

      await page.locator('[data-testid="tab-learn"]').click(); await settle(page);
      check('phone: Learn opens the locked screen', await page.locator('[data-testid="locked-screen"][data-target="learn"]').count() === 1);
      check('phone: the owner\'s note is shown', (await page.locator('[data-testid="locked-screen"]').textContent()).includes('Back on Friday'));
      check('phone: the coach itself is not rendered', await page.locator('[data-testid="locked-screen"]').count() === 1 && !(await page.locator('text=Start lesson').count()));
      await page.screenshot({ path: OUT + '/phone-locked.png' });
      await page.locator('[data-testid="locked-go-home"]').click(); await settle(page);
      check('phone: Go home returns to Home', await page.locator('[data-testid="home-dashboard"]').count() === 1);

      await page.locator('[data-testid="home-tile-friends"]').click(); await settle(page, 1200);
      check('phone: locked Friends does not open the friends panel', (await page.locator('body').textContent()).includes('Friends is locked by an admin'));

      await page.goto(APP + '/analysis', { waitUntil: 'load' }); await settle(page, 4000);
      check('phone: a deep link to a locked screen shows the locked screen', await page.locator('[data-testid="locked-screen"][data-target="analysis"]').count() === 1);
      check('phone: no page errors', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }

    // --- desktop rail, animations on ---
    {
      const { ctx, page } = await newPage(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
      await page.goto(APP + '/', { waitUntil: 'load' }); await settle(page, 4000);
      check('desktop: rail keeps locked items, chained', await attr(page, '[data-testid="rail-analysis"]', 'data-locked') === 'locked' && await attr(page, '[data-testid="rail-learn"]', 'data-locked') === 'locked');
      const anim = await page.locator('[data-testid="rail-analysis"] .chain--a').evaluate(e => getComputedStyle(e).animationName);
      check('desktop: chains animate in', anim === 'chain-drop-a', anim);
      await page.screenshot({ path: OUT + '/desktop-home.png' });
      await page.locator('[data-testid="rail-analysis"]').click(); await settle(page);
      check('desktop: rail Analysis opens the locked screen', await page.locator('[data-testid="locked-screen"][data-target="analysis"]').count() === 1);
      await page.screenshot({ path: OUT + '/desktop-locked.png' });
      await ctx.close();
    }

    // --- reduced motion ---
    {
      const { ctx, page } = await newPage(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      await page.goto(APP + '/', { waitUntil: 'load' }); await settle(page, 4000);
      const anim = await page.locator('[data-testid="rail-analysis"] .chain--a').evaluate(e => getComputedStyle(e).animationName);
      check('reduced motion: chains appear without animation', anim === 'none', anim);
      await ctx.close();
    }

    // --- a person given access ---
    {
      const { ctx, page, errors } = await newPage(browser);
      await page.goto(APP + '/', { waitUntil: 'load' }); await settle(page, 3000);
      const uid = await signIn(page, 'lock-grant-1', 'Granted Player', 'granted@example.com');
      check('grant: signed in', !!uid);
      await put(`lock_grants/${uid}`, { uid, targets: ['learn'], grantedBy: 'owner', grantedAt: Date.now() });
      await settle(page, 2500);
      check('grant: Learn shows as unlocked for them', await attr(page, '[data-testid="tab-learn"]', 'data-locked') === 'unlocked-for-you');
      check('grant: Friends is still locked for them', await attr(page, '[data-testid="home-tile-friends"]', 'data-locked') === 'locked');
      // A new account is asked for a username first; that dialog is not what this tests.
      await page.locator('[data-testid="tab-learn"]').evaluate(e => e.click()); await settle(page);
      check('grant: Learn opens for them', await page.locator('[data-testid="locked-screen"]').count() === 0);
      await page.screenshot({ path: OUT + '/phone-granted.png' });
      check('grant: no page errors', errors.length === 0, errors.join(' | '));
      await del(`lock_grants/${uid}`);
      await ctx.close();
    }
  } finally {
    await del('system_configs/locks');
    await browser.close();
  }
  console.log(`\nResults: ${pass} passed, ${fail} failed.`);
  if (fail) { console.log(failures.join('\n')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
