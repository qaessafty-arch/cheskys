// Run with: npx tsx src/config/privilegedAccounts.test.ts
import { privilegedAccountOf, privilegedAccountForEmail, showStat, INFINITE_STAT, skyProfileFields } from './privilegedAccounts';
import { onlineEloDelta } from '../utils/onlineElo';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`); }
};

// Owner and Sky accounts need a verified email.
check('verified founder is the owner', privilegedAccountOf({ email: 'qaessafty@gmail.com', emailVerified: true }) === 'founder');
check('second founder email is the owner', privilegedAccountOf({ email: 'QAYSSAFTY@gmail.com', emailVerified: true }) === 'founder');
check('verified Sky email is Sky', privilegedAccountOf({ email: 'stargirlllhelin@gmail.com', emailVerified: true }) === 'sky');
check('unverified founder email gets nothing', privilegedAccountOf({ email: 'qaessafty@gmail.com', emailVerified: false }) === null);
check('unverified Sky email gets nothing', privilegedAccountOf({ email: 'stargirlllhelin@gmail.com' }) === null);
check('other players get nothing', privilegedAccountOf({ email: 'player@example.com', emailVerified: true }) === null);
check('signed out gets nothing', privilegedAccountOf(null) === null);
check('unverified founder email is still recognised (to ask for verification)', privilegedAccountForEmail('qaessafty@gmail.com') === 'founder');

// Infinite stats show as ∞.
check('infinite stat shows ∞', showStat(INFINITE_STAT) === '∞');
check('normal stat shows the number', showStat(1450) === 1450);

// Online Elo: within the rules' limits, using the server's figure when there is one.
check('win against equal player gains', onlineEloDelta(1200, 1200, 1, 0, null) === 20);
check('loss against equal player loses', onlineEloDelta(1200, 1200, 0, 0, null) === -20);
check('draw against equal player is 0', onlineEloDelta(1200, 1200, 0.5, 0, null) === 0);
check('upset win is capped at +50', onlineEloDelta(800, 2400, 1, 0, null) <= 50);
check('server figure is used', onlineEloDelta(1200, 1200, 1, 0, 12) === 12);
check('server figure is capped', onlineEloDelta(1200, 1200, 1, 0, 300) === 50);

// The Sky account's own profile carries the Sky name and role the leaderboard pins.
const sky = skyProfileFields();
check('Sky profile is named sky', sky.username === 'sky' && sky.displayName === 'sky');
check('Sky profile has the Sky role and badge', sky.role === 'grandmaster' && sky.badgeNumber === 999);
check('Sky profile is not owner', (sky.role as string) !== 'owner');

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
