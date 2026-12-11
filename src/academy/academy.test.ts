// Mastery, achievements, grading limits and practice replay rules.
// Run with: npx tsx src/academy/academy.test.ts
import assert from 'node:assert/strict';
import { LEVELS, LESSONS } from './curriculum';
import { QUIZ_BANK } from './quizBank';
import { grade, pickQuiz, QUIZ_LENGTH } from './grading';
import { solves } from './practice';
import { levelMastery, highestMastered, EMPTY_PROGRESS, type ProgressState } from './mastery';
import { achievementsFor } from './achievements';
import { SHOP_ITEMS, SHOP_CATEGORIES, shopItem, lessonReward, levelReward, QUESTION_REWARD } from './economy';
import { DIFFICULTIES } from './types';

let passed = 0;
const failed: string[] = [];
const t = (name: string, fn: () => void) => { try { fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message.split('\n')[0]}`); } };

const level0 = LEVELS[0];
const level0Questions = QUIZ_BANK.filter(q => q.level === 0);
const withLessons = (ids: string[]): ProgressState => ({ ...EMPTY_PROGRESS, lessons: Object.fromEntries(ids.map(id => [id, 1])) });
const answers = (state: ProgressState, right: number, wrong: number): ProgressState => {
  const firstTry: Record<string, boolean> = {};
  level0Questions.slice(0, right).forEach(q => { firstTry[q.id] = true; });
  level0Questions.slice(right, right + wrong).forEach(q => { firstTry[q.id] = false; });
  return { ...state, firstTry };
};

// Mastery is earned, never given
t('empty progress masters nothing', () => {
  const m = levelMastery(EMPTY_PROGRESS, 0);
  assert.equal(m.mastered, false); assert.equal(m.score, 0); assert.equal(highestMastered(EMPTY_PROGRESS), -1);
});
t('lessons alone are half the score and no mastery', () => {
  const m = levelMastery(withLessons(level0.lessons.map(l => l.id)), 0);
  assert.equal(m.score, 50); assert.equal(m.mastered, false);
});
t('quiz alone does not master a level', () => {
  const m = levelMastery(answers(EMPTY_PROGRESS, 10, 0), 0);
  assert.equal(m.mastered, false); assert.equal(m.score, 50);
});
t('all lessons + 10 answers at 80% masters', () => {
  const m = levelMastery(answers(withLessons(level0.lessons.map(l => l.id)), 8, 2), 0);
  assert.equal(m.accuracy, 0.8); assert.equal(m.mastered, true); assert.equal(highestMastered(answers(withLessons(level0.lessons.map(l => l.id)), 8, 2)), 0);
});
t('70% first-try accuracy is not mastery', () => {
  assert.equal(levelMastery(answers(withLessons(level0.lessons.map(l => l.id)), 7, 3), 0).mastered, false);
});
t('nine answers are too few even at 100%', () => {
  assert.equal(levelMastery(answers(withLessons(level0.lessons.map(l => l.id)), 9, 0), 0).mastered, false);
});
t('answers from another level do not count', () => {
  const other = QUIZ_BANK.filter(q => q.level === 5).slice(0, 12);
  const s = { ...withLessons(level0.lessons.map(l => l.id)), firstTry: Object.fromEntries(other.map(q => [q.id, true])) };
  assert.equal(levelMastery(s, 0).answered, 0);
});
t('unknown level is safe', () => { assert.equal(levelMastery(EMPTY_PROGRESS, 99).mastered, false); });

// Achievements follow performance
t('achievements start unearned', () => { assert.ok(achievementsFor(EMPTY_PROGRESS, 0).every(a => !a.earned)); });
t('first lesson and purchase achievements', () => {
  const a = achievementsFor(withLessons([LESSONS[0].id]), 1);
  assert.equal(a.find(x => x.id === 'first-lesson')!.earned, true);
  assert.equal(a.find(x => x.id === 'first-purchase')!.earned, true);
  assert.equal(a.find(x => x.id === 'ten-lessons')!.earned, false);
});
t('achievement ids are unique', () => { const ids = achievementsFor(EMPTY_PROGRESS, 0).map(a => a.id); assert.equal(new Set(ids).size, ids.length); });

// Grading refuses anything odd
const choiceQ = QUIZ_BANK.find(q => q.format === 'choice')!;
const numberQ = QUIZ_BANK.find(q => q.format === 'number')!;
const moveQ = QUIZ_BANK.find(q => q.format === 'move')!;
t('non-string answers are wrong', () => {
  for (const bad of [null, undefined, 1, {}, [choiceQ.answer], true]) assert.equal(grade(choiceQ, bad), false);
});
t('over-long answers are wrong', () => { assert.equal(grade(choiceQ, choiceQ.answer + ' '.repeat(200)), false); });
t('choice must match exactly', () => { assert.equal(grade(choiceQ, choiceQ.answer), true); assert.equal(grade(choiceQ, choiceQ.answer + 'x'), false); });
t('numbers: digits only', () => {
  assert.equal(grade(numberQ, numberQ.answer), true);
  assert.equal(grade(numberQ, `${numberQ.answer}.0`), false);
  assert.equal(grade(numberQ, `-${numberQ.answer}`), false);
  assert.equal(grade(numberQ, '12345'), false);
});
t('moves: garbage and illegal moves are wrong', () => {
  assert.equal(grade(moveQ, 'zz'), false); assert.equal(grade(moveQ, 'a1a1'), false); assert.equal(grade(moveQ, ''), false);
});

// Quiz picking
t('a quiz has QUIZ_LENGTH unique questions of one level', () => {
  for (const lv of LEVELS) {
    const qs = pickQuiz(QUIZ_BANK, lv.n, 42);
    assert.equal(qs.length, QUIZ_LENGTH, `level ${lv.n}`);
    assert.equal(new Set(qs.map(q => q.id)).size, qs.length);
    assert.ok(qs.every(q => q.level === lv.n));
  }
});
t('pickQuiz is deterministic per seed', () => {
  assert.deepEqual(pickQuiz(QUIZ_BANK, 3, 7).map(q => q.id), pickQuiz(QUIZ_BANK, 3, 7).map(q => q.id));
});
t('unanswered questions come first', () => {
  const first = pickQuiz(QUIZ_BANK, 0, 1);
  const again = pickQuiz(QUIZ_BANK, 0, 1, new Set(first.map(q => q.id)));
  if (level0Questions.length >= 2 * QUIZ_LENGTH) assert.ok(again.every(q => !first.some(f => f.id === q.id)));
});

// Practice replay (the server's check)
const task = LESSONS.flatMap(l => l.practice).find(p => p.goal === 'exact')!;
t('replay refuses non-arrays and oversize input', () => {
  for (const bad of [null, 'e2e4', {}, 5]) assert.equal(solves(task, bad), false);
  assert.equal(solves(task, Array(21).fill('e2e4')), false);
  assert.equal(solves(task, []), false);
});

// Shop catalogue sanity
t('shop items are unique, priced and categorised', () => {
  assert.equal(new Set(SHOP_ITEMS.map(i => i.id)).size, SHOP_ITEMS.length);
  const cats = new Set(SHOP_CATEGORIES.map(c => c.id));
  for (const i of SHOP_ITEMS) {
    assert.ok(Number.isInteger(i.price) && i.price > 0, i.id);
    assert.ok(cats.has(i.category), i.id);
    if (i.requiresLevel !== undefined) assert.ok(i.requiresLevel >= 0 && i.requiresLevel < LEVELS.length, i.id);
    assert.equal(shopItem(i.id), i);
  }
  assert.equal(shopItem('nope'), undefined);
});
t('rewards are positive integers', () => {
  for (const d of DIFFICULTIES) assert.ok(Number.isInteger(QUESTION_REWARD[d]) && QUESTION_REWARD[d] > 0);
  for (const lv of LEVELS) { assert.ok(lessonReward(lv.n) > 0); assert.ok(levelReward(lv.n) > lessonReward(lv.n)); }
});

console.log(`academy: ${passed} passed, ${failed.length} failed`);
if (failed.length) { for (const f of failed) console.error('  FAIL', f); process.exit(1); }
