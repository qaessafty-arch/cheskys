/*
 * Texts that must match what the app does: the puzzle maker, guest play, and no chat where nobody reads it.
 * E2E_APP=http://127.0.0.1:3200 node tests/wording.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, bypassCSP: true, reducedMotion: 'reduce' });
  await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) errors.push(e.message); });
  try {
    await page.goto(APP + '/authoring');
    check('the puzzle maker is called Puzzle Creator', await page.getByRole('heading', { name: 'Puzzle Creator' }).waitFor({ timeout: 15000 }).then(() => true, () => false), page.url());
    const mine = page.getByRole('button', { name: /^My Creations/ });
    check('a new player has made 0 puzzles', /\(0\)/.test(await mine.innerText()));
    await mine.click();
    check('the examples are labelled as ours and cannot be deleted', await page.getByRole('heading', { name: 'Examples from Cheskys' }).isVisible() && await page.getByTitle('Delete').count() === 0);
    await page.getByRole('button', { name: 'Use as a start' }).first().click();
    await page.getByRole('button', { name: /Save|Publish/ }).last().click();
    await page.waitForTimeout(1500);
    check('saving from an example makes a puzzle of your own', /\(1\)/.test(await mine.innerText()), await mine.innerText());
    for (const where of ['/ai', '/local']) {
      await page.goto(APP + where);
      const panel = page.getByRole('complementary', { name: 'Game panel' });
      await panel.waitFor();
      check(`${where}: moves are shown, chat is not`, await panel.getByRole('heading', { name: 'Moves' }).count() === 1 && await panel.getByText('Chat', { exact: true }).count() === 0);
    }
    await page.goto(APP + '/login');
    check('sign in says guests can play people online', await page.getByText('Guests can play the bots and other people online.').waitFor({ timeout: 15000 }).then(() => true, () => false));
    check('no page errors', errors.length === 0, errors.join(' | '));
  } catch (e) { check('finished', false, e.message); }
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
