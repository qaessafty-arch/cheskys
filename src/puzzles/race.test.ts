import { Chess } from 'chess.js';
import { RACE_PUZZLES } from '../data/racePuzzles';
import { clockText, endRace, hardestSolved, loadBests, loadSeen, missedCount, nextPuzzle, pickPuzzle, playMove, rememberSeen, reply, saveScore, solvedCount, startRace, wantedRating, type Race } from './race';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, info: unknown = '') => { if (ok) passed++; else { failed++; console.log(`FAIL: ${name}`, info); } };

// ---- every puzzle in the bank
const fens = new Set<string>();
let bad: string[] = [];
for (const p of RACE_PUZZLES) {
  const g = new Chess(p.fen);
  try { p.moves.forEach(m => { if (g.move(m).san !== m) bad.push(`${p.fen} ${m} spelling`); }); } catch { bad.push(`${p.fen} illegal`); }
  if (p.moves.length % 2 === 0) bad.push(`${p.fen} ends on the other side's move`);
  if (p.moves[p.moves.length - 1].endsWith('#') !== g.isCheckmate()) bad.push(`${p.fen} mate sign`);
  const mate = /^Mate in (\d)$/.exec(p.kind);
  if (mate && (!g.isCheckmate() || p.moves.length !== 2 * Number(mate[1]) - 1)) bad.push(`${p.fen} is not ${p.kind}`);
  if (!mate && g.isCheckmate()) bad.push(`${p.fen} mates but is called ${p.kind}`);
  if (p.moves.some(m => /=[RBN]/.test(m))) bad.push(`${p.fen} wants a small promotion, which the race cannot ask for`);
  if (!(p.rating >= 400 && p.rating <= 2600)) bad.push(`${p.fen} rating`);
  fens.add(p.fen.split(' ').slice(0, 4).join(' '));
}
check('every puzzle is legal, ends right and is named right', bad.length === 0, bad.slice(0, 5));
check('no puzzle twice', fens.size === RACE_PUZZLES.length);
check('enough puzzles for many different races', RACE_PUZZLES.length >= 200, RACE_PUZZLES.length);

// ---- a race
const solve = (r: Race): Race => {
  for (;;) {
    const m = new Chess(r.fen).move(r.puzzle.moves[r.step]);
    const x = playMove(r, m.from, m.to);
    if (x.result === 'solved') return x.race;
    if (x.result !== 'right') throw new Error(`right move refused: ${r.puzzle.fen} ${m.san}`);
    r = reply(x.race).race;
  }
};
const miss = (r: Race): Race => {
  for (const m of new Chess(r.fen).moves({ verbose: true })) {
    if (m.san.endsWith('#') || m.san === r.puzzle.moves[r.step] || m.promotion) continue;
    const x = playMove(r, m.from, m.to);
    if (x.result === 'wrong') return x.race;
  }
  throw new Error('no wrong move here');
};
let r = startRace('three', RACE_PUZZLES, 1000);
check('it lasts three minutes', r.endsAt === 181_000);
check('it begins easy', r.puzzle.rating <= 900, r.puzzle.rating);
check('an illegal move changes nothing', playMove(r, 'a1', 'a1').result === 'none');
for (let i = 0; i < 12; i++) r = nextPuzzle(solve(r), RACE_PUZZLES, 2000);
check('twelve solved', solvedCount(r) === 12 && missedCount(r) === 0 && !r.over);
check('no puzzle came twice', r.used.size === 13);
check('it got harder', r.puzzle.rating > r.tried[0].puzzle.rating, [r.tried[0].puzzle.rating, r.puzzle.rating]);
check('the hardest solved is known', hardestSolved(r) === Math.max(...r.tried.map(t => t.puzzle.rating)));
r = nextPuzzle(miss(r), RACE_PUZZLES, 2000); r = nextPuzzle(miss(r), RACE_PUZZLES, 2000);
check('two misses: still racing', !r.over && missedCount(r) === 2);
r = nextPuzzle(miss(r), RACE_PUZZLES, 2000);
check('three misses end it', r.over === 'misses' && solvedCount(r) === 12);
check('nothing can be played after the end', playMove(r, 'e2', 'e4').result === 'none' && nextPuzzle(r, RACE_PUZZLES, 0) === r);
check('the clock ends it', nextPuzzle(solve(startRace('five', RACE_PUZZLES, 0)), RACE_PUZZLES, 300_000).over === 'time');
check('without a clock time never ends it', !nextPuzzle(solve(startRace('untimed', RACE_PUZZLES, 0)), RACE_PUZZLES, 9e12).over);
check('ending it by hand keeps the first reason', endRace(r, 'ended').over === 'misses');
check('the answer has to be waited for', (() => { const p = RACE_PUZZLES.find(x => x.moves.length > 1)!; const s: Race = { ...r, over: null, puzzle: p, fen: p.fen, step: 0, tried: [] }; const m = new Chess(p.fen).move(p.moves[0]); const x = playMove(s, m.from, m.to); return x.result === 'right' && playMove(x.race, 'a2', 'a3').result === 'none'; })());

// ---- any checkmate counts, even one the puzzle does not name
const two = { fen: '6k1/5ppp/8/8/8/8/8/K2RR3 w - - 0 1', moves: ['Rd8#'], rating: 600, kind: 'Mate in 1' };
check('another checkmate counts', playMove({ ...startRace('untimed', [two], 0), puzzle: two, fen: two.fen }, 'e1', 'e8').result === 'solved');
check('running out of puzzles ends it kindly', nextPuzzle(solve(startRace('untimed', [two], 0)), [two], 0).over === 'cleared');
check('the difficulty only goes up', Array.from({ length: 60 }, (_, i) => wantedRating(i)).every((x, i, a) => !i || x >= a[i - 1]));
check('an empty bank gives nothing', pickPuzzle([], 0, new Set()) === null);

// ---- what is kept
check('no best at first', Object.keys(loadBests()).length === 0);
check('a first score is a best', saveScore('three', 7) && loadBests().three === 7);
check('a lower score is not', !saveScore('three', 7) && !saveScore('three', 3) && loadBests().three === 7);
check('each race has its own best', saveScore('five', 2) && loadBests().three === 7 && loadBests().five === 2);
check('nothing solved is no best', !saveScore('untimed', 0));
store.set('cheskys_race_best', '{"three":"99","five":-4,"untimed":1.5'); check('broken storage is no best', Object.keys(loadBests()).length === 0);
rememberSeen(r.tried); check('puzzles seen are remembered', loadSeen().length === r.tried.length);
const again = startRace('three', RACE_PUZZLES, 0, loadSeen());
check('and do not come straight back', !loadSeen().includes(again.puzzle.fen));
check('unless too few are left', !!startRace('three', RACE_PUZZLES.slice(0, 5), 0, RACE_PUZZLES.slice(0, 5).map(p => p.fen)).puzzle);

check('clock: minutes', clockText(180_000) === '3:00' && clockText(61_000) === '1:01');
check('clock: tenths at the end', clockText(9_940) === '0:09.9' && clockText(0) === '0:00.0' && clockText(-5) === '0:00.0');

console.log(`puzzle race: ${passed} passed, ${failed} failed (${RACE_PUZZLES.length} puzzles)`);
if (failed) process.exit(1);
