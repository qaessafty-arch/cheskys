/*
 * Cheskys 2.0 Identity: a rated game that ends by resignation reaches BOTH players' records and
 * histories, once, in 2.0 and in the current app.
 * Needs the server in Postgres mode with the Firebase emulators and the live switches (docs/CHESKYS_2_PROGRESS.md).
 * E2E_APP=http://127.0.0.1:3200 node tests/next/identity.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const run = Date.now().toString(36), errors = [];
  const signIn = async name => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 768 }, bypassCSP: true, reducedMotion: 'reduce' });
    await c.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    await c.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
    const p = await c.newPage();
    p.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) errors.push(`${name}: ${e.message}`); });
    await p.goto(APP + '/next/identity');
    await p.waitForFunction(() => window.__emulatorGoogleSignIn, null, { timeout: 30000 });
    await p.evaluate(([u, n]) => window.__emulatorGoogleSignIn(u, n, `${u}@example.com`).then(() => 1), [name.toLowerCase() + run, name]);
    await p.getByRole('heading', { name }).waitFor({ timeout: 15000 });
    return p;
  };
  const tap = async (p, a, b) => { await p.locator(`[data-square="${a}"]`).click(); await p.locator(`[data-square="${b}"]`).click(); };
  const mine = p => p.getByText('Your move').waitFor({ timeout: 15000 });
  const games = p => p.getByRole('region', { name: 'Your games' });

  /** A game of two moves each that `loser` resigns. */
  const play = async (a, b, base) => {
    for (const p of [a, b]) {
      if (base) { await p.goto(APP + '/next/play'); }
      await p.getByRole('button', { name: 'All times' }).click();
      await p.getByRole('button', { name: '45 + 15' }).click();
      await p.getByRole('button', { name: /^Find a match/ }).click();
    }
    await Promise.all([a, b].map(p => p.waitForURL(/\/next\/match\?/, { timeout: 30000 })));
    await Promise.race([mine(a), mine(b)]);
    const aWhite = await a.getByText('Your move').isVisible();
    const [w, l] = aWhite ? [a, b] : [b, a];
    for (const [p, f, t] of [[w, 'e2', 'e4'], [l, 'e7', 'e5'], [w, 'g1', 'f3'], [l, 'b8', 'c6']]) { await mine(p); await tap(p, f, t); }
    await mine(w);
    return [w, l];
  };
  try {
    const [ann, ben] = await Promise.all([signIn('Ann'), signIn('Ben')]);
    await games(ann).getByText('No finished games yet').waitFor({ timeout: 15000 });
    check('a new account shows no games and no win rate', await ann.getByText('No games yet', { exact: true }).isVisible());
    const [winner, loser] = await play(ann, ben, true);
    await loser.getByRole('button', { name: 'Resign' }).click();
    await loser.getByRole('button', { name: 'Yes, resign' }).click();
    await Promise.all([winner, loser].map(p => p.getByText(/^Rating \d+/).waitFor({ timeout: 15000 })));
    check('the finished game offers Analysis', await loser.getByRole('link', { name: 'Analyse this game' }).isVisible());
    for (const [p, word, sign, record] of [[winner, 'Won', '+', '1, 0, 0'], [loser, 'Lost', '-', '0, 1, 0']]) {
      await p.waitForTimeout(800);
      await p.goto(APP + '/next/identity');
      const row = games(p).getByRole('listitem');
      await row.first().waitFor({ timeout: 15000 });
      const text = (await row.first().innerText()).replace(/\s+/g, ' ');
      check(`${word}: one game in the history, with its rating change`, await row.count() === 1 && text.startsWith(word) && text.includes(sign) && /Online, 45 \| 15|Online, 45/.test(text), text);
      check(`${word}: the record counts it`, (await p.getByText('Won, lost, drawn').locator('..').innerText()).includes(record), await p.locator('dl').innerText());
      await p.reload();
      await row.first().waitFor({ timeout: 15000 });
      check(`${word}: still once after a reload`, await row.count() === 1);
    }
    if (process.env.E2E_SHOTS) await winner.screenshot({ path: `${process.env.E2E_SHOTS}/identity-1366.png` });
    for (const [width, height] of [[320, 640], [360, 800], [412, 915], [844, 390], [768, 1024], [1366, 768], [1920, 1080]]) {
      await winner.setViewportSize({ width, height });
      check(`${width}x${height}: no sideways scroll`, await winner.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (width === 360 && process.env.E2E_SHOTS) await winner.screenshot({ path: `${process.env.E2E_SHOTS}/identity-360.png` });
    }

    await games(winner).getByRole('link', { name: /^Analyse the game with/ }).click();
    await winner.locator('[data-square="f3"]').waitFor({ timeout: 15000 });
    await winner.getByRole('button', { name: 'End' }).click();
    check('a game in the history opens in Analysis', /white knight/.test(await winner.locator('[data-square="f3"]').getAttribute('aria-label')) && /black knight/.test(await winner.locator('[data-square="c6"]').getAttribute('aria-label')));

    // The current app, the same game: both players' histories get it there too.
    const old = await Promise.all([signIn('Cara'), signIn('Dan')]);
    const [w2, l2] = await play(old[0], old[1], true);
    const match = new URL(w2.url()).searchParams.get('id');
    await Promise.all([w2, l2].map(p => p.goto(`${APP}/match?id=${match}`)));
    await l2.getByRole('button', { name: /resign/i }).first().click({ timeout: 20000 });
    await l2.getByRole('button', { name: /resign/i }).last().click();
    await w2.waitForTimeout(4000);
    for (const [p, word] of [[w2, 'Won'], [l2, 'Lost']]) {
      await p.goto(APP + '/next/identity');
      const row = games(p).getByRole('listitem');
      await row.first().waitFor({ timeout: 15000 }).catch(() => {});
      check(`current app, ${word}: the game is in the history once`, await row.count() === 1 && (await row.first().innerText()).startsWith(word), await games(p).innerText());
    }
    check('no page errors', !errors.length, errors.join(' | '));
  } catch (e) {
    check('finished', false, e.message.split('\n').slice(0, 4).join(' '));
  } finally {
    await browser.close();
    console.log(`${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
