import assert from 'node:assert';
import { BOT_DEFINITIONS } from '../../engine/bots';
import { BOTS, botById } from './cast';
import { boardOf, logOf, momentOf, newGame, outcomeOf, takeBack, type BotGame } from './game';

assert.equal(BOTS.length, BOT_DEFINITIONS.length, 'every bot of the engine is there');
assert.equal(new Set(BOTS.map(b => b.id)).size, BOTS.length);
assert(BOTS.every((b, i) => !i || b.elo >= BOTS[i - 1].elo), 'from easiest to hardest');
assert(BOTS.every(b => Object.values(b.says).length === 7 && Object.values(b.says).every(Boolean)), 'every bot has a line for every moment');

const g = (side: 'w' | 'b', ...uci: string[]): BotGame => ({ ...newGame('bot-pawn', side, true, 1), uci });
assert.equal(outcomeOf(g('w')), null);
assert.equal(momentOf(g('w')), 'hello');
assert.equal(momentOf(g('w', 'e2e4')), null);
// Fool's mate, seen from both sides.
const mate = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
assert.deepEqual(outcomeOf(g('w', ...mate)), { result: 'loss', reason: 'Checkmate.' });
assert.deepEqual(outcomeOf(g('b', ...mate)), { result: 'win', reason: 'Checkmate.' });
assert.equal(momentOf(g('b', ...mate)), 'beaten');
assert.equal(outcomeOf({ ...g('w', 'e2e4'), resigned: true })?.result, 'loss');
const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
assert.equal(outcomeOf(g('w', ...shuffle, ...shuffle))?.reason, 'Draw by threefold repetition.');

assert.deepEqual(takeBack(g('w', 'e2e4')).uci, [], 'before the bot answered');
assert.deepEqual(takeBack(g('w', 'e2e4', 'e7e5')).uci, [], 'after it answered');
assert.deepEqual(takeBack(g('b', 'e2e4', 'e7e5', 'g1f3')).uci, ['e2e4']);
assert.deepEqual(takeBack(g('b', 'e2e4')).uci, ['e2e4'], 'the bot\'s first move stays');
assert.equal(takeBack(g('b', 'e2e4')).help, 0);
assert.equal(takeBack(g('w', 'e2e4')).help, 1);

const takes = ['e2e4', 'd7d5', 'f1b5', 'c7c6', 'b5c6'];
assert.equal(momentOf(g('b', ...takes.slice(0, 3))), 'check');
assert.equal(momentOf(g('w', 'e2e4', 'g8f6', 'e4e5', 'h7h6', 'e5f6')), 'loses', 'the bot lost a knight');
assert.equal(momentOf(g('b', 'e2e4', 'g8f6', 'e4e5', 'h7h6', 'e5f6')), 'takes');

const log = logOf(g('b', ...mate), botById('bot-pawn')!, { result: 'win', reason: 'Checkmate.' });
assert(log.pgn.includes('[Result "0-1"]') && log.eloChange === 0 && log.practice && log.finalFen === boardOf(g('b', ...mate)).fen());
console.log('bot games: ok');
