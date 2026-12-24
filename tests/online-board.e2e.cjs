/*
 * An online game on every screen size: the whole board and both clocks are visible without
 * scrolling, for both players and for someone watching, and no button is cut off at the side.
 * Needs a running app with the Firebase emulators.
 * E2E_APP=http://127.0.0.1:3200 node tests/online-board.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
const SIZES = [[320, 640], [360, 800], [412, 915], [844, 390], [768, 1024], [1366, 768], [1920, 1080]];
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };

const measure = page => page.evaluate(() => {
  const box = e => e.getBoundingClientRect();
  // Seen means inside the window and not under the header or the bottom menu.
  const seen = r => [[r.left + 4, r.top + 4], [r.right - 4, r.bottom - 4]].every(([x, y]) => {
    const e = document.elementFromPoint(x, y);
    return !!e && !e.closest('nav, header');
  });
  const corners = ['a1', 'h1', 'a8', 'h8'].map(s => box(document.querySelector(`[aria-label^="${s}"]`)));
  const clocks = [...document.querySelectorAll('[aria-label*="seconds left"]')].map(box);
  const cut = [...document.querySelectorAll('main button')].filter(e => { const r = box(e); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); }).length;
  return { board: corners.every(seen), clocks: clocks.length === 2 && clocks.every(seen), square: Math.round(corners[0].width), cut };
});

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const run = Date.now().toString(36);
  const player = async (uid, name) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, bypassCSP: true, reducedMotion: 'reduce' });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    await context.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
    const page = await context.newPage();
    await page.goto(APP + '/');
    await page.waitForFunction(() => window.__emulatorGoogleSignIn);
    await page.evaluate(([u, n]) => window.__emulatorGoogleSignIn(u, n, `${u}@example.com`).then(() => 1), [uid + run, name]);
    await page.waitForTimeout(2000);
    return page;
  };
  try {
    const [ann, ben, cat] = await Promise.all([player('oba', 'Ann'), player('obb', 'Benjamin With A Long Name'), player('obc', 'Cat')]);
    for (const p of [ann, ben]) { await p.goto(APP + '/play'); await p.getByRole('button', { name: /find match/i }).first().click(); }
    await ann.waitForURL(/\/match/, { timeout: 20000, waitUntil: 'commit' });
    await cat.goto(ann.url() + '&watch=1');
    for (const p of [ann, ben, cat]) await p.locator('[aria-label^="a1"]').first().waitFor({ timeout: 15000 });
    await Promise.all([['Ann', ann], ['Ben', ben], ['Cat, watching', cat]].map(async ([who, p]) => {
      for (const [width, height] of SIZES) {
        await p.setViewportSize({ width, height });
        await p.waitForTimeout(500);
        const m = await measure(p);
        check(`${who} at ${width}x${height}: whole board and both clocks`, m.board && m.clocks && m.square >= 30, JSON.stringify(m));
        check(`${who} at ${width}x${height}: no button cut off`, m.cut === 0, JSON.stringify(m));
      }
    }));
    // The same in 3D. The board's own buttons may lie below the screen; the board and the clocks may not.
    await cat.context().close();
    // The match has no 2D / 3D switch: the board is chosen before the game, in the Themes room.
    const view = async v => { await ann.evaluate(x => localStorage.setItem('chess_settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('chess_settings') || '{}'), boardView: x })), v); await ann.reload(); await ann.getByRole('button', { name: /resign/i }).first().waitFor({ timeout: 30000 }); };
    check('a match cannot change its board', await ann.getByRole('radio', { name: /^(2D|3D)$/ }).count() === 0);
    await view('3d');
    await ann.locator('[data-world] canvas').waitFor({ timeout: 30000 });
    for (const [width, height] of SIZES) {
      await ann.setViewportSize({ width, height }); await ann.waitForTimeout(700);
      const m = await ann.evaluate(() => { const box = e => e.getBoundingClientRect(), inside = r => r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; return { board: inside(box(document.querySelector('[data-world] canvas'))), clocks: [...document.querySelectorAll('[aria-label*="seconds left"]')].map(box).every(inside) }; });
      check(`Ann in 3D at ${width}x${height}: whole board and both clocks`, m.board && m.clocks, JSON.stringify(m));
    }
    await view('2d');
    await ann.setViewportSize({ width: 360, height: 800 });
    check('chat, match ID, leave, and draw are still there', (await Promise.all([/Show Chat/, /Match ID/, /Leave/, /Resign/, /Draw/].map(n => ann.getByRole('button', { name: n }).count()))).every(Boolean));

    // Resigning asks once, in the app's own window, from the button under the board and the one beside it.
    let popups = 0;
    ann.on('dialog', d => { popups++; d.dismiss(); });
    const question = ann.getByText('Resign Match?');
    const buttons = ann.locator('main').getByRole('button', { name: /resign/i });
    check('there are two Resign buttons', await buttons.count() === 2, String(await buttons.count()));
    for (const i of [0, 1]) {
      await buttons.nth(i).click();
      const asked = await question.waitFor({ timeout: 3000 }).then(() => true, () => false);
      check(`Resign button ${i + 1} asks in the app`, asked && popups === 0, `popups ${popups}`);
      if (asked) await ann.getByRole('button', { name: 'Continue Match' }).click();
      await question.waitFor({ state: 'detached', timeout: 3000 });
    }
    check('"Continue Match" keeps the game going', await buttons.first().isEnabled());
    await buttons.nth(1).click();
    await ann.getByRole('button', { name: 'Yes, Resign' }).click();
    const over = await Promise.all([ann, ben].map(p => p.getByText(/resigned|resignation/i).first().waitFor({ timeout: 8000 }).then(() => true, () => false)));
    check('one "Yes" ends the game for both players', over.every(Boolean) && popups === 0, JSON.stringify({ over, popups }));
  } catch (e) { check('finished', false, e.message); }
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
