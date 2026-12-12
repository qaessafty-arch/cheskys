// The KÛRO ledger against the Firestore emulator.
// Run with: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 npx tsx server/academy/ledger.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { academyLedger, AcademyError } from './ledger';
import { LEVELS, lessonById } from '../../src/academy/curriculum';
import { QUIZ_BANK } from '../../src/academy/quizBank';
import { QUESTION_REWARD, DAILY_QUIZ_CAP, lessonReward, levelReward, shopItem } from '../../src/academy/economy';
import type { PracticeTask } from '../../src/academy/types';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.log('SKIP: FIRESTORE_EMULATOR_HOST is not set (needs the Firestore emulator).');
  process.exit(0);
}
const cfg = JSON.parse(readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf8'));
const db = getFirestore(initializeApp({ projectId: cfg.projectId }, 'academy-test'), cfg.firestoreDatabaseId);

let passed = 0;
const t = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`PASS: ${name}`); };
const rejects = async (p: Promise<unknown>, status: number) => {
  try { await p; } catch (e) { assert.ok(e instanceof AcademyError, String(e)); assert.equal((e as AcademyError).status, status, (e as Error).message); return; }
  assert.fail(`expected ${status}`);
};
const run = Date.now().toString(36);
let clock = new Date('2026-12-11T10:00:00Z');
const ledger = academyLedger(db, () => clock);

/** The learner's moves (UCI) that solve a task. */
function attemptFor(task: PracticeTask): string[] {
  if (task.goal === 'exact') {
    const g = new Chess(task.fen);
    return task.line.map(s => { const m = g.move(s); return m.from + m.to + (m.promotion ?? ''); }).filter((_, i) => i % 2 === 0);
  }
  const g = new Chess(task.fen);
  const m = g.moves({ verbose: true }).find(x => {
    const p = new Chess(task.fen); p.move(x.san);
    return task.goal === 'mate' ? p.isCheckmate() : task.goal === 'check' ? p.inCheck() : p.inCheck();
  })!;
  return [m.from + m.to + (m.promotion ?? '')];
}
const attemptsFor = (lessonId: string) => Object.fromEntries(lessonById(lessonId)!.practice.map(p => [p.id, attemptFor(p)]));

(async () => {
  const U = `acad-${run}`;
  const q = QUIZ_BANK.find(x => x.level === 0 && x.format === 'choice')!;
  const wrongChoice = q.choices!.find(c => c !== q.answer)!;

  await t('a new learner has nothing', async () => {
    const s = await ledger.summary(U);
    assert.equal(s.kuro, 0);
    assert.equal(s.ledger.length, 0);
    assert.equal(s.dailyQuizLeft, DAILY_QUIZ_CAP);
  });
  await t('a wrong first answer pays nothing and counts as a first-try miss', async () => {
    const r = await ledger.answer(U, q.id, wrongChoice);
    assert.equal(r.right, false);
    assert.equal(r.paid, 0);
    assert.equal((await ledger.summary(U)).firstTry[q.id], false);
  });
  await t('the right answer later pays, but the first try stays a miss', async () => {
    const r = await ledger.answer(U, q.id, q.answer);
    assert.equal(r.right, true);
    assert.equal(r.paid, QUESTION_REWARD[q.difficulty]);
    const s = await ledger.summary(U);
    assert.equal(s.firstTry[q.id], false);
    assert.equal(s.kuro, QUESTION_REWARD[q.difficulty]);
    assert.equal(s.ledger[0].reason, 'question');
    assert.equal(s.ledger[0].balance, s.kuro);
  });
  await t('the same question never pays twice, even answered at once', async () => {
    const q2 = QUIZ_BANK.find(x => x.level === 0 && x.format === 'number')!;
    const before = (await ledger.summary(U)).kuro;
    await Promise.all([1, 2, 3, 4].map(() => ledger.answer(U, q2.id, q2.answer)));
    assert.equal((await ledger.summary(U)).kuro, before + QUESTION_REWARD[q2.difficulty]);
  });
  await t('balance() returns the same KÛRO as summary(), and 0 for a new learner', async () => {
    assert.deepEqual(await ledger.balance(U), { kuro: (await ledger.summary(U)).kuro });
    assert.deepEqual(await ledger.balance(`nobody${run}`), { kuro: 0 });
    await rejects(ledger.balance('bad/uid'), 400);
  });
  await t('unknown questions and malformed answers are refused or wrong', async () => {
    await rejects(ledger.answer(U, 'no-such-q', 'x'), 404);
    await rejects(ledger.answer(U, '../users/x', 'x'), 400);
    const q3 = QUIZ_BANK.find(x => x.format === 'move')!;
    assert.equal((await ledger.answer(U, q3.id, { san: q3.answer })).right, false);
  });
  await t('a lesson pays only when every task is solved, and only once', async () => {
    const id = 'board-coordinates';
    await rejects(ledger.completeLesson(U, id, {}), 422);
    await rejects(ledger.completeLesson(U, id, { 'p-d4': ['d2d4'], 'p-nf3': ['b1c3'] }), 422);
    const before = (await ledger.summary(U)).kuro;
    const r = await ledger.completeLesson(U, id, attemptsFor(id));
    assert.equal(r.paid, lessonReward(0));
    const again = await ledger.completeLesson(U, id, attemptsFor(id));
    assert.equal(again.paid, 0);
    assert.equal((await ledger.summary(U)).kuro, before + lessonReward(0));
  });
  await t('a level reward needs mastery computed on the server', async () => {
    await rejects(ledger.claimLevel(U, 0), 409);
    for (const l of LEVELS[0].lessons) await ledger.completeLesson(U, l.id, attemptsFor(l.id));
    await rejects(ledger.claimLevel(U, 0), 409); // lessons done, quiz not yet
    const level0 = QUIZ_BANK.filter(x => x.level === 0 && x.id !== q.id).slice(0, 12);
    for (const x of level0) await ledger.answer(U, x.id, x.answer);
    const before = (await ledger.summary(U)).kuro;
    const r = await ledger.claimLevel(U, 0);
    assert.equal(r.paid, levelReward(0));
    assert.equal((await ledger.claimLevel(U, 0)).paid, 0);
    const s = await ledger.summary(U);
    assert.equal(s.kuro, before + levelReward(0));
    assert.ok(s.mastery[0].mastered && s.mastery[0].claimed);
    await rejects(ledger.claimLevel(U, 11), 400);
  });
  await t('the shop charges the catalogue price and refuses what you cannot afford or have not unlocked', async () => {
    const cheap = shopItem('title-pawn-scholar')!;
    const before = (await ledger.summary(U)).kuro;
    assert.ok(before >= cheap.price);
    const r = await ledger.buy(U, cheap.id);
    assert.equal(r.kuro, before - cheap.price);
    assert.equal((await ledger.buy(U, cheap.id)).already, true);
    assert.equal((await ledger.summary(U)).kuro, before - cheap.price);
    await rejects(ledger.buy(U, 'title-grand-scholar'), 403);
    const poor = `poor-${run}`;
    await rejects(ledger.buy(poor, 'emblem-sun'), 402);
    await rejects(ledger.buy(U, 'free-money'), 404);
  });
  await t('only owned items can be equipped, in their own category', async () => {
    assert.deepEqual((await ledger.equip(U, 'title', 'title-pawn-scholar')).equipped, { title: 'title-pawn-scholar' });
    await rejects(ledger.equip(U, 'emblem', 'title-pawn-scholar'), 400);
    await rejects(ledger.equip(U, 'ink', 'ink-burgundy'), 403);
    await rejects(ledger.equip(U, 'hat', null), 400);
    assert.deepEqual((await ledger.equip(U, 'title', null)).equipped, {});
  });
  await t('quiz pay stops at the daily cap and resumes the next day', async () => {
    const D = `daily-${run}`;
    let paid = 0;
    for (const x of QUIZ_BANK.filter(y => y.difficulty === 'master')) {
      if (paid >= DAILY_QUIZ_CAP) break;
      paid += (await ledger.answer(D, x.id, x.answer)).paid;
    }
    assert.equal(paid, DAILY_QUIZ_CAP);
    const extra = QUIZ_BANK.find(y => y.level === 4 && y.format === 'choice')!;
    assert.equal((await ledger.answer(D, extra.id, extra.answer)).paid, 0);
    assert.equal((await ledger.summary(D)).dailyQuizLeft, 0);
    clock = new Date('2026-12-12T10:00:00Z');
    const next = QUIZ_BANK.find(y => y.level === 5 && y.format === 'choice')!;
    assert.ok((await ledger.answer(D, next.id, next.answer)).paid > 0);
    // The capped answer was still recorded as correct, so it is not paid later either.
    assert.equal((await ledger.answer(D, extra.id, extra.answer)).paid, 0);
  });
  await t('a theme bought with KÛRO becomes an entitlement and cannot be equipped', async () => {
    const U = `theme-${run}`;
    assert.deepEqual(await ledger.entitlements(U), { themes: [] });
    await rejects(ledger.buy(U, 'theme-ocean'), 402);
    await ledger.topUp(U, 500, `pay-theme-${run}`);
    await ledger.buy(U, 'theme-ocean');
    await ledger.buy(U, 'identity-pixel');
    assert.deepEqual((await ledger.entitlements(U)).themes.sort(), ['ocean', 'pixel']);
    assert.equal((await ledger.summary(U)).kuro, 500 - shopItem('theme-ocean')!.price - shopItem('identity-pixel')!.price);
    await rejects(ledger.equip(U, 'theme', 'theme-ocean'), 400);
  });
  await t('a top-up is credited once per payment, even if Stripe repeats it', async () => {
    const U = `topup-${run}`;
    const ref = `cs_test_${run}`;
    const results = await Promise.all([1, 2, 3].map(() => ledger.topUp(U, 1200, ref)));
    assert.equal(results.filter(r => r.credited).length, 1);
    const s = await ledger.summary(U);
    assert.equal(s.kuro, 1200);
    assert.deepEqual(s.ledger.map(e => [e.reason, e.amount]), [['topup', 1200]]);
    await rejects(ledger.topUp(U, -5, `neg-${run}`), 400);
    await rejects(ledger.topUp(U, 10, 'bad/ref'), 400);
  });
  await t('the shop price must match what the player confirmed, and is charged once even under concurrency', async () => {
    const U = `shop-${run}`;
    await ledger.topUp(U, 1000, `pay-shop-${run}`);
    await rejects(ledger.buy(U, 'emblem-sun', { price: 120, expectedPrice: 100 }), 409);
    assert.equal((await ledger.summary(U)).kuro, 1000);
    const results = await Promise.all([1, 2, 3].map(() => ledger.buy(U, 'emblem-sun', { price: 120, expectedPrice: 120 })));
    assert.equal(results.filter(r => !r.already).length, 1);
    const s = await ledger.summary(U);
    assert.equal(s.kuro, 880);
    assert.ok(s.acquired['emblem-sun'] > 0);
    const stats = await db.doc('shop_stats/emblem-sun').get();
    assert.ok((stats.get('count') as number) >= 1);
  });
  await t('grants and removals are recorded and never leave a negative balance', async () => {
    const U = `grant-${run}`;
    assert.equal((await ledger.adjust(U, 300, 'admin: test')).kuro, 300);
    await rejects(ledger.adjust(U, -301, 'admin: too much'), 409);
    clock = new Date(clock.getTime() + 1000);
    assert.equal((await ledger.adjust(U, -100, 'admin: fix')).kuro, 200);
    await rejects(ledger.adjust(U, 0, 'x'), 400);
    await rejects(ledger.adjust(U, 1.5, 'x'), 400);
    const h = await ledger.history(U);
    assert.deepEqual(h.entries.map(e => [e.reason, e.amount]), [['revoke', 100], ['grant', 300]]);
    assert.equal(h.more, false);
  });
  await t('history pages from newest to oldest', async () => {
    const U = `hist-${run}`;
    for (let i = 0; i < 5; i++) { clock = new Date(clock.getTime() + 1000); await ledger.adjust(U, 10 + i, `admin: ${i}`); }
    const a = await ledger.history(U, undefined, 2);
    assert.deepEqual(a.entries.map(e => e.amount), [14, 13]);
    assert.equal(a.more, true);
    const b = await ledger.history(U, a.entries[1].at, 2);
    assert.deepEqual(b.entries.map(e => e.amount), [12, 11]);
  });
  await t('a refund takes back the KÛRO of that payment once, in proportion, and a won dispute gives it back', async () => {
    const U = `refund-${run}`;
    const pi = `pi_${run}a`;
    await ledger.topUp(U, 1000, `cs_ref_${run}`, pi);
    assert.equal((await ledger.reconcilePayment(`pi_${run}none`, { disputeOpen: true })).found, false);
    const half = await ledger.reconcilePayment(pi, { refundedCents: 250, chargedCents: 500 });
    assert.deepEqual([half.found, half.taken, half.kuro], [true, 500, 500]);
    // Stripe repeats the same event, and repeats arrive at once: nothing more is taken.
    await Promise.all([1, 2, 3].map(() => ledger.reconcilePayment(pi, { refundedCents: 250, chargedCents: 500 })));
    assert.equal((await ledger.summary(U)).kuro, 500);
    // A later full refund takes the rest; an older partial event cannot undo it.
    await ledger.reconcilePayment(pi, { refundedCents: 500, chargedCents: 500 });
    await ledger.reconcilePayment(pi, { refundedCents: 250, chargedCents: 500 });
    assert.equal((await ledger.summary(U)).kuro, 0);
  });
  await t('a chargeback on spent KÛRO stops at 0, keeps the rest as unrecovered, and a won dispute settles it', async () => {
    const U = `dispute-${run}`;
    const pi = `pi_${run}b`;
    await ledger.topUp(U, 600, `cs_dis_${run}`, pi);
    await ledger.buy(U, 'emblem-sun', { price: 120, expectedPrice: 120 });
    clock = new Date(clock.getTime() + 1000);
    const open = await ledger.reconcilePayment(pi, { disputeOpen: true });
    assert.deepEqual([open.taken, open.unrecovered, open.kuro], [480, 120, 0]);
    assert.equal((await ledger.reconcilePayment(pi, { disputeOpen: true })).taken, 0);
    clock = new Date(clock.getTime() + 1000);
    const won = await ledger.reconcilePayment(pi, { disputeOpen: false });
    assert.deepEqual([won.returned, won.unrecovered, won.kuro], [480, 0, 480]);
    const s = await ledger.summary(U);
    assert.equal(s.kuro, 480);
    assert.deepEqual(s.ledger.slice(0, 2).map(e => [e.reason, e.amount]), [['grant', 480], ['revoke', 480]]);
  });
  await t('bad account ids are refused', async () => {
    await rejects(ledger.summary('a/b'), 400);
  });

  console.log(`ledger: ${passed} passed`);
  process.exit(0);
})().catch(e => { console.error('FAIL:', e); process.exit(1); });
