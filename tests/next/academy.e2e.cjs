/*
 * Cheskys 2.0 Academy: a visitor's progress stays on the device, an account's on the server;
 * lessons, a whole quiz, puzzles, every test size, and no long tasks when it opens.
 * Needs the server with the Firebase emulators (docs/CHESKYS_2_PROGRESS.md).
 * E2E_APP=http://127.0.0.1:3200 node tests/next/academy.e2e.cjs
 */
const { chromium } = require('playwright');
const { Chess } = require('chess.js');
const BANK = require('../../src/academy/quizBank.json');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
const SHOTS = process.env.E2E_SHOTS;
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const errors = [];
  const open = async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 768 }, bypassCSP: true, reducedMotion: 'reduce' });
    await c.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    await c.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
    const p = await c.newPage();
    p.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) errors.push(e.message); });
    return p;
  };
  const tap = async (p, a, b) => { await p.locator(`[data-square="${a}"]`).click(); await p.locator(`[data-square="${b}"]`).click(); };
  const button = (p, name) => p.getByRole('button', { name, exact: true });

  /** The first lesson: d4, then Nf3. */
  const lesson = async p => {
    await p.goto(APP + '/next/academy?lesson=board-coordinates');
    await button(p, 'Next move').waitFor({ timeout: 30000 });
    await button(p, 'Next move').click();
    check('the example plays and marks a square', /white pawn, marked/.test(await p.locator('[data-square="e4"]').getAttribute('aria-label')));
    await button(p, 'Practise').click();
    await tap(p, 'e2', 'e4');
    check('a wrong move is explained and taken back', await p.getByText('e4 is not it. Try again.').isVisible() && /white pawn/.test(await p.locator('[data-square="e2"]').getAttribute('aria-label')));
    await tap(p, 'd2', 'd4');
    await button(p, 'Next task').click();
    await tap(p, 'g1', 'f3');
    await button(p, 'Finish the lesson').click();
    await p.getByText(/^Lesson finished\./).waitFor({ timeout: 15000 });
    return p.getByText(/^Lesson finished\./).innerText();
  };

  const visitor = async () => {
    const p = await open();
    await p.goto(APP + '/next/academy');
    await p.getByText('Start here').waitFor({ timeout: 30000 });
    check('a visitor starts at the first lesson, told where progress is kept', await p.getByText(/kept on this device only/).isVisible());
    check('a visitor finishes a lesson without coins', await lesson(p) === 'Lesson finished.');
    await p.getByRole('link', { name: 'All of the Academy' }).click();
    check('and carries on with the next one', await p.getByText('Your next lesson').isVisible() && await p.getByText(/^1 of \d+ done/).isVisible());

    await p.getByRole('link', { name: "Solve today's puzzle" }).click();
    await p.getByRole('region', { name: 'Task' }).waitFor({ timeout: 15000 });
    await button(p, 'Hint').click();
    await button(p, 'Show the answer').click();
    const line = (await p.getByText(/^Answer: /).innerText()).slice(8).split(' ');
    await p.reload();
    await p.getByRole('region', { name: 'Task' }).waitFor({ timeout: 15000 });
    // The board shows the position; rebuild it to turn the answer into squares.
    const g = new Chess(await p.evaluate(() => {
      const NAMES = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
      const rows = [];
      for (let r = 8; r; r--) rows.push([...'abcdefgh'].map(f => { const m = /(white|black) (\w+)/.exec(document.querySelector(`[data-square="${f}${r}"]`).getAttribute('aria-label')); return m ? (m[1] === 'white' ? NAMES[m[2]].toUpperCase() : NAMES[m[2]]) : '1'; }).join('').replace(/1+/g, ones => ones.length));
      return `${rows.join('/')} ${/You play White/.test(document.body.innerText) ? 'w' : 'b'} - - 0 1`;
    }));
    for (let i = 0; i < line.length; i++) {
      const m = g.move(line[i]);
      if (i % 2) continue;
      await tap(p, m.from, m.to);
      if (m.promotion) await p.getByRole('dialog').getByRole('button').first().click();
    }
    check("today's puzzle is solved and counts", await p.getByText('Solved', { exact: true }).isVisible() && await p.getByText('1-day streak').isVisible());
    await p.getByRole('link', { name: 'More puzzles' }).click();
    await p.getByLabel('Kind of puzzle').selectOption('Fork');
    check('practice puzzles by kind', await button(p, 'Skip').isVisible() && await p.locator('[role=grid]').isVisible());
    await p.goto(APP + '/next/academy?lesson=nothing');
    check('an unknown lesson says so', await p.getByText('This lesson was not found').waitFor({ timeout: 15000 }).then(() => true));

    for (const [width, height] of [[320, 640], [360, 800], [412, 915], [844, 390], [768, 1024], [1920, 1080]]) {
      await p.setViewportSize({ width, height });
      await p.goto(APP + '/next/academy');
      await p.getByRole('heading', { name: 'Lessons' }).waitFor({ timeout: 15000 });
      const list = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      if (SHOTS && width === 360) await p.screenshot({ path: `${SHOTS}/aca-360.png` });
      await p.goto(APP + '/next/academy?lesson=board-coordinates');
      await p.locator('[role=grid]').waitFor({ timeout: 15000 });
      const r = await p.evaluate(() => { const b = document.querySelector('[role=grid]').getBoundingClientRect(); return { wide: document.documentElement.scrollWidth > innerWidth, w: b.width, h: b.height, b: b.bottom }; });
      check(`${width}x${height}: no sideways scroll, whole square board`, !list && !r.wide && Math.abs(r.w - r.h) < 2 && r.b <= height, JSON.stringify({ list, ...r }));
      if (SHOTS && width === 360) await p.screenshot({ path: `${SHOTS}/aca-lesson-360.png` });
    }
  };

  const account = async () => {
    const p = await open();
    await p.goto(APP + '/next/identity');
    await p.waitForFunction(() => window.__emulatorGoogleSignIn, null, { timeout: 30000 });
    const u = 'ada' + Date.now().toString(36);
    await p.evaluate(n => window.__emulatorGoogleSignIn(n, 'Ada', `${n}@example.com`).then(() => 1), u);
    await p.getByRole('heading', { name: 'Ada' }).waitFor({ timeout: 15000 });
    check('an account earns coins for a lesson', /You earned \d+ coins/.test(await lesson(p)));
    await p.evaluate(() => localStorage.removeItem('chesskys_academy_local'));
    await p.goto(APP + '/next/academy');
    await p.getByText(/^1 of \d+ done/).waitFor({ timeout: 15000 });
    check('its progress comes back from the server', true);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/aca-1366.png` });

    await p.goto(APP + '/next/academy?quiz=0');
    const question = p.getByRole('region', { name: 'Question' });
    for (let n = 1; n <= 10; n++) {
      await question.getByText(`question ${n} of 10`).waitFor({ timeout: 15000 });
      const words = await question.getByRole('heading').innerText();
      const board = p.locator('[role=grid]');
      const fits = q => q.level === 0 && q.prompt === words && (q.choices || []).every(c => true);
      let q = BANK.find(fits);
      const same = BANK.filter(fits);
      if (same.length > 1) {
        // The same words about different positions: tell them apart by the choices or the board.
        const seen = await board.count() ? await p.evaluate(() => [...document.querySelectorAll('[data-square]')].filter(e => !/empty/.test(e.getAttribute('aria-label'))).map(e => e.dataset.square).sort().join()) : '';
        q = same.find(x => x.fen && new Chess(x.fen).board().flat().filter(Boolean).map(s => s.square).sort().join() === seen) || q;
      }
      if (n === 1 && SHOTS) await p.screenshot({ path: `${SHOTS}/aca-quiz.png` });
      if (q.choices) await button(question, q.answer).click();
      else if (q.format === 'number') { await question.getByLabel('Your answer').fill(q.answer); await button(question, 'Answer').click(); }
      else if (q.format === 'square') await p.locator(`[data-square="${q.answer}"]`).click();
      else { const m = new Chess(q.fen).move(q.answer); await tap(p, m.from, m.to); if (m.promotion) await p.getByRole('dialog').getByRole('button', { name: { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[m.promotion] }).click(); }
      await question.getByRole('button', { name: /Next question|See the result/ }).click();
    }
    const result = p.getByRole('region', { name: 'Quiz result' });
    check('a whole quiz answered right passes and earns coins', /10 of 10 right. Passed./.test(await result.innerText()) && /You earned \d+ coins/.test(await result.innerText()), await result.innerText());
    await result.getByRole('link', { name: 'Back to the Academy' }).click();
    check('the answers reached the account', await p.getByText('10 of 10 right on the first try').waitFor({ timeout: 15000 }).then(() => true));
  };

  /** Opening it on a phone four times slower than this machine. */
  const speed = async () => {
    const p = await open();
    await p.setViewportSize({ width: 360, height: 800 });
    await p.goto(APP + '/next/play');
    await p.getByRole('button', { name: /^Find a match|Sign in/ }).first().waitFor({ timeout: 30000 });
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await p.evaluate(() => { window.__long = []; new PerformanceObserver(l => window.__long.push(...l.getEntries().map(e => Math.round(e.duration)))).observe({ type: 'longtask' }); });
    await p.getByRole('navigation').getByRole('link', { name: 'Academy' }).last().click();
    await p.getByRole('heading', { name: 'Lessons' }).waitFor({ timeout: 30000 });
    await p.waitForTimeout(1500);
    const long = await p.evaluate(() => window.__long);
    console.log(`Long tasks at 4x slowdown (ms): ${long.join(', ') || 'none'}`);
    check('no task over 200 ms when the Academy opens', Math.max(0, ...long) <= 200, long.join());
  };
  try {
    await speed();
    for (const r of await Promise.allSettled([visitor(), account()])) if (r.status === 'rejected') check('finished', false, r.reason.message.split('\n').slice(0, 5).join(' '));
    check('no page errors', !errors.length, errors.join(' | '));
  } catch (e) {
    check('finished', false, e.message.split('\n').slice(0, 5).join(' '));
  } finally {
    await browser.close();
    console.log(`${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
