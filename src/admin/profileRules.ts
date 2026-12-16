/**
 * Pure rules for player titles, profile edits and sticker addresses (no Firebase), so
 * the app, the Command Center and the tests share them. firestore.rules enforces the
 * same: titles are display badges only; owner, badge #0 and throne seats are the founders'.
 */
import type { UserRole } from '../types/chess';

/** Titles a super admin may put on another player's profile (firestore.rules keepsTitleRules). */
export const DISPLAY_ROLES = ['member', 'grandmaster', 'vip', 'player'] as const;

/** The title to show for a stored profile role: power-sounding roles become 'member'. */
export function displayRoleOf(role: unknown): UserRole {
  return (DISPLAY_ROLES as readonly string[]).includes(role as string) ? role as UserRole : 'member';
}

export const TITLE_OPTIONS: { value: UserRole; label: string }[] = DISPLAY_ROLES
  .filter(r => r !== 'player')
  .map(r => ({ value: r as UserRole, label: r === 'vip' ? 'VIP' : r[0].toUpperCase() + r.slice(1) }));

export const PROFILE_LIMITS = {
  customBadge: 40,
  customStatus: 120,
  eloMin: 100,
  eloMax: 3500,
  respectMin: 0,
  respectMax: 100000,
  badgeMin: 1,
  badgeMax: 9999,
} as const;

export interface PlayerProfileFields {
  role: UserRole;
  badgeNumber: number;
  customBadge: string;
  customStatus: string;
  elo: number;
  respectPoints: number;
}

/** Checks the fields; returns a message a person can act on, or null when they are fine. */
export function profileProblem(f: PlayerProfileFields): string | null {
  const L = PROFILE_LIMITS;
  if (!(DISPLAY_ROLES as readonly string[]).includes(f.role)) return 'Pick a title from the list.';
  if (!Number.isInteger(f.badgeNumber) || f.badgeNumber < L.badgeMin || f.badgeNumber > L.badgeMax) return `Badge number must be a whole number from ${L.badgeMin} to ${L.badgeMax}. #0 belongs to the owners.`;
  if (!Number.isInteger(f.elo) || f.elo < L.eloMin || f.elo > L.eloMax) return `Rating must be a whole number from ${L.eloMin} to ${L.eloMax}.`;
  if (!Number.isInteger(f.respectPoints) || f.respectPoints < L.respectMin || f.respectPoints > L.respectMax) return `Respect must be a whole number from ${L.respectMin} to ${L.respectMax}.`;
  if (f.customBadge.length > L.customBadge) return `Badge text is at most ${L.customBadge} characters.`;
  if (f.customStatus.length > L.customStatus) return `Status is at most ${L.customStatus} characters.`;
  return null;
}

/** The changed fields only, so the audit entry shows exactly what moved. */
export function profileChanges(before: PlayerProfileFields, after: PlayerProfileFields): Partial<PlayerProfileFields> {
  const out: Partial<PlayerProfileFields> = {};
  (Object.keys(after) as (keyof PlayerProfileFields)[]).forEach(k => {
    if (before[k] !== after[k]) (out as Record<string, unknown>)[k] = after[k];
  });
  return out;
}

/** Only https image addresses: no scripts, no data: or http: links. */
export function stickerUrlProblem(url: string): string | null {
  const t = url.trim();
  if (t.length > 500) return 'The address is too long.';
  let u: URL;
  try { u = new URL(t); } catch { return 'That is not a web address.'; }
  if (u.protocol !== 'https:') return 'Use an https:// address.';
  return null;
}
