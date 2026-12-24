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

async function open(b, { vp, touch = false, settings = {}, reduced = false, before } = {}) {
  const ctx = await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, reducedMotion: reduced ? 'reduce' : 'no-preference' }); await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(s => localStorage.setItem('chess_settings', JSON.stringify({ boardView: '3d', spatialRoom: 'library', spatialLight: 'night', sound: false, ...s })), settings);
  await before?.(ctx);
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

  // --- a resting board is drawn into a finer still picture, then drawing stops; a touch ends it at once
  {
    const { ctx, p, errs } = await open(b, { vp: { width: 390, height: 844 }, settings: { spatialQuality: 'medium' } });
    const still = () => p.evaluate(() => window.__spatial.still);
    await p.evaluate(() => window.__spatial.waitForStill());
    const done = await p.waitForFunction(() => { const s = window.__spatial.still; return s.wanted > 0 && s.made === s.wanted; }, null, { timeout: 60000 }).then(() => true, () => false);
    ok('rest: the still picture is finished', done, JSON.stringify(await still()));
    const drawn = () => p.evaluate(() => window.__spatial.info.render.frame);
    const f = await drawn(); await p.waitForTimeout(700);
    ok('rest: then nothing more is drawn', await drawn() === f);
    ok('rest: the view is where it was', await p.evaluate(() => { const a = window.__spatial.project('a1'), h = window.__spatial.project('h1'); return Math.abs(a.y - h.y) < 0.5; }));
    const A = await at(p, 'g1', 0.3), B = await at(p, 'f3', 0, -0.38);
    await p.mouse.click(A.x, A.y); await p.waitForTimeout(400); await p.mouse.click(B.x, B.y); await p.waitForTimeout(1500);
    ok('rest: a move after the still is played', await has(p, 'f3') && !(await has(p, 'g1')));
    ok('rest: the next still starts from nothing', (await still()).made < (await still()).wanted || await drawn() > f);
    ok('rest: no console errors', errs.length === 0, JSON.stringify(errs.slice(0, 2)));
    await ctx.close();
    // a slow machine leaves it out by itself, and the lightest level never tries
    const low = await open(b, { vp: { width: 390, height: 844 }, settings: { spatialQuality: 'low' } });
    await low.p.waitForTimeout(1500);
    ok('rest: the lightest level keeps the plain frame', await low.p.evaluate(() => window.__spatial.still.made) === 0);
    await low.ctx.close();
  }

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
    // Rooms are chosen in the Themes room, with the board beside them.
    await p.goto(p.url().replace(/\/local$/, '/themes')); await p.locator('#look-tab-rooms').click({ timeout: 40000 });
    const show = async r => { await p.locator(`[data-look=${r}]`).click(); await p.waitForTimeout(500); };
    const rooms = ['hall', 'terrace', 'studio', 'library'];
    for (const r of rooms) await show(r);
    await p.waitForFunction(() => window.__spatial?.pieceCount === 32, null, { timeout: 15000 });
    const m0 = await mem();
    for (let i = 0; i < 3; i++) for (const r of rooms) await show(r);
    const m1 = await mem();
    ok('no GPU leak across 12 room switches', m1.g <= m0.g + 2 && m1.t <= m0.t + 2, `(geometries ${m0.g}->${m1.g}, textures ${m0.t}->${m1.t})`);
    await ctx.close();
  }

  // --- the Kurdish set: its figures are downloaded, it starts on the terrace, and it can always be played
  {
    const kurdish = { pieceTheme: 'kurdish', boardTheme: 'kurdish', spatialRoom: null };
    const asked = [];
    const watch = async ctx => { ctx.on('request', r => { const m = /\/kurdish\/(figures\/[\w-]+\.bin|zagros-[\w-]+\.webp)/.exec(r.url()); if (m) asked.push(m[1]); }); };
    let { ctx, p, errs } = await open(b, { vp: { width: 1200, height: 850 }, settings: { ...kurdish, spatialQuality: 'high' }, before: watch });
    await p.waitForFunction(() => window.__spatial.pieceCount === 32, null, { timeout: 15000 }).catch(() => {});
    ok('kurdish: all 32 figures stand on the board', await p.evaluate(() => window.__spatial.pieceCount) === 32);
    ok('kurdish: high quality loads the full figures and the full view', asked.includes('figures/k.bin') && asked.includes('zagros-night.webp') && !asked.some(a => a.includes('-light') || a.includes('-small')), asked.join(' '));
    // f3 is behind the f2 spearman: its dot shows through him, and a tap on it plays the move
    const g1 = await at(p, 'g1', 0.6), f3 = await at(p, 'f3', 0), f2 = await at(p, 'f2', 1.1);
    await p.mouse.click(g1.x, g1.y); await p.waitForTimeout(300); await p.mouse.click(f2.x, f2.y); await p.waitForTimeout(600);
    ok('kurdish: tapping the head of a figure selects it, it never plays a move behind it', await has(p, 'g1') && !(await has(p, 'f3')));
    await p.mouse.click(g1.x, g1.y); await p.waitForTimeout(300); await p.mouse.click(f3.x, f3.y); await p.waitForTimeout(1500);
    ok('kurdish: a rider can be moved', await has(p, 'f3') && !(await has(p, 'g1')));
    ok('kurdish: no errors', errs.length === 0, JSON.stringify(errs.slice(0, 2)));
    await ctx.close();

    asked.length = 0;
    ({ ctx, p } = await open(b, { vp: { width: 390, height: 844 }, touch: true, settings: { ...kurdish, spatialQuality: 'medium' }, before: watch }));
    ok('kurdish: below high quality only the light figures and the small view are loaded', asked.length === 7 && asked.every(a => a.includes('-light') || a.includes('-small')), asked.join(' '));
    await ctx.close();

    ({ ctx, p } = await open(b, { vp: { width: 1200, height: 850 }, settings: kurdish, before: ctx => ctx.route(/\/kurdish\/(figures|zagros)/, r => r.abort()) }));
    ok('kurdish: Staunton pieces stand in when the figures cannot be downloaded', await p.evaluate(() => window.__spatial.pieceCount) === 32);
    await moveClick(p, 'g1', 'f3'); await p.waitForTimeout(1500);
    ok('kurdish: and the game can still be played', await has(p, 'f3'));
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
