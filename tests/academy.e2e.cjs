// End-to-end checks of the Academy (/academy) against the real game server and its KÛRO
// ledger: a lesson pays once and only for moves that solve it, quiz answers are graded and
// paid by the server, the wallet shows the ledger, the shop refuses what you cannot afford or
// have not earned, and guests learn without KÛRO.
//
// Needs, all local (the real Firebase hosts are blocked):
//   1. Firebase emulators: auth on 9099, firestore on 8085, loaded with firestore.rules
//   2. The game server against them (it serves the app and /api/academy):
//      FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
//      VITE_USE_FIREBASE_EMULATORS=true PORT=3100 npx tsx server.ts
// Then:  node tests/academy.e2e.cjs
const { chromium } = require('playwright');
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;
const APP = process.env.E2E_SERVER || 'http://127.0.0.1:3100';
let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra && !ok ? ' :: ' + extra : '')); };

async function newPage(browser, viewport = { width: 1366, height: 900 }) {
  const ctx = await browser.newContext({ viewport, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
}
const api = (page, path, body) => page.evaluate(async ([p, b]) => {
  const r = await fetch('/api/academy/' + p, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  let data = null; try { data = await r.json(); } catch { /* empty */ }
  return { status: r.status, data };
}, [path, body]);

(async () => {
  const browser = await chromium.launch();

  // ---- Guest: progress only, no KÛRO ----
  {
    const { ctx, page, errors } = await newPage(browser);
    await page.goto(APP + '/academy', { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=academy]', { timeout: 30000 });
    await page.waitForTimeout(1500);
    const me = await api(page, 'me');
    check('guest: /me is refused', me.status === 401, String(me.status));
    const spoof = await api(page, 'lesson/complete', { lessonId: 'board-coordinates', attempts: {} });
    check('guest: cannot write to the ledger', spoof.status === 401, String(spoof.status));
    check('guest: no balance shown', await page.locator('[data-testid=kuro-balance]').count() === 0);
    check('guest: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ---- Signed in ----
  const { ctx, page, errors } = await newPage(browser);
  await page.goto(APP + '/', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 30000 });
  const uid = 'acad' + Date.now().toString(36);
  await page.evaluate(([u]) => window.__emulatorGoogleSignIn(u, 'Learner', `${u}@example.com`), [uid]);
  await page.waitForTimeout(4000);
  const me0 = await api(page, 'me');
  check('signed in: /me answers', me0.status === 200, String(me0.status));
  check('signed in: starts at 0 KÛRO', me0.data && me0.data.kuro === 0, JSON.stringify(me0.data && me0.data.kuro));

  // The server never trusts the page
  const wrong = await api(page, 'lesson/complete', { lessonId: 'board-coordinates', attempts: { 'p-d4': ['a2a3'], 'p-nf3': ['b1c3'] } });
  check('cheat: wrong moves do not complete a lesson', wrong.status === 422, String(wrong.status));
  const fake = await api(page, 'lesson/complete', { lessonId: 'board-coordinates', attempts: 'solved' });
  check('cheat: malformed attempts refused', fake.status === 400, String(fake.status));
  const pricey = await api(page, 'shop/buy', { itemId: 'title-pawn-scholar' });
  check('cheat: cannot buy without KÛRO', pricey.status >= 400 && pricey.status < 500, String(pricey.status));
  const noSuch = await api(page, 'shop/buy', { itemId: 'free-gold' });
  check('cheat: unknown item refused', noSuch.status >= 400 && noSuch.status < 500, String(noSuch.status));
  const notOwned = await api(page, 'shop/equip', { category: 'title', itemId: 'title-pawn-scholar' });
  check('cheat: cannot equip what you do not own', notOwned.status >= 400 && notOwned.status < 500, String(notOwned.status));
  const claim = await api(page, 'level/claim', { level: 0 });
  check('cheat: cannot claim an unmastered level', claim.status === 409, String(claim.status));
  const badAnswer = await api(page, 'quiz/answer', { questionId: 'no-such-question', answer: 'x' });
  check('cheat: unknown question refused', badAnswer.status === 404, String(badAnswer.status));

  // Lesson on the board
  await page.goto(APP + '/academy', { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=kuro-balance]', { timeout: 30000 });
  await page.getByRole('button', { name: /Start: The board/ }).click();
  await page.waitForSelector('[data-testid=lesson-player]');
  check('lesson: demo board shown', await page.locator('[data-testid=lesson-player] #square-e4').count() === 1);
  await page.getByRole('tab', { name: /Practice/ }).click(); await page.waitForTimeout(600);
  await page.click('#square-a2'); await page.click('#square-a3'); await page.waitForTimeout(600);
  check('lesson: a wrong move is not accepted', await page.getByRole('button', { name: 'Next task' }).isDisabled());
  await page.getByRole('button', { name: /Reset/ }).click(); await page.waitForTimeout(300);
  await page.click('#square-d2'); await page.click('#square-d4'); await page.waitForTimeout(600);
  check('lesson: the right move solves the task', await page.getByRole('button', { name: 'Next task' }).isEnabled());
  await page.getByRole('button', { name: 'Next task' }).click(); await page.waitForTimeout(400);
  await page.click('#square-g1'); await page.click('#square-f3'); await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Checkpoint' }).click(); await page.waitForTimeout(400);
  await page.getByRole('button', { name: /Complete lesson/ }).click(); await page.waitForTimeout(2500);
  const status = (await page.locator('[role=status]').allTextContents()).join(' ');
  check('lesson: completion pays 20 KÛRO', /\+20 KÛRO/.test(status), status);
  const me1 = await api(page, 'me');
  check('lesson: server balance is 20', me1.data.kuro === 20, String(me1.data.kuro));
  check('lesson: ledger records it', me1.data.ledger.some(e => e.reason === 'lesson' && e.ref === 'board-coordinates' && e.amount === 20));
  const again = await api(page, 'lesson/complete', { lessonId: 'board-coordinates', attempts: { 'p-d4': ['d2d4'], 'p-nf3': ['g1f3'] } });
  check('lesson: pays only once', again.status === 200 && again.data.paid === 0 && again.data.kuro === 20, JSON.stringify(again.data));

  // Quiz: answers graded and paid by the server, once
  const meQ = await api(page, 'me');
  const qId = 'fact-0';
  const ans1 = await api(page, 'quiz/answer', { questionId: qId, answer: '64' });
  if (ans1.status === 404) check('quiz: known question id available', false, 'fact-0 missing');
  else {
    check('quiz: right answer graded right', ans1.data.right === true, JSON.stringify(ans1.data));
    const ans2 = await api(page, 'quiz/answer', { questionId: qId, answer: '64' });
    check('quiz: a question pays once', ans2.data.paid === 0 && ans2.data.kuro === ans1.data.kuro, JSON.stringify(ans2.data));
    check('quiz: balance grew by the payout', ans1.data.kuro === meQ.data.kuro + ans1.data.paid && ans1.data.paid > 0);
  }

  // Quiz in the page
  await page.getByRole('button', { name: 'Back to the Academy' }).click(); await page.waitForTimeout(1200);
  await page.getByRole('tab', { name: /Quizzes/ }).click();
  await page.locator('#academy-panel-quiz button').first().click();
  await page.waitForSelector('[data-testid=quiz-player]');
  check('quiz: ten questions', /of 10/.test(await page.locator('[data-testid=quiz-player]').innerText()));

  // Wallet and shop
  await page.getByRole('button', { name: /^Back|Academy$/ }).first().click().catch(() => {}); await page.waitForTimeout(1000);
  await page.goto(APP + '/academy', { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=kuro-balance]', { timeout: 30000 });
  await page.getByRole('tab', { name: /Wallet/ }).click(); await page.waitForTimeout(500);
  check('wallet: history rows', await page.locator('#academy-panel-wallet tbody tr').count() >= 1);
  await page.getByRole('tab', { name: /Shop/ }).click(); await page.waitForTimeout(500);
  await page.locator('[data-testid=academy-open-shop]').click();
  await page.waitForSelector('[data-testid=shop]', { timeout: 30000 });
  check('shop tab: opens the Shop page', /\/shop$/.test(new URL(page.url()).pathname), page.url());
  await page.goBack(); await page.waitForSelector('[data-testid=academy]', { timeout: 30000 });
  check('signed in: no page errors', errors.length === 0, errors.join(' | '));

  // Phone layout: nothing wider than the screen
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('tab', { name: /Lessons/ }).click(); await page.waitForTimeout(600);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('phone: no sideways scroll', overflow <= 1, String(overflow));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { for (const f of failures) console.error('  ' + f); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
