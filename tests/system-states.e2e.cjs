// End-to-end checks of the system states (error pages, banners, skeletons,
// account restrictions, maintenance, staff controls) in a real browser.
//
// Needs, all local (nothing reaches the live Firebase project; those hosts are blocked):
//   1. Firebase emulators: auth on 9099, firestore on 8085, loaded with firestore.rules
//      npx firebase-tools emulators:start --only auth,firestore --project demo-chesskys
//   2. The dev server against them:
//      VITE_USE_FIREBASE_EMULATORS=true npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/system-states.e2e.cjs [suite,suite]   (screenshots go to E2E_OUT)
const { chromium } = require('playwright');
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//; // real hosts only
async function blockRealFirebase(ctx, blocked) { await ctx.route(FIREBASE_REAL, r => { blocked.push(r.request().url()); r.abort(); }); }
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
const OUT = process.env.E2E_OUT || require('os').tmpdir() + '/chesskys-e2e';
require('fs').mkdirSync(OUT, { recursive: true });
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;
const only = process.argv[2];

let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra && !ok ? ' :: ' + extra : '')); };

// Firestore REST with emulator admin bypass.
const toValue = v => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(toValue) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
const fromValue = v => 'nullValue' in v ? null : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'stringValue' in v ? v.stringValue : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromValue(x)])) : 'arrayValue' in v ? (v.arrayValue.values || []).map(fromValue) : v;
async function patch(path, fields) {
  const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await fetch(`${FS}/${path}?${mask}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toValue(v)])) }) });
  if (!r.ok) throw new Error('patch ' + path + ' ' + r.status + ' ' + await r.text());
}
async function getDocREST(path) {
  const r = await fetch(`${FS}/${path}`, { headers: { Authorization: 'Bearer owner' } });
  if (r.status === 404) return null; const j = await r.json(); return Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, fromValue(v)]));
}
async function setMaint(enabled, message = '') { await patch('system_configs/maintenance', { enabled, message, endsAt: null, updatedBy: 'e2e', updatedAt: new Date().toISOString() }); }

async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, bypassCSP: true, reducedMotion: opts.reducedMotion || 'no-preference', ...(opts.ctx || {}) });
  const blocked = []; await blockRealFirebase(ctx, blocked);
  // New players are asked for a username first; that question would cover what is tested here.
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors, blocked };
}
async function signIn(page, uid, name, email) {
  await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 20000 });
  await page.evaluate(([u, n, e]) => window.__emulatorGoogleSignIn(u, n, e), [uid, name, email]);
  await page.waitForFunction(() => !!document.querySelector('#header-user-avatar-btn') && !/sign in/i.test(document.querySelector('#header-user-avatar-btn').getAttribute('aria-label') || ''), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return page.evaluate(async () => (await import('/src/utils/firebase.ts')).auth.currentUser?.uid);
}
const text = page => page.evaluate(() => document.body.innerText);
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

const suites = {};

suites.routes = async browser => {
  const cases = [
    ['/404', 'not-found', '404'], ['/403', 'forbidden', '403'], ['/500', 'server-error', '500'], ['/503', 'unavailable', '503'],
    ['/maintenance', 'maintenance', null], ['/nope/x', 'not-found', '404'],
  ];
  for (const vp of [{ width: 1440, height: 900, tag: 'desk' }, { width: 390, height: 844, tag: 'phone' }]) {
    const { ctx, page, errors } = await newPage(browser, { viewport: vp });
    for (const [path, state, code] of cases) {
      await page.goto(APP + path, { waitUntil: 'load' });
      await page.waitForSelector('.sys-root[data-state]', { timeout: 15000 }).catch(() => {});
      const info = await page.evaluate(() => {
        const root = document.querySelector('.sys-root[data-state]');
        const h1 = document.querySelector('h1');
        return { state: root?.getAttribute('data-state'), title: document.title, focused: document.activeElement === h1, h1: h1?.innerText, overflow: document.documentElement.scrollWidth > window.innerWidth + 1, buttons: [...document.querySelectorAll('.sys-root button, .sys-root a')].map(b => b.innerText.trim()).filter(Boolean) };
      });
      check(`[${vp.tag}] ${path} -> ${state}`, info.state === state, JSON.stringify(info));
      if (code) check(`[${vp.tag}] ${path} title has code`, info.title.includes(code) || /not found|denied|went wrong|unavailable/i.test(info.title), info.title);
      check(`[${vp.tag}] ${path} h1 focused`, info.focused, info.h1);
      check(`[${vp.tag}] ${path} no horizontal scroll`, !info.overflow);
      check(`[${vp.tag}] ${path} has an action`, info.buttons.length > 0, JSON.stringify(info.buttons));
      if (vp.tag === 'desk') await shot(page, 'route' + path.replace(/[^a-z0-9]/gi, '_'));
    }
    // Home button from 404 leads back to the app.
    await page.goto(APP + '/nope', { waitUntil: 'load' }); await page.waitForSelector('.sys-root[data-state]');
    await page.getByRole('link', { name: /home/i }).or(page.getByRole('button', { name: /home/i })).first().click();
    await page.waitForSelector('#header-user-avatar-btn', { timeout: 20000 }).catch(() => {});
    check(`[${vp.tag}] 404 Home returns to app`, new URL(page.url()).pathname === '/' && !(await page.$('.sys-root[data-state]')), page.url());
    check(`[${vp.tag}] no page errors on routes`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }
};

suites.crash = async browser => {
  const { ctx, page, errors } = await newPage(browser);
  await page.goto(APP + '/?__crash=render', { waitUntil: 'load' });
  await page.waitForSelector('.sys-root[data-state="server-error"]', { timeout: 20000 }).catch(() => {});
  const t = await text(page);
  check('crash: server-error view shown', !!(await page.$('.sys-root[data-state="server-error"]')));
  check('crash: reference shown', /Reference/i.test(t), t.slice(0, 300));
  check('crash: raw message hidden', !/dev crash|__crash|Error: /i.test(t), t.slice(0, 300));
  await shot(page, 'crash-render');
  await page.getByRole('button', { name: /try again/i }).click();
  await page.waitForSelector('#header-user-avatar-btn', { timeout: 20000 }).catch(() => {});
  check('crash: Try again recovers the app', !(await page.$('.sys-root[data-state]')) && !!(await page.$('#header-user-avatar-btn')));
  await page.goto(APP + '/?__crash=update', { waitUntil: 'load' });
  await page.waitForSelector('.sys-root[data-state="update-required"]', { timeout: 20000 }).catch(() => {});
  check('crash: chunk error -> update-required', !!(await page.$('.sys-root[data-state="update-required"]')));
  check('crash: update view has Reload', !!(await page.getByRole('button', { name: /reload/i }).count()));
  await shot(page, 'crash-update');
  await ctx.close();
};

suites.banners = async browser => {
  const { ctx, page } = await newPage(browser);
  await page.goto(APP + '/', { waitUntil: 'load' }); await page.waitForSelector('#header-user-avatar-btn', { timeout: 20000 });
  await ctx.setOffline(true);
  await page.waitForSelector('#sys-offline', { timeout: 5000 }).catch(() => {});
  check('offline banner appears', !!(await page.$('#sys-offline')));
  await shot(page, 'banner-offline');
  await ctx.setOffline(false);
  await page.waitForSelector('#sys-online', { timeout: 5000 }).catch(() => {});
  check('back-online banner appears', !!(await page.$('#sys-online')));
  await page.waitForTimeout(3600);
  check('back-online banner clears', !(await page.$('#sys-online')) && !(await page.$('#sys-offline')));
  await page.evaluate(() => window.dispatchEvent(new Event('vite:preloadError')));
  await page.waitForSelector('#sys-update', { timeout: 3000 }).catch(() => {});
  check('update banner on vite:preloadError', !!(await page.$('#sys-update')));
  await shot(page, 'banner-update');
  await ctx.close();
};

suites.motion = async browser => {
  let { ctx, page } = await newPage(browser, { reducedMotion: 'reduce' });
  await page.goto(APP + '/404', { waitUntil: 'load' }); await page.waitForSelector('.sys-root[data-state]');
  const anim = await page.evaluate(() => [...document.querySelectorAll('.sys-root *')].map(e => getComputedStyle(e).animationName).filter(n => n && n !== 'none'));
  check('reduced motion: no running animations', anim.length === 0, JSON.stringify(anim.slice(0, 5)));
  await ctx.close();
  ({ ctx, page } = await newPage(browser));
  await page.goto(APP + '/404', { waitUntil: 'load' }); await page.waitForSelector('.sys-root[data-state]');
  const animOn = await page.evaluate(() => [...document.querySelectorAll('.sys-root *')].filter(e => getComputedStyle(e).animationName !== 'none').length);
  check('normal motion: scene animates', animOn > 0, String(animOn));
  const props = await page.evaluate(() => { const out = new Set(); for (const s of document.styleSheets) { try { for (const r of s.cssRules) if (r instanceof CSSKeyframesRule && /^sys/.test(r.name) && r.name !== 'sys-crack') for (const k of r.cssRules) for (const p of k.style) out.add(p); } catch {} } return [...out]; });
  check('looping keyframes animate only transform/opacity (one-shot crack draw excepted)', props.every(p => /^(transform|opacity|translate|scale|rotate|offset|animation-timing-function)/.test(p)), JSON.stringify(props));
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  check('hidden tab pauses scenes', await page.evaluate(() => document.documentElement.hasAttribute('data-sys-paused')));
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  check('visible tab resumes scenes', !(await page.evaluate(() => document.documentElement.hasAttribute('data-sys-paused'))));
  await ctx.close();
};

suites.skeleton = async browser => {
  const { ctx, page } = await newPage(browser);
  // Hold the login screen's chunk (also any idle preload of it) so its placeholder is visible.
  let release; const gate = new Promise(r => (release = r));
  await page.route(/\/src\/components\/LoginPage\.tsx/, async route => { await gate; route.continue(); });
  await page.goto(APP + '/', { waitUntil: 'load' }); await page.waitForSelector('#header-user-avatar-btn', { timeout: 20000 });
  await page.locator('#header-user-avatar-btn').click();
  await page.waitForTimeout(120);
  check('no skeleton flash in the first 120ms', await page.evaluate(() => { const s = document.querySelector('.sys-skeleton'); return !!s && s.querySelectorAll('.sys-sk').length === 0; }));
  await page.waitForTimeout(500);
  const sk = await page.evaluate(() => { const s = document.querySelector('.sys-skeleton'); return s ? { busy: s.getAttribute('aria-busy'), role: s.getAttribute('role'), kids: s.querySelectorAll('.sys-sk').length } : null; });
  check('page-shaped skeleton while the view loads', !!sk && sk.kids > 5 && sk.busy === 'true' && sk.role === 'status', JSON.stringify(sk));
  await shot(page, 'skeleton-dashboard');
  release(); await page.waitForTimeout(3000);
  check('skeleton replaced by the view', !(await page.$('.sys-skeleton')));
  await ctx.close();
};

suites.unsupported = async browser => {
  const { ctx, page } = await newPage(browser);
  await page.addInitScript(() => { delete Array.prototype.at; delete Object.hasOwn; });
  // A truly old engine cannot parse the app bundle; stand in for that by not loading it.
  await page.route(/\/src\/main\.tsx/, r => r.abort());
  await page.goto(APP + '/', { waitUntil: 'load' }); await page.waitForTimeout(2500);
  const t = await text(page);
  check('unsupported browser message', /too old/i.test(t), t.slice(0, 200));
  await shot(page, 'unsupported');
  await ctx.close();
};

suites.session = async browser => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, bypassCSP: true });
  await blockRealFirebase(ctx, []);
  const a = await ctx.newPage(); await a.goto(APP + '/', { waitUntil: 'load' });
  await signIn(a, 'e2esession', 'Session Tester');
  const b = await ctx.newPage(); await b.goto(APP + '/', { waitUntil: 'load' }); await b.waitForTimeout(3000);
  // Sign out in tab A the normal way; tab B did not choose it.
  await a.evaluate(async () => { const m = await import('/src/utils/firebase.ts'); await m.auth.signOut(); });
  await b.waitForSelector('#sys-session', { timeout: 8000 }).catch(() => {});
  check('session expired banner in other tab', !!(await b.$('#sys-session')));
  await b.screenshot({ path: `${OUT}/session-expired.png` });
  await ctx.close();
};

suites.restrictions = async browser => {
  const { ctx, page, errors } = await newPage(browser);
  await page.goto(APP + '/', { waitUntil: 'load' });
  const uid = await signIn(page, 'e2erestricted', 'Restricted Tester');
  check('signed in with a uid', !!uid, String(uid));
  const iso = ms => new Date(ms).toISOString();
  const issued = Date.now();

  // Warning.
  await patch(`users/${uid}`, { restriction: { type: 'warning', category: 'chat', reason: 'Please keep chat friendly.', issuedAt: iso(issued), expiresAt: null, expiresAtMs: null }, restrictionAck: null, restrictionAppeal: null });
  await page.reload({ waitUntil: 'load' }); await page.waitForSelector('#sys-warning', { timeout: 15000 }).catch(() => {});
  check('warning banner shows', !!(await page.$('#sys-warning')));
  await shot(page, 'restriction-warning');
  await page.locator('#sys-warning').getByRole('button', { name: /i understand/i }).click();
  await page.waitForSelector('#sys-warning', { state: 'detached', timeout: 8000 }).catch(() => {});
  check('warning acknowledged hides banner', !(await page.$('#sys-warning')));
  const afterAck = await getDocREST(`users/${uid}`);
  check('restrictionAck written', afterAck?.restrictionAck === iso(issued), JSON.stringify(afterAck?.restrictionAck));
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(4000);
  check('acknowledged warning stays hidden after reload', !(await page.$('#sys-warning')));

  // Suspension.
  await patch(`users/${uid}`, { restriction: { type: 'suspension', category: 'fair-play', reason: 'Engine use suspected.', issuedAt: iso(Date.now()), expiresAt: iso(Date.now() + 3 * 86400e3), expiresAtMs: Date.now() + 3 * 86400e3 }, restrictionAppeal: null });
  await page.reload({ waitUntil: 'load' }); await page.waitForSelector('#sys-suspended', { timeout: 15000 }).catch(() => {});
  const susp = await page.$('#sys-suspended');
  check('suspension banner shows', !!susp);
  check('suspension shows real remaining time', /for (2|3) days/.test(susp ? await susp.innerText() : ''), susp ? await susp.innerText() : '');
  check('reason has a single full stop', !/\.\./.test(susp ? await susp.innerText() : ''));
  await shot(page, 'restriction-suspended-banner');
  await page.locator('#sys-suspended').getByRole('button', { name: /^hide$/i }).click();
  check('suspension banner folds to a chip', !(await page.$('#sys-suspended')) && !!(await page.$('.sys-banner-chip')));
  await shot(page, 'restriction-suspended-chip');
  await page.locator('.sys-banner-chip').click();
  check('chip reopens the banner', !!(await page.$('#sys-suspended')));
  // Server enforcement from the restricted client: creating a room must fail.
  const denied = await page.evaluate(async () => {
    const m = await import('/src/utils/firebase.ts');
    const url = performance.getEntriesByType('resource').map(e => e.name).find(n => /\.vite\/deps\/firebase_firestore\.js/.test(n));
    const fs = await import(url);
    try { await fs.addDoc(fs.collection(m.db, 'matchmaking_queue'), { userId: m.auth.currentUser.uid, createdAt: Date.now() }); return 'allowed'; } catch (e) { return e.code || String(e); }
  });
  check('server refuses online write while suspended', /permission-denied/.test(denied), denied);
  await page.locator('#sys-suspended').getByRole('button', { name: /details/i }).click();
  await page.waitForSelector('.sys-root[data-state="suspended"]', { timeout: 8000 }).catch(() => {});
  check('suspension details page', !!(await page.$('.sys-root[data-state="suspended"]')));
  await shot(page, 'restriction-suspended-page');
  await page.getByRole('button', { name: /appeal/i }).first().click();
  const box = page.locator('textarea').first(); await box.waitFor({ timeout: 5000 });
  await box.fill('I play over the board at my club and these moves were my own analysis.');
  await page.getByRole('button', { name: /send|submit/i }).first().click();
  await page.waitForSelector('.sys-root[data-state="appeal-submitted"]', { timeout: 10000 }).catch(() => {});
  check('appeal submitted confirmation', !!(await page.$('.sys-root[data-state="appeal-submitted"]')));
  await shot(page, 'restriction-appeal-submitted');
  const afterAppeal = await getDocREST(`users/${uid}`);
  check('restrictionAppeal written', !!afterAppeal?.restrictionAppeal?.message, JSON.stringify(afterAppeal?.restrictionAppeal));

  // Ban.
  await patch(`users/${uid}`, { restriction: { type: 'ban', category: 'fair-play', reason: 'Repeated engine use.', issuedAt: iso(Date.now()), expiresAt: null, expiresAtMs: null }, restrictionAppeal: null });
  await page.reload({ waitUntil: 'load' }); await page.waitForSelector('.sys-root[data-state="banned"]', { timeout: 15000 }).catch(() => {});
  check('ban screen shows', !!(await page.$('.sys-root[data-state="banned"]')));
  const bt = await text(page);
  check('ban screen has no fake countdown', !/remaining|ends in|\d+ (days|hours)/i.test(bt), bt.slice(0, 400));
  await shot(page, 'restriction-banned');
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
  check('ban title has no focus ring', await page.evaluate(() => { const h = document.querySelector('.sys-title'); return document.activeElement === h && getComputedStyle(h).outlineStyle === 'none'; }));
  check('ban screen fits a phone', !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
  await shot(page, 'restriction-banned-phone');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: /sign out/i }).first().click();
  await page.waitForTimeout(3000);
  check('sign out from ban screen leaves the ban screen', !(await page.$('.sys-root[data-state="banned"]')));
  // Expired suspension lifts.
  await patch(`users/${uid}`, { restriction: { type: 'suspension', category: 'other', reason: 'Old.', issuedAt: iso(Date.now() - 5e6), expiresAt: iso(Date.now() - 1000), expiresAtMs: Date.now() - 1000 } });
  await signIn(page, uid, 'Restricted Tester');
  await page.waitForTimeout(2500);
  check('expired suspension shows nothing', !(await page.$('#sys-suspended')) && !(await page.$('.sys-root[data-state]')));
  await patch(`users/${uid}`, { restriction: null, restrictionAck: null, restrictionAppeal: null });
  check('no page errors in restriction flows', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
};

suites.maintenance = async browser => {
  await setMaint(false);
  const guest = await newPage(browser);
  await guest.page.goto(APP + '/', { waitUntil: 'load' }); await guest.page.waitForSelector('#header-user-avatar-btn', { timeout: 20000 });
  await setMaint(true, 'Upgrading the game servers.');
  // A signed-out visitor has no socket, so the server's settings feed reaches them on its next
  // check, at most 30 seconds later (signed-in players hear at once: tests/config-relay.e2e.cjs).
  await guest.page.waitForSelector('.sys-root[data-state="maintenance"]', { timeout: 40000 }).catch(() => {});
  check('maintenance appears live for guests', !!(await guest.page.$('.sys-root[data-state="maintenance"]')));
  const gt = await text(guest.page);
  check('maintenance shows the real message', /Upgrading the game servers/.test(gt));
  check('maintenance has no invented end time', !/expected|until|back at/i.test(gt), gt.slice(0, 300));
  await shot(guest.page, 'maintenance-guest');
  const staff = await newPage(browser);
  await staff.page.goto(APP + '/', { waitUntil: 'load' });
  await signIn(staff.page, 'e2estaff', 'Staff Tester', 'stargirlllhelin@gmail.com');
  await staff.page.waitForTimeout(2500);
  check('staff sees banner instead of screen', !!(await staff.page.$('#sys-maint-staff')) && !(await staff.page.$('.sys-root[data-state="maintenance"]')));
  await shot(staff.page, 'maintenance-staff');
  await setMaint(false);
  await guest.page.waitForSelector('.sys-root[data-state="maintenance"]', { state: 'detached', timeout: 40000 }).catch(() => {});
  check('maintenance clears live', !(await guest.page.$('.sys-root[data-state="maintenance"]')));
  await guest.ctx.close(); await staff.ctx.close();
};

suites.staff = async browser => {
  await setMaint(false);
  // A player to act on.
  const player = await newPage(browser);
  await player.page.goto(APP + '/', { waitUntil: 'load' });
  const puid = await signIn(player.page, 'e2etarget', 'Target Player');
  await player.ctx.close();
  await patch(`users/${puid}`, { restriction: null, restrictionAck: null, restrictionAppeal: null });

  const { ctx, page, errors } = await newPage(browser);
  await page.goto(APP + '/', { waitUntil: 'load' });
  // Maintenance and platform settings are developer-only, so this suite acts as a founder.
  // (The admin account is checked separately below: it is refused.)
  await signIn(page, 'e2efounder', 'Founder Tester', 'qaessafty@gmail.com');
  const CC = APP + '/developer/command-center';
  const confirmStep = async (type) => {
    const dlg = page.locator('.cc-dialog[role=dialog]');
    await dlg.waitFor({ timeout: 8000 });
    const reason = dlg.getByPlaceholder('Why are you doing this?');
    if (await reason.count()) await reason.fill('e2e test');
    if (type) await dlg.locator('input.mono').fill(type);
    await dlg.locator('button').last().click();
    await dlg.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
  };
  const openControls = async () => {
    await page.waitForSelector('.cc-nav', { timeout: 20000 });
    await page.locator('.cc-nav button', { hasText: 'Global Controls' }).first().click();
    await page.waitForSelector('#cc-maint', { timeout: 10000 });
  };

  // The way in is the profile's Command Center card.
  await page.locator('#header-user-avatar-btn').click(); await page.waitForTimeout(1500);
  await page.locator('main [data-testid=profile-edit]').first().click(); await page.waitForTimeout(1200);
  await page.getByText('Staff tools', { exact: true }).locator('xpath=ancestor::div[.//button][1]').getByRole('button', { name: 'Open' }).click();
  try { await openControls(); } catch (e) { await shot(page, 'staff-nav-fail'); throw e; }
  check('staff: the profile opens the Command Center', page.url().startsWith(CC));

  // Maintenance switch.
  await page.getByLabel('Message for players').fill('Back shortly after a database upgrade.');
  await page.locator('#cc-maint').getByRole('button', { name: /^turn on/i }).click();
  await confirmStep('MAINTENANCE');
  const m = await getDocREST('system_configs/maintenance');
  check('staff: maintenance switch writes config', m?.enabled === true && /database upgrade/.test(m?.message || ''), JSON.stringify(m));
  await page.goto(APP + '/', { waitUntil: 'load' });
  await page.waitForSelector('#sys-maint-staff', { timeout: 20000 }).catch(() => {});
  check('staff: staff still sees the app with a banner', !!(await page.$('#sys-maint-staff')) && !(await page.$('.sys-root[data-state="maintenance"]')));
  await shot(page, 'staff-maintenance-on');
  await page.goto(CC, { waitUntil: 'load' }); await openControls();
  await page.locator('#cc-maint').getByRole('button', { name: /^turn off/i }).click();
  await confirmStep();
  check('staff: maintenance switch turns off', (await getDocREST('system_configs/maintenance'))?.enabled === false);

  // Restriction editor.
  await page.goto(CC + '#users?uid=' + puid, { waitUntil: 'load' }); await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#pd-name', { timeout: 20000 }).catch(() => {});
  const editor = page.locator('.cc-panel', { hasText: 'Enforcement' }).last();
  check('staff: restriction editor shown for user', await editor.count() > 0);
  await editor.locator('select').first().selectOption('suspension');
  await editor.locator('select').nth(2).selectOption({ label: '7 days' });
  await editor.locator('textarea').first().fill('Abusive chat messages');
  await editor.getByRole('button', { name: /Review and apply/ }).click();
  await confirmStep();
  const t = await getDocREST(`users/${puid}`);
  const days = t?.restriction ? Math.round((t.restriction.expiresAtMs - Date.parse(t.restriction.issuedAt)) / 86400e3) : null;
  check('staff: suspension written with real 7-day end', t?.restriction?.type === 'suspension' && days === 7, JSON.stringify(t?.restriction));
  await shot(page, 'staff-restriction-applied');
  // A non-staff player cannot write a restriction (server rules).
  const p2 = await newPage(browser); await p2.page.goto(APP + '/', { waitUntil: 'load' });
  await signIn(p2.page, 'e2etarget', 'Target Player');
  const selfLift = await p2.page.evaluate(async () => {
    const m = await import('/src/utils/firebase.ts');
    const url = performance.getEntriesByType('resource').map(e => e.name).find(n => /\.vite\/deps\/firebase_firestore\.js/.test(n));
    const fs = await import(url);
    try { await fs.updateDoc(fs.doc(m.db, 'users', m.auth.currentUser.uid), { restriction: null }); return 'allowed'; } catch (e) { return e.code || String(e); }
  });
  check('server refuses a player lifting their own restriction', /permission-denied/.test(selfLift), selfLift);
  await p2.ctx.close();
  await patch(`users/${puid}`, { restriction: null });
  check('no page errors in staff flows', errors.length === 0, errors.slice(0, 3).join(' | '));
  // An administrator cannot switch maintenance mode (developer-only, enforced by the rules).
  const adm = await newPage(browser);
  await adm.page.goto(APP + '/', { waitUntil: 'load' });
  await signIn(adm.page, 'e2eadmin', 'Admin Tester', 'stargirlllhelin@gmail.com');
  const refused = await adm.page.evaluate(async () => {
    const m = await import('/src/system/maintenance.ts');
    try { await m.setMaintenance({ enabled: true, message: 'x' }, { uid: (await import('/src/utils/firebase.ts')).auth.currentUser.uid, email: 'stargirlllhelin@gmail.com', role: 'admin' }, 'test'); return 'allowed'; }
    catch (e) { return e.code || String(e); }
  });
  check('admin cannot switch maintenance mode', /permission-denied/.test(refused), refused);
  await adm.ctx.close();
  await ctx.close();
};

(async () => {
  const browser = await chromium.launch();
  for (const [name, fn] of Object.entries(suites)) {
    if (only && !only.split(',').includes(name)) continue;
    console.log(`\n== ${name}`);
    try { await fn(browser); } catch (e) { check(`${name} suite ran`, false, e.message.split('\n')[0]); }
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`); failures.forEach(f => console.log('  - ' + f));
  process.exit(fail ? 1 : 0);
})();
