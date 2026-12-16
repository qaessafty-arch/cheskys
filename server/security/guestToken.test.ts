// Run with: npx tsx server/security/guestToken.test.ts
// Guest tokens: only the server can mint one, and one proves exactly one guest id.
import { guestTokenFor, newGuestId, verifyGuestToken } from './guestToken';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

const SECRET = 'test-secret-1';
const id = newGuestId();
check('new guest ids look like guest ids', /^guest_[A-Za-z0-9_-]{22}$/.test(id), id);
check('new guest ids differ', newGuestId() !== id);

const token = guestTokenFor(SECRET, id);
check('a token proves its guest id', verifyGuestToken(SECRET, token) === id);
check('another secret does not accept it', verifyGuestToken('other-secret', token) === null);

const [, , sig] = token.split('.');
check('a signature moved to another id is refused', verifyGuestToken(SECRET, `g1.guest_victim.${sig}`) === null);
check('an unsigned token is refused', verifyGuestToken(SECRET, `g1.${id}.`) === null);
check('a wrong prefix is refused', verifyGuestToken(SECRET, token.replace(/^g1/, 'g2')) === null);
check('extra parts are refused', verifyGuestToken(SECRET, token + '.x') === null);
check('a non-string is refused', verifyGuestToken(SECRET, { token }) === null);
check('an empty secret accepts nothing', verifyGuestToken('', token) === null);
check('a long token is refused', verifyGuestToken(SECRET, 'g1.' + 'a'.repeat(300)) === null);
let threw = false;
try { guestTokenFor(SECRET, 'real-user'); } catch { threw = true; }
check('no token is minted for an account uid', threw);

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
