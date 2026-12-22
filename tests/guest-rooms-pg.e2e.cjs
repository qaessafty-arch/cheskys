// Guests and private rooms, end to end, with games kept in Postgres (MATCH_STORE=postgres):
//   - a guest gets a server-signed guest id; the browser's guest profile and socket use it
//   - a private room is not listed in Open Games or in any list query for a stranger, and the
//     collection events carry no room code; the code still finds it and lets a friend join
//   - a public room is listed for everyone
//   - two guests play the private game through the server
//   - another guest cannot act as either player: not with lobby writes, the game REST API,
//     a chat message or the game socket, without their token
// Needs the Firebase emulators (auth 9099, firestore 8085) and a throwaway Postgres in
// TEST_DATABASE_URL (it is wiped). This script starts the server on E2E_PORT.
// Run: TEST_DATABASE_URL=postgres://... node tests/guest-rooms-pg.e2e.cjs
const { spawn } = require('node:child_process');
const path = require('node:path');
const { chromium } = require('playwright');
const { Pool } = require('pg');
const { io: ioClient } = require('socket.io-client');

const PORT = Number(process.env.E2E_PORT || 3100);
const APP = `http://127.0.0.1:${PORT}`;
const DB_URL = process.env.TEST_DATABASE_URL;
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;

let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra && !ok ? ' :: ' + extra : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 15000, step = 250) {
  const end = Date.now() + ms; let last;
  while (Date.now() < end) { last = await fn(); if (last) return last; await sleep(step); }
  return last;
}

if (!DB_URL) { console.log('guest-rooms-pg: skipped (set TEST_DATABASE_URL to a throwaway database)'); process.exit(0); }
const pool = new Pool({ connectionString: DB_URL, ssl: false });
const readDoc = async (p) => (await pool.query('SELECT data FROM live_docs WHERE path = $1', [p]).catch(() => ({ rows: [] }))).rows[0]?.data ?? null;

let server = null;
async function startServer() {
  server = spawn('npx', ['tsx', 'server.ts'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env, PORT: String(PORT), FIRESTORE_EMULATOR_HOST: '127.0.0.1:8085', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      VITE_USE_FIREBASE_EMULATORS: 'true', SESSION_SECRET: 'e2e-only-session-secret-' + Math.random().toString(36).slice(2),
      DATABASE_URL: DB_URL, PGSSL: 'disable', MATCH_STORE: 'postgres', COPY_FROM_FIRESTORE: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'], detached: true,
  });
  server.log = '';
  server.stdout.on('data', d => { server.log += d; });
  server.stderr.on('data', d => { server.log += d; });
  const up = await waitFor(async () => { try { return (await fetch(APP + '/api/health')).ok; } catch { return false; } }, 90000, 500);
  if (!up) throw new Error('server did not start:\n' + server.log.slice(-2000));
}
function stopServer() { if (server) { try { process.kill(-server.pid, 'SIGKILL'); } catch {} server = null; } }

/** A signed-out visitor in guest mode. */
async function guest(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(() => { sessionStorage.setItem('chess_username_later', '1'); localStorage.setItem('chess_active_account', 'guest'); });
  const page = await ctx.newPage();
  page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  page.on('dialog', d => d.accept());
  page.colEvents = [];
  await page.goto(APP + '/', { waitUntil: 'load' });
  const session = await page.evaluate(async () => (await import('/src/services/guestSession.ts')).ensureGuestSession());
  return { ctx, page, name, uid: session?.uid, token: session?.token };
}
const svc = (page, fn, args) => page.evaluate(async ([f, a]) => {
  const m = await import('/src/services/onlineMatchService.ts');
  // eslint-disable-next-line no-new-func
  return new Function('m', 'a', `return (${f})(m, a)`)(m, a);
}, [fn.toString(), args]);
const me = (g) => ({ uid: g.uid, displayName: g.name, elo: 1200 });
const TC = { id: 'blitz5', name: '5 min', initialSeconds: 300, incrementSeconds: 0, category: 'blitz' };
const liveQuery = (page, q, headers = true) => page.evaluate(async ([query, withToken]) => {
  const { guestHeaders } = await import('/src/services/guestSession.ts');
  const r = await fetch('/api/v2/live/query', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(withToken ? guestHeaders() : {}) }, body: JSON.stringify(query) });
  return (await r.json()).map((d) => d.id);
}, [q, headers]);
const rawWrite = (page, ops, token) => page.evaluate(async ([o, t]) => {
  const r = await fetch('/api/v2/live/write', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(t ? { 'X-Guest-Token': t } : {}) }, body: JSON.stringify({ ops: o }) });
  return r.status;
}, [ops, token]);
async function playMove(page, from, to) {
  await page.locator(`[aria-label^="${from},"]`).first().click();
  await page.waitForTimeout(250);
  await page.locator(`[aria-label^="${to},"]`).first().click();
}
const squareLabel = (page, sq) => page.locator(`[aria-label^="${sq},"]`).first().getAttribute('aria-label').catch(() => '');

(async () => {
  // Only letters a real room code can have, so the rooms here are treated as the app's own are.
  const run = Date.now().toString(36).toUpperCase().slice(-4).replace(/[01ILO]/g, 'X');
  const PRIV = 'PV' + run, PUB = 'PB' + run;
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await startServer();
    const ana = await guest(browser, 'Ana');
    const ben = await guest(browser, 'Ben');
    const eve = await guest(browser, 'Eve');

    // 1. Signed guest ids.
    check('each guest gets a server-signed guest id', [ana, ben, eve].every(g => /^guest_[A-Za-z0-9_-]{22}$/.test(g.uid || '') && /^g1\./.test(g.token || '')), JSON.stringify([ana.uid, ben.uid]));
    check('guest ids differ', new Set([ana.uid, ben.uid, eve.uid]).size === 3);
    const again = await ana.page.evaluate(async () => { await new Promise(r => setTimeout(r, 1500)); return { local: (await import('/src/utils/identity.ts')).getLocalPlayerUid(), profile: JSON.parse(localStorage.getItem('chess_guest_profile') || 'null')?.uid }; });
    check('the guest profile and local identity use the signed id', again.local === ana.uid && again.profile === ana.uid, JSON.stringify(again));
    await ana.page.reload({ waitUntil: 'load' });
    const kept = await ana.page.evaluate(async () => (await import('/src/services/guestSession.ts')).ensureGuestSession());
    check('the guest keeps the same id after a reload', kept?.uid === ana.uid);

    // 2. Rooms: one private (default), one public.
    await svc(ana.page, (m, a) => m.createOnlineMatch(a.me, a.tc, 'w', a.code), { me: me(ana), tc: TC, code: PRIV });
    await svc(ana.page, (m, a) => m.createOnlineMatch(a.me, a.tc, 'w', a.code, 'public'), { me: me(ana), tc: TC, code: PUB });
    const privDoc = await waitFor(() => readDoc(`online_matches/${PRIV}`));
    check('a new room is private by default and hosted by the signed guest', privDoc?.visibility === 'private' && privDoc?.hostId === ana.uid, JSON.stringify(privDoc && { v: privDoc.visibility, h: privDoc.hostId }));
    check('a public room is marked public', (await waitFor(() => readDoc(`online_matches/${PUB}`)))?.visibility === 'public');

    const openForBen = await ben.page.evaluate(() => new Promise(async (resolve) => {
      const m = await import('/src/services/onlineMatchService.ts');
      const unsub = m.listenToPublicOpenMatches((list) => { if (list.length) { unsub(); resolve(list.map(x => x.code)); } });
      setTimeout(() => { unsub(); resolve([]); }, 8000);
    }));
    check('Open Games shows the public room to another guest', openForBen.includes(PUB), JSON.stringify(openForBen));
    check('Open Games does not show the private room', !openForBen.includes(PRIV));
    const waitingForEve = await liveQuery(eve.page, { collection: 'online_matches', where: [['status', '==', 'waiting']] });
    check('a stranger\'s list query does not return the private room', !waitingForEve.includes(PRIV) && waitingForEve.includes(PUB), JSON.stringify(waitingForEve));
    const signedOutList = await liveQuery(eve.page, { collection: 'online_matches', where: [['status', '==', 'waiting']] }, false);
    check('nor a query without any identity', !signedOutList.includes(PRIV));
    const hostList = await liveQuery(ana.page, { collection: 'online_matches', where: [['hostId', '==', ana.uid]] });
    check('the host still lists their own private room (My Rooms)', hostList.includes(PRIV), JSON.stringify(hostList));
    const byCode = await liveQuery(ben.page, { collection: 'online_matches', where: [['code', '==', PRIV]] });
    check('the room code finds the private room', byCode.includes(PRIV));

    // Collection events name no room.
    await eve.page.evaluate(async () => {
      const { socketService } = await import('/src/utils/socket.ts');
      const s = socketService.connect();
      await new Promise(r => (s.connected ? r() : s.once('connect', r)));
      window.__col = [];
      s.on('live:col', (p) => window.__col.push(p));
      await new Promise(r => { s.emit('db:subscribe', 'live:online_matches', () => r()); setTimeout(r, 2000); });
    });
    await svc(ana.page, (m, a) => m.createOnlineMatch(a.me, a.tc, 'w', a.code), { me: me(ana), tc: TC, code: 'PX' + run });
    const allCol = await waitFor(() => eve.page.evaluate(() => (window.__col.length ? window.__col : null)), 8000);
    check('a stranger hears that rooms changed', Array.isArray(allCol) && allCol.length > 0);
    check('collection events carry no room code', (allCol || []).every(p => !p || !('path' in p)), JSON.stringify((allCol || []).slice(0, 3)));

    // 3. Eve cannot act as Ana or Ben.
    const seatSteal = [{ op: 'update', path: `online_matches/${PRIV}`, data: { blackPlayer: me(ben), guestId: ben.uid } }];
    check('a lobby write naming another guest without their token is refused', await rawWrite(eve.page, seatSteal, null) === 403);
    check('a lobby write naming another guest with your own token is refused', await rawWrite(eve.page, seatSteal, eve.token) === 403);
    const forgedChat = [{ op: 'set', path: `online_matches/${PRIV}/chat/x${run}`, data: { senderUid: ana.uid, text: 'not me' } }];
    check('a chat message as another guest is refused', await rawWrite(eve.page, forgedChat, eve.token) === 403);
    const restJoin = await eve.page.evaluate(async ([code, uid]) => (await fetch(`/api/games/${code}/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ playerInfo: { uid, displayName: 'x' } }) })).status, [PRIV, ben.uid]);
    check('the game REST API refuses a claimed guest id without a token', restJoin === 401, String(restJoin));
    const socketRefused = await new Promise((resolve) => {
      const s = ioClient(APP, { transports: ['websocket'], reconnection: false, auth: { uid: ana.uid } });
      s.on('connect', () => { s.disconnect(); resolve('connected'); });
      s.on('connect_error', (e) => resolve(e.message));
      setTimeout(() => resolve('timeout'), 8000);
    });
    check('the game socket refuses a claimed guest id without a token', /reload the page/i.test(socketRefused), socketRefused);
    const forgedToken = ana.token.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
    check('a tampered token is refused', await rawWrite(eve.page, seatSteal, forgedToken) === 403);

    // 4. Ben joins by code, and the two guests play.
    const joined = await svc(ben.page, (m, a) => m.joinOnlineMatch(a.code, a.me).then(s => ({ ok: true, black: s?.blackPlayer?.uid ?? s?.blackId })).catch(e => ({ ok: false, e: String(e) })), { code: PRIV, me: me(ben) });
    check('a friend joins the private room by its code', joined?.ok === true, JSON.stringify(joined));
    const seated = await waitFor(async () => { const d = await readDoc(`online_matches/${PRIV}`); return [d?.guestId, d?.blackId, d?.blackPlayer?.uid].includes(ben.uid) ? d : null; });
    check('Ben is seated under his signed id', !!seated, JSON.stringify(seated && { g: seated.guestId, b: seated.blackPlayer?.uid }));
    for (const g of [ana, ben]) await g.page.goto(`${APP}/match?id=${PRIV}`, { waitUntil: 'load' });
    await sleep(6000);
    await playMove(ana.page, 'e2', 'e4');
    let doc = await waitFor(async () => { const d = await readDoc(`online_matches/${PRIV}`); return d?.serverVersion >= 1 ? d : null; }, 20000);
    check('Ana\'s move is saved by the server', doc?.moves?.[0] === 'e4', JSON.stringify(doc && { m: doc.moves, s: doc.status }));
    check('Ben\'s board shows it', !!await waitFor(async () => /white pawn/.test(await squareLabel(ben.page, 'e4'))));
    await playMove(ben.page, 'e7', 'e5');
    doc = await waitFor(async () => { const d = await readDoc(`online_matches/${PRIV}`); return d?.serverVersion >= 2 ? d : null; }, 20000);
    check('Ben\'s reply is saved', doc?.moves?.join(',') === 'e4,e5', JSON.stringify(doc && doc.moves));
    check('the game record stays private', doc?.visibility === 'private');
    const liveList = await eve.page.evaluate(async () => (await (await fetch('/api/games/live')).json()).map((g) => g.gameCode));
    check('the private game is not in the server\'s live list', !liveList.includes(PRIV), JSON.stringify(liveList));

    const errs = [ana, ben, eve].flatMap(g => g.page.errors).filter(e => !/ResizeObserver|Failed to fetch|network/i.test(e));
    check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  } catch (e) {
    check('run completed', false, String(e && e.stack || e));
  } finally {
    await browser.close().catch(() => {});
    stopServer();
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;').catch(() => {});
    await pool.end().catch(() => {});
    console.log(`\n${pass} passed, ${fail} failed`);
    if (fail) { console.log(failures.join('\n')); process.exit(1); }
    process.exit(0);
  }
})();
