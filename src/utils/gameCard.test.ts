// Run with: npx tsx src/utils/gameCard.test.ts
import { buildGameCard, outcomeFor } from './gameCard';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

check('white wins, I played white: victory', outcomeFor('w', 'w') === 'victory');
check('white wins, I played black: defeat', outcomeFor('w', 'b') === 'defeat');
check('draw is a draw', outcomeFor('draw', 'w') === 'draw' && outcomeFor(null, 'b') === 'draw');
check('pass and play has no player colour: the winner is the victor', outcomeFor('b', null) === 'victory');

const SCHOLARS = '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# ';
const card = buildGameCard(SCHOLARS, 'w', 'w');
check('moves counted in full moves', card.moves === 4, String(card.moves));
check('the final position has white queen on f7', card.rows[1][5] === 'Q', JSON.stringify(card.rows[1]));
check('the checked black king is still on e8', card.rows[0][4] === 'k');
check('white view is not flipped', card.flipped === false && card.rows[7][4] === 'K');
check('the opening is named', card.opening.length > 0, card.opening);
check('headline names the winner', card.headline === 'White wins');

const asBlack = buildGameCard(SCHOLARS, 'w', 'b');
// Flipped view: rank 1 at the top, file h on the left. Your king (e8) is at the bottom, the queen on f7 is at row 6, column 2.
check('playing black flips the board so you sit at the bottom', asBlack.flipped === true && asBlack.rows[7][3] === 'k' && asBlack.rows[0][3] === 'K' && asBlack.rows[6][2] === 'Q', JSON.stringify([asBlack.rows[0], asBlack.rows[6], asBlack.rows[7]]));
check('defeat when black lost', asBlack.outcome === 'defeat');

const empty = buildGameCard('', null, 'w');
check('an unreadable or empty game still gives a card with the start position', empty.rows[0][0] === 'r' && empty.rows[7][0] === 'R' && empty.opening === '');

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
