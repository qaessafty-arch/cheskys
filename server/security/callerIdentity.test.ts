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

// Guests: only the guest id their signed token proves.
const guest = resolveCaller(undefined, { uid: 'guest_abc', name: 'Guest' }, NOW, 'guest_abc');
check('guest with a token plays as that guest', guest.ok && guest.caller.uid === 'guest_abc' && guest.caller.verified === false);
const claimedOther = resolveCaller(undefined, { uid: 'guest_victim', name: 'Guest' }, NOW, 'guest_abc');
check('a guest cannot claim another guest id', claimedOther.ok && claimedOther.caller.uid === 'guest_abc');
const noToken = resolveCaller(undefined, { uid: 'guest_victim', name: 'Guest' }, NOW, null);
check('a claimed guest id without a token is refused (401)', noToken.ok === false && noToken.status === 401);
const anon = resolveCaller(undefined, undefined, NOW, null);
check('no session and no token is refused', anon.ok === false);
const tokenNoClaim = resolveCaller(undefined, undefined, NOW, 'guest_abc');
check('token alone is enough', tokenNoClaim.ok && tokenNoClaim.caller.uid === 'guest_abc');
const accountWithToken = resolveCaller(undefined, { uid: 'real-user' }, NOW, 'guest_abc');
check('an account uid without a session is refused even with a guest token', accountWithToken.ok === false);

// Malicious shapes are not guests.
const sneaky = resolveCaller(undefined, { uid: 'guest_../../admin' }, NOW, null);
check('guest-looking uid with path characters is refused', !sneaky.ok);
const sneakyToken = resolveCaller(undefined, undefined, NOW, 'guest_../x');
check('a malformed verified guest id is refused', !sneakyToken.ok);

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
