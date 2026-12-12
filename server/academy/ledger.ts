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
  QUESTION_REWARD, DAILY_QUIZ_CAP, DAILY_PLAY_CAP, PLAY_REWARD, lessonReward, levelReward, shopItem, utcDay,
  isEquipCategory, ownedThemeIds, type ShopCategory,
} from '../../src/academy/economy';
import { levelMastery, allMastery, EMPTY_PROGRESS, type ProgressState } from '../../src/academy/mastery';

export interface AcademyDoc extends ProgressState {
  kuro: number;
  earned: number;
  spent: number;
  owned: string[];
  equipped: Partial<Record<ShopCategory, string>>;
  /** When each item was bought (ms), for the inventory. Items bought before this was kept have no date. */
  acquired: Record<string, number>;
  daily: { day: string; quiz: number; play: number };
}

export interface LedgerEntry {
  kind: 'earn' | 'spend';
  amount: number;
  reason: 'question' | 'lesson' | 'level' | 'purchase' | 'game' | 'topup' | 'grant' | 'revoke';
  ref: string;
  balance: number;
  at: number;
}

export class AcademyError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const UID = /^[A-Za-z0-9_-]{1,128}$/;
const ID = /^[A-Za-z0-9_-]{1,96}$/;

export function readAcademy(data: Partial<AcademyDoc> | undefined): AcademyDoc {
  const d = data?.daily;
  return {
    ...EMPTY_PROGRESS,
    kuro: 0, earned: 0, spent: 0, owned: [], equipped: {},
    ...(data ?? {}),
    acquired: { ...(data?.acquired ?? {}) },
    daily: { day: typeof d?.day === 'string' ? d.day : '', quiz: Number(d?.quiz) || 0, play: Number(d?.play) || 0 },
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
  acquired: Record<string, number>;
  dailyQuizLeft: number;
  ledger: LedgerEntry[];
}

/** Credits or debits inside a transaction, with a ledger entry. */
export function postEntry(tx: Transaction, ref: DocumentReference, doc: AcademyDoc, entry: Omit<LedgerEntry, 'balance' | 'at'>, at: number) {
  const delta = entry.kind === 'earn' ? entry.amount : -entry.amount;
  doc.kuro += delta;
  if (entry.kind === 'earn') doc.earned += entry.amount; else doc.spent += entry.amount;
  tx.create(ref.collection('ledger').doc(), { ...entry, balance: doc.kuro, at });
}

export function writeAcademy(tx: Transaction, ref: DocumentReference, doc: AcademyDoc, exists: boolean) {
  const body = { ...doc, updatedAt: FieldValue.serverTimestamp() };
  if (exists) tx.set(ref, body); else tx.create(ref, body);
}

/**
 * KÛRO for one rated online game, within the daily cap. Changes `doc` and returns the amount;
 * the caller posts it in the same transaction that saves the game, so it is paid once.
 */
export function playCredit(doc: AcademyDoc, score: 0 | 0.5 | 1, now: Date): number {
  const today = utcDay(now);
  if (doc.daily.day !== today) doc.daily = { day: today, quiz: 0, play: 0 };
  const base = score === 1 ? PLAY_REWARD.win : score === 0.5 ? PLAY_REWARD.draw : PLAY_REWARD.loss;
  const paid = Math.min(base, Math.max(0, DAILY_PLAY_CAP - doc.daily.play));
  doc.daily.play += paid;
  return paid;
}

export function academyLedger(db: Firestore, now: () => Date = () => new Date()) {
  const docRef = (uid: string) => {
    if (!UID.test(uid)) throw new AcademyError(400, 'bad account');
    return db.doc(`academy/${uid}`);
  };

  const post = (tx: Transaction, ref: DocumentReference, doc: AcademyDoc, entry: Omit<LedgerEntry, 'balance' | 'at'>) =>
    postEntry(tx, ref, doc, entry, now().getTime());
  const write = writeAcademy;

  return {
    /** The balance only: one document read, for the top bar (summary() also reads 30 ledger rows). */
    async balance(uid: string): Promise<{ kuro: number }> {
      const snap = await docRef(uid).get();
      return { kuro: readAcademy(snap.data() as Partial<AcademyDoc> | undefined).kuro };
    },

    async summary(uid: string): Promise<AcademySummary> {
      const ref = docRef(uid);
      const [snap, hist] = await Promise.all([ref.get(), ref.collection('ledger').orderBy('at', 'desc').limit(30).get()]);
      const doc = readAcademy(snap.data() as Partial<AcademyDoc> | undefined);
      const today = utcDay(now());
      return {
        kuro: doc.kuro, earned: doc.earned, spent: doc.spent,
        lessons: doc.lessons,
        correct: Object.keys(doc.correct),
        firstTry: doc.firstTry,
        mastery: allMastery(doc),
        owned: doc.owned, equipped: doc.equipped, acquired: doc.acquired,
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
        const doc = readAcademy(snap.data() as Partial<AcademyDoc> | undefined);
        const firstAttempt = !(q.id in doc.firstTry);
        if (firstAttempt) doc.firstTry[q.id] = right;
        let paid = 0;
        const newlyCorrect = right && !doc.correct[q.id];
        if (newlyCorrect) {
          doc.correct[q.id] = true;
          const today = utcDay(now());
          if (doc.daily.day !== today) doc.daily = { day: today, quiz: 0, play: 0 };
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
        const doc = readAcademy(snap.data() as Partial<AcademyDoc> | undefined);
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
        const doc = readAcademy(snap.data() as Partial<AcademyDoc> | undefined);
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

    /**
     * Buys an item once. `price` is the price the server quoted (catalogue price unless an
     * admin changed it); `expectedPrice` is the price the player confirmed. If they differ the
     * purchase is refused, so nobody pays a price they did not see. Buying an item you own
     * already is a no-op, so a repeated or double-clicked request never charges twice.
     */
    async buy(uid: string, itemId: unknown, opts: { price?: number; expectedPrice?: unknown } = {}) {
      if (typeof itemId !== 'string' || !ID.test(itemId)) throw new AcademyError(400, 'bad item');
      const item = shopItem(itemId);
      if (!item) throw new AcademyError(404, 'no such item');
      const price = opts.price ?? item.price;
      if (!Number.isInteger(price) || price < 0) throw new AcademyError(500, 'bad price');
      const ref = docRef(uid);
      return db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const doc = readAcademy(snap.data() as Partial<AcademyDoc> | undefined);
        if (doc.owned.includes(item.id)) return { kuro: doc.kuro, owned: doc.owned, already: true, price: 0 };
        if (opts.expectedPrice !== undefined && opts.expectedPrice !== price) throw new AcademyError(409, `The price is now ${price} KÛRO. Check it and confirm again.`);
        if (item.requiresLevel !== undefined && !levelMastery(doc, item.requiresLevel).mastered) throw new AcademyError(403, `master level ${item.requiresLevel} first`);
        if (doc.kuro < price) throw new AcademyError(402, 'not enough KÛRO');
        const at = now().getTime();
        doc.owned = [...doc.owned, item.id];
        doc.acquired[item.id] = at;
        if (price > 0) post(tx, ref, doc, { kind: 'spend', amount: price, reason: 'purchase', ref: item.id });
        write(tx, ref, doc, snap.exists);
        // Sales figures for the admin shop page, kept in the same transaction as the sale.
        tx.set(db.doc(`shop_stats/${item.id}`), { count: FieldValue.increment(1), kuro: FieldValue.increment(price), lastAt: at }, { merge: true });
        return { kuro: doc.kuro, owned: doc.owned, already: false, price };
      });
    },

    /** One page of the balance history, newest first. `before` is the `at` of the last entry already shown. */
    async history(uid: string, before?: unknown, pageSize = 50): Promise<{ entries: LedgerEntry[]; more: boolean }> {
      const ref = docRef(uid);
      let q = ref.collection('ledger').orderBy('at', 'desc');
      if (typeof before === 'number' && Number.isFinite(before)) q = q.where('at', '<', before);
      const snap = await q.limit(pageSize + 1).get();
      const entries = snap.docs.slice(0, pageSize).map(d => d.data() as LedgerEntry);
      return { entries, more: snap.size > pageSize };
    },

    /**
     * Adds or removes KÛRO by hand (the owner's support tool). A removal never takes the
     * balance below zero. Recorded in the ledger like every other change.
     */
    async adjust(uid: string, amount: unknown, note: string) {
      if (typeof amount !== 'number' || !Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 100000) throw new AcademyError(400, 'amount must be a whole number from -100000 to 100000, not 0');
      const ref = docRef(uid);
      return db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const doc = readAcademy(snap.data() as Partial<AcademyDoc> | undefined);
        if (amount < 0 && doc.kuro + amount < 0) throw new AcademyError(409, `that would leave a negative balance (the player has ${doc.kuro})`);
        post(tx, ref, doc, amount > 0
          ? { kind: 'earn', amount, reason: 'grant', ref: note.slice(0, 96) || 'grant' }
          : { kind: 'spend', amount: -amount, reason: 'revoke', ref: note.slice(0, 96) || 'revoke' });
        write(tx, ref, doc, snap.exists);
        return { kuro: doc.kuro };
      });
    },

    /** Equips an owned item in its category, or clears the category. */
    async equip(uid: string, category: unknown, itemId: unknown) {
      if (!isEquipCategory(category)) throw new AcademyError(400, 'bad category');
      if (itemId !== null && (typeof itemId !== 'string' || !ID.test(itemId))) throw new AcademyError(400, 'bad item');
      const ref = docRef(uid);
      return db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const doc = readAcademy(snap.data() as Partial<AcademyDoc> | undefined);
        if (itemId === null) {
          delete doc.equipped[category as ShopCategory];
        } else {
          const item = shopItem(itemId as string);
          if (!item || item.category !== category) throw new AcademyError(400, 'item is not in that category');
          if (!doc.owned.includes(item.id)) throw new AcademyError(403, 'not owned');
          doc.equipped[category as ShopCategory] = item.id;
        }
        write(tx, ref, doc, snap.exists);
        return { equipped: doc.equipped };
      });
    },

    /** Theme and identity ids this account has unlocked (the theme pickers ask for this). */
    async entitlements(uid: string): Promise<{ themes: string[] }> {
      const snap = await docRef(uid).get();
      return { themes: ownedThemeIds(readAcademy(snap.data() as Partial<AcademyDoc> | undefined).owned) };
    },

    /**
     * Credits a paid top-up once per payment reference (a Stripe Checkout session id). The
     * marker in academy_topups/{ref} makes a repeated webhook a no-op.
     */
    async topUp(uid: string, amount: number, paymentRef: string, paymentIntent: string | null = null): Promise<{ credited: boolean; kuro: number }> {
      if (!Number.isInteger(amount) || amount <= 0 || amount > 100000) throw new AcademyError(400, 'bad amount');
      if (!/^[A-Za-z0-9_-]{1,200}$/.test(paymentRef)) throw new AcademyError(400, 'bad payment reference');
      const ref = docRef(uid);
      const marker = db.doc(`academy_topups/${paymentRef}`);
      return db.runTransaction(async tx => {
        const [snap, seen] = await tx.getAll(ref, marker);
        const doc = readAcademy(snap.data() as Partial<AcademyDoc> | undefined);
        if (seen.exists) return { credited: false, kuro: doc.kuro };
        post(tx, ref, doc, { kind: 'earn', amount, reason: 'topup', ref: paymentRef.slice(0, 96) });
        write(tx, ref, doc, snap.exists);
        tx.create(marker, { uid, amount, ...(paymentIntent ? { paymentIntent } : {}), at: FieldValue.serverTimestamp() });
        return { credited: true, kuro: doc.kuro };
      });
    },

    /**
     * A refund or chargeback for a paid top-up: takes back the KÛRO of that payment (never more,
     * never twice). The marker keeps how much was refunded, whether a dispute is open and how much
     * was taken back, so every Stripe repeat or later event converges on the same total. When the
     * player already spent the KÛRO, the balance stops at 0 and the rest is kept as `unrecovered`
     * on the marker for staff to see. A dispute the seller wins gives back what it took.
     */
    async reconcilePayment(paymentIntent: string, change: { refundedCents: number; chargedCents: number } | { disputeOpen: boolean }):
      Promise<{ found: boolean; uid?: string; taken?: number; returned?: number; unrecovered?: number; kuro?: number }> {
      if (!/^pi_[A-Za-z0-9_]{1,200}$/.test(paymentIntent)) throw new AcademyError(400, 'bad payment');
      return db.runTransaction(async tx => {
        const found = await tx.get(db.collection('academy_topups').where('paymentIntent', '==', paymentIntent).limit(1));
        if (found.empty) return { found: false };
        const marker = found.docs[0];
        const m = marker.data() as { uid: string; amount: number; refundedKuro?: number; disputeOpen?: boolean; reversedKuro?: number; unrecovered?: number };
        if (!UID.test(m.uid) || !Number.isInteger(m.amount) || m.amount <= 0) throw new AcademyError(500, 'bad top-up record');
        const ref = docRef(m.uid);
        const snap = await tx.get(ref);
        const doc = readAcademy(snap.data() as Partial<AcademyDoc> | undefined);
        let refundedKuro = m.refundedKuro ?? 0;
        let disputeOpen = m.disputeOpen ?? false;
        if ('refundedCents' in change) {
          const share = Math.floor((m.amount * change.refundedCents) / change.chargedCents);
          refundedKuro = Math.min(m.amount, Math.max(refundedKuro, share));
        } else {
          disputeOpen = change.disputeOpen;
        }
        const target = disputeOpen ? m.amount : refundedKuro;
        const before = m.reversedKuro ?? 0;
        let unrecovered = m.unrecovered ?? 0;
        let taken = 0, returned = 0;
        if (target > before) {
          const delta = target - before;
          taken = Math.min(delta, Math.max(0, doc.kuro));
          unrecovered += delta - taken;
          if (taken > 0) post(tx, ref, doc, { kind: 'spend', amount: taken, reason: 'revoke', ref: `${disputeOpen ? 'chargeback' : 'refund'} ${paymentIntent}`.slice(0, 96) });
        } else if (target < before) {
          const back = before - target;
          const cancelled = Math.min(back, unrecovered);
          unrecovered -= cancelled;
          returned = back - cancelled;
          if (returned > 0) post(tx, ref, doc, { kind: 'earn', amount: returned, reason: 'grant', ref: `dispute won ${paymentIntent}`.slice(0, 96) });
        }
        if (taken > 0 || returned > 0) write(tx, ref, doc, snap.exists);
        tx.update(marker.ref, { refundedKuro, disputeOpen, reversedKuro: target, unrecovered, reconciledAt: FieldValue.serverTimestamp() });
        return { found: true, uid: m.uid, taken, returned, unrecovered, kuro: doc.kuro };
      });
    },
  };
}

export type AcademyLedger = ReturnType<typeof academyLedger>;
