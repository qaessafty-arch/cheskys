// Browser check of graduated exercise hints on the Learn screen: a wrong move gives the idea,
// the Hint button then marks the piece and its square, and the right move clears the help.
// Needs the dev server: VITE_USE_FIREBASE_EMULATORS=true npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/coach-hints.e2e.cjs
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra && !ok ? ' :: ' + extra : '')); };

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ bypassCSP: true, viewport: { width: 1280, height: 900 } });
  await ctx.route(/^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//, r => r.abort());
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(APP + '/learn'); await page.waitForTimeout(3000);
    const card = page.getByRole('button', { name: /Back Rank Mate/ }).first();
    await card.scrollIntoViewIfNeeded(); await card.click(); await page.waitForTimeout(800);
    const move = async (a, b) => { await page.locator(`#square-${a}`).click(); await page.waitForTimeout(150); await page.locator(`#square-${b}`).click(); await page.waitForTimeout(700); };
    check('no hint before a miss', !(await page.locator('[data-testid=exercise-hint]').count()));
    await move('a1', 'a2');
    const t1 = await page.locator('[data-testid=exercise-hint]').innerText().catch(() => '');
    check('a wrong move gives the idea', /line is open/i.test(t1), t1);
    check('the idea marks no square', await page.locator('[data-hint]').count() === 0);
    await page.locator('[data-testid=exercise-hint-btn]').click(); await page.waitForTimeout(300);
    check('second hint marks the piece', await page.locator('#square-a1[data-hint]').count() === 1 && await page.locator('[data-hint]').count() === 1);
    check('second hint names it', /rook on a1/.test(await page.locator('[data-testid=exercise-hint]').innerText()));
    await page.locator('[data-testid=exercise-hint-btn]').click(); await page.waitForTimeout(300);
    check('third hint marks the square too', await page.locator('#square-a8[data-hint]').count() === 1);
    check('no help beyond the last level', await page.locator('[data-testid=exercise-hint-btn]').isDisabled());
    check('a marked square says so to screen readers', /hint/.test(await page.locator('#square-a8').getAttribute('aria-label')));
    await move('a1', 'a8');
    check('solving clears the help', await page.locator('[data-hint]').count() === 0 && !(await page.locator('[data-testid=exercise-hint]').count()));
    check('no page errors', errors.length === 0, errors.join(' | '));
  } catch (e) { check('ran without throwing', false, e.message.split('\n')[0]); }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) console.log('Failures:\n  - ' + failures.join('\n  - '));
  process.exit(fail ? 1 : 0);
})();
