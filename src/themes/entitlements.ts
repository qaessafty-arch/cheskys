/**
 * Who may use Pro themes.
 *
 * Cheskys has no entitlement backend today: Pro is sold through payment links, and nothing
 * on the server records a purchase against an account. So this module reports the truth,
 * "unavailable", and never grants Pro from a client-side flag, a localStorage value or a
 * query string. All eight built-in themes are free, so nothing existing is locked.
 *
 * Integration point: set VITE_ENTITLEMENTS_URL to a server endpoint that checks the signed-in
 * account's purchase and answers { "themes": ["id", ...] }. The request carries the Firebase
 * ID token; the server must verify it. The answer only decides what the picker offers: any
 * Pro asset the server delivers must be authorised there too, because a client check is a
 * convenience, not security.
 */
import type { CatalogEntry } from './types';

export type EntitlementStatus = 'verified' | 'signed-out' | 'unavailable';

export interface Entitlements {
  status: EntitlementStatus;
  /** Pro theme ids the server confirmed for this account. Empty unless status is verified. */
  themes: string[];
}

export const NO_ENTITLEMENTS: Entitlements = { status: 'unavailable', themes: [] };

export interface EntitlementOptions {
  url?: string;
  /** Returns a fresh Firebase ID token, or null when signed out. */
  getToken?: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
}

export async function fetchEntitlements(opts: EntitlementOptions = {}): Promise<Entitlements> {
  const url = opts.url ?? ((import.meta as any).env?.VITE_ENTITLEMENTS_URL as string | undefined);
  if (!url) return NO_ENTITLEMENTS;
  const token = opts.getToken ? await opts.getToken().catch(() => null) : null;
  if (!token) return { status: 'signed-out', themes: [] };
  const doFetch = opts.fetchImpl ?? fetch;
  try {
    const res = await doFetch(url, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' }, credentials: 'omit' });
    if (!res.ok) return NO_ENTITLEMENTS;
    const body = (await res.json()) as { themes?: unknown };
    if (!Array.isArray(body.themes) || !body.themes.every(t => typeof t === 'string')) return NO_ENTITLEMENTS;
    return { status: 'verified', themes: body.themes as string[] };
  } catch {
    return NO_ENTITLEMENTS;
  }
}

export type ThemeAccess = 'open' | 'owned' | 'locked' | 'unverifiable';

/** What the picker should do with a theme for this account. */
export function themeAccess(entry: Pick<CatalogEntry, 'id' | 'availability'>, ent: Entitlements): ThemeAccess {
  if (entry.availability === 'free') return 'open';
  if (ent.status === 'verified') return ent.themes.includes(entry.id) ? 'owned' : 'locked';
  return 'unverifiable';
}

export const canApply = (access: ThemeAccess) => access === 'open' || access === 'owned';
