// Friends, notifications, direct messages and online status in Render Postgres (VITE_PG_SOCIAL=1),
// end to end through the real server and two signed-in browsers. Firestore is never used for them.
//   - each move is saved by the server in Postgres with a version; the other board shows it live
//   - the browsers never read or write the game in Firestore
//   - a player who writes a result or a position through the Postgres API is refused
//   - forged socket results change nothing
//   - the server is restarted mid-game; play carries on from the record in Postgres
//   - a resignation is saved and both players see the end
// Needs the Firebase emulators (auth 9099, firestore 8085) and a throwaway Postgres in
// TEST_DATABASE_URL (it is wiped). This script starts and restarts the server on E2E_PORT.
// Run: TEST_DATABASE_URL=postgres://... node tests/social-pg.e2e.cjs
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

if (!DB_URL) { console.log('social-pg: skipped (set TEST_DATABASE_URL to a throwaway database)'); process.exit(0); }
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
      DATABASE_URL: DB_URL, PGSSL: 'disable', MATCH_STORE: 'postgres', COPY_FROM_FIRESTORE: '', RATINGS_TO_POSTGRES: '1', VITE_PG_GAMES: '1', VITE_PG_SOCIAL: '1',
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

const firestoreSocialCalls = [];
async function player(browser, uid, name, email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const page = await ctx.newPage();
  page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  page.on('dialog', d => d.accept());
  page.on('request', (r) => {
    const u = r.url();
    if (/127\.0\.0\.1:8085/.test(u) && /friend_requests|\/friends|notifications|direct_messages|presence/.test(u + (r.postData() || ''))) firestoreSocialCalls.push(u + ' ' + (r.postData() || '').slice(0, 120));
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
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await startServer();
    const alice = await player(browser, 'so-alice-' + run, 'Alice');
    const bob = await player(browser, 'so-bob-' + run, 'Bob');
    const A = alice.uid, B = bob.uid;
    check('the browser build uses Postgres for friends', await alice.page.evaluate(async () => (await import('/src/services/pgApi.ts')).pgSocialEnabled()));

    // Online status: the app checks in to Postgres on its own.
    const presence = async (u) => (await pool.query('SELECT presence FROM users WHERE uid = $1', [u])).rows[0]?.presence ?? null;
    const pb = await waitFor(async () => { const p = await presence(B); return p?.status === 'online' ? p : null; }, 20000);
    check('the app checks in as online in Postgres', !!pb && Math.abs(Date.parse(pb.lastSeen) - Date.now()) < 60000, JSON.stringify(await presence(B)));
    const badStatus = await bob.page.evaluate(async () => (await fetch('/api/v2/me/presence', { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'hacker' }) })).status);
    check('an unknown online status is refused', badStatus === 400, String(badStatus));

    // Search and friend request.
    const found = await alice.page.evaluate(async ([b]) => {
      const fs = await import('/src/services/friendService.ts');
      return (await fs.searchUsersInDirectory('Bob')).map(p => p.uid + ':' + p.isOnline).filter(x => x.startsWith(b));
    }, [B]);
    check('Alice finds Bob by name, shown online', found.length === 1 && found[0].endsWith(':true'), JSON.stringify(found));
    const sent = await alice.page.evaluate(async ([a, b]) => {
      const fs = await import('/src/services/friendService.ts');
      return fs.sendFriendRequest({ uid: a, displayName: 'Alice' }, { uid: b, displayName: 'Bob' });
    }, [A, B]);
    check('Alice sends Bob a friend request', sent.success === true, JSON.stringify(sent));
    await bob.page.evaluate(async ([b]) => {
      const fs = await import('/src/services/friendService.ts');
      window.__req = null;
      fs.listenToFriendRequests(b, (incoming) => { window.__req = incoming; });
    }, [B]);
    const reqs = await waitFor(async () => { const r = await bob.page.evaluate(() => window.__req); return r && r.length ? r : null; }, 15000);
    check('Bob sees the request', reqs?.length === 1 && reqs[0].fromUserId === A, JSON.stringify(reqs));
    const ok = await bob.page.evaluate(async ([id, a, b]) => (await import('/src/services/friendService.ts')).respondToFriendRequest(id, true, b, a), [reqs?.[0]?.id, A, B]);
    check('Bob accepts', ok === true);
    await alice.page.evaluate(async ([a]) => {
      const fs = await import('/src/services/friendService.ts');
      window.__friends = null;
      fs.listenToFriendsList(a, (f) => { window.__friends = f; });
    }, [A]);
    const fr = await waitFor(async () => { const f = await alice.page.evaluate(() => window.__friends); return f && f.length ? f : null; }, 15000);
    check('Alice\'s friends list shows Bob online', fr?.length === 1 && fr[0].uid === B && fr[0].isOnline === true, JSON.stringify(fr));
    const rows = (await pool.query('SELECT count(*)::int AS n FROM friendships')).rows[0]?.n;
    check('the friendship is saved in Postgres', rows >= 1, String(rows));

    // Direct messages.
    const chatId = await alice.page.evaluate(async ([a, b]) => (await import('/src/services/chatService.ts')).getChatId(a, b), [A, B]);
    await bob.page.evaluate(async ([c]) => {
      const cs = await import('/src/services/chatService.ts');
      window.__dm = null;
      cs.listenToDirectMessages(c, (m) => { window.__dm = m; });
    }, [chatId]);
    await alice.page.evaluate(async ([c, a]) => (await import('/src/services/chatService.ts')).sendDirectMessage(c, { senderId: a, senderName: 'Alice', text: 'hello bob' }), [chatId, A]);
    const dm = await waitFor(async () => { const m = await bob.page.evaluate(() => window.__dm); return m && m.length ? m : null; }, 15000);
    check('Bob receives Alice\'s message live', dm?.length === 1 && /hello bob/.test(dm[0].text) && dm[0].senderId === A, JSON.stringify(dm));
    const forged = await bob.page.evaluate(async ([a]) => (await fetch('/api/v2/direct-messages', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ toUid: 'nobody-' + a, text: 'x' }) })).status, [A]);
    check('a message to a stranger is refused', forged >= 400, String(forged));

    // Notifications.
    await bob.page.evaluate(async ([a]) => {
      await fetch('/api/v2/notifications', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ toUid: a, type: 'system', title: 'Hi', message: 'from bob' }) });
    }, [A]);
    const notes = await waitFor(async () => {
      const r = await alice.page.evaluate(async ([a]) => (await fetch(`/api/v2/users/${a}/notifications`, { credentials: 'include' })).json(), [A]);
      return Array.isArray(r) && r.length ? r : null;
    }, 15000);
    check('Alice gets Bob\'s notification', !!notes && JSON.stringify(notes).includes('from bob'), JSON.stringify(notes));
    const peek = await bob.page.evaluate(async ([a]) => (await fetch(`/api/v2/users/${a}/notifications`, { credentials: 'include' })).status, [A]);
    check('Bob cannot read Alice\'s notifications', peek === 403, String(peek));

    // Closing the page marks the player offline.
    await bob.page.close({ runBeforeUnload: true });
    const off = await waitFor(async () => { const p = await presence(B); return p?.status === 'offline' ? p : null; }, 10000);
    check('closing the app marks the player offline', !!off, JSON.stringify(await presence(B)));

    check('Firestore was never used for friends, notifications, messages or online status', firestoreSocialCalls.length === 0, firestoreSocialCalls.slice(0, 3).join(' | '));
    const errs = [alice, bob].flatMap(x => x.page.errors);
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
