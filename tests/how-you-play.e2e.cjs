// "How you play" on the profile's Statistics tab. E2E_APP=http://127.0.0.1:3200 node tests/how-you-play.e2e.cjs
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000', SHOTS = process.env.E2E_SHOTS;
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ` ${extra}`}`); };
const game = (i, over) => ({ id: `hyp-${i}`, date: new Date(Date.now() - i * 36e5).toISOString(), mode: 'ai', opponentName: 'Pawn Cadet', playerColor: 'w', result: 'win', reason: 'Checkmate', movesCount: 14, timeControlName: '5 min', finalFen: '', respectChange: 0, eloChange: 0, pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4', ...over });
const games = [game(1), game(2, { result: 'loss', opponentName: 'Rook', pgn: '1. e4 e5 2. Qh5 Nc6 3. Qxf7+ Kxf7 4. Bc4+ Ke8 5. Nf3 Nf6 6. d3 d6' , movesCount: 12 }), game(3, { result: 'draw' }), game(4, { movesCount: 4, pgn: '1. e4 e5 2. Nf3 Nc6', opponentName: 'Short' })];
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    const c = await b.newContext({ viewport: { width: 1366, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
    await c.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    await c.addInitScript(([key, g]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(g)); }, ['chesskys_match_history_logs', games]);
    const p = await c.newPage(), errs = []; p.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) errs.push(e.message); });
    const stats = async () => { await p.goto(APP + '/profile', { waitUntil: 'load' }); await p.getByRole('tab', { name: /Statistics/ }).click({ timeout: 30000 }); await p.getByTestId('accuracy').waitFor(); };
    await stats();
    const card = p.getByTestId('accuracy'), section = t => p.locator('section.pf-card').filter({ has: p.getByRole('heading', { name: t, exact: true }) });
    ok('opponents are counted by name', /Pawn Cadet\s*75% of the points/.test(await section('Opponents').innerText()), await section('Opponents').innerText());
    ok('no number before a check', !/%/.test(await card.innerText()));
    ok('short games are left out', await card.getByRole('button', { name: 'Check 3 games' }).count() === 1, await card.innerText());
    await card.getByRole('button', { name: /Check/ }).click();
    ok('progress is said', await card.getByRole('status').waitFor({ timeout: 5000 }).then(() => true, () => false));
    await card.getByText(/over 3 checked games/).waitFor({ timeout: 90000 });
    const n = Number((await card.innerText()).match(/(\d+)%/)[1]);
    ok('accuracy is measured', n > 30 && n < 100, String(n));
    ok('the lost queen is counted', /Hanging piece/.test(await section('What costs you games').innerText()), await section('What costs you games').innerText());
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/stats-desk.png`, fullPage: true });
    await stats(); ok('the result is kept', new RegExp(`${n}%`).test(await card.innerText()) && /Every game long enough is checked/.test(await card.innerText()));
    for (const [w, h] of [[320, 640], [360, 800], [844, 390], [768, 1024]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(200); ok(`nothing runs off the side at ${w}`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); if (SHOTS && w === 360) await p.screenshot({ path: `${SHOTS}/stats-phone.png`, fullPage: true }); }
    ok('no page errors', !errs.length, errs[0]);
  } catch (e) { ok('finished', false, e.message.split('\n').slice(0, 3).join(' ')); }
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})();
