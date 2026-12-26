// The puzzle race, played in a real browser: it reads the board, finds the puzzle and plays the answer.
// Needs the dev server:  npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/puzzle-race.e2e.cjs [part ...]
const { chromium } = require('playwright');
const { Chess } = require('chess.js');
const fs = require('fs'), path = require('path');
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174', SHOTS = process.env.E2E_SHOTS;
const BANK = new Map(fs.readFileSync(path.join(__dirname, '../src/data/racePuzzles.ts'), 'utf8').split('\n').filter(l => /^[^|]+\|[^|]+\|[^|]+\|\d+$/.test(l)).map(l => { const [fen, moves] = l.split('|'); return [fen.split(' ')[0], { fen, moves: moves.split(' ') }]; }));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}: ${name}${cond ? '' : '  ' + extra}`); };
async function open(b, { vp = { width: 1366, height: 768 }, lang = 'en', clock = false, reduced = false, at = '/race', bank = null } = {}) {
  const c = await b.newContext({ viewport: vp, bypassCSP: true, hasTouch: vp.width < 700, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await c.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
  await c.addInitScript(l => { sessionStorage.setItem('chess_username_later', '1'); localStorage.setItem('app_language', l); }, lang);
  // Only some of the puzzles, so that a race goes through every one of them
  if (bank) await c.route(/\/data\/racePuzzles\.ts/, async r => {
    const res = await r.fetch(); let n = 0;
    await r.fulfill({ response: res, body: (await res.text()).split('\n').filter(l => !/^[^|]+\|[^|]+\|[^|]+\|\d+$/.test(l) || bank(n++)).join('\n') });
  });
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  if (clock) await p.clock.install();
  await p.goto(APP + at, { waitUntil: 'load' });
  return { c, p, errs };
}
const shot = (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/race-${n}.png` });
const phase = (p, name) => p.locator(`[data-testid=puzzle-race][data-phase=${name}]`).waitFor({ timeout: 40000 });
const solved = async p => Number(await p.locator('[data-testid=race-solved]').innerText());
const LETTER = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
/** The piece placement on the screen, as the first field of a FEN. */
const placement = p => p.evaluate(L => {
  let out = '';
  for (let r = 8; r > 0; r--) {
    let gap = 0;
    for (const f of 'abcdefgh') {
      const says = (document.querySelector(`.race-board [aria-label^="${f}${r},"]`)?.getAttribute('aria-label') || '').toLowerCase();
      const m = /(white|black) (pawn|knight|bishop|rook|queen|king)/.exec(says);
      if (!m) { gap++; continue; }
      if (gap) out += gap; gap = 0;
      out += m[1] === 'white' ? L[m[2]].toUpperCase() : L[m[2]];
    }
    if (gap) out += gap;
    if (r > 1) out += '/';
  }
  return out;
}, LETTER);
/** The puzzle to solve now. The last one stays up for a moment after a miss, so that is waited out first. */
const puzzle = async p => { for (let i = 0; i < 60; i++) { if (!await p.locator('[data-showing]').count()) { const q = BANK.get(await placement(p)); if (q) return q; } await p.waitForTimeout(50); } throw new Error('unknown position ' + await placement(p)); };
const click = (p, sq) => p.locator(`.race-board [aria-label^="${sq},"]`).first().click();
async function solve(p) {
  const q = await puzzle(p), g = new Chess(q.fen), before = await solved(p);
  for (let i = 0; i < q.moves.length; i += 2) {
    const m = g.move(q.moves[i]); await click(p, m.from); await click(p, m.to);
    if (q.moves[i + 1]) { g.move(q.moves[i + 1]); const want = g.fen().split(' ')[0]; for (let k = 0; k < 60 && await placement(p) !== want; k++) await p.waitForTimeout(50); }
  }
  // The last puzzle ends the race, and its score is on the result
  const now = async () => (await p.locator('[data-phase=over]').count() ? Number(await p.locator('.race-result strong').innerText()) : solved(p));
  for (let k = 0; k < 60 && await now() === before; k++) await p.waitForTimeout(50);
  return await now() === before + 1;
}
async function miss(p) {
  const q = await puzzle(p), g = new Chess(q.fen);
  const m = g.moves({ verbose: true }).find(x => x.san !== q.moves[0] && !x.san.endsWith('#') && !x.promotion);
  await click(p, m.from); await click(p, m.to); await p.locator('[data-showing=wrong]').waitFor({ timeout: 4000 });
  return q;
}

const parts = {
  async play(b) {
    const { c, p, errs } = await open(b, { at: '/puzzles' });
    await p.locator('[data-testid=open-race]').click({ timeout: 40000 }); await phase(p, 'start');
    ok('the Puzzles page leads to the race, at its own address', new URL(p.url()).pathname.endsWith('/race'));
    await shot(p, 'start');
    await p.getByRole('radio', { name: /No clock/ }).focus(); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowDown');
    ok('the race is chosen with the keyboard', await p.getByRole('radio', { name: /No clock/ }).isChecked());
    await p.locator('[data-testid=race-start]').click(); await phase(p, 'run');
    let all = true; for (let i = 0; i < 9; i++) all = await solve(p) && all;
    ok('nine puzzles solved in a row on the board', all && await solved(p) === 9);
    await shot(p, 'run');
    const q = await miss(p);
    ok('a wrong move is named and the right one shown', (await p.locator('.race-goal').innerText()).includes(q.moves[0]));
    ok('it stays off the board', await placement(p) === q.fen.split(' ')[0]);
    await shot(p, 'wrong');
    ok('one miss is marked', await p.locator('.race-misses [data-on]').count() === 1);
    ok('the next puzzle can be solved after a miss', await solve(p));
    await miss(p); await p.locator('[data-showing]').waitFor({ state: 'detached' }); await miss(p);
    await phase(p, 'over');
    ok('the third miss ends the race with the score', /^10\b/.test((await p.locator('.race-result h1').innerText()).trim()) && /new best/.test(await p.locator('.race-result__facts').innerText()));
    ok('the score takes the focus', await p.evaluate(() => document.activeElement?.tagName) === 'H1');
    ok('the three missed are listed', await p.locator('.race-missed li').count() === 3);
    await p.locator('.race-missed li button').first().click();
    ok('an answer can be opened', (await p.locator('.race-answer').innerText()).startsWith(q.moves[0]));
    await p.waitForTimeout(300); await shot(p, 'over');
    await p.locator('[data-testid=race-again]').click(); await phase(p, 'run');
    ok('racing again starts from nothing', await solved(p) === 0 && await p.locator('.race-misses [data-on]').count() === 0);
    await p.getByRole('button', { name: 'End race' }).click(); await phase(p, 'over');
    ok('a race can be ended by hand, and the best stands', /Your best for No clock is 10/.test(await p.locator('.race-result__facts').innerText()));
    await p.reload(); await phase(p, 'start');
    ok('the best is there after a reload', /Your best: 10/.test(await p.locator('.race-kinds').innerText()));
    ok('no page errors', !errs.length, errs.join(' | '));
    await c.close();
  },
  // Every puzzle there is, played on the board, in three races side by side
  async every(b) {
    const of = 3;
    await Promise.all(Array.from({ length: of }, async (_, k) => {
      const { c, p, errs } = await open(b, { reduced: true, bank: n => n % of === k }), stuck = [];
      await p.getByRole('radio', { name: /No clock/ }).check({ timeout: 40000 }); await p.locator('[data-testid=race-start]').click(); await phase(p, 'run');
      let n = 0;
      while (await p.locator('[data-phase=run]').count() && stuck.length < 3) {
        const q = await puzzle(p);
        if (await solve(p)) n++; else { stuck.push(`${q.fen} ${q.moves}`); break; }
        await p.locator('[data-showing]').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
      }
      ok(`race ${k + 1} of ${of}: every puzzle can be solved on the board`, !stuck.length && n >= Math.floor(BANK.size / of) && !errs.length, `${n} solved, stuck on ${stuck}`);
      await c.close();
    }));
  },
  async clock(b) {
    const { c, p, errs } = await open(b, { clock: true });
    await p.locator('[data-testid=race-start]').waitFor({ timeout: 40000 }); await p.locator('[data-testid=race-start]').click(); await phase(p, 'run');
    await p.clock.runFor(60_000);
    ok('the clock runs down', /^(1:59|2:00)$/.test(await p.locator('.race-clock dd').innerText()), await p.locator('.race-clock dd').innerText());
    await p.clock.runFor(112_500);
    ok('the last seconds stand out', await p.locator('.race-clock[data-low]').count() === 1 && /^0:0\d\.\d$/.test(await p.locator('.race-clock dd').innerText()));
    await p.clock.runFor(9_000); await phase(p, 'over');
    ok('the race ends when time is up', /Time is up/.test(await p.locator('.race-result__why').innerText()));
    ok('no page errors', !errs.length, errs.join(' | '));
    await c.close();
  },
  // News from the team waits while a race is on, so the board keeps its room
  async news(b) {
    const { c, p } = await open(b); await p.locator('[data-testid=race-start]').waitFor({ timeout: 40000 });
    await p.evaluate(() => { const d = document.createElement('div'); d.className = 'sys-news'; d.innerHTML = '<p>Club night on Friday</p>'; document.querySelector('main').prepend(d); });
    const strip = p.locator('.sys-news'), before = await strip.isVisible();
    await p.locator('[data-testid=race-start]').click(); await phase(p, 'run'); await p.waitForTimeout(300);
    ok('news makes way for the board', before && !await strip.isVisible() && await p.evaluate(() => document.querySelector('.race-board').getBoundingClientRect().bottom <= innerHeight));
    await p.getByRole('button', { name: 'End race' }).click(); await phase(p, 'over');
    ok('and is back after the race', await strip.isVisible());
    await c.close();
  },
  async sizes(b) {
    for (const [w, h, lang] of [[320, 640, 'en'], [360, 800, 'ckb'], [412, 915, 'kmr'], [844, 390, 'en'], [768, 1024, 'ar'], [1920, 1080, 'en']]) {
      const { c, p, errs } = await open(b, { vp: { width: w, height: h }, lang, reduced: w === 412 }), at = `${w}x${h} ${lang}`;
      const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
      await p.locator('[data-testid=race-start]').waitFor({ timeout: 40000 });
      const start = await fits(); await p.locator('[data-testid=race-start]').click(); await phase(p, 'run'); await p.waitForTimeout(500);
      const seen = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), b = r('.race-board'), c = r('.race-clock'); return b.width > 180 && b.bottom <= innerHeight + 1 && c.top >= 0 && c.bottom <= innerHeight; });
      ok(`${at}: the whole board and the clock are on the screen`, seen);
      ok(`${at}: nothing runs off the side`, start && await fits());
      await shot(p, `${w}-run`); await p.locator('.race-end').click(); await phase(p, 'over');
      const small = await p.locator('[data-testid=puzzle-race] button').evaluateAll(els => els.filter(e => e.getBoundingClientRect().height < 43.5).length);
      ok(`${at}: the result fits and every button is big enough`, await fits() && !small && !errs.length, `${small} ${errs}`);
      await c.close();
    }
  },
};
(async () => {
  const b = await chromium.launch(), want = process.argv.slice(2);
  for (const [name, f] of Object.entries(parts)) if (!want.length || want.includes(name)) { try { await f(b); } catch (e) { ok(name, false, e.message.split('\n')[0]); } }
  await b.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
