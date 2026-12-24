/*
 * Cheskys 2.0 online play: matchmaking, moves by click, drag and keyboard, a refused move, draw,
 * resign, rematch, checkmate and the winner's choice, rooms, reload, lost connection, chat and
 * watching. Real server, real database. Needs the server with the emulators (Postgres mode, as live).
 * E2E_APP=http://127.0.0.1:3200 node tests/next/play.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
const SIZES = [[320, 640], [360, 800], [412, 915], [844, 390], [768, 1024], [1366, 768], [1920, 1080]];
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };
const soon = (p, ms = 10000) => p.waitFor({ timeout: ms }).then(() => true, () => false);

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const errors = [];
  const open = async (path, size = { width: 1366, height: 768 }) => {
    const context = await browser.newContext({ viewport: size, bypassCSP: true, reducedMotion: 'reduce' });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    const page = await context.newPage();
    page.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) errors.push(e.message); });
    page.sockets = 0;
    page.on('request', r => { if (/\/socket\.io\/\?/.test(r.url()) && !/[?&]sid=/.test(r.url())) page.sockets++; });
    await page.goto(APP + path);
    return page;
  };
  const sq = (p, s) => p.locator(`[data-square="${s}"]`);
  const at = (p, s, what) => soon(p.locator(`[data-square="${s}"][aria-label^="${s}, ${what}"]`));
  const move = async (p, a, b) => { await sq(p, a).click(); await sq(p, b).click(); };
  const mine = p => p.getByTestId('turn').filter({ hasText: 'Your move' }).waitFor({ timeout: 10000 });
  const id = p => new URL(p.url()).searchParams.get('id');
  const seats = async (a, b) => { await sq(a, 'a1').waitFor(); const whiteFirst = await a.locator('[data-square]').first().getAttribute('data-square') === 'a8'; return whiteFirst ? [a, b] : [b, a]; };

  const quick = async () => {
    const [a, b] = await Promise.all([open('/next/play'), open('/next/play')]);
    for (const p of [a, b]) await p.getByRole('button', { name: /^Find a match/ }).waitFor();
    await a.getByRole('button', { name: /^Find a match/ }).click();
    await a.getByRole('button', { name: 'Cancel search' }).click();
    check('a search can be cancelled', await a.getByRole('button', { name: /^Find a match/ }).isEnabled());
    await Promise.all([a, b].map(p => p.getByRole('button', { name: /^Find a match/ }).click()));
    await Promise.all([a, b].map(p => p.waitForURL(/\/next\/match\?/, { timeout: 25000 })));
    check('two people who look are put in one game', id(a) === id(b), `${id(a)} ${id(b)}`);
    const [white, black] = await seats(a, b);
    await Promise.all([white, black].map(p => p.waitForTimeout(1000)));

    await move(white, 'e2', 'e4');
    check('a move reaches the opponent', await at(black, 'e4', 'white pawn'));
    await move(white, 'd2', 'd4');
    check('no move out of turn', await sq(white, 'd2').getAttribute('aria-label').then(l => l.includes('white pawn')));
    // Out of turn it is only a plan (see arena.e2e.cjs); taken back here.
    await white.keyboard.press('Escape');
    await mine(black);
    await sq(black, 'e7').dragTo(sq(black, 'e5'));
    check('a move by dragging', await at(white, 'e5', 'black pawn'));
    await mine(white);
    await sq(white, 'g1').focus();
    for (const k of ['Enter', 'ArrowUp', 'ArrowUp', 'ArrowLeft', 'Enter']) await white.keyboard.press(k);
    check('a move with the keyboard only', await at(black, 'f3', 'white knight'));
    check('the move list shows the moves', /e4[\s\S]*e5[\s\S]*Nf3/.test(await black.getByRole('list', { name: 'Move list' }).innerText()));

    const clock = async p => (await p.getByRole('timer').allInnerTexts()).join();
    const before = await clock(white); await white.waitForTimeout(2500);
    check('the clock of the side to move runs', before !== await clock(white));

    await mine(black);
    await black.context().setOffline(true);
    check('the opponent is told the connection was lost', await soon(white.getByText('Lost connection, waiting for them'), 45000));
    await sq(black, 'b8').click(); await sq(black, 'c6').click();
    check('no move is kept while offline', await sq(black, 'b8').getAttribute('aria-label').then(l => l.includes('black knight')));
    await black.context().setOffline(false);
    check('and that they are back', await white.getByText('Lost connection, waiting for them').waitFor({ state: 'detached', timeout: 20000 }).then(() => true, () => false));
    await black.reload();
    check('a reload comes back to the same position', await at(black, 'f3', 'white knight') && await at(black, 'e5', 'black pawn'));
    await mine(black);
    await move(black, 'b8', 'c6');
    check('play goes on after the reload', await at(white, 'c6', 'black knight'));

    await white.getByLabel('Message').fill('Good luck');
    await white.getByRole('button', { name: 'Send' }).click();
    check('a chat message arrives', await soon(black.getByRole('region', { name: 'Chat' }).getByText('Good luck')));
    await white.getByRole('group', { name: 'Quick reactions' }).getByRole('button', { name: 'Well played' }).click();
    check('reactions rest for a moment after one is sent', await white.getByRole('group', { name: 'Quick reactions' }).getByRole('button').first().isDisabled());
    check('a reaction shows beside the sender, on both screens', await soon(black.locator('[data-reaction]').getByText('Well played')) && await soon(white.locator('[data-reaction]').getByText('Well played')));

    await white.getByRole('button', { name: 'Offer draw' }).click();
    await black.getByRole('button', { name: 'Decline' }).click();
    check('a declined draw is told', await soon(white.getByText('Your draw offer was declined.')));

    // Watching: seen in the list, follows the moves, cannot touch the board.
    const cat = await open('/next/watch');
    const card = cat.locator(`a[href*="${id(white)}"]`);
    check('the game is listed in Watch', await soon(card, 15000));
    await card.click();
    check('a watcher sees the position', await at(cat, 'c6', 'black knight'));
    await mine(white);
    await move(white, 'f1', 'b5');
    check('and the next move', await at(cat, 'b5', 'white bishop'));
    await move(cat, 'a7', 'a6');
    check('but cannot move or resign', await sq(cat, 'a7').getAttribute('aria-label').then(l => l.includes('black pawn')) && await cat.getByRole('button', { name: 'Resign' }).count() === 0);
    await cat.context().close();

    for (const p of [white, black]) for (const [width, height] of SIZES) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(200);
      const r = await p.evaluate(() => {
        const box = e => e.getBoundingClientRect(), seen = b => b.top >= 0 && b.left >= 0 && b.bottom <= innerHeight && b.right <= innerWidth;
        return { wide: document.documentElement.scrollWidth > innerWidth, squares: [...document.querySelectorAll('[data-square]')].every(e => seen(box(e))), clocks: [...document.querySelectorAll('[role=timer]')].every(e => seen(box(e))), size: Math.round(box(document.querySelector('[data-square]')).width) };
      });
      check(`${p === white ? 'White' : 'Black'} ${width}x${height}: whole board and both clocks without scrolling`, !r.wide && r.squares && r.clocks && r.size >= 36, JSON.stringify(r));
      if (process.env.E2E_SHOTS && p === white && [360, 844, 1366].includes(width)) await p.screenshot({ path: `${process.env.E2E_SHOTS}/match-${width}.png` });
    }
    await white.setViewportSize({ width: 1366, height: 768 }); await black.setViewportSize({ width: 1366, height: 768 });

    await black.getByRole('button', { name: 'Resign' }).click();
    await black.getByRole('button', { name: 'Keep playing' }).click();
    check('resign asks first', await black.getByRole('button', { name: 'Resign' }).isVisible());
    await black.getByRole('button', { name: 'Resign' }).click();
    await black.getByRole('button', { name: 'Yes, resign' }).click();
    check('both are told the result', await soon(white.getByRole('heading', { name: 'You won' })) && await soon(black.getByRole('heading', { name: 'You lost' })));
    const replay = black.getByRole('group', { name: 'Replay' });
    await replay.getByRole('button', { name: 'First position' }).click();
    check('the finished game can be replayed on its own board', /empty/.test(await sq(black, 'e4').getAttribute('aria-label')) && /pawn/.test(await sq(black, 'e2').getAttribute('aria-label')));
    await replay.getByRole('button', { name: 'Last position' }).click();

    await white.getByRole('button', { name: 'Rematch' }).click();
    await black.getByRole('button', { name: 'Accept rematch' }).click();
    check('a rematch starts with the colours swapped', await soon(black.locator('[data-square]').first().and(black.locator('[data-square="a8"]'))) && await at(white, 'e2', 'white pawn'));
    // The colours changed: black now plays White, and is mated in two.
    await mine(black); await move(black, 'f2', 'f3'); await mine(white); await move(white, 'e7', 'e5');
    await mine(black); await move(black, 'g2', 'g4'); await mine(white); await move(white, 'd8', 'h4');
    check('checkmate gives the winner the choice', await soon(white.getByRole('button', { name: 'Spare' })) && await soon(black.getByText('The winner is choosing')));
    await white.getByRole('button', { name: 'Spare' }).click();
    check('the choice ends the game for both', await soon(white.getByText('Spared')) && await soon(black.getByText('Spared')));
    check('one connection for each player', white.sockets <= 1 && black.sockets <= 4, `${white.sockets} ${black.sockets}`);
    await Promise.all([white, black].map(p => p.context().close()));
  };

  const rooms = async () => {
    const [host, guest] = await Promise.all([open('/next/play', { width: 360, height: 800 }), open('/next/play', { width: 360, height: 800 })]);
    await host.getByLabel('Your colour').selectOption('b');
    await host.getByRole('button', { name: /^Create a room/ }).click();
    const code = await host.getByTestId('room-code').innerText();
    await guest.waitForTimeout(1500);
    check('a private room is not in the open games', await guest.getByRole('button', { name: /^Join ./ }).count() === 0);
    await guest.getByLabel('Have a code?').fill('ZZZZZZ');
    await guest.getByRole('button', { name: 'Join', exact: true }).click();
    check('a wrong code says so', await soon(guest.getByRole('alert').filter({ hasText: /not found/i })));
    await guest.getByLabel('Have a code?').fill(code.toLowerCase());
    await guest.getByRole('button', { name: 'Join', exact: true }).click();
    await Promise.all([host, guest].map(p => p.waitForURL(/\/next\/match\?/, { timeout: 15000 })));
    check('the code brings both into one game', id(host) === code && id(guest) === code);
    await sq(host, 'a1').waitFor(); await guest.waitForTimeout(1000);
    check('the host has the colour they chose', await host.locator('[data-square]').first().getAttribute('data-square') === 'h1');
    await move(guest, 'd2', 'd4');
    check('and the game plays', await at(host, 'd4', 'white pawn'));
    const eve = await open('/next/watch');
    await eve.waitForTimeout(4000);
    check('a private game is not in Watch', await eve.locator(`a[href*="${code}"]`).count() === 0);
    await host.getByRole('link', { name: 'Back to Play' }).click();
    check('a game left open can be returned to', await soon(host.getByRole('link', { name: /^Return to/ })));
    await host.getByRole('link', { name: /^Return to/ }).click();
    check('with its position', await at(host, 'd4', 'white pawn'));

    // Open room: listed, joined with one press; closing one removes it.
    const [pub, joiner] = await Promise.all([open('/next/play'), open('/next/play')]);
    await pub.getByLabel(/Let anyone join/).check();
    await pub.getByRole('button', { name: /^Create a room/ }).click();
    const join = joiner.getByRole('button', { name: /^Join ./ });
    check('an open room is listed', await soon(join.first()));
    await pub.getByRole('button', { name: 'Close room' }).click();
    check('a closed room leaves the list', await join.first().waitFor({ state: 'detached', timeout: 10000 }).then(() => true, () => false));
    await pub.getByRole('button', { name: /^Create a room/ }).click();
    await join.first().click();
    check('an open room starts when someone joins', await Promise.all([pub, joiner].map(p => p.waitForURL(/\/next\/match\?/, { timeout: 15000 }))).then(() => id(pub) === id(joiner), () => false));
    await Promise.all([host, guest, eve, pub, joiner].map(p => p.context().close()));
  };

  const pages = async () => {
    const p = await open('/next/match?id=NOSUCH');
    check('an unknown game says so', await soon(p.getByRole('heading', { name: 'This game was not found' }), 20000));
    await p.goto(APP + '/next/play');
    await p.getByRole('button', { name: /^Find a match/ }).waitFor();
    await p.getByRole('button', { name: 'All times' }).click();
    await p.getByRole('button', { name: '30 min' }).click();
    await p.reload();
    check('the chosen time is remembered', await soon(p.getByRole('button', { name: 'Find a match, 30 min' })));
    for (const [width, height] of SIZES) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(150);
      check(`Play ${width}x${height}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.env.E2E_SHOTS && [360, 1366].includes(width)) await p.screenshot({ path: `${process.env.E2E_SHOTS}/play-${width}.png` });
    }
    await p.context().close();
  };

  // Two accounts: the game is rated by the server and both see their new rating.
  const rated = async () => {
    const run = Date.now().toString(36);
    const signIn = async name => {
      const p = await open('/next/identity');
      await p.waitForFunction(() => window.__emulatorGoogleSignIn, null, { timeout: 20000 });
      await p.evaluate(([u, n]) => window.__emulatorGoogleSignIn(u, n, `${u}@example.com`).then(() => 1), [name.toLowerCase() + run, name]);
      await p.getByRole('button', { name: 'Sign out' }).waitFor({ timeout: 15000 });
      await p.waitForTimeout(1500);
      await p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Play' }).click();
      return p;
    };
    const [ann, ben] = await Promise.all([signIn('Ann'), signIn('Ben')]);
    // A time of their own, so they are not paired with the guests of the other parts.
    for (const p of [ann, ben]) { await p.getByRole('button', { name: 'All times' }).click(); await p.getByRole('button', { name: '45 + 15' }).click(); await p.getByRole('button', { name: /^Find a match/ }).click(); }
    const met = await Promise.all([ann, ben].map(p => p.waitForURL(/\/next\/match\?/, { timeout: 25000 }))).then(() => true, () => false);
    check('two signed-in players are matched', met && id(ann) === id(ben), await ann.locator('main').innerText());
    if (!met) return;
    const [white, black] = await seats(ann, ben);
    await white.waitForTimeout(1000);
    const line = [['e2', 'e4'], ['e7', 'e5'], ['d1', 'h5'], ['b8', 'c6'], ['f1', 'c4'], ['g8', 'f6'], ['h5', 'f7']];
    for (const [i, [a, b]] of line.entries()) { const p = i % 2 ? black : white; await mine(p); await move(p, a, b); }
    await white.getByRole('button', { name: 'Execute' }).click();
    check('both see their new rating', (await Promise.all([white, black].map(p => soon(p.getByText(/^Rating \d+/), 15000)))).every(Boolean), await white.getByRole('region', { name: 'Result' }).innerText());
    check('the winner gains and the loser loses', /\(\+\d+\)/.test(await white.getByText(/^Rating \d+/).innerText()) && /\(-\d+\)/.test(await black.getByText(/^Rating \d+/).innerText()));
    await Promise.all([ann, ben].map(p => p.context().close()));
  };

  // Rooms and matchmaking use different records, so the parts run side by side.
  for (const r of await Promise.allSettled([quick(), rooms(), pages(), rated()])) if (r.status === 'rejected') check('finished', false, r.reason?.message);
  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
