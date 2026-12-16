/**
 * Stage D1 (H1, H2, H3) against the real game server and the Firebase emulators. Local only:
 * every account is synthetic and lives in the Auth emulator.
 *
 * Needs:
 *   1. npx firebase-tools emulators:start --only auth,firestore --project gen-lang-client-0785877481
 *      (auth 9099, firestore 8085, firestore.rules loaded)
 *   2. FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
 *      SESSION_CHECK_TTL_MS=200 PORT=3100 npx tsx server.ts
 * Then: npx tsx tests/session-security.integration.ts
 */
import { io as connectSocket } from 'socket.io-client';
import { DEVELOPER_EMAILS } from '../src/config/privilegedAccounts';

const APP = process.env.E2E_SERVER || 'http://127.0.0.1:3100';
const AUTH = 'http://127.0.0.1:9099';
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;
const API_KEY = 'fake-api-key';
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const run = Date.now().toString(36);
let visitor = 10;
/** Each test sign-in looks like a different visitor arriving through Render's proxy. */
const RUN_VISITOR = `203.0.113.${1 + Math.floor(Math.random() * 200)}`;
const nextVisitor = () => `198.51.100.${(visitor++ % 240) + 1}`;

async function signUp(email: string, password = 'pass-word-123') {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const j: any = await r.json();
  if (!j.idToken) throw new Error('signUp failed ' + JSON.stringify(j).slice(0, 200));
  return { uid: j.localId as string, idToken: j.idToken as string, email, password };
}
async function signIn(email: string, password = 'pass-word-123') {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const j: any = await r.json();
  if (!j.idToken) throw new Error('signIn failed');
  return j.idToken as string;
}
async function adminUpdate(body: Record<string, unknown>) {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, { method: 'POST', headers: OWNER, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('accounts:update ' + r.status + ' ' + (await r.text()).slice(0, 200));
}
async function patchDoc(path: string, fields: Record<string, any>) {
  const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await fetch(`${FS}/${path}?${mask}`, { method: 'PATCH', headers: OWNER, body: JSON.stringify({ fields }) });
  if (!r.ok) throw new Error('patch ' + path + ' ' + r.status);
}
async function getDoc(path: string): Promise<any | null> {
  const r = await fetch(`${FS}/${path}`, { headers: OWNER });
  return r.ok ? r.json() : null;
}

/** Signs in to the game server; returns the raw Cookie header value. */
async function sessionLogin(idToken: string): Promise<{ status: number; cookie: string | null; body: any }> {
  const r = await fetch(`${APP}/api/auth/session-login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextVisitor() }, body: JSON.stringify({ idToken }),
  });
  const set = r.headers.get('set-cookie');
  const cookie = set ? set.split(';')[0] : null;
  let body: any = null; try { body = await r.json(); } catch { /* none */ }
  return { status: r.status, cookie, body };
}
const call = (path: string, cookie: string | null, init: RequestInit & { headers?: Record<string, string> } = {}) =>
  fetch(`${APP}${path}`, { ...init, headers: { ...(init.headers || {}), ...(cookie ? { Cookie: cookie } : {}) } });
const verify = async (cookie: string | null) => (await call('/api/auth/session-verify', cookie)).status;
const waitCache = () => sleep(400); // SESSION_CHECK_TTL_MS=200 on the test server

/** An emulator ID token with a chosen auth_time (the emulator does not check signatures). */
function tokenWithAuthTime(realToken: string, authTimeSec: number): string {
  const [h, p] = realToken.split('.');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
  payload.auth_time = authTimeSec;
  return `${h}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.`;
}

function socketIdentity(cookie: string | null, claimedUid: string, guestToken?: string): Promise<'connected' | string> {
  return new Promise(resolve => {
    const s = connectSocket(APP, { transports: ['websocket'], auth: guestToken ? { uid: claimedUid, guestToken } : { uid: claimedUid }, extraHeaders: cookie ? { Cookie: cookie } : {}, reconnection: false, timeout: 8000 });
    const done = (v: string) => { s.close(); resolve(v); };
    s.on('connect', () => done('connected'));
    s.on('connect_error', (e: any) => done(e?.message || 'error'));
  });
}

async function main() {
  // ---------- H1: headers on the real server ----------
  const home = await fetch(`${APP}/`);
  check('H1 real server: no X-Powered-By', !home.headers.has('x-powered-by'));
  check('H1 real server: X-Frame-Options DENY', home.headers.get('x-frame-options') === 'DENY');
  check('H1 real server: nosniff + Referrer-Policy', home.headers.get('x-content-type-options') === 'nosniff' && !!home.headers.get('referrer-policy'));
  const api = await fetch(`${APP}/api/health`);
  check('H1 real server: API responses carry the headers too', api.headers.get('x-frame-options') === 'DENY' && !api.headers.has('x-powered-by'));
  const rep = await fetch(`${APP}/api/security/csp-report`, { method: 'POST', headers: { 'Content-Type': 'application/csp-report' }, body: JSON.stringify({ 'csp-report': { 'effective-directive': 'img-src', 'blocked-uri': 'https://x.example/a.png', 'document-uri': `${APP}/play` } }) });
  check('H1 real server: CSP report endpoint answers 204', rep.status === 204, String(rep.status));

  // ---------- normal sign-in, session, sign-out ----------
  const alice = await signUp(`alice-${run}@example.com`);
  const a1 = await sessionLogin(alice.idToken);
  check('sign-in works', a1.status === 200 && !!a1.cookie, `${a1.status} ${JSON.stringify(a1.body)}`);
  check('the session id is not shown to the page', a1.body?.session && !('sid' in a1.body.session));
  check('a valid session works (session-verify)', (await verify(a1.cookie)) === 200);
  check('a valid session works (KÛRO wallet)', (await call('/api/shop/me', a1.cookie)).status === 200);
  const copy = a1.cookie; // what someone who copied the cookie would hold
  const out = await call('/api/auth/session-logout', a1.cookie, { method: 'POST' });
  check('sign-out answers 200 and clears the cookie', out.status === 200 && /chesskys_auth_session=;/.test(out.headers.get('set-cookie') || ''));
  check('a copy of a signed-out cookie no longer works', (await verify(copy)) === 401);
  check('…nor for KÛRO', (await call('/api/shop/me', copy)).status === 401);
  const sid = JSON.parse(decodeURIComponent(copy!.split('=')[1]).replace(/^s:/, '').replace(/\.[^.]+$/, '')).sid;
  check('the sign-out is stored for other instances (revoked_sessions)', !!(await getDoc(`revoked_sessions/${sid}`)));
  const a2 = await sessionLogin(await signIn(alice.email));
  check('signing in again works after signing out', a2.status === 200 && (await verify(a2.cookie)) === 200);

  // ---------- tampering ----------
  const forged = a2.cookie!.replace(/\.[^.]+$/, '.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  check('a cookie with a forged signature is refused', (await verify(forged)) === 401);
  check('an unsigned cookie is refused', (await verify(`chesskys_auth_session=${encodeURIComponent(JSON.stringify({ uid: alice.uid, issuedAt: Date.now() }))}`)) === 401);

  // ---------- disabled account ----------
  const bob = await signUp(`bob-${run}@example.com`);
  const b1 = await sessionLogin(bob.idToken);
  check('bob signed in', (await verify(b1.cookie)) === 200);
  await adminUpdate({ localId: bob.uid, disableUser: true });
  await waitCache();
  check('a disabled account: existing session refused', (await verify(b1.cookie)) === 401);
  check('a disabled account: KÛRO refused', (await call('/api/shop/me', b1.cookie)).status === 401);
  check('a disabled account cannot start a new session', (await sessionLogin(bob.idToken)).status === 401);
  check('a disabled account cannot claim its uid on the game socket', (await socketIdentity(b1.cookie, bob.uid)) !== 'connected');
  await adminUpdate({ localId: bob.uid, disableUser: false });
  await waitCache();

  // ---------- revoked tokens (Admin SDK revoke / sign-out-everywhere) ----------
  const carol = await signUp(`carol-${run}@example.com`);
  const c1 = await sessionLogin(carol.idToken);
  check('carol: socket accepts her verified session', (await socketIdentity(c1.cookie, carol.uid)) === 'connected');
  await sleep(1100);
  await adminUpdate({ localId: carol.uid, validSince: String(Math.floor(Date.now() / 1000)) });
  await waitCache();
  check('revoked tokens: existing session refused', (await verify(c1.cookie)) === 401);
  check('revoked tokens: the old ID token cannot start a session', (await sessionLogin(carol.idToken)).status === 401);
  check('revoked tokens: the socket no longer accepts the session', (await socketIdentity(c1.cookie, carol.uid)) !== 'connected');
  const c2 = await sessionLogin(await signIn(carol.email));
  check('revoked tokens: a new sign-in works', c2.status === 200 && (await verify(c2.cookie)) === 200);

  // ---------- staff "end sessions" (users/{uid}.sessionsRevokedAt) ----------
  await sleep(50);
  await patchDoc(`users/${carol.uid}`, { sessionsRevokedAt: { timestampValue: new Date().toISOString() } });
  await waitCache();
  check('staff "end sessions": existing session refused', (await verify(c2.cookie)) === 401);

  // ---------- password change ----------
  const dave = await signUp(`dave-${run}@example.com`);
  const d1 = await sessionLogin(dave.idToken);
  check('dave signed in', (await verify(d1.cookie)) === 200);
  await sleep(1100);
  const pw = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:update?key=${API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: dave.idToken, password: 'new-pass-word-456', returnSecureToken: true }),
  });
  const pwBody: any = await pw.json();
  await waitCache();
  const afterPw = await verify(d1.cookie);
  check('password change: the session from before is refused', afterPw === 401, `status ${afterPw}; emulator returned ${pw.status}`);
  // Firebase moves tokensValidAfterTime to the change, and the token the update returns keeps the
  // old auth_time, so it is refused too: the player signs in again with the new password.
  if (pwBody.idToken) check('password change: the token from before the change cannot start a session', (await sessionLogin(pwBody.idToken)).status === 401);
  const d2 = await sessionLogin(await signIn(dave.email, 'new-pass-word-456'));
  check('password change: signing in with the new password works', d2.status === 200 && (await verify(d2.cookie)) === 200);

  // ---------- sign-out everywhere ----------
  const erin = await signUp(`erin-${run}@example.com`);
  const phone = await sessionLogin(erin.idToken);
  await sleep(1100);
  const laptop = await sessionLogin(await signIn(erin.email));
  check('two sessions of one player', (await verify(phone.cookie)) === 200 && (await verify(laptop.cookie)) === 200);
  await sleep(1100);
  const everywhere = await call('/api/auth/sign-out-everywhere', laptop.cookie, { method: 'POST', headers: { 'X-Forwarded-For': nextVisitor() } });
  check('sign-out-everywhere answers 200', everywhere.status === 200, String(everywhere.status));
  check('sign-out-everywhere: this device signed out', (await verify(laptop.cookie)) === 401);
  check('sign-out-everywhere: the other device signed out too', (await verify(phone.cookie)) === 401);
  check('sign-out-everywhere needs a session', (await call('/api/auth/sign-out-everywhere', null, { method: 'POST', headers: { 'X-Forwarded-For': nextVisitor() } })).status === 401);

  // ---------- legacy cookie (no session id) gets one ----------
  // Not forgeable from outside (it must be signed), so this is checked in the unit tests.

  // ---------- owner economy actions need a fresh sign-in ----------
  const founderEmail = DEVELOPER_EMAILS[0];
  if (!founderEmail) {
    check('founder account configured for the grant test', false, 'DEVELOPER_EMAILS is empty');
  } else {
    let owner: { uid: string; idToken: string };
    try { owner = await signUp(founderEmail); } catch { owner = { uid: '', idToken: await signIn(founderEmail) }; }
    if (!owner.uid) owner.uid = JSON.parse(Buffer.from(owner.idToken.split('.')[1], 'base64url').toString()).user_id;
    await adminUpdate({ localId: owner.uid, emailVerified: true });
    const ownerToken = await signIn(founderEmail);
    const o1 = await sessionLogin(ownerToken);
    check('owner signed in', o1.status === 200);
    const target = alice.uid;
    const grant = (headers: Record<string, string> = {}, amount = 7) =>
      call('/api/shop/admin/grant', o1.cookie, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ uid: target, amount, reason: 'D1 integration test' }) });
    const before = Number((await getDoc(`academy/${target}`))?.fields?.kuro?.integerValue ?? 0);
    const noToken = await grant();
    check('grant without a fresh sign-in token: 401 reauthRequired', noToken.status === 401 && (await noToken.json() as any).reauthRequired === true);
    const nowSec = Math.floor(Date.now() / 1000);
    const stale = await grant({ 'x-fresh-id-token': tokenWithAuthTime(ownerToken, nowSec - 10 * 60) });
    check('grant with a sign-in from 10 minutes ago: refused (old auth cannot grant KÛRO)', stale.status === 401);
    const sixMin = await grant({ 'x-fresh-id-token': tokenWithAuthTime(ownerToken, nowSec - 6 * 60) });
    check('grant with a sign-in from 6 minutes ago: refused', sixMin.status === 401);
    const future = await grant({ 'x-fresh-id-token': tokenWithAuthTime(ownerToken, nowSec + 10 * 60) });
    check('grant with a sign-in time in the future: refused', future.status === 401);
    const garbage = await grant({ 'x-fresh-id-token': 'not.a.token-at-all-really' });
    check('grant with a junk token: refused', garbage.status === 401);
    const otherUsers = await grant({ 'x-fresh-id-token': await signIn(alice.email) });
    check("grant with another account's fresh token: refused", otherUsers.status === 403);
    const ownerOld = await signIn(founderEmail);
    const clientClock = await call('/api/shop/admin/grant', o1.cookie, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-fresh-id-token': tokenWithAuthTime(ownerOld, nowSec - 3600) }, body: JSON.stringify({ uid: target, amount: 7, reason: 'x', auth_time: nowSec, authTime: Date.now() }) });
    check('a client-sent time in the body changes nothing', clientClock.status === 401);
    const afterRefused = Number((await getDoc(`academy/${target}`))?.fields?.kuro?.integerValue ?? 0);
    check('no refused grant changed the balance', afterRefused === before, `${before} → ${afterRefused}`);
    const ok = await grant({ 'x-fresh-id-token': await signIn(founderEmail) });
    const okBody: any = await ok.json();
    check('grant with a fresh sign-in: allowed', ok.status === 200 && okBody.kuro === before + 7, `${ok.status} ${JSON.stringify(okBody)}`);
    // Price changes (super admin) follow the same rule.
    const priceNoToken = await call('/api/shop/admin/product', o1.cookie, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ productId: 'emblem-mountain', patch: { price: 70 }, reason: 'D1 test' }) });
    check('price change without a fresh sign-in: refused', priceNoToken.status === 401 || priceNoToken.status === 403, String(priceNoToken.status));
    // A non-owner with a fresh token still cannot grant.
    const a3 = await sessionLogin(await signIn(alice.email));
    const notOwner = await call('/api/shop/admin/grant', a3.cookie, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-fresh-id-token': await signIn(alice.email) }, body: JSON.stringify({ uid: alice.uid, amount: 1000, reason: 'self grant' }) });
    check('a player with a fresh sign-in still cannot grant (403)', notOwner.status === 403);
    // A revoked owner session cannot grant even with a fresh token from before the revoke.
    const freshBeforeRevoke = await signIn(founderEmail);
    await sleep(1100);
    await adminUpdate({ localId: owner.uid, validSince: String(Math.floor(Date.now() / 1000)) });
    await waitCache();
    const revokedGrant = await call('/api/shop/admin/grant', o1.cookie, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-fresh-id-token': freshBeforeRevoke }, body: JSON.stringify({ uid: target, amount: 7, reason: 'after revoke' }) });
    check('owner session revoked: grant refused even with a recent token', revokedGrant.status === 401, String(revokedGrant.status));
  }

  // ---------- H2 on the real server: forged addresses ----------
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++) {
    const r = await fetch(`${APP}/api/auth/session-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `192.0.2.${i + 1}, ${RUN_VISITOR}`, 'x-vercel-forwarded-for': `192.0.2.${i + 100}`, 'x-real-ip': `192.0.2.${i + 150}`, 'cf-connecting-ip': `192.0.2.${i + 200}` },
      body: JSON.stringify({ idToken: 'x' }),
    });
    statuses.push(r.status);
  }
  check('H2 real server: changing forged address headers cannot dodge the sign-in limit', statuses.slice(0, 5).every(s => s === 401) && statuses[5] === 429 && statuses[6] === 429, statuses.join(','));
  const otherVisitor = await fetch(`${APP}/api/auth/session-login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `${RUN_VISITOR.replace(/\d+$/, '')}${(Number(RUN_VISITOR.split('.')[3]) + 1)}` }, body: JSON.stringify({ idToken: 'x' }) });
  check('H2 real server: another visitor is not affected', otherVisitor.status === 401, String(otherVisitor.status));

  // ---------- guests ----------
  check('guests: the catalog is open without a session', (await call('/api/shop/catalog', null, { headers: { 'X-Forwarded-For': nextVisitor() } })).status === 200);
  const guest = await (await fetch(`${APP}/api/guest/token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json() as { uid: string; token: string };
  check('guests: the server issues a signed guest id', /^guest_/.test(guest.uid) && typeof guest.token === 'string');
  check('guests: a guest socket with its token connects', (await socketIdentity(null, guest.uid, guest.token)) === 'connected');
  check('guests: claiming a guest id without its token is refused', (await socketIdentity(null, guest.uid)) !== 'connected');
  check('guests: claiming an account uid without a session is refused', (await socketIdentity(null, alice.uid)) !== 'connected');

  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
