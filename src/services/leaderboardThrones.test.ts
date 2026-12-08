// Run with: npx tsx src/services/leaderboardThrones.test.ts
import { pickPinned, arrangeBoard, toRankedPlayer, SKY_ROW_UID, THRONE_COUNT } from './leaderboardService';
import { founderSeat, DEVELOPER_EMAILS, INFINITE_STAT } from '../config/privilegedAccounts';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`); }
};

const player = (uid: string, elo: number, extra: Record<string, unknown> = {}) =>
  ({ id: uid, data: { uid, displayName: uid, elo, respectPoints: 100, gamesPlayed: 3, wins: 2, role: 'member', ...extra } });

// Seats come from the founder list, never from the profile alone.
check('first founder sits on throne 1', founderSeat(DEVELOPER_EMAILS[0]) === 1);
check('second founder sits on throne 2', DEVELOPER_EMAILS.length < 2 || founderSeat(DEVELOPER_EMAILS[1].toUpperCase()) === 2);
check('anyone else has no seat', founderSeat('someone@example.com') === 0 && founderSeat(null) === 0);

// Only role 'owner' (which players cannot set) puts a profile on a throne.
const docs = [
  player('cheater', 3000, { throneSeat: 1, pinned: 'owner', isOwner: true }),
  player('founderB', 800, { role: 'owner', throneSeat: 2, displayName: 'B' }),
  player('founderA', 800, { role: 'owner', throneSeat: 1, displayName: 'A' }),
  player('fakeSky', 2000, { role: 'grandmaster', badgeNumber: 12 }),
  { id: SKY_ROW_UID, data: { role: 'grandmaster', badgeNumber: 999, elo: INFINITE_STAT } },
];
const { owners, sky } = pickPinned(docs);
check('two founders found', owners.length === 2);
check('thrones ordered by seat', owners[0].uid === 'founderA' && owners[1].uid === 'founderB');
check('thrones numbered 1 and 2', owners[0].throneSeat === 1 && owners[1].throneSeat === 2);
check('a player claiming a seat is not crowned', !owners.some(o => o.uid === 'cheater'));
check('founders show infinite rating', owners.every(o => o.elo === INFINITE_STAT && o.pinned === 'owner'));
check('only the real Sky profile is Sky', sky.length === 1 && sky[0].uid === SKY_ROW_UID);

// Never more thrones than founders' seats.
const many = pickPinned(['x', 'y', 'z'].map(uid => player(uid, 800, { role: 'owner' })));
check(`at most ${THRONE_COUNT} thrones`, many.owners.length === THRONE_COUNT);

// The board: thrones first (rank 0), then Sky and players numbered from 1.
const rows = docs.map(d => toRankedPlayer(d.id, d.data)).filter((r): r is NonNullable<typeof r> => !!r);
const board = arrangeBoard(rows, owners, sky, 50, 'founderB');
check('thrones lead the board', board[0].uid === 'founderA' && board[1].uid === 'founderB');
check('thrones carry no number', board[0].rank === 0 && board[1].rank === 0);
check('Sky is ranked 1 below the thrones', board[2].uid === SKY_ROW_UID && board[2].rank === 1);
check('players follow from rank 2', board[3].uid === 'cheater' && board[3].rank === 2);
check('founders are not listed twice', board.filter(r => r.uid === 'founderA').length === 1);
check('current user is marked on their throne', board[1].isCurrentUser === true && board[0].isCurrentUser === false);
check('board size limit counts the thrones', arrangeBoard(rows, owners, sky, 3).length === 3);

// The Sky account itself is shown in place of the older seeded Sky profile.
const seededSky = { id: SKY_ROW_UID, data: { role: 'grandmaster', badgeNumber: 999, elo: INFINITE_STAT } };
const realSky = { id: 'skyAccountUid', data: { role: 'grandmaster', badgeNumber: 999, displayName: 'sky', username: 'sky' } };
check('the Sky account is shown over the seeded profile', pickPinned([seededSky, realSky]).sky[0].uid === 'skyAccountUid');
check('the seeded Sky profile still shows when no account has the role', pickPinned([seededSky]).sky[0].uid === SKY_ROW_UID);
check('only one Sky row', pickPinned([seededSky, realSky]).sky.length === 1);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
