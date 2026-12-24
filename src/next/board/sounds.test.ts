import assert from 'node:assert';
import { soundOf } from './sounds';

const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
assert.equal(soundOf(start, 'e4'), 'move');
assert.equal(soundOf('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'exd5'), 'capture_pawn');
assert.equal(soundOf('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', 'Qh4#'), 'checkmate');
assert.equal(soundOf('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'O-O'), 'castling');
assert.equal(soundOf('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'Ra8+'), 'check');
assert.equal(soundOf('8/P7/7k/8/8/8/8/K7 w - - 0 1', 'a8=R'), 'promotion');
assert.equal(soundOf('7k/8/8/3pP3/8/8/8/K7 w - d6 0 2', 'exd6'), 'en_passant');
assert.equal(soundOf(start, 'Qh5'), 'move', 'a move that does not fit the position is still heard');
console.log('sounds: ok');
