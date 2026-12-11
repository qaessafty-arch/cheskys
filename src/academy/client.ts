/**
 * The Academy page's connection to the game server's KÛRO ledger, and a local record for
 * learners who are not signed in (progress only: KÛRO is never kept in the browser).
 */
import type { ShopCategory } from './economy';
import type { LevelMastery, ProgressState } from './mastery';

export interface LedgerEntry { kind: 'earn' | 'spend'; amount: number; reason: string; ref: string; balance: number; at: number }

export interface AcademySummary {
  kuro: number;
  earned: number;
  spent: number;
  lessons: Record<string, number>;
  correct: string[];
  firstTry: Record<string, boolean>;
  mastery: LevelMastery[];
  owned: string[];
  equipped: Partial<Record<ShopCategory, string>>;
  dailyQuizLeft: number;
  ledger: LedgerEntry[];
}

/** Where the learner's record lives right now. */
export type AcademyMode = 'server' | 'guest' | 'offline';

export class AcademyApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/academy/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? { accept: 'application/json' } : { 'content-type': 'application/json', accept: 'application/json' },
    credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data: any = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new AcademyApiError(res.status, data?.error || `Request failed (${res.status})`);
  // A host without the game server answers with the app page instead of JSON.
  if (!data || typeof data !== 'object') throw new AcademyApiError(503, 'The Academy server is not reachable.');
  return data as T;
}

export const academyApi = {
  me: () => call<AcademySummary>('me'),
  answer: (questionId: string, answer: string) =>
    call<{ right: boolean; answer: string; explain: string; paid: number; kuro: number; firstAttempt: boolean }>('quiz/answer', { questionId, answer }),
  completeLesson: (lessonId: string, attempts: Record<string, string[]>) =>
    call<{ paid: number; kuro: number; already: boolean }>('lesson/complete', { lessonId, attempts }),
  claimLevel: (level: number) => call<{ paid: number; kuro: number; already: boolean }>('level/claim', { level }),
  buy: (itemId: string) => call<{ kuro: number; owned: string[]; already: boolean }>('shop/buy', { itemId }),
  equip: (category: ShopCategory, itemId: string | null) => call<{ equipped: Partial<Record<ShopCategory, string>> }>('shop/equip', { category, itemId }),
  /** Whether this server sells KÛRO for money (Stripe keys are set). */
  topupStatus: () => call<{ enabled: boolean }>('topup/status'),
  /** Opens a Stripe Checkout page for a pack; KÛRO arrives when Stripe confirms the payment. */
  checkout: (packId: string) => call<{ url: string }>('topup/checkout', { packId }),
};

/** The guest record: lessons and quiz first tries, kept on this device only. */
const LOCAL_KEY = 'chesskys_academy_local';

export function loadLocalProgress(): ProgressState {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}');
    const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, any> : {});
    return { lessons: obj(raw.lessons), firstTry: obj(raw.firstTry), correct: obj(raw.correct), levelsClaimed: {} };
  } catch {
    return { lessons: {}, firstTry: {}, correct: {}, levelsClaimed: {} };
  }
}

export function saveLocalProgress(p: ProgressState) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify({ lessons: p.lessons, firstTry: p.firstTry, correct: p.correct })); } catch { /* storage full or blocked */ }
}
