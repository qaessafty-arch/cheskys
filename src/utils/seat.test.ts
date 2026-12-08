// Run with: npx tsx src/utils/seat.test.ts
import { resolveSeat } from './seat';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`); }
};

// Matchmaking: both seats written, host on either side.
const hostWhite = { hostId: 'A', guestId: 'B', whiteId: 'A', blackId: 'B', whitePlayer: { uid: 'A' }, blackPlayer: { uid: 'B' } };
const hostBlack = { hostId: 'A', guestId: 'B', whiteId: 'B', blackId: 'A', whitePlayer: { uid: 'B' }, blackPlayer: { uid: 'A' } };
check('host as white is white', resolveSeat(hostWhite, 'A') === 'w');
check('guest opposite a white host is black', resolveSeat(hostWhite, 'B') === 'b');
check('host as black is black', resolveSeat(hostBlack, 'A') === 'b');
check('guest opposite a black host is white', resolveSeat(hostBlack, 'B') === 'w');

// The bug: a player whose ID matches neither seat used to be told "black" whenever
// the host was white, so two such players were both black.
check('an unknown player is not seated black', resolveSeat(hostWhite, 'stranger') === null);
check('an unknown player is not seated white', resolveSeat(hostBlack, 'stranger') === null);

// Private room before the guest's seat is written.
const waitingBlack = { hostId: 'A', whiteId: 'A', blackId: 'guest_black', whitePlayer: { uid: 'A' }, blackPlayer: null };
const waitingWhite = { hostId: 'A', whiteId: 'guest_white', blackId: 'A', whitePlayer: null, blackPlayer: { uid: 'A' } };
check('guest takes the empty black seat', resolveSeat(waitingBlack, 'B') === 'b');
check('guest takes the empty white seat', resolveSeat(waitingWhite, 'B') === 'w');
check('host keeps white while waiting', resolveSeat(waitingBlack, 'A') === 'w');
check('host keeps black while waiting', resolveSeat(waitingWhite, 'A') === 'b');

// Guest joined: their player object fills the open seat, the ID stays a stand-in.
const joined = { ...waitingWhite, guestId: 'B', whitePlayer: { uid: 'B' } };
check('joined guest is white from the player object', resolveSeat(joined, 'B') === 'w');
check('host stays black after the guest joins', resolveSeat(joined, 'A') === 'b');
check('a third person is a spectator once both seats are taken', resolveSeat(joined, 'C') === null);

// The recorded guest whose seat was never written sits opposite the host.
const guestOnly = { hostId: 'A', guestId: 'B', whiteId: 'A', blackId: 'X' };
check('recorded guest sits opposite the host', resolveSeat(guestOnly, 'B') === 'b');

// After a rematch both the IDs and the player objects swap.
const rematch = { ...hostWhite, whiteId: 'B', blackId: 'A', whitePlayer: { uid: 'B' }, blackPlayer: { uid: 'A' } };
check('rematch swaps the host to black', resolveSeat(rematch, 'A') === 'b');
check('rematch swaps the guest to white', resolveSeat(rematch, 'B') === 'w');

// The two players never share a colour in any of these matches.
for (const [name, s] of Object.entries({ hostWhite, hostBlack, joined, rematch })) {
  check(`${name}: players get opposite colours`, resolveSeat(s, 'A') !== resolveSeat(s, 'B'));
}

check('no session means no seat', resolveSeat(null, 'A') === null);
check('no uid means no seat', resolveSeat(hostWhite, '') === null);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
