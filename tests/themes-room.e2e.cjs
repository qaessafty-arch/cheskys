// The Themes room and the look during a game, in a real browser.
// The room is the one place where the look is chosen; during a game nothing can change it.
// Needs the dev server:  npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/themes-room.e2e.cjs [part ...]
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}: ${name}${cond ? '' : '  ' + extra}`); };
async function open(b, path, { vp = { width: 1366, height: 768 }, touch = false, reduced = false, settings = {} } = {}) {
  const c = await b.newContext({ viewport: vp, hasTouch: touch, bypassCSP: true, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await c.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
  await c.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('chess_settings', JSON.stringify({ brandMigrated: 1, sound: false, spatialQuality: 'low', ...s })); } }, settings);
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(APP + path, { waitUntil: 'load' });
  return { c, p, errs };
}
const saved = p => p.evaluate(() => JSON.parse(localStorage.getItem('chess_settings')));
const room = p => p.locator('[data-testid=themes-room]').waitFor({ timeout: 40000 });
const card = (p, id) => p.locator(`#look-panel [data-look="${id}"]`);
const tab = (p, id) => p.locator(`#look-tab-${id}`).click();
const move = async (p, a, z) => { for (const s of [a, z]) { await p.locator(`[aria-label^="${s},"]`).first().click(); await p.waitForTimeout(200); } };

const parts = {
  async choose(b) {
    const { c, p, errs } = await open(b, '/');
    await p.locator('[data-testid=rail-themes]').click(); await room(p);
    ok('Themes opens its own screen, with its own address', new URL(p.url()).pathname.endsWith('/themes') && await p.locator('[role=dialog]').count() === 0);
    ok('all 37 themes are in one list, each once', await p.locator('#look-panel [data-look]').count() === 37 && new Set(await p.locator('#look-panel [data-look]').evaluateAll(els => els.map(e => e.dataset.look))).size === 37);
    ok('no name is cut off', await p.locator('.look-card__text').evaluateAll(els => els.every(e => e.scrollWidth <= e.clientWidth + 1)));
    const first = (await saved(p)).uiThemeId;
    await card(p, 'daylight').click(); await p.waitForTimeout(500);
    ok('picking a theme paints it and saves it', await p.evaluate(() => document.documentElement.dataset.colorMode) === 'light' && (await saved(p)).uiThemeId === 'daylight' && await card(p, 'daylight').getAttribute('aria-pressed') === 'true');
    await p.getByRole('button', { name: 'Undo' }).click(); await p.waitForTimeout(500);
    ok('Undo brings the last look back', (await saved(p)).uiThemeId !== 'daylight' && await p.evaluate(() => document.documentElement.dataset.colorMode) === 'dark', String(first));
    await tab(p, 'boards'); await card(p, 'emerald').click(); await tab(p, 'pieces'); await card(p, 'pixel').click(); await p.waitForTimeout(400);
    const s = await saved(p);
    ok('a board and a set of pieces are saved', s.boardTheme === 'emerald' && s.pieceTheme === 'pixel', JSON.stringify([s.boardTheme, s.pieceTheme]));
    await p.reload(); await room(p); await tab(p, 'boards');
    ok('the choice is there after a reload', await card(p, 'emerald').getAttribute('aria-pressed') === 'true');
    await p.locator('#look-tab-boards').focus(); await p.keyboard.press('ArrowRight');
    ok('arrow keys move between the tabs', await p.evaluate(() => document.activeElement.id) === 'look-tab-pieces' && await p.locator('#look-tab-pieces').getAttribute('aria-selected') === 'true');
    await tab(p, 'background'); await p.getByRole('button', { name: 'One colour' }).click(); await card(p, '#0a192f').click(); await p.waitForTimeout(300);
    ok('a background colour is applied', await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--custom-bg-color').trim()) === '#0a192f');
    ok('no page errors', !errs.length, errs.join(' | '));
    await c.close();
  },
  async priced(b) {
    const { c, p } = await open(b, '/themes'); await room(p);
    const sold = p.locator('#look-panel .look-card', { has: p.locator('.look-card__price') }).first(), id = await sold.getAttribute('data-look');
    const before = (await saved(p)).uiThemeId;
    await sold.click(); await p.waitForTimeout(500);
    ok('a theme that costs KÛRO can be tried', /You are trying/.test(await p.locator('.look-notice').innerText()) && await sold.getAttribute('aria-pressed') === 'true');
    ok('trying it saves nothing', (await saved(p)).uiThemeId === before && await p.evaluate(() => localStorage.getItem('chesskys_active_theme_id')) !== id);
    await p.locator('[data-testid=rail-puzzles]').click(); await p.waitForTimeout(700); await p.locator('[data-testid=rail-themes]').click(); await room(p);
    ok('leaving the room ends the trial', await p.locator('.look-notice').innerText().then(x => !/trying/.test(x)) && await card(p, id).getAttribute('aria-pressed') === 'false');
    await p.getByRole('button', { name: 'Make a theme' }).click(); const dialog = p.getByRole('dialog');
    await dialog.waitFor(); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    ok('the theme maker opens and closes', await dialog.count() === 0);
    await c.close();
  },
  async locked(b) {
    const { c, p, errs } = await open(b, '/local', { settings: { boardTheme: 'ivory' } });
    await p.waitForSelector('[role=gridcell]', { timeout: 40000 });
    ok('a game offers no look controls', await p.getByRole('radio', { name: /^(2D|3D)$/ }).count() === 0 && await p.locator('header').getByRole('button', { name: /Light mode|Dark mode/ }).count() === 0);
    await move(p, 'e2', 'e4'); await p.waitForTimeout(400);
    await p.locator('[data-testid=rail-themes]').click(); await p.waitForTimeout(400);
    ok('during a game Themes says to finish first, and the game stays', /Finish your game first/.test(await p.locator('body').innerText()) && new URL(p.url()).pathname.endsWith('/local'));
    await p.locator('[data-testid=rail-home]').click(); await p.waitForTimeout(700); await p.locator('[data-testid=rail-themes]').click(); await room(p);
    ok('with a game waiting, the room shows the look and no choices', await p.locator('[data-testid=themes-locked]').count() === 1 && await p.locator('[role=tab]').count() === 0 && await p.locator('.look-card').count() === 0);
    await p.evaluate(async () => { const { commitTheme } = await import('/src/themes/resolver.ts'); commitTheme('daylight'); });
    ok('nothing else can change it either', await p.evaluate(() => document.documentElement.dataset.colorMode) === 'dark' && (await saved(p)).boardTheme === 'ivory');
    await p.getByRole('button', { name: 'Back to your game' }).click(); await p.waitForTimeout(700);
    ok('Back returns to the same position', /pawn/i.test(await p.locator('[aria-label^="e4,"]').first().getAttribute('aria-label')));
    await p.locator('[data-testid=rail-home]').click(); await p.waitForTimeout(600); await p.locator('[data-testid=rail-themes]').click(); await room(p);
    await p.getByRole('button', { name: 'End this game' }).click(); await p.locator('[role=tab]').first().waitFor();
    await tab(p, 'boards'); await card(p, 'ocean').click(); await p.waitForTimeout(400);
    ok('after the game the look can be changed again', (await saved(p)).boardTheme === 'ocean');
    ok('no page errors', !errs.length, errs.join(' | '));
    await c.close();
  },
  async moves(b) {
    const { c, p } = await open(b, '/themes'); await room(p); await p.waitForTimeout(800);
    await p.mouse.move(900, 500); await p.mouse.wheel(0, 900); await p.waitForTimeout(400);
    const at = await p.evaluate(() => ({ y: scrollY, header: document.querySelector('#top-header-bar').getBoundingClientRect().top, board: document.querySelector('.look__board').getBoundingClientRect().top }));
    ok('scrolling keeps the top bar and the board in view', at.y > 300 && at.header === 0 && at.board > 50 && at.board < 90, JSON.stringify(at));
    const seen = await p.evaluate(async () => {
      const runs = []; document.addEventListener('animationstart', e => runs.push([e.animationName, e.target.className]), true);
      document.querySelector('[data-testid=rail-puzzles]').click(); await new Promise(r => setTimeout(r, 900));
      return { runs: runs.filter(r => /cks-view|home-dash/.test(r[1])), y: scrollY };
    });
    ok('a new screen starts at its top', seen.y === 0, String(seen.y));
    ok('a new screen fades in once, nothing slides or wipes', seen.runs.every(r => r[0] === 'page-enter') && seen.runs.length <= 1, JSON.stringify(seen.runs));
    await c.close();
    const q = await open(b, '/themes', { reduced: true }); await room(q.p);
    await card(q.p, 'daylight').click();
    ok('with reduced motion a look changes at once', await q.p.evaluate(() => document.documentElement.dataset.colorMode === 'light' && !document.documentElement.hasAttribute('data-look-fade')));
    await q.c.close();
  },
  async sizes(b) {
    for (const [w, h] of [[320, 640], [360, 800], [412, 915], [844, 390], [768, 1024], [1366, 768], [1920, 1080]]) {
      const { c, p, errs } = await open(b, '/themes', { vp: { width: w, height: h }, touch: w < 900, reduced: true }); await room(p);
      const bad = [];
      for (const t of ['themes', 'boards', 'pieces', 'rooms', 'background']) {
        await tab(p, t); await p.waitForTimeout(120);
        const r = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('.look button, .look input')].filter(e => { const x = e.getBoundingClientRect(); return x.height && x.height < 40; }).length }));
        if (r.over > 1 || r.small) bad.push(`${t} ${JSON.stringify(r)}`);
      }
      ok(`${w}x${h}: nothing runs off the side and every control is easy to tap`, !bad.length && !errs.length, bad.concat(errs).join('; '));
      await c.close();
    }
  },
  async rooms(b) {
    const { c, p, errs } = await open(b, '/themes', { reduced: true }); await room(p); await tab(p, 'rooms');
    for (const [id, world] of [['frost', true], ['ember', true], ['salon', true], ['library', false]]) {
      await card(p, id).click();
      const shown = await p.waitForFunction(([v, w]) => (w ? document.querySelector(`[data-world=${v}] canvas`) && window.__arena?.board.length === 32 : !document.querySelector('[data-world]') && window.__spatial?.pieceCount === 32), [id, world], { timeout: 30000 }).then(() => true, () => false);
      ok(`${id}: the room is shown with the whole set`, shown && (await saved(p)).spatialRoom === id && (await saved(p)).boardView === '3d');
      if (id === 'salon') { await p.getByRole('button', { name: 'Made for this room' }).click(); await p.waitForTimeout(500); ok("a room's own set can be chosen", (await saved(p)).spatialSet === 'world'); }
    }
    ok('a quiet room has day and night', await p.getByRole('button', { name: 'Night', exact: true }).count() === 1);
    ok('no page errors', !errs.length, errs.join(' | '));
    await c.close();
  },
};
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const [name, run] of Object.entries(parts)) if (process.argv.length < 3 || process.argv.includes(name)) await run(b);
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
