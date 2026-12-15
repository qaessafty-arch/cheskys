/**
 * Remembers each player's wallet view (balance, items, last 30 entries) for a few minutes, so
 * opening the Shop or the Academy again does not read 31 Firestore documents each time.
 *
 * Only the views are remembered. Every change to a wallet (purchases, rewards, top-ups,
 * refunds, grants) still reads the balance afresh inside its own transaction, and afterwards
 * the player's view is forgotten. Changes made elsewhere (KÛRO from online games) call forget().
 */
import type { AcademyLedger } from './ledger';

type Summary = Awaited<ReturnType<AcademyLedger['summary']>>;

export type CachedLedger = AcademyLedger & { forget(uid: string): void };

export function cachedLedger(inner: AcademyLedger, ttlMs = 5 * 60_000, now: () => number = Date.now): CachedLedger {
  const views = new Map<string, { at: number; value: Promise<Summary> }>();
  const forget = (uid: unknown) => { if (typeof uid === 'string') views.delete(uid); };
  const fresh = (uid: string) => {
    const hit = views.get(uid);
    return hit && now() - hit.at < ttlMs ? hit : null;
  };
  // A write forgets the view whether it succeeded or not (a failed transaction may still have landed).
  const writing = <A extends unknown[], R>(fn: (uid: string, ...rest: A) => Promise<R>) =>
    async (uid: string, ...rest: A): Promise<R> => {
      forget(uid);
      try { return await fn(uid, ...rest); } finally { forget(uid); }
    };

  return {
    ...inner,
    forget,
    summary(uid) {
      const hit = fresh(uid);
      if (hit) return hit.value;
      const value = inner.summary(uid);
      views.set(uid, { at: now(), value });
      value.catch(() => { if (views.get(uid)?.value === value) views.delete(uid); });
      if (views.size > 5000) views.delete(views.keys().next().value as string);
      return value;
    },
    async balance(uid) {
      const hit = fresh(uid);
      if (hit) return { kuro: (await hit.value).kuro };
      return inner.balance(uid);
    },
    answer: writing(inner.answer),
    completeLesson: writing(inner.completeLesson),
    claimLevel: writing(inner.claimLevel),
    buy: writing(inner.buy),
    adjust: writing(inner.adjust),
    equip: writing(inner.equip),
    topUp: writing(inner.topUp),
    async reconcilePayment(paymentIntent, change) {
      const r = await inner.reconcilePayment(paymentIntent, change);
      forget(r.uid);
      return r;
    },
  };
}
