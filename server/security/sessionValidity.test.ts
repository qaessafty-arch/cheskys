// Run with: npx tsx server/security/sessionValidity.test.ts
import {
  SessionValidator, judgeSession, parseSessionCookie, sessionStartMs, newSessionId, type AccountFacts, type SessionCookie,
} from './sessionValidity';
import { checkFreshAuth, requireFreshAuth, FRESH_AUTH_MAX_AGE_MS, FRESH_TOKEN_HEADER } from './freshAuth';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

const T0 = 1_800_000_000_000;
const ok: AccountFacts = { disabled: false, tokensValidAfterMs: T0 - 86_400_000, sessionsRevokedAtMs: null };
const cookie = (over: Partial<SessionCookie> = {}): SessionCookie =>
  ({ uid: 'player-1', sid: 'abcdefghijklmnop1234', authTimeMs: T0 - 3_600_000, issuedAt: T0 - 60_000, expiresAt: T0 + 86_400_000, ...over });

async function main() {
  // --- The decision ---
  check('a normal session is valid', judgeSession(cookie(), ok, false, T0).state === 'valid');
  check('expired is refused', (judgeSession(cookie({ expiresAt: T0 - 1 }), ok, false, T0) as any).reason === 'expired');
  check('deleted account is refused', (judgeSession(cookie(), null, false, T0) as any).reason === 'no-account');
  check('disabled account is refused', (judgeSession(cookie(), { ...ok, disabled: true }, false, T0) as any).reason === 'disabled');
  check('revoked tokens (sign-out-everywhere / password change) end older sessions',
    (judgeSession(cookie(), { ...ok, tokensValidAfterMs: T0 - 1000 }, false, T0) as any).reason === 'revoked');
  check('a sign-in after the revoke is valid', judgeSession(cookie({ authTimeMs: T0 - 500 }), { ...ok, tokensValidAfterMs: T0 - 1000 }, false, T0).state === 'valid');
  check('staff "end sessions" (sessionsRevokedAt) ends older sessions',
    (judgeSession(cookie(), { ...ok, sessionsRevokedAtMs: T0 - 1000 }, false, T0) as any).reason === 'revoked');
  check('a signed-out session id is refused', (judgeSession(cookie(), ok, true, T0) as any).reason === 'signed-out');
  check('a cookie from before session ids uses its issue time', sessionStartMs({ uid: 'u', issuedAt: 5 }) === 5 && judgeSession({ uid: 'u', issuedAt: T0 - 10, expiresAt: T0 + 10 }, ok, false, T0).state === 'valid');
  check('a cookie with no start time is refused', (judgeSession({ uid: 'u', expiresAt: T0 + 10 }, ok, false, T0) as any).reason === 'no-start-time');

  // --- Parsing ---
  check('parses a good cookie', parseSessionCookie(JSON.stringify(cookie()), T0)?.uid === 'player-1');
  check('refuses junk', parseSessionCookie('{nope', T0) === null && parseSessionCookie(JSON.stringify({ uid: '' }), T0) === null);
  check('refuses a malformed sid', parseSessionCookie(JSON.stringify(cookie({ sid: 'x' })), T0) === null);
  check('refuses an expired cookie', parseSessionCookie(JSON.stringify(cookie({ expiresAt: T0 - 1 })), T0) === null);
  check('session ids are random and well-formed', newSessionId() !== newSessionId() && /^[A-Za-z0-9_-]{16,64}$/.test(newSessionId()));

  // --- The validator: caching, sign-out, outages ---
  let now = T0;
  let facts: AccountFacts | null = ok;
  let down = false;
  const revokedStore = new Set<string>();
  const v = new SessionValidator({
    now: () => now,
    account: async () => { if (down) throw new Error('unavailable'); return facts; },
    isSidRevoked: async sid => { if (down) throw new Error('unavailable'); return revokedStore.has(sid); },
    revokeSid: async sid => { revokedStore.add(sid); },
  });
  const raw = JSON.stringify(cookie());
  check('valid session passes', (await v.check(raw)).state === 'valid');
  await Promise.all([v.check(raw), v.check(raw), v.check(raw)]);
  check('one account lookup per minute, not per request', v.lookups.account === 1 && v.lookups.sid === 1, JSON.stringify(v.lookups));
  {
    const burst = new SessionValidator({ now: () => now, account: async () => { await new Promise(r => setTimeout(r, 20)); return ok; }, isSidRevoked: async () => false, revokeSid: async () => {} });
    await Promise.all(Array.from({ length: 10 }, () => burst.check(raw)));
    check('simultaneous requests share one lookup', burst.lookups.account === 1, String(burst.lookups.account));
  }
  facts = { ...ok, disabled: true };
  check('disabling is seen once the 60 s cache ends', (await v.check(raw)).state === 'valid');
  now += 61_000;
  check('…then the disabled account is refused', (await v.check(raw)).state === 'invalid');
  facts = ok;
  v.forgetUser('player-1');
  check('forgetUser reads the account again at once', (await v.check(raw)).state === 'valid');

  await v.revoke(cookie());
  check('sign-out stores the session id', revokedStore.has('abcdefghijklmnop1234'));
  check('a copy of a signed-out cookie is refused at once', ((await v.check(raw)) as any).reason === 'signed-out');
  {
    // Another server instance (or a restart) learns it from the store.
    const other = new SessionValidator({ now: () => now, account: async () => ok, isSidRevoked: async sid => revokedStore.has(sid), revokeSid: async () => {} });
    check('the sign-out holds on another instance', ((await other.check(raw)) as any).reason === 'signed-out');
  }

  const raw2 = JSON.stringify(cookie({ sid: 'zyxwvutsrqponmlk9876' }));
  check('another session of the same player still works', (await v.check(raw2)).state === 'valid');
  down = true;
  now += 61_000;
  check('outage: a recently checked session stays usable', (await v.check(raw2)).state === 'valid');
  now += 16 * 60_000;
  check('outage: after 15 min it is unverifiable (not invalid, cookie kept)', (await v.check(raw2)).state === 'unverifiable');
  const raw3 = JSON.stringify(cookie({ sid: 'neverseenbefore12345' }));
  check('outage: a never-checked session is unverifiable', (await v.check(raw3)).state === 'unverifiable');
  down = false;
  facts = { ...ok, tokensValidAfterMs: now };
  v.forgetAllSessionsOf('player-1');
  check('sign-out-everywhere: every older session refused', ((await v.check(raw2)) as any).reason === 'revoked');
  {
    const small = new SessionValidator({ now: () => now, account: async () => ok, isSidRevoked: async () => false, revokeSid: async () => {}, maxEntries: 3 });
    for (let i = 0; i < 10; i++) await small.check(JSON.stringify(cookie({ uid: `u${i}`, sid: `sessionnumber${String(i).padStart(7, '0')}` })));
    check('caches are bounded', (small as any).accounts.size <= 3 && (small as any).sids.size <= 3);
  }

  // --- Fresh sign-in for economy admin actions ---
  const NOW = T0;
  const tokenFor = (uid: string, authAgeMs: number) => JSON.stringify({ uid, auth_time: Math.floor((NOW - authAgeMs) / 1000) });
  // Stand-in for Admin SDK verifyIdToken: "verifies" only tokens this test made, throws otherwise.
  const verify = async (t: string) => { try { return JSON.parse(t); } catch { throw new Error('bad signature'); } };
  const pad = (t: string) => t.padEnd(40, ' ');
  const fresh = (token: unknown, sessionUid: string | null = 'founder-1') => checkFreshAuth({ token, sessionUid, verify: t => verify(t.trim()), now: () => NOW });
  check('no session → refused', ((await fresh(pad(tokenFor('founder-1', 0)), null)) as any).status === 401);
  check('no token → refused', ((await fresh(undefined)) as any).reason === 'missing-token');
  check('forged / bad-signature token → refused', ((await fresh('x'.repeat(50))) as any).reason === 'invalid-token');
  check('sign-in 1 minute ago → allowed', (await fresh(pad(tokenFor('founder-1', 60_000)))).ok === true);
  check('sign-in 4 m 59 s ago → allowed', (await fresh(pad(tokenFor('founder-1', FRESH_AUTH_MAX_AGE_MS - 1000)))).ok === true);
  check('sign-in 5 m 01 s ago → refused (stale)', ((await fresh(pad(tokenFor('founder-1', FRESH_AUTH_MAX_AGE_MS + 1000)))) as any).reason === 'stale-sign-in');
  check('sign-in yesterday → refused', ((await fresh(pad(tokenFor('founder-1', 86_400_000)))) as any).reason === 'stale-sign-in');
  check('sign-in time in the future → refused', ((await fresh(pad(tokenFor('founder-1', -10 * 60_000)))) as any).reason === 'auth-time-in-future');
  check("another account's token → 403", ((await fresh(pad(tokenFor('someone-else', 0)))) as any).status === 403);
  check('token without auth_time → refused', ((await fresh(pad(JSON.stringify({ uid: 'founder-1' })))) as any).reason === 'no-auth-time');
  check('revoked/disabled (verify throws) → refused', ((await checkFreshAuth({ token: pad('x'), sessionUid: 'founder-1', verify: async () => { throw new Error('auth/id-token-revoked'); }, now: () => NOW })) as any).reason === 'invalid-token');
  {
    // The middleware reads only the header token and the server clock; a client-sent time is ignored.
    let nextCalled = false;
    let sent: any = null;
    const mw = requireFreshAuth(t => verify(t.trim()), () => 'founder-1', () => NOW);
    const res: any = { status(c: number) { sent = { c }; return this; }, json(b: any) { sent.b = b; return this; } };
    await mw({ headers: { [FRESH_TOKEN_HEADER]: pad(tokenFor('founder-1', 60 * 60_000)) }, body: { authTime: NOW, auth_time: NOW / 1000 } } as any, res, () => { nextCalled = true; });
    check('middleware: client timestamps cannot make an old sign-in fresh', !nextCalled && sent?.c === 401 && sent?.b?.reauthRequired === true, JSON.stringify(sent));
    nextCalled = false;
    await mw({ headers: { [FRESH_TOKEN_HEADER]: pad(tokenFor('founder-1', 30_000)) }, body: {} } as any, res, () => { nextCalled = true; });
    check('middleware: a fresh token passes', nextCalled);
  }

  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  if (failed) process.exit(1);
}

main().catch(e => { console.error(e); process.exit(1); });
