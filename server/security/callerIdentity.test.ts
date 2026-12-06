// Run with: npx tsx server/security/callerIdentity.test.ts
// Checks that a caller cannot claim another player's account in the game REST API.
import { resolveCaller, sessionFromCookie, playsIn } from './callerIdentity';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

const NOW = 1_800_000_000_000;
const session = (over: Record<string, unknown> = {}) => JSON.stringify({ uid: 'real-user', displayName: 'Real', expiresAt: NOW + 60_000, ...over });

// A verified session wins over whatever the body claims.
const spoofed = resolveCaller(session(), { uid: 'someone-else', name: 'Imposter' }, NOW);
check('signed-in caller keeps their own uid', spoofed.ok && spoofed.caller.uid === 'real-user', JSON.stringify(spoofed));
check('signed-in caller is marked verified', spoofed.ok && spoofed.caller.verified === true);
check('signed-in caller uses the account name, not the claimed one', spoofed.ok && spoofed.caller.name === 'Real');

// No session: a claimed account uid is refused.
const noCookieAccount = resolveCaller(undefined, { uid: 'real-user', name: 'Real' }, NOW);
check('claimed account uid without a session is refused (401)', noCookieAccount.ok === false && noCookieAccount.status === 401);

// Expired session counts as no session.
const expired = resolveCaller(session({ expiresAt: NOW - 1 }), { uid: 'real-user' }, NOW);
check('expired session is treated as signed out', expired.ok === false && expired.status === 401);

// Guests keep a stable identity from the client, so online play still works for them.
const guest = resolveCaller(undefined, { uid: 'guest_1700000000000', name: 'Guest' }, NOW);
check('guest uid is accepted unchanged', guest.ok && guest.caller.uid === 'guest_1700000000000' && guest.caller.verified === false);

// A caller that sends no uid gets a fresh guest identity, never an account uid.
const anon = resolveCaller(undefined, undefined, NOW);
check('no uid gives a fresh guest identity', anon.ok && anon.caller.uid.startsWith('guest_') && anon.caller.verified === false);
const anon2 = resolveCaller(undefined, undefined, NOW);
check('fresh guest identities differ', anon.ok && anon2.ok && anon.caller.uid !== anon2.caller.uid);

// Malicious shapes are not guests.
const sneaky = resolveCaller(undefined, { uid: 'guest_../../admin' }, NOW);
check('guest-looking uid with path characters is refused', !sneaky.ok);

// Cookie parsing.
check('malformed cookie is no session', sessionFromCookie('{not json', NOW) === null);
check('cookie without a uid is no session', sessionFromCookie(JSON.stringify({ displayName: 'x' }), NOW) === null);
check('valid cookie object is read', sessionFromCookie(session(), NOW)?.uid === 'real-user');

// Cancelling: only a verified player of that game.
const match = { whiteUid: 'real-user', blackUid: 'other-user' };
check('player of the game may cancel', playsIn(match, { uid: 'real-user', verified: true }));
check('stranger may not cancel', !playsIn(match, { uid: 'stranger', verified: true }));
check('unverified guest may not cancel by claiming the uid', !playsIn({ whiteUid: 'guest_1', blackUid: '' }, { uid: 'guest_1', verified: false }));

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
