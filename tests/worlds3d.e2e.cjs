// The arena's worlds inside the app's own 3D board, on /local (two players on one device).
// APP_URL=http://127.0.0.1:3200/local node tests/worlds3d.e2e.cjs
const { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:4173/local', SHOTS = process.env.E2E_SHOTS;
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'PASS: ' : 'FAIL: ') + name + (extra === '' ? '' : '  ' + extra)); };
const outside = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;

async function open(b, { vp = { width: 1366, height: 768 }, touch = false, reduced = true, settings = {} } = {}) {
  const c = await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await c.route(outside, r => r.abort());
  await c.addInitScript(s => { if (!localStorage.getItem('chess_settings')) localStorage.setItem('chess_settings', JSON.stringify(s)); }, { boardView: '3d', sound: false, spatialQuality: 'low', ...settings });
  const p = await c.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/404|Failed to load|firestore|firebase|WebGL|GPU stall|Content Security Policy|ERR_/i.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await p.goto(URL, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__arena?.board.length === 32 && window.__arena.settled, null, { timeout: 60000 });
  await p.locator('[data-world] canvas').scrollIntoViewIfNeeded();
  return { c, p, errs };
}
const has = (p, x) => p.evaluate(v => window.__arena.board.includes(v), x);
const until = (p, x) => p.waitForFunction(v => window.__arena.board.includes(v) && window.__arena.settled, x, { timeout: 15000 }).then(() => true, () => false);
const at = async (p, sq) => { const r = await p.locator('[data-world] canvas').boundingBox(), [x, y] = await p.evaluate(s => window.__arena.point(s), sq); return [r.x + x, r.y + y]; };
const tap = async (p, a, z) => { for (const sq of [a, z]) { const [x, y] = await at(p, sq); await p.mouse.click(x, y); await p.waitForTimeout(120); } };
const drag = async (p, a, z) => { const [x, y] = await at(p, a), [u, v] = await at(p, z); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move((x + u) / 2, (y + v) / 2, { steps: 4 }); await p.mouse.move(u, v, { steps: 4 }); await p.mouse.up(); };
const sq = (p, s) => p.locator(`[data-world] [data-square="${s}"]`);

const parts = {
  async desk(b) {
    const { c, p, errs } = await open(b);
    ok('a player who never chose a room plays in the arena', await p.locator('[data-world=arena]').count() === 1);
    await tap(p, 'e2', 'e4');
    ok('tapping two squares plays the move', await until(p, 'wpe4') && !(await has(p, 'wpe2')));
    await drag(p, 'g8', 'f6');
    ok('dragging plays the move', await until(p, 'bnf6'));
    await drag(p, 'f1', 'f5'); await p.waitForTimeout(300);
    ok('an illegal drag puts the piece back', await has(p, 'wbf1') && !(await has(p, 'wbf5')));
    await tap(p, 'd7', 'd5'); await p.waitForTimeout(300);
    ok('the side that is not to move stays put', await has(p, 'bpd7'));
    await sq(p, 'e2').focus();
    await p.keyboard.press('ArrowDown');
    ok('arrow keys walk over the squares', await p.evaluate(() => document.activeElement?.dataset.square) === 'e1');
    await sq(p, 'd2').focus(); await p.keyboard.press('Enter');
    ok('a picked-up piece names where it can go', /can move here/.test(await sq(p, 'd4').getAttribute('aria-label')));
    await sq(p, 'd4').focus(); await p.keyboard.press('Enter');
    ok('the keyboard plays a move', await until(p, 'wpd4'));
    ok('and keeps its place when the board turns', await p.evaluate(() => document.activeElement?.dataset.square) === 'd4');
    ok('squares say what stands on them', await sq(p, 'e1').getAttribute('aria-label') === 'e1, white king');
    await tap(p, 'f6', 'e4');
    ok('a capture leaves one piece on the square', await until(p, 'bne4') && !(await has(p, 'wpe4')) && await p.evaluate(() => window.__arena.board.length) === 31);
    await p.getByRole('button', { name: 'Take back last move' }).first().click();
    ok('undo brings the taken piece back', await until(p, 'wpe4') && await has(p, 'bnf6'));
    const [ax, ay] = await at(p, 'a4'), [cx, cy] = await at(p, 'c6');
    await p.mouse.move(ax, ay); await p.mouse.down({ button: 'right' }); await p.mouse.move(cx, cy); await p.mouse.up({ button: 'right' });
    ok('no page errors while playing', errs.length === 0, JSON.stringify(errs.slice(0, 2)));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/world-desk.png` });
    await c.close();
  },
  async reach(b) {
    const { c, p } = await open(b);
    const missed = [];
    for (const size of [[1366, 768], [1024, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: size[0], height: size[1] }); await p.waitForTimeout(400);
      for (const s of ['a1', 'd1', 'e1', 'h1', 'a2', 'd2', 'e2', 'h2']) { const [x, y] = await at(p, s); await p.mouse.click(x, y); await p.waitForTimeout(40); if (await sq(p, s).getAttribute('aria-selected') !== 'true') missed.push(`${s} at ${size[0]}`); await p.mouse.click(x, y); }
    }
    ok('a tap on the foot of any piece picks that piece, also behind a tall one', !missed.length, missed.join());
    await c.close();
  },
  async views(b) {
    const { c, p } = await open(b);
    const near = async () => { const [, y1] = await at(p, 'e1'), [, y8] = await at(p, 'e8'); return y1 > y8; };
    ok('white starts at the near side', await near());
    await p.getByRole('button', { name: 'Flip' }).click(); await p.waitForTimeout(500);
    ok('flipping the board brings black near', !(await near()));
    const [x, y] = await at(p, 'e2'); await p.mouse.click(x, y);
    ok('squares under the pointer are right after flipping', await sq(p, 'e2').getAttribute('aria-selected') === 'true');
    const panel = p.getByRole('button', { name: /3D settings/ }); await panel.click();
    await p.getByRole('radio', { name: 'Opponent' }).click(); await p.waitForTimeout(300);
    ok('the opponent view looks from the other seat', await near());
    ok('a world has no day and night switch', await p.getByRole('radio', { name: 'Night' }).count() === 0);
    for (const [name, id] of [['Frost Hall', 'frost'], ['Ember Forge', 'ember'], ['The Salon', 'salon'], ['Circuit', 'circuit']]) {
      await p.getByRole('radio', { name }).click();
      const shown = await p.waitForFunction(v => document.querySelector(`[data-world=${v}] canvas`) && window.__arena.board.length === 32, id, { timeout: 20000 }).then(() => true, () => false);
      ok(`${name}: opens with all pieces`, shown && await p.locator('[data-world] canvas').count() === 1);
    }
    await p.getByRole('radio', { name: 'Made for this room' }).click(); await p.waitForTimeout(600);
    ok('the room\'s own set can be chosen, and is kept', await p.evaluate(() => JSON.parse(localStorage.getItem('chess_settings')).spatialSet) === 'world' && await p.evaluate(() => window.__arena.board.length) === 32);
    await p.getByRole('radio', { name: 'Library' }).click(); await p.waitForFunction(() => window.__spatial?.pieceCount === 32, null, { timeout: 30000 });
    ok('the quiet rooms are still there', await p.locator('[data-world]').count() === 0 && await p.getByRole('radio', { name: 'Night' }).count() === 1);
    await c.close();
  },
  async phone(b) {
    const { c, p, errs } = await open(b, { vp: { width: 360, height: 800 }, touch: true });
    for (const s of ['g1', 'f3']) { const [x, y] = await at(p, s); await p.touchscreen.tap(x, y); await p.waitForTimeout(150); }
    ok('phone: two taps play a move', await until(p, 'wnf3'));
    const cdp = await c.newCDPSession(p), r = await p.locator('[data-world] canvas').boundingBox(), y = r.y + 14, x = r.x + r.width / 2;
    const size = async () => { const [a] = await at(p, 'a4'), [h] = await at(p, 'h4'); return Math.abs(h - a); };
    const before = await size(), top = await p.evaluate(() => scrollY), finger = (d, type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x - d, y, id: 1 }, { x: x + d, y, id: 2 }] });
    await finger(30, 'touchStart'); for (let i = 1; i <= 8; i++) await finger(30 + i * 8, 'touchMove'); await finger(0, 'touchEnd'); await p.waitForTimeout(500);
    ok('phone: pinching brings the board nearer and the page stays', await size() > before + 8 && await p.evaluate(() => scrollY) === top, `${before.toFixed(0)} -> ${(await size()).toFixed(0)}`);
    ok('phone: nothing runs off the side', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1);
    ok('phone: no page errors', errs.length === 0, JSON.stringify(errs.slice(0, 2)));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/world-phone.png` });
    await c.close();
  },
  async motion(b) {
    const { c, p, errs } = await open(b, { reduced: false });
    // Fool's mate with a capture first: the moves, the splinters and the ending all play out and clean up.
    for (const [a, z, want] of [['e2', 'e4', 'wpe4'], ['d7', 'd5', 'bpd5'], ['e4', 'd5', 'wpd5'], ['f7', 'f6', 'bpf6'], ['a2', 'a3', 'wpa3'], ['g7', 'g5', 'bpg5']]) { await tap(p, a, z); if (!await until(p, want)) ok(`${a}${z} was played`, false); }
    ok('a capture with splinters ends clean', await p.evaluate(() => window.__arena.board.length) === 31);
    await tap(p, 'd1', 'h5');
    ok('checkmate is shown and the king is still on the board', await until(p, 'wqh5') && await has(p, 'bke8'));
    ok('no page errors through the ending', errs.length === 0, JSON.stringify(errs.slice(0, 2)));
    await c.close();
  },
  async promotion(b) {
    const { c, p } = await open(b, { reduced: false, settings: { autoQueen: true } });
    for (const [a, z, want] of [['a2', 'a4', 'wpa4'], ['b7', 'b5', 'bpb5'], ['a4', 'b5', 'wpb5'], ['a7', 'a6', 'bpa6'], ['b5', 'a6', 'wpa6'], ['c8', 'b7', 'bbb7'], ['a6', 'b7', 'wpb7'], ['h7', 'h6', 'bph6'], ['b7', 'a8', 'wqa8']]) { await tap(p, a, z); if (!await until(p, want)) ok(`${a}${z} was played`, false); }
    ok('a pawn becomes a queen that can be seen', await has(p, 'wqa8') && await p.evaluate(() => window.__arena.sizeOf('a8')) > 0.8);
    await c.close();
  },
  async loss(b) {
    const { c, p } = await open(b);
    await p.evaluate(() => { const v = document.querySelector('[data-world] canvas'); window.__ext = (v.getContext('webgl2') || v.getContext('webgl')).getExtension('WEBGL_lose_context'); window.__ext.loseContext(); });
    ok('lost graphics are explained', await p.getByText(/interrupted/i).waitFor({ timeout: 5000 }).then(() => true, () => false));
    await p.evaluate(() => window.__ext.restoreContext());
    await p.getByText(/interrupted/i).waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    await p.waitForFunction(() => window.__arena.board.length === 32); await tap(p, 'e2', 'e4');
    ok('the board comes back and play goes on', await until(p, 'wpe4') && await p.getByText(/interrupted/i).count() === 0);
    await c.close();
  },
  async kurdish(b) {
    const { c, p } = await open(b, { settings: { pieceTheme: 'kurdish', boardTheme: 'kurdish', spatialRoom: 'salon' } });
    ok('the Kurdish figures stand in a world too', await p.evaluate(() => window.__arena.made) === 'cast');
    await tap(p, 'e2', 'e4'); ok('and can be played', await until(p, 'wpe4')); await c.close();
  },
};
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const only = process.argv.slice(2);
  for (const [name, run] of Object.entries(parts)) if (!only.length || only.includes(name)) try { await run(b); } catch (e) { ok(`${name} finished`, false, e.message.split('\n')[0]); }
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})();
