// End-to-end checks, in a real browser against the local Firebase emulators, of:
// the KÛRO balance in the top bar (only on the Shop and the Academy), the legal links on the
// sign-in screen, and deleting an account from the profile editor.
//
// Needs (all local): Firebase emulators (auth 9099, firestore 8085) and the game server against them:
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
//   VITE_USE_FIREBASE_EMULATORS=true PORT=3100 npx tsx server.ts
// Then:  node tests/account.e2e.cjs
const { chromium } = require('playwright');

const APP = process.env.E2E_SERVER || 'http://127.0.0.1:3100';
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;

let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (!ok && extra ? ' :: ' + extra : '')); };
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const docExists = async path => (await fetch(`${FS}/${path}`, { headers: owner })).status === 200;
async function patch(path, fields) {
  const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + k).join('&');
  const body = { fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, typeof v === 'number' ? { integerValue: String(v) } : { stringValue: String(v) }])) };
  const r = await fetch(`${FS}/${path}?${mask}`, { method: 'PATCH', headers: owner, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('patch ' + path + ' ' + r.status);
}
async function authUserExists(uid) {
  const r = await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`, { method: 'POST', headers: owner, body: JSON.stringify({ localId: [uid] }) });
  const j = await r.json(); return Array.isArray(j.users) && j.users.length > 0;
}
async function session(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
}

(async () => {
  const browser = await chromium.launch();
  try {
    // Signed out: the sign-in screen names the age and links the legal pages.
    {
      const { ctx, page } = await session(browser);
      await page.goto(APP + '/login', { waitUntil: 'load' });
      await page.waitForSelector('[data-testid=login-legal]', { timeout: 30000 });
      const text = await page.locator('[data-testid=login-legal]').innerText();
      check('sign-in: says players must be 13 or over', /13 and over/.test(text), text);
      check('sign-in: links the Terms', await page.locator('[data-testid=login-legal] a[href="/terms/"]').count() === 1);
      check('sign-in: links the Privacy Policy', await page.locator('[data-testid=login-legal] a[href="/privacy/"]').count() === 1);
      await ctx.close();
    }

    const { ctx, page, errors } = await session(browser);
    // Home asks for Academy progress and the server remembers the balance it read, so nothing may
    // ask before the test money is in the database.
    await page.route('**/api/academy/**', r => r.abort());
    await page.goto(APP + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 30000 });
    const tag = 'acct' + Date.now().toString(36);
    await page.evaluate(([u]) => window.__emulatorGoogleSignIn(u, 'Deleter', `${u}@example.com`), [tag]);
    await page.waitForFunction(async () => !!(await import('/src/utils/firebase.ts')).auth.currentUser, null, { timeout: 15000 });
    await page.waitForTimeout(3000);
    const uid = await page.evaluate(async () => (await import('/src/utils/firebase.ts')).auth.currentUser.uid);
    await patch(`academy/${uid}`, { kuro: 75 }); // test money, emulator only
    await page.unroute('**/api/academy/**');

    // The balance is shown where KÛRO is used, not on Home.
    await page.goto(APP + '/', { waitUntil: 'load' }); await page.waitForTimeout(3500);
    check('home: no KÛRO in the top bar', await page.locator('[data-testid=header-kuro]').count() === 0);
    await page.goto(APP + '/shop', { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=header-kuro]', { timeout: 15000 }).catch(() => {});
    check('shop: the top bar shows the balance', /75/.test(await page.locator('[data-testid=header-kuro]').innerText().catch(() => '')));
    await page.goto(APP + '/academy', { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=header-kuro]', { timeout: 15000 }).catch(() => {});
    check('academy: the top bar shows the balance', await page.locator('[data-testid=header-kuro]').count() === 1);
    await page.goto(APP + '/puzzles', { waitUntil: 'load' }); await page.waitForTimeout(2500);
    check('puzzles: no KÛRO in the top bar', await page.locator('[data-testid=header-kuro]').count() === 0);

    // Deleting the account from the profile editor.
    check('before: the profile exists', await docExists(`users/${uid}`));
    check('before: the wallet exists', await docExists(`academy/${uid}`));
    await page.goto(APP + '/profile', { waitUntil: 'load' });
    await page.locator('[data-testid=profile-edit]').click({ timeout: 20000 });
    await page.locator('[data-testid=delete-account-open]').waitFor({ timeout: 15000 });
    check('profile: a normal player sees no Command Center entry', await page.locator('[data-testid=command-center-open]').count() === 0
      && await page.getByText('Command Center').count() === 0);
    await page.locator('[data-testid=delete-account-open]').click({ timeout: 15000 });
    const confirm = page.locator('[data-testid=delete-account-confirm]');
    check('delete: the button waits for DELETE to be typed', await confirm.isDisabled());
    await page.locator('[data-testid=delete-account-input]').fill('delete');
    check('delete: lower case is not enough', await confirm.isDisabled());
    await page.locator('[data-testid=delete-account-input]').fill('DELETE');
    await confirm.click();
    await page.waitForFunction(async () => !(await import('/src/utils/firebase.ts')).auth.currentUser, null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500);
    check('after: the browser is signed out', await page.evaluate(async () => !(await import('/src/utils/firebase.ts')).auth.currentUser));
    check('after: the profile is deleted', !(await docExists(`users/${uid}`)));
    check('after: the KÛRO wallet is deleted', !(await docExists(`academy/${uid}`)));
    check('after: the sign-in is deleted', !(await authUserExists(uid)));
    const me = await page.evaluate(async () => (await fetch('/api/academy/me')).status);
    check('after: the server session is gone', me === 401 || me === 403, String(me));
    check('no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  } finally {
    await browser.close();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) console.log('Failures:\n  - ' + failures.join('\n  - '));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
