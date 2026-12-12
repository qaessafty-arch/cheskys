/**
 * The Shop page's connection to the game server. Prices, balances and ownership all come
 * from the server; the browser only asks and shows.
 */
import type { ShopCategory } from '../academy/economy';
import type { AcademySummary, LedgerEntry } from '../academy/client';
import type { ProductOverride, Quote } from './catalog';

export class ShopApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(path: string, body?: unknown, freshIdToken?: string): Promise<T> {
  let res: Response;
  const headers: Record<string, string> = body === undefined ? { accept: 'application/json' } : { 'content-type': 'application/json', accept: 'application/json' };
  // Owner and admin economy actions carry a token from a recent sign-in (checked by the server).
  if (freshIdToken) headers['x-fresh-id-token'] = freshIdToken;
  try {
    res = await fetch(`/api/shop/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ShopApiError(0, 'No connection. Check your internet and try again.');
  }
  let data: any = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new ShopApiError(res.status, data?.error || `Request failed (${res.status})`);
  // A host without the game server answers with the app page instead of JSON.
  if (!data || typeof data !== 'object') throw new ShopApiError(503, 'The shop server is not reachable.');
  return data as T;
}

export type PriceInfo = Quote & { available: boolean };
export interface ShopCatalog { prices: Record<string, PriceInfo>; featured: string[]; at: number }
export interface ShopSummary extends AcademySummary { acquired: Record<string, number> }

export const shopApi = {
  catalog: () => call<ShopCatalog>('catalog'),
  me: () => call<ShopSummary>('me'),
  /** Buys at the price the player saw; the server refuses if the price has changed since. */
  buy: (productId: string, expectedPrice: number) =>
    call<{ kuro: number; owned: string[]; already: boolean; price: number }>('buy', { productId, expectedPrice }),
  equip: (category: ShopCategory, itemId: string | null) => call<{ equipped: Partial<Record<ShopCategory, string>> }>('equip', { category, itemId }),
  history: (before?: number) => call<{ entries: LedgerEntry[]; more: boolean }>(`history${before ? `?before=${before}` : ''}`),
};

export interface ShopOverview {
  catalog: ShopCatalog;
  overrides: Record<string, ProductOverride>;
  stats: { id: string; count: number; kuro: number; lastAt: number | null }[];
  failures: { id: string; uid: string | null; productId: string; status: number; error: string; at: number }[];
  topUps: { id: string; uid: string; kuro: number; at: number }[];
  you: { role: 'super_admin' | 'admin' | 'moderator' | null; founder: boolean };
}

/**
 * Staff tools. The server checks the role on every call; these only send. Changes need a
 * token from a sign-in in the last five minutes (see src/admin/reauth.ts freshIdToken).
 */
export const shopAdminApi = {
  overview: () => call<ShopOverview>('admin/overview'),
  setProduct: (productId: string, patch: ProductOverride, reason: string, freshIdToken: string) =>
    call<{ ok: true; override: ProductOverride }>('admin/product', { productId, patch, reason }, freshIdToken),
  grant: (uid: string, amount: number, reason: string, freshIdToken: string) =>
    call<{ ok: true; kuro: number }>('admin/grant', { uid, amount, reason }, freshIdToken),
};
