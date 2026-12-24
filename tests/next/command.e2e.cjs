/*
 * Cheskys 2.0 Command: what a visitor, a player and a player in a game see, offline, and every test size.
 * Needs the server in Postgres mode with the Firebase emulators and the live switches (docs/CHESKYS_2_PROGRESS.md).
 * E2E_APP=http://127.0.0.1:3200 node tests/next/command.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
const SHOTS = process.env.E2E_SHOTS;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const run = Date.now().toString(36), errors = [];
  const open = async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 768 }, bypassCSP: true, reducedMotion: 'reduce' });
    await c.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    await c.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
    const p = await c.newPage();
    p.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) errors.push(e.message); });
    await p.goto(APP + '/next/');
    return p;
  };
  const region = (p, name) => p.getByRole('region', { name, exact: true });
  const signIn = async (p, name) => {
    await p.waitForFunction(() => window.__emulatorGoogleSignIn, null, { timeout: 30000 });
    await p.evaluate(([u, n]) => window.__emulatorGoogleSignIn(u, n, `${u}@example.com`).then(() => 1), [name.toLowerCase() + run, name]);
    await p.getByRole('heading', { name: `Ready, ${name}?` }).waitFor({ timeout: 15000 });
  };
  try {
    const [ann, ben, visitor] = await Promise.all([open(), open(), open()]);
    await region(visitor, 'Your standing').getByRole('link', { name: 'Sign in' }).waitFor({ timeout: 30000 });
    check('a visitor can play and is offered an account, with no invented numbers', await region(visitor, 'Play').getByRole('link', { name: 'Play now' }).isVisible() && !/\d/.test(await region(visitor, 'Your standing').innerText()));
    check("today's puzzle and its streak are the real ones", await region(visitor, 'Learn').getByText("Today's puzzle is waiting.").waitFor({ timeout: 10000 }).then(() => region(visitor, 'Learn').getByText('No streak yet').isVisible()));
    await Promise.all([signIn(ann, 'Ann'), signIn(ben, 'Ben')]);
    check('a new account sees its own rating and record', /800\s+0 won, 0 lost, 0 drawn/.test(await region(ann, 'Your standing').innerText()), await region(ann, 'Your standing').innerText());
    check('and no games yet', await region(ann, 'Your games').getByText('No finished games yet').waitFor({ timeout: 15000 }).then(() => true));

    for (const p of [ann, ben]) {
      await region(p, 'Play').getByRole('link', { name: 'Play now' }).click();
      await p.getByRole('button', { name: 'All times' }).click();
      await p.getByRole('button', { name: '2 + 1' }).click();
      await p.getByRole('button', { name: /^Find a match/ }).click();
    }
    await Promise.all([ann, ben].map(p => p.waitForURL(/\/next\/match\?/, { timeout: 30000 })));
    await ann.goto(APP + '/next/');
    await region(ann, 'Your game').waitFor({ timeout: 15000 });
    check('a player who left a game is led back to it first', true);
    const live = region(visitor, 'Live now');
    await live.getByRole('link').filter({ hasText: 'Ann' }).first().waitFor({ timeout: 15000 });
    check('a visitor sees the game live, without a refresh', await live.getByRole('link').filter({ hasText: 'Ann' }).filter({ hasText: 'Ben' }).first().isVisible());
    if (SHOTS) await ann.screenshot({ path: `${SHOTS}/com-1366.png` });
    await visitor.context().setOffline(true);
    check('offline, nothing is shown as live', await live.getByText('Live games show when you are connected.').waitFor({ timeout: 10000 }).then(() => true) && await live.getByRole('link').count() === 0);
    await visitor.context().setOffline(false);

    await region(ann, 'Your game').getByRole('link').click();
    await ann.locator('[role=grid]').waitFor({ timeout: 15000 });
    const aWhite = await ann.getByText('Your move').waitFor({ timeout: 5000 }).then(() => true, () => false);
    const [w, b] = aWhite ? [ann, ben] : [ben, ann];
    for (const [p, f, t] of [[w, 'e2', 'e4'], [b, 'e7', 'e5'], [w, 'g1', 'f3'], [b, 'b8', 'c6']]) {
      await p.getByText('Your move').waitFor({ timeout: 15000 });
      await p.locator(`[data-square="${f}"]`).click(); await p.locator(`[data-square="${t}"]`).click();
    }
    await w.getByText('Your move').waitFor({ timeout: 15000 });
    await ben.getByRole('button', { name: 'Resign' }).click();
    await ben.getByRole('button', { name: 'Yes, resign' }).click();
    await Promise.all([ann, ben].map(p => p.getByText(/^Rating \d+/).waitFor({ timeout: 15000 })));
    await ann.waitForTimeout(800);
    await ann.goto(APP + '/next/');
    await region(ann, 'Your games').getByText('Won').waitFor({ timeout: 15000 });
    await region(ann, 'Your standing').getByText('1 won, 0 lost, 0 drawn').waitFor({ timeout: 15000 });
    check('the win shows in the rating, the record and the games', /820/.test(await region(ann, 'Your standing').innerText()));
    check('and the finished game is not offered again', await region(ann, 'Your game').count() === 0);

    for (const [width, height] of [[320, 640], [360, 800], [412, 915], [844, 390], [768, 1024], [1920, 1080]]) {
      await ann.setViewportSize({ width, height });
      await ann.waitForTimeout(150);
      const r = await ann.evaluate(() => ({ wide: document.documentElement.scrollWidth > innerWidth, play: [...document.querySelectorAll('main a')].find(a => a.textContent === 'Play now').getBoundingClientRect().bottom <= innerHeight }));
      check(`${width}x${height}: no sideways scroll, Play now in the first screen`, !r.wide && r.play, JSON.stringify(r));
      if (SHOTS && width === 360) await ann.screenshot({ path: `${SHOTS}/com-360.png` });
    }
    check('no page errors', !errors.length, errors.join(' | '));
  } catch (e) {
    check('finished', false, e.message.split('\n').slice(0, 5).join(' '));
  } finally {
    await browser.close();
    console.log(`${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
