/*
 * Cheskys 2.0 games against a bot: choosing, playing, the coach, take back, hints, resigning, replay, history.
 * E2E_APP=http://127.0.0.1:3200 node tests/next/bot.e2e.cjs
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
    const sq = s => p.locator(`[data-square="${s}"]`);
    const at = async s => (await sq(s).getAttribute('aria-label')) || '';
    const tap = async (a, b) => { await sq(a).click(); await sq(b).click(); };
    const button = name => p.getByRole('button', { name, exact: true });
    const turn = text => p.getByTestId('turn').filter({ hasText: text }).waitFor({ timeout: 30000 });
    const moves = () => p.getByRole('region', { name: 'Moves' }).getByRole('listitem').count();
    /** Opens a game that is already under way, as a refresh would. */
    const open = async g => {
      await p.evaluate(x => localStorage.setItem('cheskys_next_bot_game', JSON.stringify(x)), { id: `bot-test-${Math.random()}`, bot: 'bot-pawn', side: 'w', coach: false, help: 0, uci: [], ...g });
      await p.goto(APP + '/next/bot'); await sq('e2').waitFor({ timeout: 30000 });
    };

    await p.goto(APP + '/next/bot');
    await p.getByRole('heading', { name: 'No bot game is open' }).waitFor({ timeout: 30000 });
    await p.getByRole('link', { name: 'Go to Play' }).click();
    const bots = p.getByRole('region', { name: 'Play a bot' });
    await bots.waitFor({ timeout: 30000 });
    check('eleven bots to choose from', await bots.getByRole('group', { name: 'Opponent' }).getByRole('radio').count() === 11);
    await bots.getByText('Cadet', { exact: true }).first().click();
    await bots.getByText('White', { exact: true }).click();
    if (SHOTS) await bots.screenshot({ path: `${SHOTS}/bot-choose.png` });
    await button('Play Cadet').click();
    await turn('Your move');
    check('the bot says hello', /first big game/.test(await p.getByRole('region', { name: 'Game' }).innerText()));
    await tap('e2', 'e4');
    await p.waitForFunction(() => document.querySelectorAll('[aria-label="Move list"] li').length === 2, null, { timeout: 30000 });
    check('the bot answers', /white pawn/.test(await at('e4')) && await moves() === 2);
    await p.reload(); await sq('e4').waitFor({ timeout: 30000 });
    check('a refresh keeps the game', /white pawn/.test(await at('e4')) && await moves() === 2);
    await button('Hint').click();
    const hint = p.getByRole('status').filter({ hasText: /move|piece|pawn|knight|bishop|rook|queen|king|check|capture|centre|center/i }).last();
    await button('Tell me more').waitFor({ timeout: 15000 });
    const first = await hint.innerText();
    await button('Tell me more').click();
    await p.waitForFunction(t => ![...document.querySelectorAll('[role=status]')].some(e => e.textContent === t), first, { timeout: 15000 });
    check('a hint says more each time', true);
    await button('Take back').click();
    await turn('Your move');
    check('take back returns to my move', /empty/.test(await at('e4')) && await moves() === 0);

    // 1 e4 e5 2 Qh5 Nc6 3 Qxf7+? throws the queen away.
    await open({ coach: true, uci: ['e2e4', 'e7e5', 'd1h5', 'b8c6'] });
    await turn('Your move');
    await tap('h5', 'f7');
    const coach = p.getByRole('alertdialog', { name: 'The coach' });
    await coach.waitFor({ timeout: 30000 });
    check('the coach stops a lost queen', /Qxf7\+/.test(await coach.innerText()) && /better move/.test(await coach.innerText()), await coach.innerText());
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/bot-coach.png` });
    await coach.getByRole('button', { name: 'Take it back' }).click();
    await turn('Your move');
    check('taken back, the queen is safe', /white queen/.test(await at('h5')) && /black pawn/.test(await at('f7')));
    await tap('h5', 'f7'); await coach.waitFor({ timeout: 30000 });
    await coach.getByRole('button', { name: 'Play on' }).click();
    await p.waitForFunction(() => document.querySelectorAll('[aria-label="Move list"] li').length === 6, null, { timeout: 30000 });
    check('playing on lets the bot answer', true);
    await button('Resign').click();
    await p.getByRole('button', { name: 'Yes, resign' }).click();
    await p.getByRole('heading', { name: 'You lost' }).waitFor();
    check('resigning ends the game', /You resigned/.test(await p.getByRole('region', { name: 'Result' }).innerText()));

    // Scholar's mate, one move away.
    await open({ uci: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6'] });
    await turn('Your move');
    await tap('h5', 'f7');
    await p.getByRole('heading', { name: 'You won' }).waitFor({ timeout: 15000 });
    const replay = p.getByRole('group', { name: 'Replay' });
    await replay.getByRole('button', { name: 'First position' }).click();
    check('the replay starts from the first position', /white queen/.test(await at('d1')) && /white pawn/.test(await at('e2')));
    await replay.getByRole('button', { name: 'Play the game back' }).click();
    await p.waitForFunction(() => document.querySelector('[data-square="h5"]').getAttribute('aria-label').includes('queen'), null, { timeout: 10000 });
    check('it plays the moves back by itself', true);
    await replay.getByRole('button', { name: 'Pause' }).click();
    await replay.getByRole('button', { name: 'Last position' }).click();
    check('and returns to the mate', /white queen/.test(await at('f7')));
    const log = await p.evaluate(() => { const all = Object.values(localStorage).flatMap(v => { try { const x = JSON.parse(v); return Array.isArray(x) ? x : []; } catch { return []; } }); return all.filter(l => l && l.mode === 'ai'); });
    check('both finished games are in the history, once each', log.length === 2 && log[0].result === 'win' && log[0].opponentName === 'Cadet' && log[0].eloChange === 0, JSON.stringify(log.map(l => [l.id, l.result])));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/bot-over.png` });
    await p.reload(); await p.getByRole('heading', { name: 'You won' }).waitFor({ timeout: 30000 });
    check('a refresh does not save it again', await p.evaluate(n => Object.values(localStorage).flatMap(v => { try { const x = JSON.parse(v); return Array.isArray(x) ? x : []; } catch { return []; } }).filter(l => l && l.mode === 'ai').length === n, 2));
    await p.getByRole('link', { name: 'Analyse this game' }).click();
    await p.getByRole('region', { name: 'Engine' }).waitFor({ timeout: 30000 });
    check('the game opens in Analysis, ready to step through', await moves() === 7 && /white pawn/.test(await at('e2')));

    await open({ side: 'b' });
    await p.waitForFunction(() => document.querySelectorAll('[aria-label="Move list"] li').length === 1, null, { timeout: 30000 });
    check('as Black, the bot opens', await p.locator('[data-square]').first().getAttribute('data-square') === 'h1');

    for (const [w, h] of [[320, 640], [360, 800], [412, 915], [844, 390], [768, 1024], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      for (const page of ['bot', 'play']) {
        await p.goto(`${APP}/next/${page}`); await p.locator(page === 'bot' ? '[data-square="e2"]' : '#bots').waitFor({ timeout: 30000 });
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        const small = await p.locator('main button:visible, main a:visible').evaluateAll(els => els.filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 && !e.dataset.square; }).map(e => e.textContent));
        check(`${page} fits ${w}x${h}`, wide <= 0 && !small.length, `${wide} ${small}`);
        if (SHOTS) await p.screenshot({ path: `${SHOTS}/bot-${page}-${w}.png`, fullPage: page === 'play' });
      }
    }
    check('no page errors', !errors.length, errors.join(' | '));
  } catch (e) { check('the run finished', false, e.message + ' ' + errors.join(' | ')); }
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
