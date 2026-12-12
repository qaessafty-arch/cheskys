// C1/C2 end to end: two browsers play one online game through the real server.
//   - each move goes to the game server once; the server's saved record (online_matches) shows it
//   - a player who writes a result into the record directly is refused by firestore.rules
//   - forged socket results (unoffered draw, loser's fate, a stranger's resign) change nothing
//   - the server is restarted mid-game; both players resume with the saved position and clocks
//   - a game the browsers were writing before the update carries on under the server
//   - a two-player tournament: joined, started and decided through the server only
// Needs the Firebase emulators (auth 9099, firestore 8085). This script starts and restarts the
// server itself on E2E_PORT (default 3100).
// Run: node tests/online-match.e2e.cjs
const { spawn } = require('node:child_process');
const path = require('node:path');
const { chromium } = require('playwright');

const PORT = Number(process.env.E2E_PORT || 3100);
const APP = `http://127.0.0.1:${PORT}`;
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra && !ok ? ' :: ' + extra : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const toValue = v => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(toValue) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
const fromValue = v => 'nullValue' in v ? null : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'stringValue' in v ? v.stringValue : 'timestampValue' in v ? v.timestampValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(fromValue) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromValue(x)])) : undefined;
const body = fields => JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toValue(v)])) });
async function adminSet(p, fields) {
  const r = await fetch(`${FS}/${p}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: body(fields) });
  if (!r.ok) throw new Error('seed ' + p + ' ' + r.status + ' ' + await r.text());
}
async function readDoc(p) {
  const r = await fetch(`${FS}/${p}`, { headers: { Authorization: 'Bearer owner' } });
  if (!r.ok) return null;
  const j = await r.json();
  return Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, fromValue(v)]));
}
/** A write from a signed-in player's own token: firestore.rules apply. */
async function playerPatch(idToken, p, fields) {
  const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await fetch(`${FS}/${p}?${mask}`, { method: 'PATCH', headers: { Authorization: 'Bearer ' + idToken, 'Content-Type': 'application/json' }, body: body(fields) });
  return r.status;
}
async function waitFor(fn, ms = 15000, step = 250) {
  const end = Date.now() + ms; let last;
  while (Date.now() < end) { last = await fn(); if (last) return last; await sleep(step); }
  return last;
}

let server = null;
// Sessions survive a restart, as in production (where SESSION_SECRET is set).
const RUN_SECRET = Math.random().toString(36).slice(2);
async function startServer() {
  server = spawn('npx', ['tsx', 'server.ts'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), FIRESTORE_EMULATOR_HOST: '127.0.0.1:8085', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', VITE_USE_FIREBASE_EMULATORS: 'true', SESSION_CHECK_TTL_MS: '200', SESSION_SECRET: 'e2e-only-session-secret-' + RUN_SECRET },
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

async function player(browser, uid, name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const page = await ctx.newPage();
  page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto(APP + '/', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 30000 });
  // The emulator gives the account its own uid (the Google "sub" is not the Firebase uid).
  const realUid = await page.evaluate(([u, n]) => window.__emulatorGoogleSignIn(u, n, `${u}@example.com`).then(r => r.user.uid), [uid, name]);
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

(async () => {
  const run = Date.now().toString(36);
  const id = 'OM' + run.toUpperCase();
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    await startServer();
    const alice = await player(browser, 'om-alice-' + run, 'Alice');
    const bob = await player(browser, 'om-bob-' + run, 'Bob');
    const eve = await player(browser, 'om-eve-' + run, 'Eve');
    const A = alice.uid, B = bob.uid, E = eve.uid;

    // A lobby record as the browser writes it when two players are paired: opening position, no server fields.
    const p = (u, n) => ({ uid: u, displayName: n, elo: 1200 });
    await adminSet(`online_matches/${id}`, {
      id, code: id, status: 'in_progress', fen: START, pgn: '', moves: [], turn: 'w', winner: null,
      hostId: A, guestId: B, whiteId: A, blackId: B, whitePlayer: p(A, 'Alice'), blackPlayer: p(B, 'Bob'),
      timeControl: { id: 'blitz5', name: '5 min', initialSeconds: 300, incrementSeconds: 0, category: 'blitz' },
      whiteSecondsRemaining: 300, blackSecondsRemaining: 300, createdAt: new Date().toISOString(),
    });
    for (const x of [alice, bob, eve]) await x.page.goto(`${APP}/match?id=${id}`, { waitUntil: 'load' });
    await sleep(6000);

    // 1. Two browsers, moves through the server.
    await playMove(alice.page, 'e2', 'e4');
    let doc = await waitFor(async () => { const d = await readDoc(`online_matches/${id}`); return d?.serverVersion >= 1 ? d : null; });
    check('Alice\'s move is saved by the server with a version', doc?.moves?.join(',') === 'e4' && doc?.turn === 'b' && doc?.serverVersion === 1, JSON.stringify(doc && { m: doc.moves, v: doc.serverVersion }));
    const bobSees = await waitFor(async () => /white pawn/.test(await squareLabel(bob.page, 'e4')));
    check('Bob\'s board shows Alice\'s move', !!bobSees);
    await playMove(bob.page, 'e7', 'e5');
    doc = await waitFor(async () => { const d = await readDoc(`online_matches/${id}`); return d?.moveCount === 2 ? d : null; });
    check('Bob\'s reply is saved (one save per move)', doc?.moves?.join(',') === 'e4,e5' && doc?.serverVersion === 2, JSON.stringify(doc && { m: doc.moves, v: doc.serverVersion }));
    const aliceSees = await waitFor(async () => /black pawn/.test(await squareLabel(alice.page, 'e5')));
    check('Alice\'s board shows Bob\'s move', !!aliceSees);

    // 2. Forged results.
    const bobToken = await bob.page.evaluate(() => window.__emulatorIdToken());
    const aliceToken = await alice.page.evaluate(() => window.__emulatorIdToken());
    check('Bob cannot write a win into the record', await playerPatch(bobToken, `online_matches/${id}`, { status: 'resigned', winner: 'b' }) === 403);
    check('Alice cannot write a position into the record', await playerPatch(aliceToken, `online_matches/${id}`, { fen: '8/8/8/8/8/8/8/K6k w - - 0 1' }) === 403);
    check('Alice cannot add time to her clock', await playerPatch(aliceToken, `online_matches/${id}`, { whiteSecondsRemaining: 9999 }) === 403);
    await emit(bob.page, 'accept_draw', { matchId: id });          // nobody offered a draw
    await emit(bob.page, 'resolve_fate', { matchId: id, choice: 'spare' });
    await emit(eve.page, 'resign', { matchId: id });                // a spectator
    await emit(eve.page, 'make_move', { matchId: id, from: 'g1', to: 'f3' });
    await sleep(1500);
    doc = await readDoc(`online_matches/${id}`);
    check('forged socket results change nothing', doc?.status === 'in_progress' && doc?.winner === null && doc?.moveCount === 2, JSON.stringify(doc && { s: doc.status, w: doc.winner, n: doc.moveCount }));

    // 3. Restart mid-game.
    await playMove(alice.page, 'g1', 'f3');
    doc = await waitFor(async () => { const d = await readDoc(`online_matches/${id}`); return d?.moveCount === 3 ? d : null; });
    const saved = { w: doc?.whiteSecondsRemaining, b: doc?.blackSecondsRemaining, v: doc?.serverVersion };
    check('third move saved before the restart', doc?.turn === 'b' && typeof saved.b === 'number');
    await stopServer();
    const downAt = Date.now();
    await sleep(4000);
    await startServer();
    await waitFor(async () => /\[Matches\] Restored/.test(server.log), 45000);
    check('the restarted server restores the game', /Restored [1-9]\d* game/.test(server.log), server.log.match(/\[Matches\][^\n]*/g)?.join(' | ') ?? server.log.slice(-1500));
    const outage = (Date.now() - downAt) / 1000;
    // Both pages reconnect on their own; Bob (to move) then plays.
    await sleep(6000);
    const f3Label = await squareLabel(bob.page, 'f3');
    check('Bob\'s board still shows the game after the restart', /white knight/.test(f3Label), f3Label);
    await playMove(bob.page, 'b8', 'c6');
    doc = await waitFor(async () => { const d = await readDoc(`online_matches/${id}`); return d?.moveCount === 4 ? d : null; }, 20000);
    check('play continues after the restart', doc?.moves?.join(',') === 'e4,e5,Nf3,Nc6' && doc?.serverVersion > saved.v, JSON.stringify(doc && { m: doc.moves, v: doc.serverVersion }));
    // Black's clock: the saved time minus only the seconds Bob spent after the players were back,
    // never the outage (which was `outage` seconds) and never a reset to the full 300.
    const spent = saved.b - (doc?.blackSecondsRemaining ?? 0);
    check('Black\'s clock resumed from the saved time (outage not charged)', spent >= 0 && spent < Math.min(outage, 10) + 1 && doc.blackSecondsRemaining < 300,
      JSON.stringify({ saved: saved.b, now: doc?.blackSecondsRemaining, outage: Math.round(outage) }));
    check('White\'s clock is unchanged by the restart', Math.abs((doc?.whiteSecondsRemaining ?? 0) - saved.w) < 0.6, JSON.stringify({ saved: saved.w, now: doc?.whiteSecondsRemaining }));

    // 4. A real result: Alice resigns through the server.
    await emit(alice.page, 'resign', { matchId: id });
    doc = await waitFor(async () => { const d = await readDoc(`online_matches/${id}`); return d?.status === 'resigned' ? d : null; });
    check('a resignation is saved by the server', doc?.status === 'resigned' && doc?.winner === 'b' && /resigned/.test(doc?.reason || ''), JSON.stringify(doc && { s: doc.status, w: doc.winner, r: doc.reason }));
    const over = await waitFor(async () => (await bob.page.locator('text=/resigned/i').count()) > 0, 8000);
    check('Bob sees the game end', !!over);

    // 5. A two-player tournament, run by the server: join, start the bracket game, play, result.
    const tid = 'tourn_' + run;
    await adminSet(`tournaments/${tid}`, {
      id: tid, name: 'E2E Cup', creatorId: A, creatorName: 'Alice', status: 'registration', maxPlayers: 2,
      players: [{ uid: A, displayName: 'Alice', elo: 1200 }], timeControl: { id: 'blitz5', name: '5 min', initialSeconds: 300, incrementSeconds: 0, category: 'blitz' },
      matches: [], createdAt: new Date().toISOString(),
    });
    // As the app calls it: a lapsed sign-in cookie is renewed once (src/services/tournamentService.ts).
    const api = (page, path, body) => page.evaluate(async ([pth, b]) => {
      const go = () => fetch('/api/tournaments/' + pth, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(b) });
      let r = await go();
      if (r.status === 401 && await (await import('/src/services/pgApi.ts')).refreshSession()) r = await go();
      return { status: r.status, body: await r.json().catch(() => null) };
    }, [path, body]);
    check('a player cannot join by writing the tournament directly', await playerPatch(bobToken, `tournaments/${tid}`, { players: [{ uid: A }, { uid: B }] }) === 403);
    const joined = await api(bob.page, 'join', { tournamentId: tid, player: { displayName: 'Bob' } });
    let t = await readDoc(`tournaments/${tid}`);
    check('joining through the server fills the last seat and builds the bracket', joined.status === 200 && t?.status === 'in_progress' && t?.matches?.length === 1 && t.matches[0].status === 'ready', JSON.stringify({ j: joined, s: t?.status }));
    const eveStart = await api(eve.page, 'start-match', { tournamentId: tid, matchId: 'm_1' });
    check('someone outside the game cannot start it', eveStart.status === 403, JSON.stringify(eveStart));
    const started = await api(alice.page, 'start-match', { tournamentId: tid, matchId: 'm_1' });
    const tm = started.body?.sessionId;
    const again = await api(bob.page, 'start-match', { tournamentId: tid, matchId: 'm_1' });
    check('a player starts the bracket game; asking again opens the same one', started.status === 200 && typeof tm === 'string' && again.body?.sessionId === tm, JSON.stringify({ started, again }));
    check('a player cannot write a tournament result', await playerPatch(aliceToken, `tournaments/${tid}`, { winnerId: A, status: 'completed' }) === 403);
    for (const x of [alice, bob]) await x.page.goto(`${APP}/match?id=${tm}`, { waitUntil: 'load' });
    await sleep(6000);
    const tdoc = await readDoc(`online_matches/${tm}`);
    const whitePage = tdoc?.whiteId === A ? alice.page : bob.page;
    await playMove(whitePage, 'e2', 'e4');
    await waitFor(async () => (await readDoc(`online_matches/${tm}`))?.moveCount === 1);
    await emit(whitePage, 'resign', { matchId: tm });   // white resigns: black wins the final
    const blackUid = tdoc?.blackId;
    t = await waitFor(async () => { const d = await readDoc(`tournaments/${tid}`); return d?.status === 'completed' ? d : null; }, 20000);
    check('the server moves the bracket on: the winner of the final wins the tournament', t?.winnerId === blackUid && t?.matches?.[0]?.winnerId === blackUid && t?.matches?.[0]?.status === 'completed', JSON.stringify(t && { s: t.status, w: t.winnerId, m: t.matches?.[0] }));

    // 6. A game under way when the server took over (written by the browsers, no server fields).
    const lid = 'LG' + run.toUpperCase();
    await adminSet(`online_matches/${lid}`, {
      id: lid, code: lid, status: 'in_progress', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', pgn: '1. e4 e5', moves: ['e4', 'e5'], turn: 'w', winner: null,
      hostId: A, guestId: B, whiteId: A, blackId: B, whitePlayer: p(A, 'Alice'), blackPlayer: p(B, 'Bob'),
      timeControl: { id: 'blitz5', name: '5 min', initialSeconds: 300, incrementSeconds: 0, category: 'blitz' },
      whiteSecondsRemaining: 240, blackSecondsRemaining: 250, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    });
    for (const x of [alice, bob]) await x.page.goto(`${APP}/match?id=${lid}`, { waitUntil: 'load' });
    await sleep(6000);
    check('the earlier game shows its position', /black pawn/.test(await squareLabel(alice.page, 'e5')));
    await playMove(alice.page, 'g1', 'f3');
    doc = await waitFor(async () => { const d = await readDoc(`online_matches/${lid}`); return d?.moveCount === 3 ? d : null; }, 20000);
    check('the earlier game carries on under the server, with its clocks', doc?.moves?.join(',') === 'e4,e5,Nf3' && doc?.serverVersion >= 1 && doc.whiteSecondsRemaining <= 240 && doc.whiteSecondsRemaining > 200 && doc.blackSecondsRemaining === 250,
      JSON.stringify(doc && { m: doc.moves, v: doc.serverVersion, w: doc.whiteSecondsRemaining, b: doc.blackSecondsRemaining }));

    for (const [n, x] of [['Alice', alice], ['Bob', bob], ['Eve', eve]]) {
      const errs = x.page.errors.filter(e => !/ResizeObserver/.test(e));
      check(`${n}: no page errors`, errs.length === 0, errs.join(' | '));
    }
  } catch (e) {
    check('ran without throwing', false, e.message.split('\n').slice(0, 3).join(' '));
  } finally {
    await browser.close();
    await stopServer();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) console.log('Failures:\n  - ' + failures.join('\n  - '));
  process.exit(fail ? 1 : 0);
})();
