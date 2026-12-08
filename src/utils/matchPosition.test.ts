// Run with: npx tsx src/utils/matchPosition.test.ts
import { isSamePosition, positionKey } from './matchPosition';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean) => { if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`); } };

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const AFTER_E4_LATER_CLOCK = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 3 9';
const AFTER_E4_D5 = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';

check('the same position matches', isSamePosition(AFTER_E4, AFTER_E4));
check('move clocks do not make a position differ', isSamePosition(AFTER_E4_LATER_CLOCK, AFTER_E4));
check('a later position does not match an earlier one', !isSamePosition(AFTER_E4_D5, AFTER_E4));
check('a stored position that is missing never matches', !isSamePosition(undefined, AFTER_E4) && !isSamePosition(null, AFTER_E4));
check('whose turn it is matters', !isSamePosition(AFTER_E4.replace(' b ', ' w '), AFTER_E4));
check('surrounding whitespace is ignored', positionKey(`  ${AFTER_E4}  `) === positionKey(AFTER_E4));

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
