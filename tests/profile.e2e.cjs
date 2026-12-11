// End-to-end checks of the player profile (/profile) in a real browser: your own profile
// stays yours when it is private, the edit dialog shows only what you saved, recent games
// filter and page, and milestones come from the game history.
//
// Needs, all local (the real Firebase hosts are blocked):
//   1. Firebase emulators: auth on 9099, firestore on 8085, loaded with firestore.rules
//   2. The dev server against them:
//      VITE_USE_FIREBASE_EMULATORS=true npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/profile.e2e.cjs [suite,suite]
const { chromium } = require('playwright');
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;
const only = process.argv[2] ? process.argv[2].split(',') : null;
let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra && !ok ? ' :: ' + extra : '')); };

const toValue = v => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(toValue) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
async function patch(path, fields) {
  const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await fetch(`${FS}/${path}?${mask}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toValue(v)])) }) });
  if (!r.ok) throw new Error('patch ' + path + ' ' + r.status + ' ' + await r.text());
}

const fromValue = v => 'stringValue' in v ? v.stringValue : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'nullValue' in v ? null : v;
async function read(path) {
  const r = await fetch(`${FS}/${path}`, { headers: { Authorization: 'Bearer owner' } });
  if (!r.ok) return null;
  const d = await r.json();
  return Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, fromValue(v)]));
}

async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 390, height: 844 }, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
}
const settle = (page, ms = 2500) => page.waitForTimeout(ms);
const go = async (page, p, ms) => { await page.goto(APP + p, { waitUntil: 'load' }); await settle(page, ms); };
const has = (page, sel) => page.locator(sel).count().then(n => n > 0);
const text = page => page.locator('main').innerText().catch(() => '');
async function signIn(page, uid, name, email = `${uid}@example.com`) {
  await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 20000 });
  await page.evaluate(([u, n, e]) => window.__emulatorGoogleSignIn(u, n, e), [uid, name, email]);
  await page.waitForTimeout(3000);
  return page.evaluate(async () => (await import('/src/utils/firebase.ts')).auth.currentUser?.uid);
}
const gid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const suites = {};

// A player who makes their profile private still sees their own profile.
suites.privacy = async browser => {
  const { ctx, page, errors } = await newPage(browser);
  const id = gid('pf-priv');
  await go(page, '/');
  const uid = await signIn(page, id, 'Dara Private');
  await patch(`users/${uid}`, { isPublic: false });
  await go(page, '/profile', 4000);
  const t = await text(page);
  check('private: own profile is not locked out', !/This profile is private/i.test(t), t.slice(0, 200));
  check('private: own name is shown', /Dara Private/.test(t), t.slice(0, 200));
  check('private: own profile has its tabs', await has(page, '#pf-tab-overview'));
  check('private: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// The edit dialog shows only what the player saved; saving never invents a country, flag or status.
suites.edit = async browser => {
  const { ctx, page, errors } = await newPage(browser, { viewport: { width: 1280, height: 900 } });
  const id = gid('pf-edit');
  await go(page, '/');
  const uid = await signIn(page, id, 'Avin Editor');
  await go(page, '/profile', 3500);
  const openEdit = async () => {
    await page.locator('main').getByRole('button', { name: 'Settings', exact: true }).click(); await settle(page, 1200);
    await page.getByRole('button', { name: 'Edit', exact: true }).click(); await settle(page, 600);
  };
  const field = label => page.locator(`label:text-is("${label}") + input`);
  await openEdit();
  check('edit: empty country stays empty', await field('Country').inputValue() === '');
  check('edit: country has an example placeholder', /e\.g\./.test(await field('Country').getAttribute('placeholder') || ''));
  check('edit: empty status stays empty', await field('Status Message').inputValue() === '');
  await page.getByRole('button', { name: 'Save Changes' }).click(); await settle(page, 2000);
  let doc = await read(`users/${uid}`);
  check('edit: saving writes no made-up country', !doc?.country, JSON.stringify(doc?.country));
  check('edit: saving writes no made-up flag', !doc?.flag, JSON.stringify(doc?.flag));
  check('edit: saving writes no made-up status', !doc?.customStatus, JSON.stringify(doc?.customStatus));
  await page.keyboard.press('Escape'); await settle(page, 600);
  check('edit: profile shows no country the player did not give', !/Kurdistan/.test(await page.locator('header[aria-label="Player profile"]').innerText()));

  // Values the player did save come back as they are.
  await patch(`users/${uid}`, { country: 'Norway', customStatus: 'Studying endgames' });
  await go(page, '/profile', 3500);
  await openEdit();
  check('edit: saved country is kept', await field('Country').inputValue() === 'Norway');
  check('edit: saved status is kept', await field('Status Message').inputValue() === 'Studying endgames');
  check('edit: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// Your own profile claims no presence; it only says so when this device loses the network.
suites.presence = async browser => {
  const { ctx, page, errors } = await newPage(browser);
  await go(page, '/');
  await signIn(page, gid('pf-pres'), 'Rezan Presence');
  await go(page, '/profile', 3500);
  check('presence: own profile claims no online status', !(await has(page, '[data-testid=profile-presence]')));
  await ctx.setOffline(true); await settle(page, 800);
  check('presence: offline device is noted', /Offline/.test(await page.locator('[data-testid=profile-presence]').innerText().catch(() => '')));
  await ctx.setOffline(false); await settle(page, 800);
  check('presence: the note goes when the network is back', !(await has(page, '[data-testid=profile-presence]')));
  check('presence: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  for (const [name, fn] of Object.entries(suites)) {
    if (only && !only.includes(name)) continue;
    try { await fn(browser); } catch (e) { check(`${name}: ran without throwing`, false, e.message.split('\n')[0]); }
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) console.log('Failures:\n  - ' + failures.join('\n  - '));
  process.exit(fail ? 1 : 0);
})();
