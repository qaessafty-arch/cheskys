// Planning the next move, arrows and the keyboard on the app's board, in 2D and in 3D, against a bot and online.
// Needs a running app; the online part needs the Firebase emulators.
// E2E_APP=http://127.0.0.1:3200 node tests/planned-moves.e2e.cjs [bot2d] [bot3d] [keys] [online]
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000', SHOTS = process.env.E2E_SHOTS;
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ` ${extra}`}`); };
const saved = moves => ({ v: 1, mode: 'ai', botId: 'bot-titan', timeControl: { id: 'rapid_10_0', name: '10 min', initialSeconds: 600, incrementSeconds: 0, category: 'rapid' }, playerColor: 'w', moves, whiteTime: 600, blackTime: 600, savedAt: Date.now() });

async function open(b, path, { settings = {}, game, reduced = true } = {}) {
  const c = await b.newContext({ viewport: { width: 1366, height: 768 }, bypassCSP: true, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await c.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
  await c.addInitScript(([s, g]) => {
    localStorage.setItem('chess_settings', JSON.stringify({ sound: false, spatialQuality: 'low', ...s })); sessionStorage.setItem('chess_username_later', '1');
    if (g) sessionStorage.setItem('cheskys_local_game_v1', JSON.stringify(g));
  }, [settings, game]);
  const p = await c.newPage(); p.errs = []; p.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) p.errs.push(e.message); });
  await p.goto(APP + path, { waitUntil: 'load' });
  return p;
}
const cell = (p, s) => p.locator(`[role=gridcell][aria-label^="${s}"]`).first();
const label = (p, s) => cell(p, s).getAttribute('aria-label');
const has = (p, s, re, ms = 20000) => p.waitForFunction(([x, r]) => new RegExp(r, 'i').test(document.querySelector(`[role=gridcell][aria-label^="${x}"]`)?.getAttribute('aria-label') || ''), [s, re], { timeout: ms }).then(() => true, () => false);
const tap = async (p, a, z) => { await cell(p, a).click(); await cell(p, z).click(); };

const parts = {
  async bot2d(b) {
    const p = await open(b, '/ai', { game: saved([]) });
    await cell(p, 'e2').waitFor({ timeout: 30000 }); await p.waitForTimeout(600);
    await tap(p, 'e2', 'e4'); await tap(p, 'g1', 'f3');
    ok('2D: a move can be planned while the bot thinks', /planned/.test(await label(p, 'g1')) && /planned/.test(await label(p, 'f3')), await label(p, 'g1'));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/planned-2d.png` });
    ok('2D: it is played as soon as the bot has moved', await has(p, 'f3', 'white (n|knight)'), await label(p, 'f3'));
    await tap(p, 'd2', 'd4'); await cell(p, 'h5').click();
    ok('2D: one tap takes the plan back', !/planned/.test(await label(p, 'd4')));
    await p.waitForTimeout(4000);
    ok('2D: and it is not played', !/white/i.test(await label(p, 'd4')), await label(p, 'd4'));
    ok('2D: no page errors', !p.errs.length, p.errs[0]);
    await p.context().close();
    const q = await open(b, '/ai', { game: saved([]), settings: { premoveEnabled: false } });
    await cell(q, 'e2').waitFor({ timeout: 30000 }); await q.waitForTimeout(600);
    await tap(q, 'e2', 'e4'); await tap(q, 'g1', 'f3');
    ok('2D: nothing is planned when premove is off', !/planned/.test(await label(q, 'f3'))); await q.context().close();
  },
  async bot3d(b) {
    const p = await open(b, '/ai', { game: saved([]), settings: { boardView: '3d' } });
    await p.waitForFunction(() => window.__arena?.board.length === 32 && window.__arena.settled, null, { timeout: 60000 });
    // Straight to the squares: drawing without a graphics card is slower than the bot.
    const tap3 = async (a, z) => { for (const s of [a, z]) await p.evaluate(v => document.querySelector(`[data-world] [data-square="${v}"]`).click(), s); };
    // The plan may be played before the test can look, so the page notes it.
    await p.evaluate(() => { window.__plans = new Set(); new MutationObserver(l => l.forEach(m => /planned/.test(m.target.ariaLabel) && window.__plans.add(m.target.dataset.square))).observe(document.querySelector('[data-world] [role=grid]'), { subtree: true, attributes: true, attributeFilter: ['aria-label'] }); });
    await tap3('e2', 'e4'); await p.waitForFunction(() => /white/.test(document.querySelector('[data-square=e4]').ariaLabel)); await tap3('g1', 'f3');
    ok('3D: it is played as soon as the bot has moved', await has(p, 'f3', 'white knight', 40000), await label(p, 'f3'));
    ok('3D: until then both squares say it is planned', await p.evaluate(() => window.__plans.has('g1') && window.__plans.has('f3')));
    ok('3D: no page errors', !p.errs.length, p.errs[0]); await p.context().close();
  },
  async keys(b) {
    const p = await open(b, '/local');
    await cell(p, 'e2').waitFor({ timeout: 30000 }); await p.waitForTimeout(600);
    ok('one square is in the tab order', await p.locator('[role=gridcell][tabindex="0"]').count() === 1);
    await p.locator('[role=gridcell][tabindex="0"]').focus();
    const here = () => p.evaluate(() => document.activeElement?.id);
    await p.keyboard.press('ArrowLeft'); ok('arrow keys walk over the 2D board', await here() === 'square-d2', await here());
    await p.keyboard.press('Enter'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter');
    ok('Enter picks up and puts down', await has(p, 'd4', 'white', 4000), await label(p, 'd4'));
    ok('the focused square is outlined', await p.evaluate(() => /inset/.test(getComputedStyle(document.activeElement, '::after').boxShadow)));
    ok('the keyboard keeps its place when the board turns', await here() === 'square-d4', await here());
    const mid = async s => { const r = await cell(p, s).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    const arrow = async (a, z) => { await p.mouse.move(...await mid(a)); await p.mouse.down({ button: 'right' }); await p.mouse.move(...await mid(z), { steps: 3 }); await p.mouse.up({ button: 'right' }); };
    await arrow('g8', 'f6'); ok('the right button draws an arrow', await p.locator('[data-arrow=g8f6]').count() === 1);
    await arrow('g8', 'f6'); ok('drawing it again takes it away', await p.locator('[data-arrow]').count() === 0);
    await p.getByRole('button', { name: /hint/i }).first().click();
    ok('a hint is shown as an arrow', await p.locator('[data-arrow]').waitFor({ timeout: 15000 }).then(() => true, () => false));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/hint-2d.png` });
    await tap(p, 'd7', 'd5'); await has(p, 'd5', 'black', 4000);
    ok('a move clears the arrows', await p.locator('[data-arrow]').count() === 0);
    ok('no page errors', !p.errs.length, p.errs[0]); await p.context().close();
    const q = await open(b, '/analysis'); await cell(q, 'e2').waitFor({ timeout: 30000 });
    ok('analysis draws the engine\'s best move', await q.locator('[data-arrow]').waitFor({ timeout: 20000 }).then(() => true, () => false)); await q.context().close();
  },
  async online(b) {
    const run = Date.now().toString(36);
    const [ann, ben] = await Promise.all(['Ann', 'Ben'].map(async n => {
      const p = await open(b, '/', { settings: n === 'Ben' ? {} : {} }); await p.waitForFunction(() => window.__emulatorGoogleSignIn);
      await p.evaluate(([u, x]) => window.__emulatorGoogleSignIn(u, x, `${u}@example.com`).then(() => 1), ['pm' + n + run, n]); await p.waitForTimeout(2000); return p;
    }));
    for (const p of [ann, ben]) { await p.goto(APP + '/play'); await p.getByRole('button', { name: /find match/i }).first().click(); }
    for (const p of [ann, ben]) { await p.waitForURL(/\/match/, { timeout: 30000, waitUntil: 'commit' }); await cell(p, 'a1').waitFor({ timeout: 20000 }); }
    await ann.waitForTimeout(1500);
    const bottom = p => p.evaluate(() => document.querySelector('[role=grid][aria-label="Chess board"] [role=gridcell]').getAttribute('aria-label').startsWith('a8'));
    const [w, k] = await bottom(ann) ? [ann, ben] : [ben, ann];
    await tap(k, 'e7', 'e5');
    ok('online: Black can plan during White\'s turn', /planned/.test(await label(k, 'e5')), await label(k, 'e5'));
    ok('online: White does not see the plan', !/planned|black/i.test(await label(w, 'e5')), await label(w, 'e5'));
    await tap(w, 'e2', 'e4');
    ok('online: the plan is played on both boards', (await Promise.all([w, k].map(p => has(p, 'e5', 'black')))).every(Boolean), await label(w, 'e5'));
    await tap(w, 'd1', 'h5'); await tap(w, 'h5', 'e5'); await has(k, 'h5', 'white'); await tap(k, 'd8', 'f6');
    ok('online: planning never loses a turn', (await Promise.all([w, k].map(p => has(p, 'f6', 'black')))).every(Boolean), await label(k, 'f6'));
    ok('online: White\'s planned capture is played', await has(k, 'e5', 'white'), await label(k, 'e5'));
    ok('online: no page errors', !ann.errs.length && !ben.errs.length, ann.errs[0] || ben.errs[0]);
    await ann.context().close(); await ben.context().close();
  },
};
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const only = process.argv.slice(2);
  for (const [name, run] of Object.entries(parts)) if (!only.length || only.includes(name)) try { await run(b); } catch (e) { ok(`${name} finished`, false, e.message.split('\n').slice(0, 3).join(' ')); }
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})();
