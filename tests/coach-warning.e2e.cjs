// The coach that stops a bot game after a costly move. E2E_APP=http://127.0.0.1:3200 node tests/coach-warning.e2e.cjs
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000', SHOTS = process.env.E2E_SHOTS;
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ` ${extra}`}`); };
// 1 e4 e5 2 Qh5 Nc6: 3 Qxf7+ throws the queen away.
const moves = [['e2', 'e4'], ['e7', 'e5'], ['d1', 'h5'], ['b8', 'c6']].map(([from, to]) => ({ from, to }));
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const open = async (viewport, coach) => {
    const c = await b.newContext({ viewport, bypassCSP: true, reducedMotion: 'reduce' });
    await c.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    await c.addInitScript(([m, coachWarnings]) => {
      if (!localStorage.getItem('chess_settings')) localStorage.setItem('chess_settings', JSON.stringify({ sound: false, coachWarnings }));
      sessionStorage.setItem('cheskys_local_game_v1', JSON.stringify({ v: 1, mode: 'ai', botId: 'bot-pawn', timeControl: { id: 'rapid_10_0', name: '10 min', initialSeconds: 600, incrementSeconds: 0, category: 'rapid' }, playerColor: 'w', moves: m, whiteTime: 600, blackTime: 600, savedAt: Date.now() }));
    }, [moves, coach]);
    const p = await c.newPage(); p.errs = []; p.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) p.errs.push(e.message); });
    await p.goto(APP + '/ai', { waitUntil: 'load' }); await p.getByRole('button', { name: 'Continue' }).click({ timeout: 30000 }); await p.waitForFunction(() => /white/.test(document.querySelector('#square-h5').ariaLabel));
    p.at = s => p.locator(`#square-${s}`).getAttribute('aria-label'); p.tap = async (x, y) => { await p.locator(`#square-${x}`).click(); await p.locator(`#square-${y}`).click(); };
    p.card = p.getByRole('alertdialog'); return p;
  };
  const answered = p => p.waitForFunction(() => /black/.test(document.querySelector('#square-f7').ariaLabel) || /black (?!king)/.test(document.querySelector('#square-f7').ariaLabel), null, { timeout: 20000 }).then(() => true, () => false);
  try {
    await Promise.all([
      (async () => {
        const p = await open({ width: 1366, height: 768 }, true);
        await p.tap('h5', 'f7'); await p.card.waitFor({ timeout: 20000 });
        ok('a costly move stops the game', /Qxf7\+? is a blunder/.test(await p.card.innerText()), await p.card.innerText());
        ok('the bot has not answered', /white/.test(await p.at('f7')));
        ok('a better move is drawn', await p.locator('[data-arrow]').count() === 1);
        ok('the keyboard starts on "Take it back"', await p.evaluate(() => document.activeElement?.textContent) === 'Take it back');
        const clock = () => p.locator('[aria-label*="seconds left"]').first().getAttribute('aria-label'), c1 = await clock(); await p.waitForTimeout(1600);
        ok('the clock rests', await clock() === c1);
        ok('the whole message is on the screen', await p.card.evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
        if (SHOTS) await p.screenshot({ path: `${SHOTS}/coach-desk.png` });
        await p.keyboard.press('Enter');
        await p.waitForFunction(() => /white/.test(document.querySelector('#square-h5').ariaLabel), null, { timeout: 5000 });
        ok('taking it back undoes only that move', /black/.test(await p.at('f7')) && /black/.test(await p.at('c6')) && await p.card.count() === 0);
        await p.tap('f1', 'c4'); await p.waitForTimeout(3500);
        ok('a sound move is let through', await p.card.count() === 0 && /white/.test(await p.at('c4')));
        ok('desktop: no page errors', !p.errs.length, p.errs[0]); await p.context().close();
      })(),
      (async () => {
        const p = await open({ width: 360, height: 800 }, true);
        await p.tap('h5', 'f7'); await p.card.waitFor({ timeout: 25000 });
        ok('phone: message and both buttons are on the screen', await p.card.evaluate(e => [...e.querySelectorAll('button')].every(x => { const r = x.getBoundingClientRect(); return r.height >= 44 && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') === x; })));
        if (SHOTS) await p.screenshot({ path: `${SHOTS}/coach-phone.png` });
        await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(400);
        ok('phone on its side: also', await p.card.evaluate(e => [...e.querySelectorAll('button')].every(x => { const r = x.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') === x; })));
        await p.setViewportSize({ width: 360, height: 800 });
        await p.getByRole('button', { name: 'Play on' }).click();
        ok('"Play on" lets the bot answer', await answered(p), await p.at('f7')); await p.context().close();
      })(),
      (async () => {
        const p = await open({ width: 1366, height: 768 }, false);
        await p.tap('h5', 'f7'); ok('without the coach the bot answers at once', await answered(p) && await p.card.count() === 0);
        await p.getByRole('switch', { name: /Coach Warnings/ }).click();
        ok('the switch is kept', await p.evaluate(() => JSON.parse(localStorage.getItem('chess_settings')).coachWarnings) === true);
        await p.getByRole('button', { name: 'Start a new chess match' }).click();
        ok('it can also be chosen for a new game', await p.getByRole('checkbox', { name: /Coach Warnings/ }).isChecked()); await p.context().close();
      })(),
    ]);
  } catch (e) { ok('finished', false, e.message.split('\n').slice(0, 3).join(' ')); }
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})();
