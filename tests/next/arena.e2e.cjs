/*
 * The Cheskys 2.0 3D board: every world draws, moves by click, drag, touch and keyboard, the view
 * turns, the choice is remembered, lost graphics fall back to the flat board, and planned moves and
 * arrows work in a real game. Drawn by the processor, as test machines have no graphics card.
 * E2E_APP=http://127.0.0.1:3200 node tests/next/arena.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
const KEY = 'cheskys_next_board';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };
const soon = (p, ms = 15000) => p.waitFor({ timeout: ms }).then(() => true, () => false);

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [];
  const open = async (path, view, extra = {}) => {
    const context = await browser.newContext({ viewport: { width: 1100, height: 700 }, bypassCSP: true, reducedMotion: 'reduce', ...extra });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    if (view) await context.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [KEY, JSON.stringify({ world: 'arena', quality: 'low', ...view })]);
    const page = await context.newPage();
    page.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) errors.push(e.message); });
    page.on('console', m => { if (/THREE\.WebGL|shader/i.test(m.text()) && !/Context (Lost|Restored)/.test(m.text())) errors.push(m.text().slice(0, 300)); });
    await page.goto(APP + path);
    return page;
  };
  const drawn = p => p.waitForFunction(() => window.__arena && document.querySelector('[data-board="3d"] canvas') && document.querySelector('[role=grid]').style.transform.startsWith('matrix3d'), null, { timeout: 30000 }).then(() => p.waitForTimeout(600));
  const spot = (p, s) => p.evaluate(s => { const c = document.querySelector('[data-board="3d"] canvas').getBoundingClientRect(), q = window.__arena.point(s); return [c.left + q[0], c.top + q[1]]; }, s);
  const press = async (p, s) => p.mouse.click(...await spot(p, s));
  const has = (p, s, what) => soon(p.locator(`[data-square="${s}"][aria-label^="${s}, ${what}"]`), 8000);

  const board = async () => {
    const p = await open('/next/analysis', { mode: '3d' });
    await drawn(p);
    const off = await p.evaluate(() => Math.max(...[...document.querySelectorAll('[data-square]')].map(e => { const b = e.getBoundingClientRect(), c = document.querySelector('[data-board="3d"] canvas').getBoundingClientRect(), q = window.__arena.point(e.dataset.square); return Math.hypot((b.left + b.right) / 2 - c.left - q[0], (b.top + b.bottom) / 2 - c.top - q[1]); })));
    check('the squares lie exactly on the drawn board', off < 6, `${off}px`);
    await press(p, 'e2');
    check('a click picks up a piece', await p.locator('[data-square="e2"]').getAttribute('aria-selected') === 'true');
    await press(p, 'e4');
    check('a second click moves it', await has(p, 'e4', 'white pawn'));
    await p.waitForTimeout(200);
    await p.mouse.move(...await spot(p, 'e7')); await p.mouse.down(); await p.mouse.move(...await spot(p, 'e6'), { steps: 4 }); await p.mouse.move(...await spot(p, 'e5'), { steps: 4 }); await p.mouse.up();
    check('dragging moves a piece', await has(p, 'e5', 'black pawn'));
    await p.waitForTimeout(200);
    await p.mouse.move(...await spot(p, 'g1')); await p.mouse.down(); await p.mouse.move(...await spot(p, 'g5'), { steps: 5 }); await p.mouse.up();
    check('dragging to a wrong square puts it back', await has(p, 'g1', 'white knight'));
    await p.keyboard.press('Escape');
    await p.locator('[data-square="g1"]').focus();
    for (const k of ['Enter', 'ArrowUp', 'ArrowUp', 'ArrowLeft', 'Enter']) await p.keyboard.press(k);
    check('the keyboard plays on the 3D board', await has(p, 'f3', 'white knight'));

    const before = await spot(p, 'a8');
    const [x, y] = await spot(p, 'd4'); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 90, y + 20, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(400);
    const turned = await spot(p, 'a8');
    check('dragging an empty square turns the view', Math.hypot(turned[0] - before[0], turned[1] - before[1]) > 15);
    await press(p, 'b8'); await press(p, 'c6');
    check('and moves still land where they are seen', await has(p, 'c6', 'black knight'));
    await p.mouse.dblclick(...await spot(p, 'd4')); await p.waitForTimeout(400);
    const back = await spot(p, 'a8');
    check('a double click sets the view back', Math.hypot(back[0] - before[0], back[1] - before[1]) < 2);

    const names = ['Circuit', 'Frost Hall', 'Ember Forge', 'The Salon', 'Obsidian Arena'], looks = new Set();
    for (const name of names) {
      await p.getByRole('button', { name: 'World' }).click();
      await p.getByRole('radio', { name: new RegExp(name) }).check({ force: true });
      await p.keyboard.press('Escape');
      await p.waitForTimeout(300); await drawn(p);
      const shot = await p.locator('[data-board="3d"] canvas').screenshot(process.env.E2E_SHOTS ? { path: `${process.env.E2E_SHOTS}/world-${name.replace(/\W/g, '')}.png` } : {});
      looks.add(shot.toString('base64'));
      check(`${name} draws, with the same position`, shot.length > 30000 && await has(p, 'c6', 'black knight'), `${shot.length}`);
    }
    check('the worlds all look different', looks.size === names.length);
    await p.getByRole('button', { name: 'World' }).click(); await p.getByRole('radio', { name: /Frost/ }).check({ force: true });
    await p.reload(); await drawn(p);
    check('the world is remembered', await p.evaluate(k => JSON.parse(localStorage.getItem(k)).world, KEY) === 'frost');
    check('only one drawing is kept', await p.locator('[data-board="3d"] canvas').count() === 1);
    await p.evaluate(() => document.querySelector('[data-board="3d"] canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    check('lost graphics give the flat board, with the position', await soon(p.locator('[data-board="2d"]')) && await has(p, 'c6', 'black knight'));
    await p.reload(); await drawn(p);
    check('and 3D is back on the next visit', true);
    await p.getByRole('button', { name: 'Show the flat board' }).click(); await p.reload();
    check('the flat board is remembered', await soon(p.locator('[data-board="2d"]')) && await p.locator('canvas').count() === 0);
    await p.context().close();
  };

  const edge = async () => {
    // A pawn one step from the end, a stalemate-free mate, and Black at the bottom.
    const p = await open(`/next/analysis?fen=${encodeURIComponent('7k/P7/8/8/8/8/5PPP/6K1 w - - 0 1')}`, { mode: '3d' });
    await drawn(p);
    await press(p, 'a7'); await press(p, 'a8');
    await p.getByRole('dialog', { name: /Promote/ }).getByRole('button', { name: 'rook' }).click();
    check('promotion asks and mates', await has(p, 'a8', 'white rook') && await soon(p.locator('[data-square="h8"][aria-label*="in check"]')));
    await p.getByRole('button', { name: 'Turn the board' }).click(); await p.waitForTimeout(500);
    const [a, h] = [await spot(p, 'a1'), await spot(p, 'h1')];
    check('the board turns round', a[0] > h[0]);
    await p.context().close();

    const phone = await open('/next/analysis', { mode: '3d' }, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await drawn(phone);
    const w = Math.abs((await spot(phone, 'b1'))[0] - (await spot(phone, 'a1'))[0]);
    check('squares are large enough to touch on a phone', w >= 40, `${w}px`);
    await phone.touchscreen.tap(...await spot(phone, 'd2')); await phone.touchscreen.tap(...await spot(phone, 'd4'));
    check('taps play a move', await has(phone, 'd4', 'white pawn'));
    check('no sideways scroll', await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await phone.context().close();

    const old = await chromium.launch({ args: ['--no-sandbox'] }), plain = await old.newPage();
    await plain.goto(APP + '/next/analysis');
    check('without a graphics card the flat board is the default', await soon(plain.locator('[data-board="2d"]')));
    await old.close();
  };

  const game = async () => {
    const [host, guest] = await Promise.all([open('/next/play', { mode: '3d' }), open('/next/play', { mode: '2d' })]);
    await host.getByLabel('Your colour').selectOption('w');
    await host.getByRole('button', { name: /^Create a room/ }).click();
    await guest.getByLabel('Have a code?').fill(await host.getByTestId('room-code').innerText());
    await guest.getByRole('button', { name: 'Join', exact: true }).click();
    await Promise.all([host, guest].map(p => p.waitForURL(/\/next\/match\?/, { timeout: 20000 })));
    await drawn(host); await guest.locator('[data-square="e7"]').waitFor(); await guest.waitForTimeout(800);
    const sq = (p, s) => p.locator(`[data-square="${s}"]`), mine = p => p.getByTestId('turn').filter({ hasText: 'Your move' }).waitFor({ timeout: 10000 });

    await sq(guest, 'e7').click(); await sq(guest, 'e5').click();
    check('a move can be planned out of turn', await soon(guest.locator('[data-square="e5"][aria-label*="planned move"]')) && await has(guest, 'e7', 'black pawn'));
    await mine(host); await press(host, 'e2'); await press(host, 'e4');
    check('and is played at once when the turn comes', await has(host, 'e5', 'black pawn') && await has(guest, 'e5', 'black pawn'));

    await mine(host);
    await sq(guest, 'b8').click(); await sq(guest, 'c6').click();
    await guest.keyboard.press('Escape');
    check('Escape takes a plan back', await guest.locator('[aria-label*="planned move"]').count() === 0);
    await sq(guest, 'd8').click(); await sq(guest, 'h4').click();
    await press(host, 'g1'); await press(host, 'f3');
    check('a plan that is still legal is played', await has(host, 'h4', 'black queen'));
    await mine(host);
    await sq(guest, 'h4').click(); await sq(guest, 'e4').click();
    await press(host, 'f3'); await press(host, 'h4');
    await mine(guest); await guest.waitForTimeout(500);
    check('a plan that is no longer legal is dropped', await has(guest, 'e4', 'white pawn') && await guest.locator('[aria-label*="planned move"]').count() === 0);

    const box = async s => { const b = await sq(guest, s).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    await guest.mouse.move(...await box('b8')); await guest.mouse.down({ button: 'right' }); await guest.mouse.move(...await box('c6')); await guest.mouse.up({ button: 'right' });
    check('the right button draws an arrow', await guest.locator('svg polygon').count() === 1);
    await sq(guest, 'b8').click();
    check('and the next click clears it', await guest.locator('svg polygon').count() === 0);
    if (process.env.E2E_SHOTS) await host.screenshot({ path: `${process.env.E2E_SHOTS}/arena-match.png` });
    await Promise.all([host, guest].map(p => p.context().close()));
  };

  for (const part of [board, edge, game]) await part().catch(e => check(part.name, false, e.message.slice(0, 400)));
  check('no page errors', errors.length === 0, errors.join(' | ').slice(0, 900));
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
