/**
 * Account restrictions, stored on users/{uid}.restriction. Only staff can write
 * that field (firestore.rules), and the rules also refuse chat, friend requests
 * and online games for a suspended or banned account, so hiding the UI is never
 * the only line of defence.
 */
export type RestrictionType = 'warning' | 'suspension' | 'ban' | 'limit';
export type LimitScope = 'chat' | 'matchmaking' | 'tournaments' | 'friends';
export type RestrictionCategory = 'fair-play' | 'chat' | 'inactivity' | 'suspicious' | 'other';
export type AppealStatus = 'pending' | 'accepted' | 'rejected';

export interface AccountRestriction {
  type: RestrictionType;
  category: RestrictionCategory;
  /** Shown to the player. Staff should write it for the player, not internal notes. */
  reason: string;
  /** ISO timestamps. expiresAt null = no end date. */
  issuedAt: string;
  expiresAt: string | null;
  appeal?: { status: AppealStatus; submittedAt?: string; decidedAt?: string; note?: string };
  /** For 'limit': the parts of Chesskys this account cannot use. */
  scopes?: LimitScope[];
}

export type RestrictionKind = 'none' | 'warning' | 'suspended' | 'banned' | 'limited';

export interface RestrictionStatus {
  kind: RestrictionKind;
  restriction: AccountRestriction | null;
  issuedAt: number | null;
  expiresAt: number | null;
  permanent: boolean;
}

const NONE: RestrictionStatus = { kind: 'none', restriction: null, issuedAt: null, expiresAt: null, permanent: false };

const KIND: Record<RestrictionType, RestrictionKind> = { warning: 'warning', suspension: 'suspended', ban: 'banned', limit: 'limited' };

const time = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
};

/** What a stored restriction means right now. Malformed or expired data counts as none. */
export function restrictionStatus(value: unknown, now: number = Date.now()): RestrictionStatus {
  if (!value || typeof value !== 'object') return NONE;
  const r = value as AccountRestriction;
  const kind = KIND[r.type as RestrictionType];
  if (!kind) return NONE;
  const issuedAt = time(r.issuedAt);
  const expiresAt = time(r.expiresAt);
  if (r.expiresAt && expiresAt === null) return NONE;           // unreadable end date: do not guess
  if (issuedAt !== null && issuedAt > now) return NONE;         // not in force yet
  if (expiresAt !== null && expiresAt <= now) return NONE;      // already over
  if (r.appeal?.status === 'accepted') return NONE;             // lifted on appeal
  return { kind, restriction: r, issuedAt, expiresAt, permanent: expiresAt === null };
}

/** Blocks online play, chat and requests (warnings do not). */
export const blocksOnlineFeatures = (s: RestrictionStatus) => s.kind === 'suspended' || s.kind === 'banned';

/** "3 days", "5 hours", "12 minutes": time left, rounded down, never negative. */
export function formatRemaining(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60000));
  if (m >= 60 * 24) { const d = Math.floor(m / (60 * 24)); return `${d} day${d === 1 ? '' : 's'}`; }
  if (m >= 60) { const h = Math.floor(m / 60); return `${h} hour${h === 1 ? '' : 's'}`; }
  const shown = Math.max(1, m);
  return `${shown} minute${shown === 1 ? '' : 's'}`;
}

export const CATEGORY_LABELS: Record<RestrictionCategory, string> = {
  'fair-play': 'Fair play',
  chat: 'Chat conduct',
  inactivity: 'Repeated inactivity',
  suspicious: 'Suspicious activity',
  other: 'Account notice',
};
