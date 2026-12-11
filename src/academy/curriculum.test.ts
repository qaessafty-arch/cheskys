// Every Academy position and move, replayed with chess.js.
// Run with: npx tsx src/academy/curriculum.test.ts
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { LEVELS, LESSONS, lessonById } from './curriculum';
import { solves, judgeStep, checkers, parseUci } from './practice';
import { DIFFICULTIES } from './types';


/** A position is legal only if the side that just moved is not left in check. */
const legalPosition = (fen: string) => {
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  return !new Chess(parts.join(' ')).inCheck();
};

let passed = 0;
const failed: string[] = [];
const t = (name: string, fn: () => void) => { try { fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message.split('\n')[0]}`); } };

const uciOf = (fen: string, sans: string[]): string[] => {
  const g = new Chess(fen);
  return sans.map(s => { const m = g.move(s); return m.from + m.to + (m.promotion ?? ''); });
};

/** Every legal move of the side to move that meets a goal. */
const solvingMoves = (fen: string, goal: string) => {
  const g = new Chess(fen);
  return g.moves({ verbose: true }).filter(m => {
    const p = new Chess(fen); p.move(m.san);
    return goal === 'mate' ? p.isCheckmate() : goal === 'check' ? p.inCheck() : checkers(p) >= 2;
  });
};

t('eleven levels, 0 to 10, each with lessons, in difficulty order', () => {
  assert.deepEqual(LEVELS.map(l => l.n), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const l of LEVELS) assert.ok(l.lessons.length >= 3, `level ${l.n}`);
  const order = LEVELS.map(l => DIFFICULTIES.indexOf(l.difficulty));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.equal(new Set(order).size, 6);
});

t('lesson ids are unique and findable', () => {
  assert.equal(new Set(LESSONS.map(l => l.id)).size, LESSONS.length);
  for (const l of LESSONS) assert.equal(lessonById(l.id), l);
});

for (const lesson of LESSONS) {
  t(`${lesson.id}: complete lesson`, () => {
    assert.ok(lesson.objectives.length >= 1 && lesson.explain.length >= 1 && lesson.mistakes.length >= 1);
    assert.ok(lesson.checkpoint && lesson.summary && lesson.practice.length >= 1);
    assert.equal(new Set(lesson.practice.map(p => p.id)).size, lesson.practice.length);
  });
  t(`${lesson.id}: demo is legal`, () => {
    assert.ok(legalPosition(lesson.demo.fen), 'side not to move is in check');
    const g = new Chess(lesson.demo.fen);
    for (const s of lesson.demo.steps) assert.ok(g.move(s.san), `${lesson.id} demo ${s.san}`);
    for (const sq of [...(lesson.demo.mark ?? []), ...lesson.demo.steps.flatMap(s => s.mark ?? [])]) assert.match(sq, /^[a-h][1-8]$/);
  });
  for (const task of lesson.practice) {
    t(`${lesson.id}/${task.id}: solvable as written`, () => {
      assert.ok(legalPosition(task.fen), 'side not to move is in check');
      if (task.goal === 'exact') {
        assert.ok(task.line.length % 2 === 1, `${task.id}: the line ends with the learner's move`);
        const g = new Chess(task.fen);
        task.line.forEach(s => assert.ok(g.move(s), `${task.id}: ${s}`));
        const mine = uciOf(task.fen, task.line).filter((_, i) => i % 2 === 0);
        assert.ok(solves(task, mine), `${task.id}: the written line solves it`);
        for (const alt of task.alsoAccept ?? []) assert.ok(solves(task, uciOf(task.fen, [alt])), `${task.id}: ${alt}`);
      } else {
        assert.equal(task.line.length, 0);
        const ok = solvingMoves(task.fen, task.goal);
        assert.ok(ok.length >= 1, `${task.id}: no move meets ${task.goal}`);
        for (const m of ok) assert.ok(solves(task, [m.from + m.to + (m.promotion ?? '')]));
      }
    });
    t(`${lesson.id}/${task.id}: wrong and illegal moves are refused`, () => {
      const g = new Chess(task.fen);
      const right = task.goal === 'exact'
        ? new Set([task.line[0], ...(task.alsoAccept ?? [])].map(s => new Chess(task.fen).move(s).san))
        : new Set(solvingMoves(task.fen, task.goal).map(m => m.san));
      const wrong = g.moves({ verbose: true }).find(m => !right.has(m.san));
      if (wrong) assert.equal(solves(task, [wrong.from + wrong.to + (wrong.promotion ?? '')]), false);
      assert.equal(solves(task, ['a1a1']), false);
      assert.equal(solves(task, 'e2e4'), false);
      assert.equal(solves(task, []), false);
    });
  }
}

t('a correct move followed by extra moves is not a solve', () => {
  const task = lessonById('board-coordinates')!.practice[0];
  assert.equal(solves(task, ['d2d4', 'e2e4']), false);
});

t('judgeStep plays the reply after a right move in a line', () => {
  const task = lessonById('forks')!.practice[0];
  const g = new Chess(task.fen);
  const v = judgeStep(task, g, parseUci('b5c7')!, 0);
  assert.equal(v.kind, 'progress');
  assert.equal(g.history().length, 2);
  assert.equal(judgeStep(task, g, parseUci('c7a6')!, 2).kind, 'solved');
});

for (const f of failed) console.log('FAIL: ' + f);
console.log(`curriculum: ${passed} passed, ${failed.length} failed`);
if (failed.length) process.exit(1);
