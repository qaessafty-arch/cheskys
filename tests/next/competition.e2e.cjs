/*
 * Cheskys 2.0 Competition: four accounts play a whole tournament, then the leaderboard.
 * Needs the server in Postgres mode with the Firebase emulators and the live switches
 * (docs/CHESKYS_2_PROGRESS.md).
 * E2E_APP=http://127.0.0.1:3200 node tests/next/competition.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
const SHOTS = process.env.E2E_SHOTS;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const run = Date.now().toString(36), errors = [], title = `Cup ${run}`;
  const open = async path => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 768 }, bypassCSP: true, reducedMotion: 'reduce' });
    await c.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    const p = await c.newPage();
    p.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) errors.push(e.message); });
    await p.goto(APP + path);
    return p;
  };
  const go = (p, name) => p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click();
  const signIn = async name => {
    const p = await open('/next/identity');
    await p.waitForFunction(() => window.__emulatorGoogleSignIn, null, { timeout: 30000 });
    await p.evaluate(([u, n]) => window.__emulatorGoogleSignIn(u, n, `${u}@example.com`).then(() => 1), [name.toLowerCase() + run, name]);
    await p.getByRole('region', { name: 'Your games' }).waitFor({ timeout: 15000 });
    await go(p, 'Competition');
    p.who = name;
    return p;
  };
  const tap = async (p, a, b) => { await p.locator(`[data-square="${a}"]`).click(); await p.locator(`[data-square="${b}"]`).click(); };
  const state = p => p.getByRole('region', { name: 'Tournament' }).getByRole('status');
  const start = p => p.getByRole('button', { name: /(Start|Go to) your game/ });

  /** Both open their bracket game; White's opponent resigns after two moves each. Returns the winner. */
  const playOut = async (a, b) => {
    await start(a).click();
    await a.waitForURL(/\/next\/match\?/, { timeout: 15000 });
    await b.waitForTimeout(500);
    await start(b).click();
    await b.waitForURL(/\/next\/match\?/, { timeout: 15000 });
    const turn = p => p.getByText('Your move').waitFor({ timeout: 20000 });
    await Promise.race([turn(a), turn(b)]);
    const [w, l] = await a.getByText('Your move').isVisible() ? [a, b] : [b, a];
    for (const [p, f, t] of [[w, 'e2', 'e4'], [l, 'e7', 'e5'], [w, 'g1', 'f3'], [l, 'b8', 'c6']]) { await turn(p); await tap(p, f, t); }
    await turn(w);
    await l.getByRole('button', { name: 'Resign' }).click();
    await l.getByRole('button', { name: 'Yes, resign' }).click();
    await w.getByRole('heading', { name: 'You won' }).waitFor({ timeout: 15000 });
    return w;
  };
  try {
    const [ann, ben, cy, dee] = await Promise.all(['Ann', 'Ben', 'Cy', 'Dee'].map(signIn));
    const all = [ann, ben, cy, dee];
    const visitor = await open('/next/competition');
    await visitor.getByRole('region', { name: 'Leaderboard' }).getByRole('link', { name: 'Sign in' }).waitFor({ timeout: 15000 });
    check('a visitor is asked to sign in and cannot create', await visitor.getByRole('button', { name: 'Create a tournament' }).count() === 0);

    await ann.getByRole('button', { name: 'Create a tournament' }).click();
    await ann.getByRole('textbox', { name: 'Name' }).fill(title);
    await ann.getByRole('combobox', { name: 'Players' }).selectOption('4');
    await ann.getByRole('button', { name: 'Create', exact: true }).click();
    await ann.waitForURL(/competition\?id=/, { timeout: 15000 });
    await ann.getByRole('heading', { name: title }).waitFor({ timeout: 15000 });
    check('created, with its own address, and its maker is in', /1 of 4 joined/.test(await state(ann).innerText()) && await ann.getByText('You are in.').isVisible());
    const url = ann.url();

    await visitor.getByRole('link', { name: new RegExp(title) }).click();
    check('a visitor can look but not join', await visitor.getByRole('heading', { name: title }).isVisible() && await visitor.getByRole('button', { name: 'Join' }).count() === 0);
    for (const p of [ben, cy, dee]) {
      await p.getByRole('link', { name: new RegExp(title) }).click();
      await p.getByRole('button', { name: 'Join' }).click();
      await p.getByRole('button', { name: 'Join' }).waitFor({ state: 'detached', timeout: 15000 });
    }
    await Promise.all(all.map(p => start(p).waitFor({ timeout: 15000 })));
    check('when full it starts, and every player has a game', await ann.getByRole('heading', { name: 'Semi-finals' }).isVisible() && await ann.getByRole('heading', { name: 'Final', exact: true }).isVisible());
    const home = await ann.context().newPage();
    await home.goto(APP + '/next/');
    check('Command leads a player to their tournament game', await home.getByRole('region', { name: 'Your tournament' }).getByRole('link', { name: new RegExp(title) }).waitFor({ timeout: 20000 }).then(() => true));
    await home.close();
    check('a visitor has no game to start', await start(visitor).count() === 0);

    const winners = await Promise.all([playOut(ann, ben), playOut(cy, dee)]);
    await Promise.all(winners.map(p => p.goto(url)));
    await Promise.all(winners.map(p => start(p).waitFor({ timeout: 20000 })));
    check('both winners reach the final', true);
    if (SHOTS) await winners[0].screenshot({ path: `${SHOTS}/cup-1366.png` });
    const champion = await playOut(...winners);
    await champion.goto(url);
    const won = await champion.getByText(`Won by ${champion.who}`).waitFor({ timeout: 20000 }).then(() => true, () => false);
    check('the tournament names its winner', won, await state(champion).innerText());
    for (const [width, height] of [[320, 640], [360, 800], [844, 390], [768, 1024], [1366, 768]]) {
      await champion.setViewportSize({ width, height });
      check(`tournament ${width}x${height}: no sideways scroll`, await champion.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }

    await champion.getByRole('link', { name: 'All competition' }).click();
    const board = champion.getByRole('region', { name: 'Leaderboard' });
    await board.getByRole('row').nth(1).waitFor({ timeout: 15000 });
    const ratings = (await board.locator('tbody td:nth-child(3)').allInnerTexts()).map(Number);
    check('the leaderboard is in rating order and has real numbers', ratings.length > 1 && ratings.every((n, i) => n < 5000 && (!i || n <= ratings[i - 1])), ratings.join());
    const you = board.getByRole('row').filter({ hasText: '(you)' });
    check('it shows this player\'s two wins', await you.count() === 1 && /2, 0, 0/.test(await you.innerText()), await board.innerText());
    if (SHOTS) await champion.screenshot({ path: `${SHOTS}/comp-1366.png` });
    await board.getByRole('button', { name: 'Respect' }).click();
    await board.getByRole('columnheader', { name: 'Respect' }).waitFor({ timeout: 15000 });
    check('it can be ordered by respect', true);
    for (const [width, height] of [[320, 640], [360, 800], [844, 390], [768, 1024], [1920, 1080]]) {
      await champion.setViewportSize({ width, height });
      check(`competition ${width}x${height}: no sideways scroll`, await champion.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (SHOTS && width === 360) await champion.screenshot({ path: `${SHOTS}/comp-360.png`, fullPage: true });
    }
    await champion.goto(`${APP}/next/competition?id=nothing`);
    check('an unknown tournament says so', await champion.getByRole('heading', { name: 'This tournament was not found' }).waitFor({ timeout: 15000 }).then(() => true, () => false));
    check('no page errors', !errors.length, errors.join(' | '));
  } catch (e) {
    check('finished', false, e.message.split('\n').slice(0, 5).join(' '));
  } finally {
    await browser.close();
    console.log(`${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
