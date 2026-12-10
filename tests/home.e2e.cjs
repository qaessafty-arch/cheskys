// End-to-end checks of the Home dashboard and screen routing in a real browser:
// Home as the entry point, addresses for every screen, Back/Forward, deep links,
// refresh, resuming a game against the bot, sign-in, and reopening online matches.
//
// Needs, all local (the real Firebase hosts are blocked):
//   1. Firebase emulators: auth on 9099, firestore on 8085, loaded with firestore.rules
//   2. The dev server against them:
//      VITE_USE_FIREBASE_EMULATORS=true npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/home.e2e.cjs [suite,suite]   (screenshots go to E2E_OUT)
const { chromium } = require('playwright');
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
const OUT = process.env.E2E_OUT || require('os').tmpdir() + '/cheskys-home-e2e';
require('fs').mkdirSync(OUT, { recursive: true });
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;
const only = process.argv[2] ? process.argv[2].split(',') : null;

let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra && !ok ? ' :: ' + extra : '')); };

const toValue = v => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(toValue) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
async function patch(path, fields) {
  const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await fetch(`${FS}/${path}?${mask}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toValue(v)])) }) });
  if (!r.ok) throw new Error('patch ' + path + ' ' + r.status + ' ' + await r.text());
}

async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 390, height: 844 }, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
}
const settle = (page, ms = 2500) => page.waitForTimeout(ms);
const path = page => { const u = new URL(page.url()); return u.pathname + u.search; };
const has = (page, sel) => page.locator(sel).count().then(n => n > 0);
const boardShown = page => has(page, '[aria-label="Game board"]');
const go = async (page, p) => { await page.goto(APP + p, { waitUntil: 'load' }); await settle(page); };
const clickTab = (page, label) => page.evaluate(l => {
  const bar = document.querySelector('.app-tab-bar') && getComputedStyle(document.querySelector('.app-tab-bar')).display !== 'none' ? '.app-tab-bar' : '.app-nav-bar';
  const b = [...document.querySelectorAll(bar + ' button')].find(x => x.innerText.trim() === l); b?.click(); return !!b;
}, label);
// Closes the new-game dialog with its close button (the first button beside its title).
async function closeNewGame(page) {
  const title = page.locator('h2:has-text("Start New Match")');
  if (await title.count()) { await title.locator('xpath=..').locator('button').first().click(); await page.waitForTimeout(600); }
}
async function signIn(page, uid, name, email) {
  await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 20000 });
  await page.evaluate(([u, n, e]) => window.__emulatorGoogleSignIn(u, n, e), [uid, name, email]);
  await page.waitForTimeout(3000);
  // The emulator gives the account its own uid (the Google id is only the provider's).
  return page.evaluate(async () => (await import('/src/utils/firebase.ts')).auth.currentUser?.uid);
}

const suites = {};

// Opening the app lands on Home, never on a game, and the engine stays unloaded.
suites.entry = async browser => {
  const { ctx, page, errors } = await newPage(browser);
  await go(page, '/');
  check('/ shows the dashboard', await has(page, '[data-testid=home-dashboard]'));
  check('/ shows no game board', !(await boardShown(page)));
  check('/ address stays /', path(page) === '/', path(page));
  const engine = await page.evaluate(() => performance.getEntriesByType('resource').some(r => /engine\.worker/.test(r.name)));
  check('engine worker not loaded on Home', !engine);
  const three = await page.evaluate(() => performance.getEntriesByType('resource').some(r => /three\.module|SpatialBoard/.test(r.name)));
  check('3D code not loaded on Home', !three);
  const tabs = await page.$$eval('.app-tab-bar button', bs => bs.map(b => b.innerText.trim()));
  check('tab bar: Home Play Puzzles Learn Watch Profile', JSON.stringify(tabs) === JSON.stringify(['Home', 'Play', 'Puzzles', 'Learn', 'Watch', 'Profile']), JSON.stringify(tabs));
  await page.reload({ waitUntil: 'load' }); await settle(page);
  check('refresh on Home stays on Home', path(page) === '/' && await has(page, '[data-testid=home-dashboard]'));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// Every screen has an address that survives a refresh; unknown addresses are 404.
suites.deeplinks = async browser => {
  const { ctx, page, errors } = await newPage(browser);
  const screens = ['/play', '/ai', '/local', '/watch', '/puzzles', '/practice', '/daily', '/analysis', '/learn', '/tournaments', '/leaderboard', '/profile', '/login', '/room', '/history'];
  for (const p of screens) {
    await go(page, p);
    const sys = await has(page, '.sys-root[data-state]');
    check(`${p} opens its screen`, path(page) === p && !sys, `${path(page)} sys=${sys}`);
    check(`${p} is not Home`, !(await has(page, '[data-testid=home-dashboard]')));
    await page.reload({ waitUntil: 'load' }); await settle(page);
    check(`${p} survives refresh`, path(page) === p, path(page));
  }
  await go(page, '/nope');
  check('/nope is a 404 page', await has(page, '.sys-root[data-state="not-found"]'));
  await go(page, '/match');
  check('/match without an id goes to the lobby', path(page) === '/play', path(page));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// Back/Forward move between screens; tiles and Play Now go where they say.
suites.history = async browser => {
  const { ctx, page, errors } = await newPage(browser);
  await go(page, '/');
  await clickTab(page, 'Play'); await settle(page, 1200);
  check('Play tab -> /play', path(page) === '/play', path(page));
  await clickTab(page, 'Watch'); await settle(page, 1200);
  check('Watch tab -> /watch', path(page) === '/watch', path(page));
  await clickTab(page, 'Puzzles'); await settle(page, 1200);
  check('Puzzles tab -> /puzzles', path(page) === '/puzzles', path(page));
  await page.goBack(); await settle(page, 1200);
  check('Back -> /watch', path(page) === '/watch', path(page));
  await page.goBack(); await settle(page, 1200);
  check('Back -> /play', path(page) === '/play', path(page));
  await page.goBack(); await settle(page, 1200);
  check('Back -> / (Home)', path(page) === '/' && await has(page, '[data-testid=home-dashboard]'), path(page));
  await page.goForward(); await settle(page, 1200);
  check('Forward -> /play', path(page) === '/play', path(page));
  await clickTab(page, 'Home'); await settle(page, 1200);
  check('Home tab -> /', path(page) === '/' && !(await boardShown(page)));

  await page.click('[data-testid=home-play-now]'); await settle(page, 2000);
  check('Play Now opens the lobby', path(page) === '/play', path(page));
  check('Play Now starts no game', !(await boardShown(page)) && !/\/match/.test(path(page)));
  await page.goBack(); await settle(page, 1200);

  for (const [tile, want] of [['online', '/play'], ['puzzles', '/puzzles'], ['learn', '/learn'], ['tournaments', '/tournaments']]) {
    await page.click(`[data-testid=home-tile-${tile}]`); await settle(page, 1500);
    check(`tile ${tile} -> ${want}`, path(page) === want, path(page));
    await page.goBack(); await settle(page, 1200);
  }
  await page.click('[data-testid=home-tile-ai]'); await settle(page, 2000);
  check('Play vs AI -> /ai', path(page) === '/ai', path(page));
  check('Play vs AI shows the board', await boardShown(page));
  check('Play vs AI asks for a bot first', await page.getByText('Start New Match').first().isVisible().catch(() => false));
  await closeNewGame(page);
  await page.goBack(); await settle(page, 1200);
  check('Back from the game -> Home', path(page) === '/' && !(await boardShown(page)));
  await page.click('[data-testid=home-daily]'); await settle(page, 1500);
  check('Daily puzzle row -> /daily', path(page) === '/daily', path(page));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// A bot game in progress survives a refresh and is offered back, with its settings.
suites.resume = async browser => {
  const { ctx, page, errors } = await newPage(browser, { viewport: { width: 1440, height: 900 } });
  await go(page, '/');
  await page.click('[data-testid=home-tile-ai]'); await settle(page, 1500);
  await closeNewGame(page);
  await page.click('#square-e2'); await page.click('#square-e4');
  await page.waitForTimeout(4000); // the bot replies
  const saved = await page.evaluate(() => sessionStorage.getItem('cheskys_local_game_v1'));
  const savedGame = saved ? JSON.parse(saved) : null;
  check('a move saves the game for this tab', !!savedGame && savedGame.moves.length >= 1, saved);
  check('the save holds no account data', !!saved && !/uid|email|token|displayName/i.test(saved));
  await page.reload({ waitUntil: 'load' }); await settle(page, 3000);
  check('refresh keeps /ai', path(page) === '/ai', path(page));
  check('refresh offers to continue', await has(page, '[data-testid=resume-game-prompt]'));
  const pieces = await page.$$eval('.chess-board-piece', ps => ps.map(p => p.getAttribute('data-square')).sort().join(','));
  check('refresh does not start a new bot game by itself', !/e4/.test(pieces) && /e2/.test(pieces), pieces);
  await page.click('[data-testid=resume-game-prompt] button:has-text("Continue")'); await settle(page, 1500);
  const e4 = await page.locator('[data-square="e4"][data-piece-color="w"]').count();
  check('Continue restores the moves', e4 === 1);
  check('the prompt closes', !(await has(page, '[data-testid=resume-game-prompt]')));

  // Home while a game is on: the tile says so, and coming back keeps the game.
  await clickTab(page, 'Home'); await settle(page, 1200);
  check('Home tile offers to resume', /resume/i.test(await page.locator('[data-testid=home-tile-ai]').innerText()));
  await page.click('[data-testid=home-tile-ai]'); await settle(page, 1500);
  check('back in the same game', (await page.locator('[data-square="e4"][data-piece-color="w"]').count()) === 1);

  // A tampered save is dropped, not half-restored.
  await clickTab(page, 'Home'); await settle(page, 800); // off the game screen, leaving saves nothing over the test's value
  await page.evaluate(() => sessionStorage.setItem('cheskys_local_game_v1', JSON.stringify({ v: 1, mode: 'ai', botId: 'x', timeControl: { id: 't', name: 't', initialSeconds: 60, incrementSeconds: 0, category: 'blitz' }, playerColor: 'w', moves: [{ from: 'e2', to: 'e5' }], whiteTime: 60, blackTime: 60, savedAt: Date.now() })));
  await page.goto(APP + '/ai', { waitUntil: 'load' }); await settle(page, 2500);
  check('an illegal saved game is not offered', !(await has(page, '[data-testid=resume-game-prompt]')));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// Signing in opens Home with the account's own numbers; /login is not kept for a signed-in player.
suites.auth = async browser => {
  const { ctx, page, errors } = await newPage(browser);
  const gid = 'home-e2e-' + Date.now().toString(36);
  await go(page, '/login');
  const uid = await signIn(page, gid, 'Ren Barzani', `${gid}@example.com`);
  await settle(page, 2000);
  check('sign-in lands on Home', path(page) === '/' && await has(page, '[data-testid=home-dashboard]'), path(page));
  check('Home greets the player by name', /Ren Barzani/.test(await page.locator('.home-hero__name').innerText().catch(() => '')));
  await patch(`users/${uid}`, { wins: 7, losses: 4, draws: 2, gamesPlayed: 13, elo: 812 });
  await page.reload({ waitUntil: 'load' }); await settle(page, 4000);
  const stats = await page.$$eval('[data-testid=home-stats] dd', ds => ds.map(d => d.innerText.trim()));
  check('stats are the account counters', JSON.stringify(stats) === JSON.stringify(['13', '7', '4', '2']), JSON.stringify(stats));
  check('the history mismatch is explained', await has(page, '[data-testid=home-stats-note]'));
  check('rating comes from the account', /812/.test(await page.locator('.home-hero__rating').innerText().catch(() => '')));
  await go(page, '/login');
  check('/login while signed in -> Home', path(page) === '/', path(page));
  await page.goBack(); await settle(page, 1200);
  check('the login page is not left in history', path(page) !== '/login', path(page));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// A match address reopens only for a player in it, and only while it is going on.
suites.match = async browser => {
  const { ctx, page, errors } = await newPage(browser, { viewport: { width: 1440, height: 900 } });
  const gid = 'home-e2e-m-' + Date.now().toString(36);
  await go(page, '/');
  const uid = await signIn(page, gid, 'Match Player', `${gid}@example.com`);
  const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const player = u => ({ uid: u, displayName: u, elo: 800 });
  const base = { fen, pgn: '1. e4', moves: ['e4'], createdAt: new Date().toISOString(), timeControl: { id: 'blitz5', name: '5+0', initialSeconds: 300, incrementSeconds: 0, category: 'blitz' }, whiteTime: 300, blackTime: 300 };
  const mine = 'mine' + Date.now().toString(36), theirs = 'theirs' + Date.now().toString(36), over = 'over' + Date.now().toString(36);
  await patch(`online_matches/${mine}`, { ...base, id: mine, code: mine, status: 'active', hostId: uid, guestId: 'other-1', whiteId: uid, blackId: 'other-1', whitePlayer: player(uid), blackPlayer: player('other-1') });
  await patch(`online_matches/${theirs}`, { ...base, id: theirs, code: theirs, status: 'active', hostId: 'other-1', guestId: 'other-2', whiteId: 'other-1', blackId: 'other-2', whitePlayer: player('other-1'), blackPlayer: player('other-2') });
  await patch(`online_matches/${over}`, { ...base, id: over, code: over, status: 'completed', hostId: uid, guestId: 'other-1', whiteId: uid, blackId: 'other-1', whitePlayer: player(uid), blackPlayer: player('other-1') });

  await go(page, `/match?id=${mine}`); await settle(page, 4000);
  check('own active match reopens', path(page) === `/match?id=${mine}`, path(page));
  await page.reload({ waitUntil: 'load' }); await settle(page, 5000);
  check('own match survives refresh', path(page) === `/match?id=${mine}`, path(page));
  await go(page, `/match?id=${theirs}`); await settle(page, 5000);
  check('someone else\'s match -> lobby', path(page) === '/play', path(page));
  await go(page, `/match?id=${over}`); await settle(page, 5000);
  check('a finished match -> lobby', path(page) === '/play', path(page));
  await go(page, `/match?id=${theirs}&watch=1`); await settle(page, 5000);
  check('watching someone else\'s match is allowed', path(page) === `/match?id=${theirs}&watch=1`, path(page));
  // Back out of a match returns to the screen before it; Forward reopens the match.
  await go(page, '/'); await go(page, `/match?id=${mine}`); await settle(page, 4000);
  await page.goBack(); await settle(page, 1500);
  check('Back from a match returns to the previous screen', path(page) === '/', path(page));
  await page.goForward(); await settle(page, 4000);
  check('Forward reopens the same match', path(page) === `/match?id=${mine}`, path(page));
  check('Forward match opens without an error', await page.locator('text=Match not found').count() === 0);
  await go(page, '/match?id=bad%20id!');
  check('a malformed id -> lobby', path(page) === '/play', path(page));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// Back and Forward: a dialog opened on one screen does not survive Back, the next
// screen is usable straight away, and the same action gives the same result however
// the screen was reached (tab, tile, Back, Forward).
suites.navigation = async browser => {
  const { ctx, page, errors } = await newPage(browser);
  await page.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const dialogs = () => page.locator('.fixed.inset-0.z-50').count();
  await go(page, '/');
  await page.locator('[data-testid=home-tile-ai]').click();
  await settle(page, 1200);
  check('vs AI opens the New Game dialog on /ai', /\/ai$/.test(path(page)) && await dialogs() > 0, path(page));
  await page.goBack(); await settle(page, 1200);
  check('Back with a dialog open closes the dialog and stays on /ai', /\/ai$/.test(path(page)) && await dialogs() === 0, path(page));
  await page.goBack(); await settle(page, 1200);
  check('the next Back returns to Home', path(page) === '/', path(page));
  await page.locator('[data-testid=home-tile-online]').click({ timeout: 4000 }).catch(() => {});
  await settle(page, 1200);
  check('Play Online works after Back', path(page) === '/play', path(page));
  await page.goBack(); await settle(page, 1200);
  check('Back from /play returns to Home', path(page) === '/', path(page));
  await page.goForward(); await settle(page, 1200);
  check('Forward returns to /play', path(page) === '/play', path(page));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// Layouts: no sideways scrolling and the tab bar never covers the last section.
suites.layout = async browser => {
  for (const [w, h] of [[360, 740], [390, 844], [430, 932], [768, 1024], [1440, 900]]) {
    const { ctx, page, errors } = await newPage(browser, { viewport: { width: w, height: h } });
    await go(page, '/');
    const info = await page.evaluate(() => {
      const main = document.querySelector('main');
      main.scrollTop = main.scrollHeight; window.scrollTo(0, document.documentElement.scrollHeight);
      for (const el of document.querySelectorAll('*')) if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight;
      const last = [...document.querySelectorAll('.home-panel')].pop()?.getBoundingClientRect();
      const bar = document.querySelector('.app-tab-bar');
      const barTop = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : window.innerHeight;
      return { overflow: document.documentElement.scrollWidth > window.innerWidth + 1, lastBottom: last?.bottom ?? 0, barTop };
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/home-${w}.png`, fullPage: false });
    check(`[${w}] no horizontal scroll`, !info.overflow);
    check(`[${w}] tab bar does not cover content`, info.lastBottom <= info.barTop + 1, JSON.stringify(info));
    check(`[${w}] no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
};

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  for (const [name, run] of Object.entries(suites)) {
    if (only && !only.includes(name)) continue;
    console.log(`\n== ${name}`);
    try { await run(browser); } catch (e) { check(`${name} ran`, false, e.message); }
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log(failures.join('\n')); process.exit(1); }
})();
