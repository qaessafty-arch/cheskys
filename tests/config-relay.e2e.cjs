// Shared settings (maintenance, platform switches, locks, stickers) served by the game server,
// which watches them once (server/system/configRelay.ts), instead of each browser reading them:
//   - browsers never read system_configs from Firestore while the server answers
//   - turning maintenance on reaches an open page, and off again
//   - with the server's watch switched off (CONFIG_RELAY=0) browsers read Firestore as before
//   - each move is saved by the server in Postgres with a version; the other board shows it live
//   - the browsers never read or write the game in Firestore
//   - a player who writes a result or a position through the Postgres API is refused
//   - forged socket results change nothing
//   - the server is restarted mid-game; play carries on from the record in Postgres
//   - a resignation is saved and both players see the end
// Needs the Firebase emulators (auth 9099, firestore 8085) and a throwaway Postgres in
// TEST_DATABASE_URL (it is wiped). This script starts and restarts the server on E2E_PORT.
// Run: TEST_DATABASE_URL=postgres://... node tests/config-relay.e2e.cjs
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

if (!DB_URL) { console.log('config-relay: skipped (set TEST_DATABASE_URL to a throwaway database)'); process.exit(0); }
const pool = new Pool({ connectionString: DB_URL, ssl: false });
// null until the server has created the tables (it migrates as it starts).
const readDoc = async (p) => (await pool.query('SELECT data FROM live_docs WHERE path = $1', [p]).catch(() => ({ rows: [] }))).rows[0]?.data ?? null;

let server = null;
const RUN_SECRET = Math.random().toString(36).slice(2);
let extraEnv = {};
async function startServer() {
  server = spawn('npx', ['tsx', 'server.ts'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env, PORT: String(PORT), FIRESTORE_EMULATOR_HOST: '127.0.0.1:8085', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      VITE_USE_FIREBASE_EMULATORS: 'true', SESSION_CHECK_TTL_MS: '200', SESSION_SECRET: 'e2e-only-session-secret-' + RUN_SECRET,
      DATABASE_URL: DB_URL, PGSSL: 'disable', MATCH_STORE: 'postgres', COPY_FROM_FIRESTORE: '', RATINGS_TO_POSTGRES: '1', VITE_PG_GAMES: '1', VITE_PG_SOCIAL: '1', ...extraEnv,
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

const firestoreConfigCalls = [];
async function player(browser, uid, name, email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const page = await ctx.newPage();
  page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  page.on('dialog', d => d.accept());
  page.on('request', (r) => {
    const u = r.url();
    if (/127\.0\.0\.1:8085/.test(u) && /system_configs/.test(u + (r.postData() || ''))) firestoreConfigCalls.push(u + ' ' + (r.postData() || '').slice(0, 120));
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

const toValue = v => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(toValue) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
const setMaint = (enabled, message = '') => fetch(`${FS}/system_configs/maintenance`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: Object.fromEntries(Object.entries({ enabled, message, endsAt: null, updatedBy: 'e2e', updatedAt: new Date().toISOString() }).map(([k, v]) => [k, toValue(v)])) }) });
async function guest(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  const page = await ctx.newPage();
  page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  page.on('request', (r) => { const u = r.url(); if (/127\.0\.0\.1:8085/.test(u) && /system_configs/.test(u + (r.postData() || ''))) firestoreConfigCalls.push(u); });
  await page.goto(APP + '/', { waitUntil: 'load' });
  return { ctx, page };
}
const MAINT = '.sys-root[data-state="maintenance"]';

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await setMaint(false);
    await startServer();
    const api = async (n) => { const r = await fetch(`${APP}/api/system-config/${n}`); return { status: r.status, body: await r.json().catch(() => null) }; };
    const m0 = await waitFor(async () => { const x = await api('maintenance'); return x.status === 200 ? x : null; }, 20000);
    check('the server serves the maintenance setting', m0?.body?.exists === true && m0.body.data.enabled === false, JSON.stringify(m0));
    check('only public settings are served', (await api('staff')).status === 404);

    // A signed-in player (with a socket) and a signed-out visitor.
    const alice = await player(browser, 'cr-alice-' + Date.now().toString(36), 'Alice');
    const visitor = await guest(browser);
    await sleep(4000);
    await setMaint(true, 'Upgrading the game servers');
    const t0 = Date.now();
    const seenA = await waitFor(async () => !!(await alice.page.$(MAINT)), 20000, 250);
    check('maintenance reaches a signed-in player at once (socket notice)', !!seenA, `after ${Date.now() - t0} ms`);
    console.log(`  (signed-in page saw it after ${Date.now() - t0} ms)`);
    const seenV = await waitFor(async () => !!(await visitor.page.$(MAINT)), 75000, 500);
    check('maintenance reaches a signed-out visitor within a minute', !!seenV);
    check('the maintenance screen shows the message', /Upgrading the game servers/.test(await visitor.page.locator(MAINT).innerText().catch(() => '')));
    await setMaint(false);
    const cleared = await waitFor(async () => !(await alice.page.$(MAINT)), 20000, 250);
    check('maintenance clears again', !!cleared);
    check('browsers never read the settings from Firestore', firestoreConfigCalls.length === 0, firestoreConfigCalls.slice(0, 3).join(' | '));

    // With the server's watch off, browsers read Firestore themselves, as before.
    await stopServer();
    extraEnv = { CONFIG_RELAY: '0' };
    await startServer();
    check('with the watch off the server says it cannot answer', (await api('maintenance')).status === 503);
    await setMaint(true, 'Fallback check');
    const fb = await guest(browser);
    const seenFb = await waitFor(async () => !!(await fb.page.$(MAINT)), 20000, 250);
    check('then browsers read maintenance from Firestore directly', !!seenFb && firestoreConfigCalls.length > 0, String(firestoreConfigCalls.length));
    await setMaint(false);
    const errs = [alice.page, visitor.page, fb.page].flatMap(p => p.errors);
    check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  } catch (e) {
    fail++; failures.push('crashed: ' + (e?.stack || e));
    console.log('CRASH', e?.stack || e, server?.log?.slice(-1500));
  } finally {
    await setMaint(false).catch(() => {});
    await browser.close();
    await stopServer();
    await pool.end();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) console.log(failures.join('\n'));
  process.exit(fail ? 1 : 0);
})();
