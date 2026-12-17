// Run with: npx tsx server/security/reconnectToken.test.ts
// Reconnect tickets: signed by the server, bound to one game and player, and still valid after a
// restart when SESSION_SECRET is set (the key is derived from it, not random per process).
import { generateReconnectTicket, reconnectSecretFrom, verifyReconnectTicket } from './reconnectToken';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

// The key a restarted process would pick.
const a = reconnectSecretFrom({ SESSION_SECRET: 's1' });
const b = reconnectSecretFrom({ SESSION_SECRET: 's1' });
check('the same SESSION_SECRET gives the same key after a restart', a === b);
check('the key is not the session secret itself', a !== 's1' && /^[0-9a-f]{64}$/.test(a));
check('another SESSION_SECRET gives another key', reconnectSecretFrom({ SESSION_SECRET: 's2' }) !== a);
check('RECONNECT_SECRET wins when set', reconnectSecretFrom({ RECONNECT_SECRET: 'r', SESSION_SECRET: 's1' }) === 'r');
const r1 = reconnectSecretFrom({});
const r2 = reconnectSecretFrom({});
check('with neither set, each process picks its own random key', r1 !== r2 && /^[0-9a-f]{64}$/.test(r1));

// Tickets from this process.
const t = generateReconnectTicket('m1', 'u1', 'w', 3);
const v = verifyReconnectTicket(t);
check('a ticket from this server verifies', !!v && v.matchId === 'm1' && v.uid === 'u1' && v.color === 'w' && v.seq === 3);
const raw = Buffer.from(t, 'base64url').toString('utf-8');
const [payload, sig] = raw.split('::');
const forged = Buffer.from(`${payload.replace('"u1"', '"u2"')}::${sig}`).toString('base64url');
check('changing the player in a ticket breaks it', verifyReconnectTicket(forged) === null);
check('garbage is refused', verifyReconnectTicket('not-a-ticket') === null && verifyReconnectTicket('x'.repeat(3000)) === null);

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
