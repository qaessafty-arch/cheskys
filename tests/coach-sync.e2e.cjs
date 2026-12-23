// Two devices, one account: an exercise solved on one shows as solved on the other, through
// users/{uid}/coach/memory. A guest's coach records stay on the device.
// Needs the Firebase emulators (auth 9099, firestore 8085, firestore.rules loaded) and the dev
// server: VITE_USE_FIREBASE_EMULATORS=true npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/coach-sync.e2e.cjs
const { chromium } = require('playwright');
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;
let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra && !ok ? ' :: ' + extra : '')); };

async function readRaw(path) {
  const r = await fetch(`${FS}/${path}`, { headers: { Authorization: 'Bearer owner' } });
  return r.ok ? r.json() : null;
}
async function device(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
}
async function signIn(page, uid, name) {
  await page.goto(APP + '/', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 20000 });
  await page.evaluate(([u, n]) => window.__emulatorGoogleSignIn(u, n, `${u}@example.com`), [uid, name]);
  await page.waitForTimeout(3000);
  return page.evaluate(async () => (await import('/src/utils/firebase.ts')).auth.currentUser?.uid);
}
const memoryOn = (page, uid) => page.evaluate(u => JSON.parse(localStorage.getItem('chess_coach_memory_' + u) || 'null'), uid);
// Waits for a result instead of guessing how long the sync takes on this machine.
async function until(read, ok, ms = 45000) {
  const end = Date.now() + ms; let v = await read();
  while (!ok(v) && Date.now() < end) { await new Promise(r => setTimeout(r, 500)); v = await read(); }
  return v;
}
async function solveBackRank(page) {
  await page.goto(APP + '/learn', { waitUntil: 'load' }); await page.waitForTimeout(3000);
  const card = page.getByRole('button', { name: /Back Rank Mate/ }).first();
  await card.scrollIntoViewIfNeeded(); await card.click(); await page.waitForTimeout(800);
  await page.locator('#square-a1').click(); await page.waitForTimeout(150);
  await page.locator('#square-a8').click(); await page.waitForTimeout(800);
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    const name = 'cs-' + Date.now().toString(36);
    const a = await device(browser);
    const uid = await signIn(a.page, name, 'Sync Tester');
    check('signed in on device A', !!uid);
    await solveBackRank(a.page);
    const localA = await memoryOn(a.page, uid);
    check('device A records the solve', localA?.exercises?.mate_back_rank?.solved >= 1);
    // The sync writes a few seconds after a change.
    const cloud = await until(() => readRaw(`users/${uid}/coach/memory`), c => !!c?.fields?.exercises?.mapValue?.fields?.mate_back_rank);
    const solved = cloud?.fields?.exercises?.mapValue?.fields?.mate_back_rank?.mapValue?.fields?.solved;
    check('the account copy has the solve', Number(solved?.integerValue ?? solved?.doubleValue) >= 1, JSON.stringify(cloud?.fields?.exercises ?? null).slice(0, 160));

    const b = await device(browser);
    const uidB = await signIn(b.page, name, 'Sync Tester');
    check('device B is the same account', uidB === uid);
    await b.page.goto(APP + '/learn', { waitUntil: 'load' });
    const localB = await until(() => memoryOn(b.page, uid), m => !!m?.exercises?.mate_back_rank);
    await b.page.waitForTimeout(800);
    check('device B receives the solve', localB?.exercises?.mate_back_rank?.solved >= 1, JSON.stringify(localB?.exercises ?? null).slice(0, 160));
    const txt = await b.page.locator('main').innerText();
    check('device B shows fewer exercises left', /(\d+) left of (\d+)/.test(txt) && Number(txt.match(/(\d+) left of (\d+)/)[1]) < Number(txt.match(/(\d+) left of (\d+)/)[2]), (txt.match(/\d+ left of \d+|All solved/) || [''])[0]);
    check('no page errors on either device', a.errors.length === 0 && b.errors.length === 0, [...a.errors, ...b.errors].join(' | '));
    await a.ctx.close(); await b.ctx.close();

    // A guest's records stay on the device.
    const g = await device(browser);
    await g.page.goto(APP + '/learn', { waitUntil: 'load' }); await g.page.waitForTimeout(2500);
    await solveBackRank(g.page);
    await g.page.waitForTimeout(20000);
    const guestUid = await g.page.evaluate(async () => (await import('/src/utils/firebase.ts')).auth.currentUser?.uid ?? null);
    check('a guest keeps coach records on the device only', !guestUid || !(await readRaw(`users/${guestUid}/coach/memory`)));
    await g.ctx.close();
  } catch (e) { check('ran without throwing', false, e.message.split('\n')[0]); }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) console.log('Failures:\n  - ' + failures.join('\n  - '));
  process.exit(fail ? 1 : 0);
})();
