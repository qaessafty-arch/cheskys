import { Chess } from 'chess.js';
import { START, applyMove, clockAt, fromJoined, fromMoveMade, fromRecord, outcome, plyOf, type MatchState } from './matchState';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean) => { if (ok) passed++; else { failed++; console.log(`FAIL ${name}`); } };

const game = (...sans: string[]) => { const g = new Chess(); sans.forEach(s => g.move(s)); return { fen: g.fen(), pgn: g.pgn(), turn: g.turn() }; };
const record = (extra: object, ...sans: string[]): any => ({
  id: 'M', hostId: 'a', whiteId: 'a', blackId: 'b', whitePlayer: { uid: 'a', displayName: 'Ann', elo: 800 }, blackPlayer: { uid: 'b', displayName: 'Ben', elo: 800 },
  status: 'in_progress', winner: null, timeControl: { initialSeconds: 300, incrementSeconds: 3 }, whiteSecondsRemaining: 300, blackSecondsRemaining: 290, ...game(...sans), ...extra,
});
const base: MatchState = START;

check('ply is counted from the position', plyOf(game().fen) === 0 && plyOf(game('e4').fen) === 1 && plyOf(game('e4', 'e5', 'Nf3').fen) === 3);

const first = fromRecord(base, record({}, 'e4'), 1000);
check('the record sets the board', first.fen === game('e4').fen && first.moves.join() === 'e4');
const mine = applyMove(first, 'e7', 'e5')!;
check('my move shows at once', mine.moves.join() === 'e4,e5' && mine.waiting);
check('an illegal move is refused', applyMove(first, 'e7', 'e2') === null);
check('an older record does not take my move back', fromRecord(mine, record({ drawOfferFrom: 'a' }, 'e4'), 2000).moves.length === 2);
check('but what it says about the game is kept', fromRecord(mine, record({ drawOfferFrom: 'a' }, 'e4'), 2000).record?.drawOfferFrom === 'a');
check('the server position wins after a refused move', fromJoined(mine, { success: true, ...game('e4'), whiteSecondsRemaining: 300, blackSecondsRemaining: 290 }, 3000).moves.length === 1);
check('a refused join changes nothing', fromJoined(mine, { error: 'x' }, 3000) === mine);

const answered = fromMoveMade(mine, { ...game('e4', 'e5', 'Nf3'), from: 'g1', to: 'f3', whiteSecondsRemaining: 299, blackSecondsRemaining: 280 }, 5000);
check('the opponent\'s move arrives with its squares', answered.moves.length === 3 && answered.last?.to === 'f3' && !answered.waiting);
check('the clock runs for the side to move', clockAt(answered, 'b', 7000) === 278 && clockAt(answered, 'w', 7000) === 299);
check('a clock never goes below zero', clockAt(answered, 'b', 9e9) === 0);
check('no clock runs before the first move', clockAt(fromRecord(base, record({}), 0), 'w', 60000) === 300);
check('no clock runs after the end', clockAt(fromRecord(answered, record({ status: 'resigned', winner: 'w' }, 'e4', 'e5', 'Nf3'), 6000), 'b', 90000) === 290);
check('a record read late counts the time since the last move', clockAt(fromRecord(base, record({ lastMoveTimestamp: 1000 }, 'e4'), 11000), 'b', 11000) === 280);

const over = fromRecord(answered, record({ status: 'resigned', winner: 'w' }, 'e4', 'e5', 'Nf3'), 6000);
check('a rematch starts from an empty board', fromRecord(over, record({ whiteId: 'b', blackId: 'a' }), 7000).moves.length === 0);

check('a live game has no outcome', outcome(answered.record, 'w') === null);
check('win, loss and draw are told from the seat', outcome(over.record, 'w') === 'won' && outcome(over.record, 'b') === 'lost' && outcome(over.record, null) === 'white' && outcome(record({ status: 'draw', winner: 'draw' }), 'w') === 'draw');
check('a cancelled game is not a result', outcome(record({ status: 'aborted' }), 'w') === 'cancelled');
check('checkmate is decided while the winner chooses', outcome(record({ status: 'awaiting_fate', winner: 'b' }), 'w') === 'lost');

console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
