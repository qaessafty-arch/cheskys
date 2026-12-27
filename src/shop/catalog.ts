/**
 * The CHESKYS Shop catalogue: every cosmetic a player can own or use, in one list.
 *
 * Two kinds of product:
 *  - "sold": bought once with KÛRO and kept for good. These are the Academy shop items
 *    (src/academy/economy.ts, ids unchanged so earlier purchases stay owned). The game
 *    server sets the price; the browser only shows it.
 *  - "included": looks every player already has (boards, piece sets, 3D rooms, effects,
 *    free themes). The shop lists them so they can be previewed and equipped in one place.
 *
 * Nothing here sells a playing advantage: every product changes how the game looks or sounds.
 */
import type { BoardThemeId, PieceThemeId, AppSettings } from '../types/chess';
import { SHOP_ITEMS, type ShopItem } from '../academy/economy';
import { BOARD_THEMES, PIECE_THEMES } from '../themes/chessLooks';
import { PRESET_THEMES } from '../utils/themePresets';
import { IDENTITIES } from '../themes/registry';

export type ShopSection = 'boards' | 'pieces' | 'environments' | 'effects' | 'profiles' | 'themes';
export type ProductKind = 'board' | 'pieces' | 'room' | 'checkmate' | 'fx' | 'title' | 'emblem' | 'ink' | 'theme' | 'identity';
export type Compat = '2d' | '3d' | 'app' | 'academy';
export type Rarity = 'standard' | 'rare' | 'epic' | 'legendary';
export type RoomId = NonNullable<AppSettings['spatialRoom']>;
export type FxToggle = 'fxCaptures' | 'fxVictory' | 'fxCinematic' | 'celebrationConfetti';

export interface Product {
  id: string;
  name: string;
  description: string;
  section: ShopSection;
  kind: ProductKind;
  /** What the product sets: a board or piece id, a room, a theme id, a title's text, a colour… */
  value: string;
  /** Catalogue price in KÛRO (0 for included products). The server may change it (admin overrides). */
  price: number;
  currency: 'KURO';
  access: 'included' | 'sold';
  ownership: 'permanent';
  compatibility: Compat[];
  rarity: Rarity;
  collection?: CollectionId;
  /** The Academy level that must be mastered before buying. */
  requiresLevel?: number;
}

export type CollectionId = 'kurdish-heritage' | 'cheskys-signature' | 'classic-club' | 'academy-honours' | 'anime-worlds' | 'modern-studio';

export interface Collection { id: CollectionId; name: string; blurb: string }

export const COLLECTIONS: Collection[] = [
  { id: 'kurdish-heritage', name: 'Kurdish Heritage', blurb: 'Inlaid boards, carved figures, the Zagros terrace and the Newroz fire.' },
  { id: 'cheskys-signature', name: 'CHESKYS Signature', blurb: 'The house look: obsidian, steel blue and chrome.' },
  { id: 'classic-club', name: 'Classic Club', blurb: 'Wood, marble and tournament Staunton, as in a club room.' },
  { id: 'academy-honours', name: 'Academy Honours', blurb: 'Titles and marks earned through the Academy levels.' },
  { id: 'anime-worlds', name: 'Anime Worlds', blurb: 'Boards, pieces and colours from two famous worlds.' },
  { id: 'modern-studio', name: 'Modern Studio', blurb: 'Quiet metals, minimal boards and clean lines.' },
];

export const SECTIONS: { id: ShopSection; label: string; blurb: string }[] = [
  { id: 'boards', label: 'Boards', blurb: 'Board looks for 2D and 3D games.' },
  { id: 'pieces', label: 'Pieces', blurb: 'Piece sets, each in 2D and 3D.' },
  { id: 'environments', label: 'Environments', blurb: 'The room around the 3D board.' },
  { id: 'effects', label: 'Animations', blurb: 'How checkmates, captures and wins are shown.' },
  { id: 'profiles', label: 'Profiles', blurb: 'Titles and emblems shown on your Academy card.' },
  { id: 'themes', label: 'Themes', blurb: 'App colours, identity styles and board inks.' },
];

/** Strips a leading emoji or symbol from an old picker label ("☀️ Kurdish Inlay" → "Kurdish Inlay"). */
const plainName = (name: string) => name.replace(/^[^\p{L}\p{N}]+/u, '').trim();

const rarityFor = (price: number): Rarity => (price >= 350 ? 'legendary' : price >= 200 ? 'epic' : price >= 100 ? 'rare' : 'standard');

const BOARD_COLLECTION: Partial<Record<BoardThemeId, CollectionId>> = {
  kurdish: 'kurdish-heritage', peshmerga: 'kurdish-heritage', ukh: 'kurdish-heritage',
  cobalt: 'cheskys-signature', 'obsidian-blue': 'cheskys-signature', midnight: 'cheskys-signature',
  wood: 'classic-club', 'natural-wood': 'classic-club', marble: 'classic-club', emerald: 'classic-club', ivory: 'classic-club',
  aot: 'anime-worlds',
  titanium: 'modern-studio', silver: 'modern-studio', 'apple-midnight': 'modern-studio', brutalist: 'modern-studio',
};
const PIECE_COLLECTION: Partial<Record<PieceThemeId, CollectionId>> = {
  kurdish: 'kurdish-heritage', peshmerga: 'kurdish-heritage', ukh: 'kurdish-heritage',
  obsidian: 'cheskys-signature', crystal_neon: 'cheskys-signature',
  classic: 'classic-club', fide_3d: 'classic-club', vintage: 'classic-club',
  aot: 'anime-worlds',
  neo: 'modern-studio', pixel: 'modern-studio',
};
const SOLD_COLLECTION: Record<string, CollectionId> = {
  'title-newroz-torchbearer': 'kurdish-heritage', 'title-zagros-strategist': 'kurdish-heritage',
  'emblem-sun': 'kurdish-heritage', 'emblem-mountain': 'kurdish-heritage', 'emblem-flame': 'kurdish-heritage',
  'ink-turquoise': 'kurdish-heritage', 'ink-antique-gold': 'kurdish-heritage',
  'theme-one-piece': 'anime-worlds', 'theme-aot': 'anime-worlds',
  'theme-midnight-cyber': 'cheskys-signature', 'theme-obsidian-amber': 'cheskys-signature',
  'theme-emerald-grandmaster': 'classic-club',
  'identity-pixel': 'modern-studio',
};

const ROOMS: { id: RoomId; name: string; description: string; collection?: CollectionId }[] = [
  { id: 'arena', name: 'Obsidian Arena', description: 'A stage of black stone and gold light. Taken pieces break apart.', collection: 'cheskys-signature' },
  { id: 'circuit', name: 'Circuit', description: 'Glass and light on a night racing grid.', collection: 'modern-studio' },
  { id: 'frost', name: 'Frost Hall', description: 'Carved ice below the northern lights.', collection: 'cheskys-signature' },
  { id: 'ember', name: 'Ember Forge', description: 'Basalt over running lava, with embers in the air.', collection: 'cheskys-signature' },
  { id: 'salon', name: 'The Salon', description: 'A polished table by lamplight.', collection: 'classic-club' },
  { id: 'library', name: 'The Library', description: 'Shelves of old books, a reading lamp and a quiet desk.', collection: 'classic-club' },
  { id: 'hall', name: 'Grand Hall', description: 'A royal chess hall with columns and long windows.', collection: 'cheskys-signature' },
  { id: 'terrace', name: 'Zagros Terrace', description: 'An open stone terrace above the Zagros ridges.', collection: 'kurdish-heritage' },
  { id: 'studio', name: 'Photo Studio', description: 'A clean studio backdrop that takes the board’s colour.', collection: 'modern-studio' },
];

const CHECKMATES: { value: NonNullable<AppSettings['checkmateStyle']>; name: string; description: string }[] = [
  { value: 'execution', name: 'Execution checkmate', description: 'The losing king falls in a short cinematic.' },
  { value: 'mercy', name: 'Mercy checkmate', description: 'The losing king bows and is spared.' },
  { value: 'classic', name: 'Classic checkmate', description: 'A calm title card, no cinematic.' },
  { value: 'random', name: 'Surprise checkmate', description: 'Execution or mercy, chosen at random each game.' },
];

const FX: { value: FxToggle; name: string; description: string }[] = [
  { value: 'fxCaptures', name: 'Capture effects', description: 'A different removal for each captured piece.' },
  { value: 'fxVictory', name: 'Victory light', description: 'The winner’s pieces light up and the loser’s dim at the end.' },
  { value: 'fxCinematic', name: 'Cinematic outcomes', description: 'Darkening, the king’s reaction and a title card.' },
  { value: 'celebrationConfetti', name: 'Victory confetti', description: 'Confetti when you win a game.' },
];

function soldProduct(item: ShopItem): Product {
  const section: ShopSection = item.category === 'title' || item.category === 'emblem' ? 'profiles' : 'themes';
  const compatibility: Compat[] = item.category === 'ink' ? ['academy'] : item.category === 'title' || item.category === 'emblem' ? ['academy'] : ['app', '2d', '3d'];
  return {
    id: item.id, name: item.name, description: item.description, section, kind: item.category, value: item.value,
    price: item.price, currency: 'KURO', access: 'sold', ownership: 'permanent', compatibility,
    rarity: rarityFor(item.price), collection: SOLD_COLLECTION[item.id], requiresLevel: item.requiresLevel,
  };
}

const included = (p: Omit<Product, 'price' | 'currency' | 'access' | 'ownership' | 'rarity'> & { rarity?: Rarity }): Product => ({
  rarity: 'standard', ...p, price: 0, currency: 'KURO', access: 'included', ownership: 'permanent',
});

const soldThemeIds = new Set(SHOP_ITEMS.filter(i => i.category === 'theme' || i.category === 'identity').map(i => i.value));

export const PRODUCTS: Product[] = [
  ...BOARD_THEMES.map(b => included({
    id: `board-${b.id}`, name: plainName(b.name), description: b.desc, section: 'boards', kind: 'board', value: b.id,
    compatibility: ['2d', '3d'], collection: BOARD_COLLECTION[b.id],
  })),
  ...PIECE_THEMES.map(p => included({
    id: `pieces-${p.id}`, name: plainName(p.name), description: p.desc, section: 'pieces', kind: 'pieces', value: p.id,
    compatibility: ['2d', '3d'], collection: PIECE_COLLECTION[p.id],
  })),
  ...ROOMS.map(r => included({
    id: `room-${r.id}`, name: r.name, description: r.description, section: 'environments', kind: 'room', value: r.id,
    compatibility: ['3d'], collection: r.collection,
  })),
  ...CHECKMATES.map(c => included({
    id: `checkmate-${c.value}`, name: c.name, description: c.description, section: 'effects', kind: 'checkmate', value: c.value,
    compatibility: ['2d', '3d'],
  })),
  ...FX.map(f => included({
    id: `fx-${f.value}`, name: f.name, description: f.description, section: 'effects', kind: 'fx', value: f.value,
    compatibility: ['2d', '3d'],
  })),
  ...SHOP_ITEMS.map(soldProduct),
  ...PRESET_THEMES.filter(t => !soldThemeIds.has(t.id)).map(t => included({
    id: `free-theme-${t.id}`, name: t.name, description: t.description, section: 'themes', kind: 'theme', value: t.id,
    compatibility: ['app', '2d', '3d'],
  })),
  ...IDENTITIES.filter(i => !soldThemeIds.has(i.id) && i.availability === 'free').map(i => included({
    id: `free-identity-${i.id}`, name: i.name, description: i.tagline, section: 'themes', kind: 'identity', value: i.id,
    compatibility: ['app', '2d', '3d'],
  })),
];

const BY_ID = new Map(PRODUCTS.map(p => [p.id, p]));
export const productById = (id: string): Product | undefined => BY_ID.get(id);

/** Sold products shown first under Featured until an admin picks others. */
export const DEFAULT_FEATURED = ['identity-aurora-night', 'theme-aot', 'title-zagros-strategist', 'theme-emerald-grandmaster', 'emblem-flame', 'identity-collage'];

// ---------- Prices the server controls ----------

/** What an admin can change for a sold product (stored by the server in shop_catalog/{id}). */
export interface ProductOverride {
  price?: number;
  published?: boolean;
  featured?: boolean;
  /** A sale price, valid until saleEndsAt (ms). */
  salePrice?: number | null;
  saleEndsAt?: number | null;
}

export const MAX_PRICE = 100000;

export interface Quote { price: number; regular: number; onSale: boolean; saleEndsAt: number | null }

/** The price a sold product costs right now, with any admin price change or running sale. */
export function quote(p: Product, o: ProductOverride | undefined, now: number): Quote {
  const regular = typeof o?.price === 'number' && Number.isInteger(o.price) && o.price >= 0 && o.price <= MAX_PRICE ? o.price : p.price;
  const saleOk = typeof o?.salePrice === 'number' && Number.isInteger(o.salePrice) && o.salePrice >= 0 && o.salePrice < regular
    && typeof o?.saleEndsAt === 'number' && o.saleEndsAt > now;
  return saleOk ? { price: o!.salePrice as number, regular, onSale: true, saleEndsAt: o!.saleEndsAt as number } : { price: regular, regular, onSale: false, saleEndsAt: null };
}

/** Whether a sold product can be bought now (an admin can take one off sale). */
export const onSale = (p: Product, o: ProductOverride | undefined) => p.access === 'sold' && o?.published !== false;

/** Featured products: those an admin marked, else the defaults. */
export function featuredIds(overrides: Record<string, ProductOverride>): string[] {
  const marked = Object.entries(overrides).filter(([, o]) => o.featured === true).map(([id]) => id);
  const unmarked = new Set(Object.entries(overrides).filter(([, o]) => o.featured === false).map(([id]) => id));
  const list = marked.length ? marked : DEFAULT_FEATURED.filter(id => !unmarked.has(id));
  return list.filter(id => { const p = productById(id); return !!p && onSale(p, overrides[id]); });
}

/** Checks an admin's change before the server saves it. Returns an error message or null. */
export function validateOverride(id: string, o: unknown): string | null {
  const p = productById(id);
  if (!p) return 'No such product.';
  if (p.access !== 'sold') return 'Included products are free for everyone and have no price.';
  if (!o || typeof o !== 'object' || Array.isArray(o)) return 'Send the changes as an object.';
  const v = o as Record<string, unknown>;
  const allowed = ['price', 'published', 'featured', 'salePrice', 'saleEndsAt'];
  if (Object.keys(v).some(k => !allowed.includes(k))) return 'Unknown field.';
  const int = (x: unknown) => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= MAX_PRICE;
  if ('price' in v && !int(v.price)) return `Price must be a whole number from 0 to ${MAX_PRICE}.`;
  if ('published' in v && typeof v.published !== 'boolean') return 'Published must be true or false.';
  if ('featured' in v && typeof v.featured !== 'boolean') return 'Featured must be true or false.';
  if ('salePrice' in v && v.salePrice !== null && !int(v.salePrice)) return 'Sale price must be a whole number.';
  if ('saleEndsAt' in v && v.saleEndsAt !== null && !(typeof v.saleEndsAt === 'number' && Number.isFinite(v.saleEndsAt))) return 'Sale end must be a date.';
  const regular = typeof v.price === 'number' ? v.price : p.price;
  if (typeof v.salePrice === 'number' && v.salePrice >= regular) return 'A sale price must be lower than the regular price.';
  if (typeof v.salePrice === 'number' && typeof v.saleEndsAt !== 'number') return 'A sale needs an end date.';
  return null;
}
