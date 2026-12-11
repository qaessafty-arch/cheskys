// Browser checks for the 3D board. Needs the app on http://localhost:4173 (npm run build && npx vite preview --port 4173).
// Run: node tests/spatial.e2e.cjs
const { chromium } = require('playwright');
// The board screen: since Home became the entry point, / no longer shows a board.
const URL = process.env.APP_URL || 'http://localhost:4173/local';
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//; // never the live project

const CANVAS = '[aria-describedby="spatial-keys"] canvas';
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'PASS: ' : 'FAIL: ') + name + (extra ? '  ' + extra : '')); };
const dist = (a, t) => Math.hypot(a[0] - t[0], a[1] - t[1], a[2] - t[2]);

async function open(b, { vp, touch = false, settings = {}, reduced = false } = {}) {
  const ctx = await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, reducedMotion: reduced ? 'reduce' : 'no-preference' }); await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(s => localStorage.setItem('chess_settings', JSON.stringify({ boardView: '3d', spatialRoom: 'library', spatialLight: 'night', sound: false, ...s })), settings);
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/404|Failed to load resource|firestore|firebase|WebGL|GPU stall/i.test(m.text())) errs.push(m.text()); });
  await p.goto(URL, { waitUntil: 'load' });
  await p.waitForSelector(CANVAS, { timeout: 30000 });
  await p.waitForTimeout(2500);
  return { ctx, p, errs };
}
// dz aims at a point inside the square; empty destination squares are aimed at their far side, the part a pawn in front does not hide
const at = (p, sq, h, dz = 0) => p.evaluate(([s, h, dz]) => window.__spatial.project(s, h, dz), [sq, h, dz]);
const has = (p, sq) => p.evaluate(s => window.__spatial.squares.includes(s), sq);
const moveClick = async (p, a, b) => { const A = await at(p, a, 0.3), B = await at(p, b, 0, -0.38); await p.mouse.click(A.x, A.y); await p.waitForTimeout(250); await p.mouse.click(B.x, B.y); };
const moveDrag = async (p, a, b) => { const A = await at(p, a, 0.3), B = await at(p, b, 0, -0.38); await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move((A.x + B.x) / 2, (A.y + B.y) / 2, { steps: 6 }); await p.mouse.move(B.x, B.y, { steps: 6 }); await p.mouse.up(); };
const hasMove = (p, san) => p.locator(`text=/^${san}$/`).count().then(n => n > 0);

(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

  for (const [vn, vp, touch] of [['desk', { width: 1440, height: 900 }, false], ['phone', { width: 390, height: 844 }, true]]) {
    // --- legal move by tap (touch on the phone), and by drag on desktop
    let { ctx, p, errs } = await open(b, { vp, touch });
    ok(`${vn}: 3D board renders all 32 pieces`, await p.evaluate(() => window.__spatial.pieceCount) === 32);
    if (touch) { const A = await at(p, 'g1', 0.3), B = await at(p, 'f3', 0, -0.38); await p.touchscreen.tap(A.x, A.y); await p.waitForTimeout(300); await p.touchscreen.tap(B.x, B.y); }
    else await moveDrag(p, 'g1', 'f3');
    await p.waitForTimeout(1500);
    ok(`${vn}: a legal move by ${touch ? 'touch tap' : 'drag-and-drop'} is played (knight on f3, g1 empty)`, await has(p, 'f3') && !(await has(p, 'g1')));
    ok(`${vn}: no console errors during play`, errs.length === 0, JSON.stringify(errs.slice(0, 2)));
    await ctx.close();

    // --- illegal moves are rejected (tap and drag), nothing moves
    ({ ctx, p } = await open(b, { vp, touch }));
    await moveClick(p, 'g1', 'g3'); await p.waitForTimeout(800);
    ok(`${vn}: an illegal tap move (g1 to g3) is rejected (knight still on g1)`, !(await has(p, 'g3')) && await has(p, 'g1'));
    if (!touch) { await moveDrag(p, 'g1', 'e5'); await p.waitForTimeout(900); ok(`${vn}: an illegal drag (g1 to e5) is rejected and the piece returns`, !(await has(p, 'e5')) && await has(p, 'g1') && await p.evaluate(() => window.__spatial.pieceCount) === 32 && await p.evaluate(() => window.__spatial.animating) === 0); }
    await moveClick(p, 'g8', 'f6'); await p.waitForTimeout(500);
    ok(`${vn}: the opponent's pieces cannot be moved`, await has(p, 'g8') && !(await has(p, 'f6')));
    await ctx.close();

    // --- camera: views stay in limits, reset returns, zoom clamps
    ({ ctx, p } = await open(b, { vp, touch }));
    const home = await p.evaluate(() => window.__spatial.camera);
    const tgt = await p.evaluate(() => window.__spatial.target);
    await p.locator('[aria-describedby="spatial-keys"]').focus();
    let allOk = true;
    for (const k of ['2', '3', '4', '5']) {
      await p.keyboard.press(k); await p.waitForTimeout(900);
      const c = await p.evaluate(() => window.__spatial.camera), t = await p.evaluate(() => window.__spatial.target);
      const d = dist(c, t), polar = Math.acos((c[1] - t[1]) / d);
      if (!(d >= 9.9 && d <= 21.1 && polar >= 0.24 && polar <= 1.26 && c[1] > 0.5)) allOk = false;
    }
    ok(`${vn}: every preset view keeps the camera outside the board and within the distance limits`, allOk);
    await p.getByRole('button', { name: 'Reset view' }).click(); await p.waitForTimeout(1000);
    ok(`${vn}: Reset view returns to the original composition`, dist(await p.evaluate(() => window.__spatial.camera), home) < 0.05);
    const cv = await p.locator(CANVAS).boundingBox();
    await p.mouse.move(cv.x + cv.width / 2, cv.y + 30);
    for (let i = 0; i < 30; i++) await p.mouse.wheel(0, -500);
    await p.waitForTimeout(600);
    let c = await p.evaluate(() => window.__spatial.camera), t2 = await p.evaluate(() => window.__spatial.target);
    ok(`${vn}: zooming in stops at the minimum distance`, dist(c, t2) >= 9.9, `(${dist(c, t2).toFixed(2)})`);
    for (let i = 0; i < 60; i++) await p.mouse.wheel(0, 500);
    await p.waitForTimeout(600);
    c = await p.evaluate(() => window.__spatial.camera);
    ok(`${vn}: zooming out stops at the maximum distance`, dist(c, t2) <= 21.1, `(${dist(c, t2).toFixed(2)})`);
    if (!touch) {
      await p.getByRole('button', { name: 'Reset view' }).click(); await p.waitForTimeout(900);
      const before = await p.evaluate(() => window.__spatial.camera);
      await p.mouse.move(cv.x + cv.width * 0.5, cv.y + 40); await p.mouse.down(); await p.mouse.move(cv.x + cv.width * 0.5 + 120, cv.y + 40, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(400);
      ok('desk: dragging empty space orbits the camera', dist(await p.evaluate(() => window.__spatial.camera), before) > 0.5);
    } else {
      // two-finger pinch on empty space (a spread zooms in); the page must not scroll
      await p.getByRole('button', { name: 'Reset view' }).click(); await p.waitForTimeout(900);
      const cdp = await ctx.newCDPSession(p);
      const y = cv.y + 36, cx = cv.x + cv.width / 2;
      const before = dist(await p.evaluate(() => window.__spatial.camera), await p.evaluate(() => window.__spatial.target));
      const scrollBefore = await p.evaluate(() => window.scrollY);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 20, y, id: 1 }, { x: cx + 20, y, id: 2 }] });
      for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - 20 - i * 8, y, id: 1 }, { x: cx + 20 + i * 8, y, id: 2 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await p.waitForTimeout(700);
      const after = dist(await p.evaluate(() => window.__spatial.camera), await p.evaluate(() => window.__spatial.target));
      ok('phone: a two-finger pinch zooms the camera', after < before - 0.4, `(${before.toFixed(2)} -> ${after.toFixed(2)})`);
      ok('phone: the page does not scroll during board gestures', await p.evaluate(() => window.scrollY) === scrollBefore);
    }
    ok(`${vn}: the board never overflows the page horizontally`, await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1);
    await ctx.close();
  }

  // --- undo and redo
  {
    const { ctx, p } = await open(b, { vp: { width: 1440, height: 900 } });
    await moveDrag(p, 'g1', 'f3'); await p.waitForTimeout(2500);
    const undo = p.locator('button', { hasText: 'Undo' }).first(), redo = p.locator('button', { hasText: 'Redo' }).first();
    for (let i = 0; i < 2; i++) { if (await undo.isEnabled()) { await undo.click(); await p.waitForTimeout(900); } }
    ok('undo: the position is back at the start with all 32 pieces', await has(p, 'g1') && !(await has(p, 'f3')) && await p.evaluate(() => window.__spatial.pieceCount) === 32);
    if (await redo.isEnabled()) { await redo.click(); await p.waitForTimeout(900); }
    ok('redo: the move is back', await has(p, 'f3'));
    await ctx.close();
  }

  // --- reduced motion: pieces snap, nothing animates
  {
    const { ctx, p } = await open(b, { vp: { width: 1440, height: 900 }, reduced: true });
    await moveClick(p, 'g1', 'f3'); await p.waitForTimeout(150);
    ok('reduced motion: the move is applied with no animation', await p.evaluate(() => window.__spatial.animating) === 0 && await has(p, 'f3'));
    await ctx.close();
  }

  // --- WebGL context loss and restore
  {
    const { ctx, p } = await open(b, { vp: { width: 1440, height: 900 } });
    await p.evaluate(() => { const c = document.querySelector('[aria-describedby="spatial-keys"] canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl'); window.__ext = gl.getExtension('WEBGL_lose_context'); window.__ext.loseContext(); });
    await p.waitForTimeout(600);
    ok('context loss: reported to the player, the game is kept', await p.evaluate(() => window.__spatial.lost) && await p.getByText(/interrupted/i).count() > 0);
    await p.evaluate(() => window.__ext.restoreContext());
    await p.waitForTimeout(1500);
    ok('context restore: the board comes back by itself', !(await p.evaluate(() => window.__spatial.lost)) && await p.getByText(/interrupted/i).count() === 0);
    const shot0 = await p.locator(CANVAS).screenshot();
    await moveClick(p, 'g1', 'f3'); await p.waitForTimeout(1500);
    const shot1 = await p.locator(CANVAS).screenshot();
    ok('context restore: the board draws again and play continues', Buffer.compare(shot0, shot1) !== 0 && await has(p, 'f3'));
    await ctx.close();
  }

  // --- resource stability: switching rooms and lights repeatedly must not leak GPU objects
  {
    const { ctx, p } = await open(b, { vp: { width: 1440, height: 900 } });
    const mem = () => p.evaluate(() => ({ g: window.__spatial.info.memory.geometries, t: window.__spatial.info.memory.textures }));
    const rooms = ['Hall', 'Terrace', 'Studio', 'Library'];
    // The 3D settings panel starts folded away.
    const panel = p.getByRole('button', { name: /3D settings/ });
    if ((await panel.getAttribute('aria-expanded')) !== 'true') { await panel.click(); await p.waitForTimeout(400); }
    for (const r of rooms) { await p.getByRole('radio', { name: r === 'Hall' ? /Grand hall/ : r }).click(); await p.waitForTimeout(500); }
    const m0 = await mem();
    for (let i = 0; i < 3; i++) for (const r of rooms) { await p.getByRole('radio', { name: r === 'Hall' ? /Grand hall/ : r }).click(); await p.waitForTimeout(350); }
    const m1 = await mem();
    ok('no GPU leak across 12 room switches', m1.g <= m0.g + 2 && m1.t <= m0.t + 2, `(geometries ${m0.g}->${m1.g}, textures ${m0.t}->${m1.t})`);
    await ctx.close();
  }

  // --- the eight app identities do not touch the 3D room (exact scene fingerprint, per room and light)
  {
    const ids = ['minimalism', 'collage', 'clay', 'pixel', 'editorial', 'bohemian', 'aurora-night', 'handwritten'];
    for (const room of ['library', 'hall', 'terrace', 'studio']) {
      const sig = {};
      for (const id of [null, ...ids]) {
        const ctx = await b.newContext({ viewport: { width: 1000, height: 800 } }); await ctx.route(FIREBASE_REAL, r => r.abort());
        await ctx.addInitScript(([id, room]) => { localStorage.setItem('chess_settings', JSON.stringify({ boardView: '3d', spatialRoom: room, spatialLight: 'auto', sound: false })); if (id) localStorage.setItem('chesskys_active_theme_id', id); }, [id, room]);
        const p = await ctx.newPage(); await p.goto(URL, { waitUntil: 'load' }); await p.waitForSelector(CANVAS); await p.waitForTimeout(2500);
        sig[id || 'none'] = await p.evaluate(() => window.__spatial.roomSignature);
        await ctx.close();
      }
      const same = ids.every(id => sig[id] === sig.none) && sig.none.length > 4;
      ok(`${room}: the 3D room is identical under all eight identities (${sig.none})`, same, same ? '' : JSON.stringify(sig));
    }
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
