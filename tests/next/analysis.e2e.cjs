/*
 * Cheskys 2.0 Analysis: free moves for both sides, the engine, game review, opening and sharing games.
 * E2E_APP=http://127.0.0.1:3200 node tests/next/analysis.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
const SHOTS = process.env.E2E_SHOTS;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const errors = [];
  try {
    const c = await browser.newContext({ viewport: { width: 1366, height: 768 }, bypassCSP: true, reducedMotion: 'reduce' });
    await c.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    const p = await c.newPage();
    p.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) errors.push(e.message); });
    // Loaded from another page, so the page is also fetched on demand.
    await p.goto(APP + '/next/play');
    await p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Analysis' }).click();
    const sq = s => p.locator(`[data-square="${s}"]`);
    const at = async s => (await sq(s).getAttribute('aria-label')) || '';
    const tap = async (a, b) => { await sq(a).click(); await sq(b).click(); };
    const engine = p.getByRole('region', { name: 'Engine' });
    const button = name => p.getByRole('button', { name, exact: true });
    await sq('e2').waitFor({ timeout: 30000 });
    await tap('e2', 'e4');
    await tap('e7', 'e5');
    check('both sides move from one board', /white pawn/.test(await at('e4')) && /black pawn/.test(await at('e5')));
    await engine.getByText('Best:').waitFor({ timeout: 15000 });
    check('the engine gives a score and a best line', /[+-]?\d\.\d/.test(await engine.innerText()) && /King's Pawn/.test(await engine.innerText()), await engine.innerText());
    await button('Back').click();
    check('Back takes the last move off the board', /empty/.test(await at('e5')));
    await button('Forward').click();
    await tap('g1', 'f3');
    await p.reload();
    await sq('f3').waitFor({ timeout: 30000 });
    check('a refresh keeps the game', /white knight/.test(await at('f3')) && await p.getByRole('region', { name: 'Moves' }).getByRole('listitem').count() === 3);
    await button('Turn the board').click();
    check('the board turns and the address says so', /side=b/.test(p.url()));
    await button('Clear').click();
    check('Clear starts again', /white pawn/.test(await at('e2')) && !/moves=/.test(p.url()));
    await button('Turn the board').click();

    const box = p.getByRole('textbox', { name: /Paste a game/ });
    await box.fill('not chess');
    await button('Open').click();
    check('other text is refused in words', await p.getByText('This is not a game or a position').isVisible() && await box.inputValue() === 'not chess');
    await box.fill('8/P6k/8/8/8/8/7K/8 w - - 0 1');
    await button('Open').click();
    await tap('a7', 'a8');
    await p.getByRole('dialog', { name: 'Promote the pawn to' }).getByRole('button', { name: 'queen' }).click();
    check('a position opens and a pawn promotes', /white queen/.test(await at('a8')));

    // 3...Nf6?? lets White mate at once.
    await box.fill('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
    await button('Open').click();
    check('a pasted game opens at its first position', /white pawn/.test(await at('e2')));
    await button('End').click();
    check('the end is named', await engine.getByText('Checkmate. White won.').isVisible());
    await button('Turn the board').click();
    const review = p.getByRole('region', { name: 'Review' });
    await review.getByRole('button', { name: 'Review' }).click();
    await review.getByText('Blunder').first().waitFor({ timeout: 30000 });
    check('the review finds the losing move', /3\.\.\. Nf6 Blunder/.test(await review.innerText()), await review.innerText());
    await review.getByRole('listitem').filter({ hasText: 'Nf6' }).getByRole('button', { name: 'Show the position' }).click();
    check('and shows the position before it', /empty/.test(await at('f6')) && /black knight/.test(await at('g8')));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/ana-1366.png` });
    for (const [width, height] of [[320, 640], [360, 800], [412, 915], [844, 390], [768, 1024], [1920, 1080]]) {
      await p.setViewportSize({ width, height });
      const r = await p.evaluate(() => { const b = document.querySelector('[role=grid]').getBoundingClientRect(); return { wide: document.documentElement.scrollWidth > innerWidth, w: b.width, h: b.height, b: b.bottom }; });
      check(`${width}x${height}: whole square board, no sideways scroll`, !r.wide && Math.abs(r.w - r.h) < 2 && r.b <= height, JSON.stringify(r));
      if (SHOTS && (width === 360 || width === 844)) await p.screenshot({ path: `${SHOTS}/ana-${width}.png` });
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
