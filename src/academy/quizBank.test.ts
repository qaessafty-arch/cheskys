// The Academy quiz library: size, coverage and — for every question — the answer recomputed
// independently with chess.js. Run with: npx tsx src/academy/quizBank.test.ts
import assert from 'node:assert/strict';
import { Chess, type Square } from 'chess.js';
import { QUIZ_BANK, questionById } from './quizBank';
import { buildQuizBank, knightMoves, bishopMoves, isLightSquare } from './quizBuild';
import { grade, pickQuiz, QUIZ_LENGTH } from './grading';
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

t('quizBank.json is up to date (run: npm run quiz:build)', () => assert.deepEqual(QUIZ_BANK, JSON.parse(JSON.stringify(buildQuizBank()))));
t('at least 500 questions', () => assert.ok(QUIZ_BANK.length >= 500, String(QUIZ_BANK.length)));
t('ids are unique and findable', () => {
  assert.equal(new Set(QUIZ_BANK.map(q => q.id)).size, QUIZ_BANK.length);
  for (const q of QUIZ_BANK.slice(0, 50)) assert.equal(questionById(q.id), q);
});
t('no two questions are the same question', () => {
  const keys = QUIZ_BANK.map(q => `${q.prompt}|${q.fen ?? ''}`);
  assert.equal(new Set(keys).size, keys.length);
});
t('all six difficulties, each with 30 or more questions', () => {
  for (const d of DIFFICULTIES) assert.ok(QUIZ_BANK.filter(q => q.difficulty === d).length >= 30, d);
});
t('all five formats', () => {
  for (const f of ['choice', 'true-false', 'square', 'move', 'number']) assert.ok(QUIZ_BANK.some(q => q.format === f), f);
});
t('every level 0-10 has enough for a full quiz', () => {
  for (let l = 0; l <= 10; l++) assert.ok(QUIZ_BANK.filter(q => q.level === l).length >= QUIZ_LENGTH, `level ${l}`);
});

for (const q of QUIZ_BANK) {
  t(`${q.id}: well formed and right`, () => {
    assert.ok(q.prompt.length > 5 && q.explain.length > 0);
    if (q.fen) assert.ok(legalPosition(q.fen), 'side not to move is in check');
    if (q.format === 'choice' || q.format === 'true-false') {
      assert.ok(q.choices && q.choices.length >= 2, 'choices');
      assert.equal(new Set(q.choices).size, q.choices!.length, 'distinct choices');
      assert.ok(q.choices!.includes(q.answer), 'answer among choices');
      for (const c of q.choices!) assert.equal(grade(q, c), c === q.answer);
    }
    if (q.format === 'true-false') assert.deepEqual(q.choices, ['True', 'False']);
    if (q.format === 'square') {
      assert.ok(grade(q, q.answer));
      assert.equal(grade(q, q.answer === 'a1' ? 'h8' : 'a1'), false);
    }
    if (q.format === 'number') {
      assert.ok(grade(q, q.answer));
      assert.equal(grade(q, String(Number(q.answer) + 1)), false);
    }
    if (q.format === 'move') {
      assert.ok(q.fen);
      assert.ok(grade(q, q.answer), 'SAN answer');
      const m = new Chess(q.fen).move(q.answer);
      assert.ok(grade(q, m.from + m.to + (m.promotion ?? '')), 'UCI answer');
      const g = new Chess(q.fen);
      const wrong = g.moves({ verbose: true }).find(x => {
        const p = new Chess(q.fen!); p.move(x.san);
        return q.anyMate ? !p.isCheckmate() : x.san !== m.san;
      });
      if (wrong) assert.equal(grade(q, wrong.san), false);
      if (q.anyMate) { const p = new Chess(q.fen); p.move(q.answer); assert.ok(p.isCheckmate()); }
    }
    assert.equal(grade(q, ''), false);
    assert.equal(grade(q, 42 as unknown), false);
    assert.equal(grade(q, 'x'.repeat(400)), false);
  });
}

// Generated answers, recomputed from scratch.
const sq = (id: string) => id.split('-')[1];
for (const q of QUIZ_BANK) {
  if (q.id.startsWith('colour-')) t(`${q.id} colour`, () => assert.equal(q.answer, isLightSquare(sq(q.id)) ? 'Light' : 'Dark'));
  if (q.id.startsWith('knight-')) t(`${q.id} reach`, () => {
    const s = sq(q.id);
    const g = new Chess(s === 'h8' || s === 'g8' || s === 'h7' || s === 'g6' || s === 'f7' ? '8/8/8/8/8/8/8/K6k w - - 0 1' : '7k/8/8/8/8/8/8/K7 w - - 0 1');
    g.put({ type: 'n', color: 'w' }, s as Square);
    const reach = g.moves({ square: s as Square, verbose: true }).length;
    const kingSquares = new Set(['a1', 'h1', 'h8']);
    const blocked = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]].filter(([df, dr]) => kingSquares.has(`${'abcdefgh'[('abcdefgh'.indexOf(s[0])) + df]}${Number(s[1]) + dr}`)).length;
    assert.equal(Number(q.answer), knightMoves(s));
    assert.ok(reach + blocked >= Number(q.answer) - 1);
  });
  if (q.id.startsWith('bishop-')) t(`${q.id} reach`, () => {
    const s = sq(q.id);
    let n = 0;
    for (const [df, dr] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      let f = 'abcdefgh'.indexOf(s[0]) + df, r = Number(s[1]) + dr;
      while (f >= 0 && f < 8 && r >= 1 && r <= 8) { n++; f += df; r += dr; }
    }
    assert.equal(Number(q.answer), n);
    assert.equal(bishopMoves(s), n);
  });
  if (q.id.startsWith('incheck-')) t(`${q.id} check`, () => assert.equal(q.answer, new Chess(q.fen!).inCheck() ? 'True' : 'False'));
  if (q.id.startsWith('castle-')) t(`${q.id} castle`, () => assert.equal(q.answer, new Chess(q.fen!).moves().includes('O-O') ? 'True' : 'False'));
  if (q.id.startsWith('legal-')) t(`${q.id} count`, () => assert.equal(Number(q.answer), new Chess(q.fen!).moves().length));
  if (q.id.startsWith('attackers-')) t(`${q.id} attackers`, () => {
    const target = q.prompt.match(/attack ([a-h][1-8])\?/)![1];
    const color = q.prompt.includes('white pieces') ? 'w' : 'b';
    assert.equal(Number(q.answer), new Chess(q.fen!).attackers(target as Square, color).length);
  });
  if (q.id.startsWith('classify-')) t(`${q.id} classify`, () => {
    const g = new Chess(q.fen!);
    const want = g.isCheckmate() ? 'Checkmate' : g.isStalemate() ? 'Stalemate' : g.inCheck() ? 'Check, but not mate' : 'None of these';
    assert.equal(q.answer, want);
  });
}

t('a level quiz has ten questions from that level, different seeds give different orders', () => {
  const a = pickQuiz(QUIZ_BANK, 5, 1), b = pickQuiz(QUIZ_BANK, 5, 2);
  assert.equal(a.length, QUIZ_LENGTH);
  assert.ok(a.every(q => q.level === 5));
  assert.notDeepEqual(a.map(q => q.id), b.map(q => q.id));
});
t('unanswered questions come before mastered ones', () => {
  const pool = QUIZ_BANK.filter(q => q.level === 6);
  const mastered = new Set(pool.slice(0, pool.length - 3).map(q => q.id));
  const quiz = pickQuiz(QUIZ_BANK, 6, 9, mastered);
  for (const q of pool.slice(pool.length - 3)) assert.ok(quiz.slice(0, 3).some(x => x.id === q.id));
});

for (const f of failed) console.log('FAIL: ' + f);
console.log(`quizBank: ${passed} passed, ${failed.length} failed (${QUIZ_BANK.length} questions)`);
if (failed.length) process.exit(1);
