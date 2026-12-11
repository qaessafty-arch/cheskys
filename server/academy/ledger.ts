/**
 * The KÛRO ledger, kept by the game server through the Admin SDK.
 *
 * academy/{uid} holds the balance and the learner's graded progress; academy/{uid}/ledger holds
 * one entry per change of balance. firestore.rules lets the owner read both and nobody write
 * them from a browser, so the only way to earn is to send this server what you did — a lesson's
 * moves, a quiz answer — and have it checked against the shared curriculum and quiz bank. Every
 * change runs in one transaction, so a reward is never paid twice, even for requests at once.
 */
import type { Firestore, Transaction, DocumentReference } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { lessonById } from '../../src/academy/curriculum';
import { questionById } from '../../src/academy/quizBank';
import { solves } from '../../src/academy/practice';
import { grade } from '../../src/academy/grading';
import {
  QUESTION_REWARD, DAILY_QUIZ_CAP, lessonReward, levelReward, shopItem, utcDay, type ShopCategory,
} from '../../src/academy/economy';
import { levelMastery, allMastery, EMPTY_PROGRESS, type ProgressState } from '../../src/academy/mastery';

export interface AcademyDoc extends ProgressState {
  kuro: number;
  earned: number;
  spent: number;
  owned: string[];
  equipped: Partial<Record<ShopCategory, string>>;
  daily: { day: string; quiz: number };
}

export interface LedgerEntry {
  kind: 'earn' | 'spend';
  amount: number;
  reason: 'question' | 'lesson' | 'level' | 'purchase';
  ref: string;
  balance: number;
  at: number;
}

export class AcademyError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const UID = /^[A-Za-z0-9_-]{1,128}$/;
const ID = /^[A-Za-z0-9_-]{1,96}$/;

function read(data: Partial<AcademyDoc> | undefined): AcademyDoc {
  return {
    ...EMPTY_PROGRESS,
    kuro: 0, earned: 0, spent: 0, owned: [], equipped: {}, daily: { day: '', quiz: 0 },
    ...(data ?? {}),
    lessons: { ...(data?.lessons ?? {}) },
    firstTry: { ...(data?.firstTry ?? {}) },
    correct: { ...(data?.correct ?? {}) },
    levelsClaimed: { ...(data?.levelsClaimed ?? {}) },
  };
}

/** What the page shows: balance, progress, mastery, shop state and recent history. */
export interface AcademySummary {
  kuro: number;
  earned: number;
  spent: number;
  lessons: Record<string, number>;
  correct: string[];
  firstTry: Record<string, boolean>;
  mastery: ReturnType<typeof allMastery>;
  owned: string[];
  equipped: Partial<Record<ShopCategory, string>>;
  dailyQuizLeft: number;
  ledger: LedgerEntry[];
}

export function academyLedger(db: Firestore, now: () => Date = () => new Date()) {
  const docRef = (uid: string) => {
    if (!UID.test(uid)) throw new AcademyError(400, 'bad account');
    return db.doc(`academy/${uid}`);
  };

  /** Credits or debits inside a transaction, with a ledger entry. */
  function post(tx: Transaction, ref: DocumentReference, doc: AcademyDoc, entry: Omit<LedgerEntry, 'balance' | 'at'>) {
    const delta = entry.kind === 'earn' ? entry.amount : -entry.amount;
    doc.kuro += delta;
    if (entry.kind === 'earn') doc.earned += entry.amount; else doc.spent += entry.amount;
    tx.create(ref.collection('ledger').doc(), { ...entry, balance: doc.kuro, at: now().getTime() });
  }

  function write(tx: Transaction, ref: DocumentReference, doc: AcademyDoc, exists: boolean) {
    const body = { ...doc, updatedAt: FieldValue.serverTimestamp() };
    if (exists) tx.set(ref, body); else tx.create(ref, body);
  }

  return {
    async summary(uid: string): Promise<AcademySummary> {
      const ref = docRef(uid);
      const [snap, hist] = await Promise.all([ref.get(), ref.collection('ledger').orderBy('at', 'desc').limit(30).get()]);
      const doc = read(snap.data() as Partial<AcademyDoc> | undefined);
      const today = utcDay(now());
      return {
        kuro: doc.kuro, earned: doc.earned, spent: doc.spent,
        lessons: doc.lessons,
        correct: Object.keys(doc.correct),
        firstTry: doc.firstTry,
        mastery: allMastery(doc),
        owned: doc.owned, equipped: doc.equipped,
        dailyQuizLeft: Math.max(0, DAILY_QUIZ_CAP - (doc.daily.day === today ? doc.daily.quiz : 0)),
        ledger: hist.docs.map(d => d.data() as LedgerEntry),
      };
    },

    /** Grades one answer; records the first attempt; pays the first correct answer once. */
    async answer(uid: string, questionId: unknown, answer: unknown) {
      if (typeof questionId !== 'string' || !ID.test(questionId)) throw new AcademyError(400, 'bad question');
      const q = questionById(questionId);
      if (!q) throw new AcademyError(404, 'no such question');
      const right = grade(q, answer);
      const ref = docRef(uid);
      return db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const doc = read(snap.data() as Partial<AcademyDoc> | undefined);
        const firstAttempt = !(q.id in doc.firstTry);
        if (firstAttempt) doc.firstTry[q.id] = right;
        let paid = 0;
        const newlyCorrect = right && !doc.correct[q.id];
        if (newlyCorrect) {
          doc.correct[q.id] = true;
          const today = utcDay(now());
          if (doc.daily.day !== today) doc.daily = { day: today, quiz: 0 };
          paid = Math.min(QUESTION_REWARD[q.difficulty], Math.max(0, DAILY_QUIZ_CAP - doc.daily.quiz));
          if (paid > 0) {
            doc.daily.quiz += paid;
            post(tx, ref, doc, { kind: 'earn', amount: paid, reason: 'question', ref: q.id });
          }
        }
        if (firstAttempt || newlyCorrect) write(tx, ref, doc, snap.exists);
        return { right, answer: q.answer, explain: q.explain, paid, kuro: doc.kuro, firstAttempt };
      });
    },

    /** Replays every practice task of a lesson; on success, marks it done and pays once. */
    async completeLesson(uid: string, lessonId: unknown, attempts: unknown) {
      if (typeof lessonId !== 'string' || !ID.test(lessonId)) throw new AcademyError(400, 'bad lesson');
      const lesson = lessonById(lessonId);
      if (!lesson) throw new AcademyError(404, 'no such lesson');
      if (!attempts || typeof attempts !== 'object' || Array.isArray(attempts)) throw new AcademyError(400, 'bad attempts');
      const sent = attempts as Record<string, unknown>;
      const unsolved = lesson.practice.filter(task => !solves(task, sent[task.id])).map(t => t.id);
      if (unsolved.length) throw new AcademyError(422, `not solved: ${unsolved.join(', ')}`);
      const ref = docRef(uid);
      return db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const doc = read(snap.data() as Partial<AcademyDoc> | undefined);
        if (doc.lessons[lesson.id]) return { paid: 0, kuro: doc.kuro, already: true };
        doc.lessons[lesson.id] = now().getTime();
        const paid = lessonReward(lesson.level);
        post(tx, ref, doc, { kind: 'earn', amount: paid, reason: 'lesson', ref: lesson.id });
        write(tx, ref, doc, snap.exists);
        return { paid, kuro: doc.kuro, already: false };
      });
    },

    /** Pays a level's reward once its mastery, computed here, is reached. */
    async claimLevel(uid: string, level: unknown) {
      if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > 10) throw new AcademyError(400, 'bad level');
      const ref = docRef(uid);
      return db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const doc = read(snap.data() as Partial<AcademyDoc> | undefined);
        const m = levelMastery(doc, level);
        if (m.claimed) return { paid: 0, kuro: doc.kuro, already: true };
        if (!m.mastered) throw new AcademyError(409, 'level not mastered yet');
        doc.levelsClaimed[String(level)] = true;
        const paid = levelReward(level);
        post(tx, ref, doc, { kind: 'earn', amount: paid, reason: 'level', ref: `level-${level}` });
        write(tx, ref, doc, snap.exists);
        return { paid, kuro: doc.kuro, already: false };
      });
    },

    /** Buys an item at its catalogue price if the balance and any level requirement allow. */
    async buy(uid: string, itemId: unknown) {
      if (typeof itemId !== 'string' || !ID.test(itemId)) throw new AcademyError(400, 'bad item');
      const item = shopItem(itemId);
      if (!item) throw new AcademyError(404, 'no such item');
      const ref = docRef(uid);
      return db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const doc = read(snap.data() as Partial<AcademyDoc> | undefined);
        if (doc.owned.includes(item.id)) return { kuro: doc.kuro, owned: doc.owned, already: true };
        if (item.requiresLevel !== undefined && !levelMastery(doc, item.requiresLevel).mastered) throw new AcademyError(403, `master level ${item.requiresLevel} first`);
        if (doc.kuro < item.price) throw new AcademyError(402, 'not enough KÛRO');
        doc.owned = [...doc.owned, item.id];
        post(tx, ref, doc, { kind: 'spend', amount: item.price, reason: 'purchase', ref: item.id });
        write(tx, ref, doc, snap.exists);
        return { kuro: doc.kuro, owned: doc.owned, already: false };
      });
    },

    /** Equips an owned item in its category, or clears the category. */
    async equip(uid: string, category: unknown, itemId: unknown) {
      if (category !== 'title' && category !== 'emblem' && category !== 'ink') throw new AcademyError(400, 'bad category');
      if (itemId !== null && (typeof itemId !== 'string' || !ID.test(itemId))) throw new AcademyError(400, 'bad item');
      const ref = docRef(uid);
      return db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const doc = read(snap.data() as Partial<AcademyDoc> | undefined);
        if (itemId === null) {
          delete doc.equipped[category];
        } else {
          const item = shopItem(itemId as string);
          if (!item || item.category !== category) throw new AcademyError(400, 'item is not in that category');
          if (!doc.owned.includes(item.id)) throw new AcademyError(403, 'not owned');
          doc.equipped[category] = item.id;
        }
        write(tx, ref, doc, snap.exists);
        return { equipped: doc.equipped };
      });
    },
  };
}

export type AcademyLedger = ReturnType<typeof academyLedger>;
