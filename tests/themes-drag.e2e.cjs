// Drag and tap moves under the pixel, collage and handwritten themes. Needs the app on http://localhost:4173.
const { chromium } = require('playwright');
// The board screen: since Home became the entry point, / no longer shows a board.
const APP = process.env.APP_URL || 'http://localhost:4173/local';
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//; // never the live project

(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  let bad = 0;
  for (const id of ['pixel', 'collage', 'handwritten']) {
    for (const [vn, vp, touch] of [['desk', { width: 1280, height: 800 }, false], ['phone', { width: 390, height: 844 }, true]]) {
      const c = await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch }); await c.route(FIREBASE_REAL, r => r.abort());
      await c.addInitScript(([id]) => { localStorage.setItem('chesskys_active_theme_id', id); localStorage.setItem('chess_settings', JSON.stringify({ uiThemeId: id, boardTheme: 'custom', pieceTheme: id === 'pixel' ? 'pixel' : 'alpha', sound: false })); }, [id]);
      const p = await c.newPage(); await p.goto(APP, { waitUntil: 'load' }); await p.waitForTimeout(2500);
      const box = async sq => (await p.locator(`[aria-label^="${sq},"]`).first().boundingBox());
      let ok;
      if (!touch) {
        const a = await box('e2'), t = await box('e4');
        await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down();
        await p.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 8 }); await p.mouse.up();
      } else {
        const a = await box('e2'), t = await box('e4');
        await p.touchscreen.tap(a.x + a.width / 2, a.y + a.height / 2); await p.waitForTimeout(250);
        await p.touchscreen.tap(t.x + t.width / 2, t.y + t.height / 2);
      }
      await p.waitForTimeout(1200);
      const e4 = await p.locator('[aria-label^="e4,"]').first().getAttribute('aria-label');
      ok = /pawn/i.test(e4 || '');
      if (!ok) bad++;
      console.log((ok ? 'PASS' : 'FAIL') + `: ${id} ${vn} ${touch ? 'tap' : 'drag'} e2-e4 -> ${e4}`);
      await c.close();
    }
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
