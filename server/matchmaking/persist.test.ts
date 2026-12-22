import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { pgnOf, snapshotOf } from './persist';
import type { MatchSession } from './types';

// The saved game must be exactly what chess.js would write, for whole games of random moves.
let seed = 7;
const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const session = (chess: Chess) => ({ matchId: 'm', chess, movesList: [], movesCount: 0, status: 'active', lastMoveAt: 0,
  whiteSecondsRemaining: 60, blackSecondsRemaining: 60 }) as unknown as MatchSession;
const add = (m: MatchSession, r: ReturnType<Chess['move']>) => m.movesList.push({ from: r.from, to: r.to, san: r.san, piece: r.piece, captured: r.captured, timestamp: 0 });

let positions = 0;
for (let g = 0; g < 12; g++) {
  const m = session(new Chess());
  if (g % 3 === 0) pgnOf(m); // some games are saved before the first move
  while (!m.chess.isGameOver() && m.movesList.length < 120) {
    const moves = m.chess.moves({ verbose: true });
    add(m, m.chess.move(moves[Math.floor(random() * moves.length)].san));
    if (g % 4 === 3 && random() < 0.2) continue; // a save can be missed
    const saved = snapshotOf(m);
    assert.equal(saved.pgn, m.chess.pgn());
    assert.deepEqual(saved.moves, m.chess.history());
    assert.equal(saved.moveCount, m.movesList.length);
    assert.equal(saved.lastMoveTo, m.movesList.at(-1)!.to);
    positions++;
  }
  // A rematch starts over on the same session.
  m.chess = new Chess(); m.movesList = [];
  assert.equal(pgnOf(m), new Chess().pgn());
  add(m, m.chess.move('e4'));
  assert.equal(pgnOf(m), m.chess.pgn());
}

// A game that began from a set position is still written by chess.js.
const set = session(new Chess('4k3/8/8/8/8/8/4P3/4K3 b - - 0 40'));
pgnOf(set);
add(set, set.chess.move('Kd7'));
assert.equal(snapshotOf(set).pgn, set.chess.pgn());
assert.deepEqual(snapshotOf(set).moves, ['Kd7']);
console.log(`persist: ${positions} saved positions match chess.js`);
