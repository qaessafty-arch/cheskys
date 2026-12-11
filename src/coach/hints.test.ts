import { hintFor, HINT_LEVELS } from './hints';
import { TRAINING_EXERCISES } from '../data/coachExercises';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => { if (ok) pass++; else fail++; console.log((ok ? 'PASS: ' : 'FAIL: ') + name); };

const fen = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
check('level 0 gives nothing', hintFor(fen, 'Ra8#', 'idea', 0) === null);
const h1 = hintFor(fen, 'Ra8#', 'Which line is open?', 1)!;
check('level 1 is the idea, nothing marked', h1.text === 'Which line is open?' && h1.squares.length === 0);
const h2 = hintFor(fen, 'Ra8#', 'x', 2)!;
check('level 2 marks the piece', h2.squares.join() === 'a1' && /rook on a1/.test(h2.text));
const h3 = hintFor(fen, 'Ra8#', 'x', 3)!;
check('level 3 marks from and to', h3.squares.join() === 'a1,a8' && /a1 to a8/.test(h3.text));
check('levels stop at the last', hintFor(fen, 'Ra8#', 'x', 9)!.level === HINT_LEVELS);
check('no idea text falls back to a general prompt', /checks, captures/.test(hintFor(fen, 'Ra8#', undefined, 1)!.text));
check('a move that does not fit marks nothing', hintFor(fen, 'Qh7#', 'x', 3)!.squares.length === 0);

// Every exercise's first move can be hinted down to its squares.
let all = true;
for (const ex of TRAINING_EXERCISES) {
  const h = hintFor(ex.fen, ex.solution[0], ex.hint, 3);
  if (!h || h.squares.length !== 2) { all = false; console.log('  no squares for', ex.id); }
}
check('every exercise opening move has a full hint', all);

console.log(`\nResults: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
