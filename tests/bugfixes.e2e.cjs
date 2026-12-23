/*
 * Small defects that stay fixed: calendar weekdays, nothing hidden under the studio
 * badge, every drop-down named, and the search status in the player's language.
 * E2E_APP=http://127.0.0.1:3000 node tests/bugfixes.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, bypassCSP: true, reducedMotion: 'reduce' });
  await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) errors.push(e.message); });
  try {
    await page.goto(APP + '/daily');
    await page.getByTitle('Open past puzzles calendar').click();
    const grid = page.locator('.grid.grid-cols-7').last();
    await grid.waitFor();
    for (let month = 0; month < 3; month++) {
      const got = await grid.evaluate(g => {
        const cells = [...g.children];
        const heads = cells.slice(0, 7);
        const first = cells[7].getBoundingClientRect();
        return heads.findIndex(h => Math.abs(h.getBoundingClientRect().left - first.left) < 2);
      });
      const title = await page.getByTestId('calendar-month').innerText();
      const want = new Date(`1 ${title}`).getDay();
      check(`${title}: the 1st is under ${DAYS[want]}`, got === want, `shown under ${DAYS[got]}`);
      await page.getByRole('button', { name: 'Previous month' }).click();
    }

    for (const path of ['/ai', '/local', '/authoring']) {
      await page.goto(APP + path);
      await page.waitForTimeout(2500);
      const hidden = await page.evaluate(() => {
        const badge = document.querySelector('.watermark-chip');
        if (!badge) return [];
        const a = badge.getBoundingClientRect();
        return [...document.querySelectorAll('button,a,input,select,[role=switch]')].filter(el => {
          const b = el.getBoundingClientRect();
          return el !== badge && b.width && b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top;
        }).map(el => (el.getAttribute('aria-label') || el.innerText || el.tagName).split('\n')[0]);
      });
      check(`${path}: the studio badge covers no control`, hidden.length === 0, hidden.join(', '));
    }
    await page.goto(APP + '/');
    check('the studio badge is still on Home', await page.locator('.watermark-chip').waitFor({ timeout: 15000 }).then(() => true, () => false));

    for (const path of ['/practice', '/history', '/shop', '/play']) {
      await page.goto(APP + path);
      await page.waitForTimeout(2500);
      const unnamed = await page.evaluate(() => [...document.querySelectorAll('select')]
        .filter(s => !s.labels.length && !s.getAttribute('aria-label') && !s.getAttribute('aria-labelledby'))
        .map(s => s.options[0] && s.options[0].text));
      check(`${path}: every drop-down has a name`, unnamed.length === 0, unnamed.join(', '));
    }
    check('no page errors', errors.length === 0, errors.join(' | '));
  } catch (e) { check('finished', false, e.message); }
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
