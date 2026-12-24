import assert from 'node:assert';
import { plannedTargets } from './plan';

const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const sorted = (fen: string, from: string, side: 'w' | 'b') => plannedTargets(fen, from, side).sort();

assert.deepEqual(sorted(start, 'g8', 'b'), ['e7', 'f6', 'h6'], 'a knight: its moves, and the pawn it guards');
assert.deepEqual(sorted(start, 'e7', 'b'), ['d6', 'e5', 'e6', 'f6'], 'a pawn: forward, and where it could take');
assert.deepEqual(sorted(start, 'a7', 'b'), ['a5', 'a6', 'b6'], 'a pawn at the edge');
assert.deepEqual(sorted(start, 'g1', 'w'), [], 'nothing to plan on your own turn');
assert.deepEqual(sorted(start, 'g1', 'b'), [], 'never the other side\'s pieces');
assert.deepEqual(sorted(start, 'e4', 'b'), [], 'never an empty square');
// Black's rook guards its queen, so taking back can be planned.
assert(plannedTargets('3rk3/8/8/3q4/8/8/8/3RK3 w - - 0 1', 'd8', 'b').includes('d5'));
console.log('plan: ok');
