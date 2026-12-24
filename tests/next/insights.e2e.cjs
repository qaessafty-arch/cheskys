/*
 * Cheskys 2.0 player data: the rating graph, results, openings, opponents and the engine's accuracy check,
 * from games saved to a real account through the live interface.
 * Needs the same servers as identity.e2e.cjs. E2E_APP=http://127.0.0.1:3200 node tests/next/insights.e2e.cjs
 */
const { chromium } = require('playwright');
const { Chess } = require('chess.js');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
const SHOTS = process.env.E2E_SHOTS;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };
const pgn = moves => { const g = new Chess(); moves.split(' ').forEach(m => g.move(m)); return { pgn: g.pgn(), finalFen: g.fen(), movesCount: g.history().length }; };
const SPANISH = pgn('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O');
const SICILIAN = pgn('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7');
const BLUNDER = pgn('e4 e5 Qh5 Nc6 Qxf7+ Kxf7 Bc4+ d5 Bxd5+ Qxd5 exd5 Nd4');

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const errors = [], uid = `data${Date.now().toString(36)}`;
  try {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
    await c.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    await c.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
    const p = await c.newPage();
    p.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) errors.push(e.message); });
    let auth = '', firebaseUid = '';
    p.on('request', r => { const m = r.url().match(/\/users\/([^/]+)\/game-logs/); if (m) { firebaseUid = decodeURIComponent(m[1]); auth = r.headers().authorization; } });
    await p.goto(APP + '/next/identity');
    await p.waitForFunction(() => window.__emulatorGoogleSignIn, null, { timeout: 30000 });
    await p.evaluate(u => window.__emulatorGoogleSignIn(u, 'Data', `${u}@example.com`).then(() => 1), uid);
    await p.getByText('No finished games yet').waitFor({ timeout: 20000 });
    check('a new account shows no empty graphs', await p.getByRole('heading', { name: 'How you play' }).count() === 0);

    const path = await p.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).find(n => /game-logs/.test(n)));
    const online = [['Ann', 'win', 12, SPANISH, 'w'], ['Ben', 'loss', -9, SICILIAN, 'b'], ['Ann', 'draw', 1, SPANISH, 'b'], ['Ann', 'loss', -11, SICILIAN, 'w'], ['Cara', 'win', 14, SPANISH, 'w'], ['Ben', 'win', 10, SICILIAN, 'w'], ['Ann', 'win', 8, SPANISH, 'b']];
    const logs = [...online.map(([opponentName, result, eloChange, g, playerColor], i) => ({ id: `${uid}-${i}`, date: new Date(Date.UTC(2026, 10, 1 + i * 6)).toISOString(), mode: 'online_match', opponentName, opponentElo: 820, playerColor, result, reason: 'Checkmate', timeControlName: '5 | 3', respectChange: 0, eloChange, ...g })),
      { id: `${uid}-bot`, date: new Date(Date.UTC(2026, 11, 20)).toISOString(), mode: 'ai', opponentName: 'Titan', opponentElo: 2650, playerColor: 'w', result: 'loss', reason: 'Checkmate', timeControlName: 'No clock', respectChange: 0, eloChange: 0, ...BLUNDER }];
    const saved = await p.evaluate(async ([url, authorization, all]) => { const out = []; for (const l of all) out.push((await fetch(url, { method: 'POST', headers: { authorization, 'content-type': 'application/json' }, body: JSON.stringify(l) })).status); return out; }, [path, auth, logs]);
    check('eight games saved to the account', firebaseUid && saved.every(s => s === 201), saved.join());
    await p.reload();
    await p.getByRole('heading', { name: 'How you play' }).waitFor({ timeout: 20000 });
    const region = name => p.getByRole('region', { name, exact: true });
    const text = async name => (await region(name).innerText()).replace(/\s+/g, ' ');
    const chart = region('Rating').getByRole('img');
    check('the graph ends at today\'s rating and starts where the changes say', /from 775 to 800 over 7 rated games, highest 800/.test(await chart.getAttribute('aria-label')), await chart.getAttribute('aria-label'));
    const drawn = await p.evaluate(() => { const s = getComputedStyle(document.querySelector('[role=img] polyline')); return [s.stroke, getComputedStyle(document.querySelector('[role=img] text')).fill, ...[...document.querySelectorAll('[aria-label="Results"] div[title] span')].map(e => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 ? getComputedStyle(e).backgroundColor : 'none'; })]; });
    check('the line and every bar are really drawn', drawn.length === 10 && !drawn.some(x => /^none$|rgba\(0, 0, 0, 0\)|^rgb\(0, 0, 0\)$/.test(x)), drawn.join(' '));
    const box = await chart.boundingBox();
    await p.mouse.move(box.x + 60, box.y + 100);
    await p.mouse.move(box.x + box.width / 2, box.y + 100);
    check('pointing at the graph names the game', /Ann|Ben|Cara/.test(await region('Rating').innerText()) && /\([+-]\d+\)/.test(await region('Rating').innerText()));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/data-chart.png` });
    await region('Rating').getByText('Show as a table').click();
    check('the table has every rated game', await region('Rating').getByRole('row').count() === 8);
    await region('Rating').getByText('Show as a table').click();
    check('results count wins, draws and losses', (await text('Results')).includes('All 4 won, 1 drawn, 3 lost'), await text('Results'));
    check('and each colour', /As White 3 won, 0 drawn, 2 lost As Black 1 won, 1 drawn, 1 lost/.test(await text('Results')), await text('Results'));
    check('openings by points', /Ruy Lopez[^%]*88% 3 won, 1 drawn, 0 lost/.test(await text('Openings')), await text('Openings'));
    check('the record against one person', /Ann 63% 2 won, 1 drawn, 1 lost/.test(await text('Opponents')), await text('Opponents'));
    await p.getByText('Against bots', { exact: true }).click();
    check('bots on their own', (await text('Opponents')).includes('Titan') && !(await text('Opponents')).includes('Ann'));
    await region('Accuracy').getByRole('button', { name: 'Check 1 game' }).click();
    await region('Accuracy').getByText('over 1 checked game').waitFor({ timeout: 60000 });
    const seen = await text('Accuracy');
    check('the engine measures a lost queen as inexact', Number(seen.match(/(\d+)%/)[1]) < 90 && /What costs you games/.test(seen), seen);
    await p.reload(); await region('Accuracy').getByText('over 1 checked game').waitFor({ timeout: 20000 });
    check('the check is remembered', true);
    await region('Accuracy').getByRole('button', { name: 'Check 5 more games' }).click();
    await region('Accuracy').getByRole('button', { name: 'Stop' }).click();
    await region('Accuracy').getByRole('button', { name: /more games/ }).waitFor({ timeout: 20000 });
    check('a stopped check keeps no half game', /over 1 checked game/.test(await text('Accuracy')));
    for (const [width, height] of [[320, 640], [360, 800], [412, 915], [844, 390], [768, 1024], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width, height }); await p.waitForTimeout(150);
      check(`${width}x${height}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (SHOTS && (width === 360 || width === 1366)) await p.screenshot({ path: `${SHOTS}/data-${width}.png`, fullPage: true });
    }
    if (process.env.AXE) { await p.evaluate(require('fs').readFileSync(process.env.AXE, 'utf8')); console.log(await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] }).then(r => JSON.stringify(r.violations.map(v => [v.id, v.nodes.map(n => n.html.slice(0, 160))]))))); }
    check('no page errors', !errors.length, errors.join(' | '));
  } catch (e) { check('finished', false, e.message.split('\n').slice(0, 4).join(' ') + errors.join(' | ')); }
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
