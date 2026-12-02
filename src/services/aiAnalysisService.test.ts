// Run with: npx tsx src/services/aiAnalysisService.test.ts
import { normalizeAnalysis } from './aiAnalysisService';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PROMO = '8/P7/8/8/8/8/8/k6K w - - 0 1';
const base = { explanation: 'Control the centre.', flavorText: 'Hold the pass.', threatLevel: 'Low' };

let a = normalizeAnalysis({ ...base, bestMove: 'e4' }, START);
check('legal SAN kept and verified', a.bestMove === 'e4' && a.bestMoveVerified === true);
a = normalizeAnalysis({ ...base, bestMove: 'g1f3' }, START);
check('UCI converted to SAN', a.bestMove === 'Nf3' && a.bestMoveVerified === true, a.bestMove);
a = normalizeAnalysis({ ...base, bestMove: 'a7a8q' }, PROMO);
check('UCI promotion', a.bestMove === 'a8=Q+' && a.bestMoveVerified === true, a.bestMove);
a = normalizeAnalysis({ ...base, bestMove: 'e4!!' }, START);
check('annotation stripped', a.bestMove === 'e4' && a.bestMoveVerified === true, a.bestMove);
a = normalizeAnalysis({ ...base, bestMove: 'Qh5' }, START);
check('illegal move is not presented', a.bestMove === 'Unknown' && a.bestMoveVerified === false, a.bestMove);
a = normalizeAnalysis({ ...base, bestMove: 'the knight jump' }, START);
check('prose is not presented as a move', a.bestMove === 'Unknown' && a.bestMoveVerified === false);
a = normalizeAnalysis({ ...base, bestMove: 'e4' }, 'not a fen');
check('bad position never verifies', a.bestMoveVerified === false);
a = normalizeAnalysis({ ...base, bestMove: 'e4', threatLevel: 'high' }, START);
check('threat level normalised', a.threatLevel === 'High');
a = normalizeAnalysis({ ...base, bestMove: 'e4', threatLevel: 'Catastrophic' }, START);
check('unknown threat level falls back', a.threatLevel === 'Medium');
a = normalizeAnalysis({ bestMove: 'e4', explanation: 'x'.repeat(5000) }, START);
check('long text capped', a.explanation.length === 600 && a.flavorText.length > 0);
a = normalizeAnalysis(null, START);
check('missing answer handled', a.bestMove === 'Unknown' && a.explanation.length > 0);

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
