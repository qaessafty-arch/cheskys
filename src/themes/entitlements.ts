/**
 * Who may use Pro themes.
 *
 * Pro themes are bought with KÛRO in the Academy shop. The game server's ledger records the
 * purchase, and GET /api/academy/entitlements answers { "themes": ["id", ...] } for the
 * signed-in account (its session cookie). This module never grants Pro from a client-side flag,
 * a localStorage value or a query string: if the server cannot be asked, Pro stays closed.
 * VITE_ENTITLEMENTS_URL can point somewhere else. The answer only decides what the pickers
 * offer: a theme is CSS in the player's own browser, so this is a convenience, not security.
 */
import type { CatalogEntry } from './types';

export type EntitlementStatus = 'verified' | 'signed-out' | 'unavailable';

export interface Entitlements {
  status: EntitlementStatus;
  /** Pro theme ids the server confirmed for this account. Empty unless status is verified. */
  themes: string[];
}

export const NO_ENTITLEMENTS: Entitlements = { status: 'unavailable', themes: [] };

/** The game server's KÛRO entitlement endpoint, unless the build points elsewhere. */
export const DEFAULT_ENTITLEMENTS_URL = '/api/academy/entitlements';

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
    const res = await doFetch(url, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' }, credentials: 'same-origin' });
    if (res.status === 401) return { status: 'signed-out', themes: [] };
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

/** The same rule for any theme id: free unless the KÛRO shop sells it. */
export function themeIdAccess(id: string, isSold: (id: string) => boolean, ent: Entitlements): ThemeAccess {
  return themeAccess({ id, availability: isSold(id) ? 'pro' : 'free' }, ent);
}
