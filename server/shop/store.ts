/**
 * The shop's server side: what each product costs right now, and the admin controls.
 *
 * Products and their regular prices live in src/shop/catalog.ts. An admin can change a sold
 * product's price, run a sale, take it off sale or feature it; those changes are kept in
 * shop_catalog/{productId} and only this server writes them (Admin SDK). Purchases go
 * through the KÛRO ledger (server/academy/ledger.ts) at the price this module quotes, so the
 * browser never decides what anything costs.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { PRODUCTS, productById, quote, onSale, featuredIds, validateOverride, type ProductOverride, type Quote } from '../../src/shop/catalog';

export type StaffRole = 'super_admin' | 'admin' | 'moderator';

export class ShopError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const CACHE_MS = 15_000;

export interface ShopStore {
  overrides(): Promise<Record<string, ProductOverride>>;
  /** The public catalogue: current price, sale and availability of each sold product, and the featured list. */
  catalog(): Promise<{ prices: Record<string, Quote & { available: boolean }>; featured: string[]; at: number }>;
  /** The price to charge for a product now; throws if it cannot be bought. */
  priceFor(productId: unknown): Promise<{ id: string; price: number }>;
  /** Admin: change a product's price, sale, availability or featured flag. Returns before/after for the audit log. */
  setOverride(productId: unknown, patch: unknown): Promise<{ before: ProductOverride; after: ProductOverride }>;
  stats(): Promise<{ id: string; count: number; kuro: number; lastAt: number | null }[]>;
  logFailure(entry: { uid: string | null; productId: unknown; status: number; error: string }): Promise<void>;
  failures(limit?: number): Promise<{ id: string; uid: string | null; productId: string; status: number; error: string; at: number }[]>;
  topUps(limit?: number): Promise<{ id: string; uid: string; kuro: number; at: number }[]>;
}

export function shopStore(db: Firestore, now: () => number = Date.now): ShopStore {
  let cache: { at: number; data: Record<string, ProductOverride> } | null = null;

  async function overrides() {
    if (cache && now() - cache.at < CACHE_MS) return cache.data;
    const snap = await db.collection('shop_catalog').get();
    const data: Record<string, ProductOverride> = {};
    snap.forEach(d => { if (productById(d.id)) data[d.id] = d.data() as ProductOverride; });
    cache = { at: now(), data };
    return data;
  }

  return {
    overrides,

    async catalog() {
      const o = await overrides();
      const t = now();
      const prices: Record<string, Quote & { available: boolean }> = {};
      for (const p of PRODUCTS) if (p.access === 'sold') prices[p.id] = { ...quote(p, o[p.id], t), available: onSale(p, o[p.id]) };
      return { prices, featured: featuredIds(o).filter(id => !o[id] || o[id].published !== false), at: t };
    },

    async priceFor(productId) {
      if (typeof productId !== 'string') throw new ShopError(400, 'bad product');
      const p = productById(productId);
      if (!p) throw new ShopError(404, 'No such product.');
      if (p.access !== 'sold') throw new ShopError(400, 'This item is included for everyone. Equip it from the shop; there is nothing to buy.');
      const o = (await overrides())[p.id];
      if (!onSale(p, o)) throw new ShopError(410, 'This item is not available right now.');
      return { id: p.id, price: quote(p, o, now()).price };
    },

    async setOverride(productId, patch) {
      if (typeof productId !== 'string') throw new ShopError(400, 'bad product');
      const problem = validateOverride(productId, patch);
      if (problem) throw new ShopError(400, problem);
      const ref = db.doc(`shop_catalog/${productId}`);
      const result = await db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const before = (snap.data() ?? {}) as ProductOverride;
        const after: ProductOverride = { ...before, ...(patch as ProductOverride) };
        if (after.salePrice === null) { delete after.salePrice; delete after.saleEndsAt; }
        const regular = after.price ?? productById(productId)!.price;
        if (typeof after.salePrice === 'number' && after.salePrice >= regular) throw new ShopError(400, 'A sale price must be lower than the regular price.');
        tx.set(ref, { ...after, updatedAt: now() });
        return { before, after };
      });
      cache = null;
      return result;
    },

    async stats() {
      const snap = await db.collection('shop_stats').get();
      return snap.docs.map(d => ({ id: d.id, count: Number(d.get('count') ?? 0), kuro: Number(d.get('kuro') ?? 0), lastAt: (d.get('lastAt') as number) ?? null }))
        .sort((a, b) => b.count - a.count);
    },

    async logFailure({ uid, productId, status, error }) {
      try {
        await db.collection('shop_failures').add({
          uid, productId: typeof productId === 'string' ? productId.slice(0, 80) : String(productId).slice(0, 80),
          status, error: error.slice(0, 200), at: now(),
        });
      } catch (e) {
        console.error('[Shop] could not log a failure', e);
      }
    },

    async failures(limit = 50) {
      const snap = await db.collection('shop_failures').orderBy('at', 'desc').limit(limit).get();
      return snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
    },

    async topUps(limit = 30) {
      const snap = await db.collection('academy_topups').orderBy('at', 'desc').limit(limit).get();
      return snap.docs.map(d => ({ id: d.id, uid: d.get('uid'), kuro: Number(d.get('amount') ?? 0), at: toMs(d.get('at')) }));
    },
  };
}

function toMs(v: unknown): number {
  if (typeof v === 'number') return v;
  if (v && typeof (v as any).toMillis === 'function') return (v as any).toMillis();
  return 0;
}

/**
 * The staff role of an account, decided on the server: a verified founder email is
 * super_admin; otherwise staff/{uid}.role (developer → super_admin, admin, moderator).
 */
export function staffRoleResolver(db: Firestore, isFounder: (uid: string) => Promise<boolean>) {
  return async (uid: string): Promise<{ role: StaffRole | null; founder: boolean }> => {
    const [founder, staff] = await Promise.all([isFounder(uid), db.doc(`staff/${uid}`).get().then(s => s.get('role')).catch(() => null)]);
    if (founder) return { role: 'super_admin', founder: true };
    const role = staff === 'developer' ? 'super_admin' : staff === 'admin' ? 'admin' : staff === 'moderator' ? 'moderator' : null;
    return { role, founder: false };
  };
}
