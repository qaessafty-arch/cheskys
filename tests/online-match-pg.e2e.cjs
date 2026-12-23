// Online games kept in Render Postgres (MATCH_STORE=postgres), end to end: two browsers play one
// game through the real server, and the game record lives in live_docs, not Firestore.
//   - each move is saved by the server in Postgres with a version; the other board shows it live
//   - the browsers never read or write the game in Firestore
//   - a player who writes a result or a position through the Postgres API is refused
//   - forged socket results change nothing
//   - the server is restarted mid-game; play carries on from the record in Postgres
//   - a resignation is saved and both players see the end
// Needs the Firebase emulators (auth 9099, firestore 8085) and a throwaway Postgres in
// TEST_DATABASE_URL (it is wiped). This script starts and restarts the server on E2E_PORT.
// Run: TEST_DATABASE_URL=postgres://... node tests/online-match-pg.e2e.cjs
const { spawn } = require('node:child_process');
const path = require('node:path');
const { chromium } = require('playwright');
const { Pool } = require('pg');

const PORT = Number(process.env.E2E_PORT || 3100);
const APP = `http://127.0.0.1:${PORT}`;
const DB_URL = process.env.TEST_DATABASE_URL;
const FS = 'http://127.0.0.1:8085/v1/projects/gen-lang-client-0785877481/databases/ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a/documents';
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra && !ok ? ' :: ' + extra : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 15000, step = 250) {
  const end = Date.now() + ms; let last;
  while (Date.now() < end) { last = await fn(); if (last) return last; await sleep(step); }
  return last;
}

if (!DB_URL) { console.log('online-match-pg: skipped (set TEST_DATABASE_URL to a throwaway database)'); process.exit(0); }
const pool = new Pool({ connectionString: DB_URL, ssl: false });
// null until the server has created the tables (it migrates as it starts).
const readDoc = async (p) => (await pool.query('SELECT data FROM live_docs WHERE path = $1', [p]).catch(() => ({ rows: [] }))).rows[0]?.data ?? null;

let server = null;
const RUN_SECRET = Math.random().toString(36).slice(2);
async function startServer() {
  server = spawn('npx', ['tsx', 'server.ts'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env, PORT: String(PORT), FIRESTORE_EMULATOR_HOST: '127.0.0.1:8085', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      VITE_USE_FIREBASE_EMULATORS: 'true', SESSION_CHECK_TTL_MS: '200', SESSION_SECRET: 'e2e-only-session-secret-' + RUN_SECRET,
      DATABASE_URL: DB_URL, PGSSL: 'disable', MATCH_STORE: 'postgres', COPY_FROM_FIRESTORE: '', RATINGS_TO_POSTGRES: '1', VITE_PG_GAMES: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'], detached: true,
  });
  server.log = '';
  server.stdout.on('data', d => { server.log += d; });
  server.stderr.on('data', d => { server.log += d; });
  const up = await waitFor(async () => { try { return (await fetch(APP + '/api/health')).ok; } catch { return false; } }, 90000, 500);
  if (!up) throw new Error('server did not start:\n' + server.log.slice(-2000));
}
async function stopServer() {
  if (!server) return;
  const s = server; server = null;
  try { process.kill(-s.pid, 'SIGKILL'); } catch {}
  await waitFor(async () => { try { await fetch(APP + '/api/health'); return false; } catch { return true; } }, 15000, 250);
}

const firestoreGameCalls = [];
async function player(browser, uid, name, email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.route('https://stickers.test/**', r => r.fulfill({ contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><circle cx="48" cy="48" r="44" fill="#f5c453"/><circle cx="34" cy="40" r="6"/><circle cx="62" cy="40" r="6"/><path d="M28 58q20 22 40 0" fill="none" stroke="#000" stroke-width="5"/></svg>' }));
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  // The dev tool (Vite) reloads the page when its server returns; the live site has no such thing.
  // Without this, the restart below tests that reload instead of the game's own reconnect.
  await ctx.addInitScript(() => {
    const Real = window.WebSocket;
    window.WebSocket = new Proxy(Real, {
      construct(target, args) {
        if (![].concat(args[1] || []).some(p => /^vite/.test(p))) return new target(...args);
        const idle = new EventTarget(); // looks open, never closes
        return Object.assign(idle, { readyState: 1, send() {}, close() {} });
      },
    });
  });
  const page = await ctx.newPage();
  page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  page.on('dialog', d => d.accept());
  page.on('request', (r) => {
    const u = r.url();
    if (/127\.0\.0\.1:8085/.test(u) && /online_matches/.test(u + (r.postData() || ''))) firestoreGameCalls.push(u);
  });
  await page.goto(APP + '/', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 30000 });
  const realUid = await page.evaluate(([u, n, e]) => window.__emulatorGoogleSignIn(u, n, e || `${u}@example.com`).then(r => r.user.uid), [uid, name, email]);
  await page.waitForTimeout(3000);
  return { ctx, page, uid: realUid };
}
const squareLabel = (page, sq) => page.locator(`[aria-label^="${sq},"]`).first().getAttribute('aria-label').catch(() => '');
async function playMove(page, from, to) {
  await page.locator(`[aria-label^="${from},"]`).first().click();
  await page.waitForTimeout(250);
  await page.locator(`[aria-label^="${to},"]`).first().click();
}
const emit = (page, event, data) => page.evaluate(async ([e, d]) => {
  const { socketService } = await import('/src/utils/socket.ts');
  socketService.getSocket()?.emit(e, d);
}, [event, data]);
/** A write through the Postgres API with the player's own session cookie: the rules apply. */
const liveWrite = (page, ops) => page.evaluate(async (o) => {
  const r = await fetch('/api/v2/live/write', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ops: o }) });
  return r.status;
}, ops);

(async () => {
  const run = Date.now().toString(36);
  const id = 'PG' + run.toUpperCase();
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    // A finished game that is only in Firestore, from before the switch.
    const oldId = 'FS' + run.toUpperCase();
    const fsr = await fetch(`${FS}/online_matches/${oldId}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { status: { stringValue: 'completed' }, winner: { stringValue: 'w' }, createdAt: { timestampValue: '2026-12-01T10:00:00Z' } } }) });
    if (!fsr.ok) throw new Error('seed firestore ' + fsr.status);
    const st = await fetch(`${FS}/system_configs/stickers`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { id: { stringValue: 'stickers' }, urls: { arrayValue: { values: [1, 2, 3].map(n => ({ stringValue: `https://stickers.test/${n}.svg` })) } } } }) });
    if (!st.ok) throw new Error('seed stickers ' + st.status);
    await startServer();
    check('the server saves games in Postgres', /\[Matches\] Games are saved to Postgres/.test(server.log), server.log.match(/\[Matches\][^\n]*/g)?.join(' | '));
    const copiedOld = await waitFor(() => readDoc(`online_matches/${oldId}`), 30000);
    check('games from Firestore are copied to Postgres at the switch', copiedOld?.status === 'completed' && copiedOld?.createdAt?.__ts === Date.parse('2026-12-01T10:00:00Z'), JSON.stringify(copiedOld) + ' ' + (server.log.match(/\[copy\][^\n]*/g)?.join(' | ') ?? ''));
    const alice = await player(browser, 'pg-alice-' + run, 'Alice');
    const bob = await player(browser, 'pg-bob-' + run, 'Bob');
    const eve = await player(browser, 'pg-eve-' + run, 'Eve');
    const A = alice.uid, B = bob.uid;
    check('the browser build reads games from Postgres', await alice.page.evaluate(async () => (await import('/src/services/pgApi.ts')).pgMatchRecordsEnabled()));

    // The paired lobby record, as the browsers write it: opening position, no server fields.
    const p = (u, n) => ({ uid: u, displayName: n, elo: 1200 });
    await pool.query("INSERT INTO live_docs (path, parent, id, data) VALUES ($1, 'online_matches', $2, $3)", [`online_matches/${id}`, id, {
      id, code: id, status: 'in_progress', fen: START, pgn: '', moves: [], turn: 'w', winner: null,
      hostId: A, guestId: B, whiteId: A, blackId: B, whitePlayer: p(A, 'Alice'), blackPlayer: p(B, 'Bob'),
      timeControl: { id: 'blitz5', name: '5 min', initialSeconds: 300, incrementSeconds: 0, category: 'blitz' },
      whiteSecondsRemaining: 300, blackSecondsRemaining: 300, createdAt: { __ts: Date.now() },
    }]);
    for (const x of [alice, bob, eve]) await x.page.goto(`${APP}/match?id=${id}`, { waitUntil: 'load' });
    await sleep(6000);

    // 1. Two browsers, moves through the server, saved in Postgres.
    await playMove(alice.page, 'e2', 'e4');
    let doc = await waitFor(async () => { const d = await readDoc(`online_matches/${id}`); return d?.serverVersion >= 1 ? d : null; });
    check('Alice\'s move is saved in Postgres with a version', doc?.moves?.join(',') === 'e4' && doc?.turn === 'b' && doc?.serverVersion === 1, JSON.stringify(doc && { m: doc.moves, v: doc.serverVersion }));
    check('Bob\'s board shows Alice\'s move', !!await waitFor(async () => /white pawn/.test(await squareLabel(bob.page, 'e4'))));
    await playMove(bob.page, 'e7', 'e5');
    doc = await waitFor(async () => { const d = await readDoc(`online_matches/${id}`); return d?.moveCount === 2 ? d : null; });
    check('Bob\'s reply is saved (one save per move)', doc?.moves?.join(',') === 'e4,e5' && doc?.serverVersion === 2, JSON.stringify(doc && { m: doc.moves, v: doc.serverVersion }));
    check('Alice\'s board shows Bob\'s move', !!await waitFor(async () => /black pawn/.test(await squareLabel(alice.page, 'e5'))));

    // Stickers from the Command Center, sent in the game chat.
    for (const x of [alice, bob]) await x.page.getByRole('button', { name: /^Chat/ }).last().click();
    await alice.page.getByRole('button', { name: 'Stickers', exact: true }).click();
    check('the sticker tray lists the staff\'s stickers', await waitFor(async () => await alice.page.getByRole('button', { name: /^Send sticker/ }).count() === 3));
    await alice.page.getByRole('button', { name: 'Send sticker 2' }).click();
    const shown = (page, src) => page.locator(`img[alt="Sticker"][src="${src}"]`).count();
    check('Bob sees the sticker in his chat', !!await waitFor(() => shown(bob.page, 'https://stickers.test/2.svg')));
    check('the tray rests after a sticker', await alice.page.getByRole('button', { name: 'Send sticker 1' }).isDisabled());
    if (process.env.E2E_SHOTS) for (const [n, x] of [['alice', alice], ['bob', bob]]) await x.page.screenshot({ path: path.join(process.env.E2E_SHOTS, `stickers-${n}.png`) });
    // A changed client posts a picture of its own: it arrives as a message, never as a picture.
    const badUrl = 'https://stickers.test/not-approved.svg';
    await alice.page.evaluate(async ([m, u, t]) => (await import('/src/services/chatService.ts')).sendInGameMessage(m, { senderUid: u, senderName: 'Alice', text: t, type: 'emote' }), [id, A, badUrl]);
    check('a picture that is not on the list is not shown', !!await waitFor(async () => await bob.page.getByText('Sticker', { exact: true }).count() > 0) && await shown(bob.page, badUrl) === 0);
    for (const x of [alice, bob]) await x.page.getByRole('button', { name: /^Moves/ }).last().click();

    // Watch: a third player finds the game in the list and opens it as a spectator.
    await eve.page.goto(`${APP}/watch`, { waitUntil: 'load' });
    const watchButton = eve.page.getByRole('button', { name: 'Watch Alice against Bob' });
    check('Watch lists the live game', !!await waitFor(async () => await watchButton.count() === 1));
    if (process.env.E2E_SHOTS) await eve.page.screenshot({ path: path.join(process.env.E2E_SHOTS, 'watch-list.png') });
    await watchButton.click();
    check('Watch opens the game as a spectator', !!await waitFor(async () => /[?&]watch=1/.test(eve.page.url()) && await eve.page.getByText('Watching Live').count() > 0), eve.page.url());

    // 2. Forged results.
    const path_ = `online_matches/${id}`;
    check('Bob cannot write a win into the record', await liveWrite(bob.page, [{ op: 'update', path: path_, data: { status: 'resigned', winner: 'b' } }]) === 403);
    check('Alice cannot write a position into the record', await liveWrite(alice.page, [{ op: 'update', path: path_, data: { fen: '8/8/8/8/8/8/8/K6k w - - 0 1' } }]) === 403);
    check('Alice cannot add time to her clock', await liveWrite(alice.page, [{ op: 'update', path: path_, data: { whiteSecondsRemaining: 9999 } }]) === 403);
    check('Eve cannot overwrite the record', await liveWrite(eve.page, [{ op: 'set', path: path_, data: { status: 'aborted' } }]) === 403);
    await emit(bob.page, 'accept_draw', { matchId: id });
    await emit(bob.page, 'resolve_fate', { matchId: id, choice: 'spare' });
    await emit(eve.page, 'resign', { matchId: id });
    await emit(eve.page, 'make_move', { matchId: id, from: 'g1', to: 'f3' });
    await sleep(1500);
    doc = await readDoc(`online_matches/${id}`);
    check('forged socket results change nothing', doc?.status === 'in_progress' && doc?.winner === null && doc?.moveCount === 2, JSON.stringify(doc && { s: doc.status, w: doc.winner, n: doc.moveCount }));

    // 3. Restart mid-game.
    await playMove(alice.page, 'g1', 'f3');
    doc = await waitFor(async () => { const d = await readDoc(`online_matches/${id}`); return d?.moveCount === 3 ? d : null; });
    const saved = { w: doc?.whiteSecondsRemaining, b: doc?.blackSecondsRemaining, v: doc?.serverVersion };
    check('third move saved before the restart', doc?.turn === 'b' && typeof saved.b === 'number');
    check('Bob\'s board shows the third move before the restart', !!await waitFor(async () => /white knight/.test(await squareLabel(bob.page, 'f3')), 8000));
    await stopServer();
    await sleep(4000);
    await startServer();
    await waitFor(async () => /\[Matches\] Restored/.test(server.log), 45000);
    check('the copy runs only once', /online games: already copied/.test(server.log), server.log.match(/\[copy\][^\n]*/g)?.join(' | '));
    check('the restarted server restores the game from Postgres', /Restored [1-9]\d* game/.test(server.log), server.log.match(/\[Matches\][^\n]*/g)?.join(' | ') ?? server.log.slice(-1500));
    const f3Label = await waitFor(async () => { const l = await squareLabel(bob.page, 'f3'); return /white knight/.test(l) ? l : ''; }, 20000) || await squareLabel(bob.page, 'f3');
    check('Bob\'s board still shows the game after the restart', /white knight/.test(f3Label), f3Label);
    await playMove(bob.page, 'b8', 'c6');
    doc = await waitFor(async () => { const d = await readDoc(`online_matches/${id}`); return d?.moveCount === 4 ? d : null; }, 20000);
    check('play continues after the restart', doc?.moves?.join(',') === 'e4,e5,Nf3,Nc6' && doc?.serverVersion > saved.v, JSON.stringify(doc && { m: doc.moves, v: doc.serverVersion }));
    check('White\'s clock is unchanged by the restart', Math.abs((doc?.whiteSecondsRemaining ?? 0) - saved.w) < 0.6, JSON.stringify({ saved: saved.w, now: doc?.whiteSecondsRemaining }));

    // 4. A real result.
    await emit(alice.page, 'resign', { matchId: id });
    doc = await waitFor(async () => { const d = await readDoc(`online_matches/${id}`); return d?.status === 'resigned' ? d : null; });
    check('a resignation is saved in Postgres', doc?.status === 'resigned' && doc?.winner === 'b', JSON.stringify(doc && { s: doc.status, w: doc.winner }));
    check('Bob sees the game end', !!await waitFor(async () => (await bob.page.locator('text=/resigned/i').count()) > 0, 8000));

    // Step 1 of leaving Firestore: the rated result is copied to Postgres with the same numbers.
    const fsUser = async (u) => {
      const r = await fetch(`${FS}/users/${u}`, { headers: { Authorization: 'Bearer owner' } });
      if (!r.ok) return null;
      const f = (await r.json()).fields || {};
      const n = (k) => Number(f[k]?.integerValue ?? f[k]?.doubleValue ?? 0);
      return { elo: n('elo'), games: n('gamesPlayed'), wins: n('wins'), losses: n('losses') };
    };
    const pgUser = async (u) => (await pool.query('SELECT elo_rapid AS elo, games_played AS games, wins, losses FROM users WHERE uid = $1', [u])).rows[0] ?? null;
    check('the server says it copies results to Postgres', /\[ratings\] online results are copied to Postgres/.test(server.log));
    for (const [who, u] of [['Alice', A], ['Bob', B]]) {
      const pair = await waitFor(async () => { const f = await fsUser(u); const g = await pgUser(u); return f && g && f.games === 1 && g.games === 1 ? { f, g } : null; }, 15000);
      check(`${who}'s rated result is in Postgres with the same numbers as Firestore`, !!pair && JSON.stringify(pair.f) === JSON.stringify(pair.g),
        JSON.stringify(pair ?? { f: await fsUser(u), g: await pgUser(u) }));
    }
    // Step 2: the server's leaderboard reads Postgres (VITE_PG_GAMES=1) and lists both players.
    const lb = await waitFor(async () => {
      const r = await fetch(APP + '/api/leaderboard?mode=blitz&scope=global&period=all&page=1&limit=50');
      const j = r.ok ? await r.json() : null;
      return j && j.data?.some(x => x.uid === A) && j.data?.some(x => x.uid === B) ? j : null;
    }, 70000, 2000);
    const rowOf = (u) => lb?.data?.find(x => x.uid === u);
    check('the leaderboard lists both players from Postgres', !!lb && rowOf(A).elo === (await pgUser(A)).elo && rowOf(B).elo === (await pgUser(B)).elo,
      JSON.stringify(lb?.data?.map(x => [x.uid, x.elo])));
    check('the leaderboard ranks the winner first', !!lb && lb.data.findIndex(x => x.uid === B) < lb.data.findIndex(x => x.uid === A));
    check('the browser build reads stats from Postgres', await alice.page.evaluate(async () => (await import('/src/services/pgApi.ts')).pgGamesEnabled()));

    // 5. The admin Command Center sees the games in Postgres.
    const ACT = 'AC' + run.toUpperCase();
    await pool.query("INSERT INTO live_docs (path, parent, id, data) VALUES ($1, 'online_matches', $2, $3)",
      [`online_matches/${ACT}`, ACT, { status: 'in_progress', whitePlayer: p(A, 'Alice'), blackPlayer: p(B, 'Bob'), createdAt: { __ts: Date.now() } }]);
    await pool.query("INSERT INTO live_docs (path, parent, id, data) VALUES ('matchmaking_queue/QT' || $1, 'matchmaking_queue', 'QT' || $1, $2)",
      [run, { status: 'waiting', player: { uid: B } }]);
    // The emulator may hold games from other suites; they are copied in when the server starts.
    const activeNow = Number((await pool.query("SELECT count(*) FROM live_docs WHERE parent = 'online_matches' AND data->>'status' IN ('in_progress', 'active')")).rows[0].count);
    const total = Number((await pool.query("SELECT count(*) FROM live_docs WHERE parent = 'online_matches'")).rows[0].count);
    const dev = await player(browser, 'pg-founder-' + run, 'Founder', process.env.E2E_FOUNDER_EMAIL || 'qaessafty@gmail.com');
    const adm = await dev.page.evaluate(async ([a, id]) => {
      const probes = await import('/src/admin/probes.ts');
      const mod = await import('/src/admin/moderation.ts');
      const det = await import('/src/admin/detectors.ts');
      const ex = await import('/src/admin/exports.ts');
      const dbs = await import('/src/services/databaseService.ts');
      const counts = await probes.loadCounts();
      const mine = await mod.listPlayerMatches(a);
      const scan = await det.loadScanData();
      const def = ex.EXPORTS.find(e => e.id === 'matches');
      const n = await ex.countRecords(def);
      const browse = await dbs.getCollectionDocuments('online_matches', 50);
      return { active: counts.activeMatches, waiting: counts.waitingInQueue, mine: mine.map(m => m.id + ':' + m.status), scan: scan.matches.map(m => m.id), n, browse: browse.map(d => d.id), browseFen: browse.find(d => d.id === id)?.data?.fen };
    }, [A, id]);
    check('admin overview counts live games and the queue from Postgres', activeNow >= 1 && adm.active === activeNow && adm.waiting === 1, JSON.stringify({ activeNow, ...adm }));
    check('admin player page lists the player\'s games', adm.mine.includes(id + ':resigned') && adm.mine.some(x => x.startsWith(ACT)), JSON.stringify(adm.mine));
    check('admin security scan reads the games', adm.scan.includes(id) && adm.scan.includes(ACT), JSON.stringify(adm.scan));
    check('admin export counts every game', adm.n === total, JSON.stringify({ n: adm.n, total }));
    check('admin database browser shows the games with their position', adm.browse.includes(id) && typeof adm.browseFen === 'string', JSON.stringify(adm.browse));
    await dev.page.goto(APP + '/developer/command-center', { waitUntil: 'load' });
    await dev.page.waitForSelector('.cc-nav', { timeout: 20000 }).catch(() => {});
    await dev.page.locator('.cc-nav button', { hasText: 'Database' }).first().click({ force: true });
    await dev.page.locator('button', { hasText: 'Count documents' }).first().click();
    const row = await waitFor(async () => {
      const t = await dev.page.locator('tr', { has: dev.page.locator('td.mono', { hasText: /^online_matches/ }) }).first().innerText().catch(() => '');
      return /\d/.test(t) ? t : '';
    }, 20000);
    check('Command Center Database section counts the games in Postgres', new RegExp('\\b' + total + '\\b').test(row || '') && /Postgres/.test(row || ''), row);
    await dev.page.screenshot({ path: path.join(require('os').tmpdir(), 'cc-database-pg.png') }).catch(() => {});
    dev.page.errors.length = 0;

    // 6. Firestore was never used for the game.
    check('the browsers never touched the game in Firestore', firestoreGameCalls.length === 0, firestoreGameCalls.slice(0, 3).join(' | '));
    const errs = [alice, bob, eve].flatMap(x => x.page.errors);
    check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  } catch (e) {
    fail++; failures.push('crashed: ' + (e?.stack || e));
    console.log('CRASH', e?.stack || e, server?.log?.slice(-1500));
  } finally {
    await browser.close();
    await stopServer();
    await pool.end();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) console.log(failures.join('\n'));
  process.exit(fail ? 1 : 0);
})();
