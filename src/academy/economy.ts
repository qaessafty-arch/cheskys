/**
 * KÛRO: what the Academy pays and what the shop sells. Shared by the page (to show prices and
 * rewards) and the game server (which alone changes balances). The client never sends an
 * amount: it sends what it did, and the server looks the amount up here.
 */
import type { Difficulty } from './types';

export const CURRENCY = 'KÛRO';

/** Paid once per question, the first time it is answered correctly. */
export const QUESTION_REWARD: Record<Difficulty, number> = {
  beginner: 1, novice: 1, intermediate: 2, advanced: 2, expert: 3, master: 4,
};

/** At most this much KÛRO from quiz answers per account per UTC day. */
export const DAILY_QUIZ_CAP = 150;

/** Paid once per lesson, when every practice task was solved (checked by the server). */
export const lessonReward = (level: number) => 20 + level * 5;

/** Paid once per level, when its lessons are complete and its quiz is mastered. */
export const levelReward = (level: number) => 100 + level * 20;

/** A level counts as mastered at this share of first-try correct answers… */
export const MASTERY_ACCURACY = 0.8;
/** …over at least this many different questions of the level. */
export const MASTERY_MIN_ANSWERS = 10;

/** Paid by the game server for a rated online game (see server/ratings/firestoreRatings.ts). */
export const PLAY_REWARD = { win: 10, draw: 4, loss: 0 } as const;
/** At most this much KÛRO from online games per account per UTC day. */
export const DAILY_PLAY_CAP = 60;

/** Title, emblem and ink are worn (equipped); themes and identity styles are unlocked for good. */
export type ShopCategory = 'title' | 'emblem' | 'ink' | 'theme' | 'identity';
export type EquipCategory = 'title' | 'emblem' | 'ink';
export const isEquipCategory = (c: unknown): c is EquipCategory => c === 'title' || c === 'emblem' || c === 'ink';

export interface ShopItem {
  id: string;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  /** Titles: the text shown. Emblems: an icon name. Inks: a colour. Themes and identities: the theme id. */
  value: string;
  /** The level that must be mastered before buying, if any. */
  requiresLevel?: number;
}

export const SHOP_CATEGORIES: { id: ShopCategory; label: string; blurb: string }[] = [
  { id: 'title', label: 'Titles', blurb: 'A name shown on your Academy card.' },
  { id: 'emblem', label: 'Emblems', blurb: 'A mark beside your title.' },
  { id: 'ink', label: 'Board inks', blurb: 'The colour of hints and highlights on the learning board.' },
  { id: 'theme', label: 'Colour themes', blurb: 'App colours, unlocked for good. Apply them in Settings or Theme Studio.' },
  { id: 'identity', label: 'Identity styles', blurb: 'A whole look for the app, unlocked for good. Apply them in Theme Studio.' },
];

export const SHOP_ITEMS: ShopItem[] = [
  { id: 'title-pawn-scholar', category: 'title', name: 'Pawn Scholar', description: 'Every master began as one.', price: 40, value: 'Pawn Scholar' },
  { id: 'title-knight-errant', category: 'title', name: 'Knight Errant', description: 'For those who jump to conclusions — correctly.', price: 120, value: 'Knight Errant' },
  { id: 'title-newroz-torchbearer', category: 'title', name: 'Newroz Torchbearer', description: 'Carry the spring fire into every game.', price: 220, value: 'Newroz Torchbearer', requiresLevel: 3 },
  { id: 'title-zagros-strategist', category: 'title', name: 'Zagros Strategist', description: 'Patient plans, high ground.', price: 360, value: 'Zagros Strategist', requiresLevel: 6 },
  { id: 'title-citadel-keeper', category: 'title', name: 'Keeper of the Citadel', description: 'An unbreachable defence.', price: 520, value: 'Keeper of the Citadel', requiresLevel: 8 },
  { id: 'title-grand-scholar', category: 'title', name: 'Grand Scholar', description: 'Every level of the Academy, mastered.', price: 900, value: 'Grand Scholar', requiresLevel: 10 },
  { id: 'emblem-sun', category: 'emblem', name: 'Sun', description: 'Twenty-one rays.', price: 60, value: 'sun' },
  { id: 'emblem-mountain', category: 'emblem', name: 'Mountain', description: 'Steady as the Zagros.', price: 90, value: 'mountain' },
  { id: 'emblem-scroll', category: 'emblem', name: 'Scroll', description: 'For the student of the classics.', price: 140, value: 'scroll' },
  { id: 'emblem-flame', category: 'emblem', name: 'Flame', description: 'The Newroz fire.', price: 200, value: 'flame', requiresLevel: 4 },
  { id: 'emblem-crown', category: 'emblem', name: 'Crown', description: 'Earned, not inherited.', price: 400, value: 'crown', requiresLevel: 9 },
  { id: 'ink-turquoise', category: 'ink', name: 'Turquoise', description: 'The colour of old tiles.', price: 50, value: '#3FA7A3' },
  { id: 'ink-antique-gold', category: 'ink', name: 'Antique gold', description: 'Warm gold leaf.', price: 80, value: '#C9A45C' },
  { id: 'ink-burgundy', category: 'ink', name: 'Burgundy', description: 'Deep woven red.', price: 110, value: '#8E2F3C' },
  { id: 'ink-dusty-rose', category: 'ink', name: 'Dusty rose', description: 'Faded rose.', price: 110, value: '#C98B8B' },
  { id: 'theme-sunset', category: 'theme', name: 'Sunset', description: 'Warm evening colours.', price: 120, value: 'sunset' },
  { id: 'theme-ocean', category: 'theme', name: 'Ocean', description: 'Deep sea blues.', price: 120, value: 'ocean' },
  { id: 'theme-forest', category: 'theme', name: 'Forest', description: 'Quiet greens.', price: 120, value: 'forest' },
  { id: 'theme-midnight-cyber', category: 'theme', name: 'Midnight Cyber', description: 'Neon on black.', price: 150, value: 'midnight-cyber' },
  { id: 'theme-obsidian-amber', category: 'theme', name: 'Obsidian Amber', description: 'Black glass, amber light.', price: 150, value: 'obsidian-amber' },
  { id: 'theme-sunset-crimson', category: 'theme', name: 'Sunset Crimson', description: 'Deep reds.', price: 150, value: 'sunset-crimson' },
  { id: 'theme-arctic-glacier', category: 'theme', name: 'Arctic Glacier', description: 'Ice and steel.', price: 150, value: 'arctic-glacier' },
  { id: 'theme-aurora', category: 'theme', name: 'Aurora', description: 'Northern lights.', price: 150, value: 'aurora' },
  { id: 'theme-emerald-grandmaster', category: 'theme', name: 'Emerald Grandmaster', description: 'Club-room green and gold.', price: 200, value: 'emerald-grandmaster' },
  { id: 'theme-royal-amethyst', category: 'theme', name: 'Royal Amethyst', description: 'Violet and silver.', price: 200, value: 'royal-amethyst' },
  { id: 'theme-cyberpunk-matrix', category: 'theme', name: 'Cyberpunk Matrix', description: 'Green code rain.', price: 200, value: 'cyberpunk-matrix' },
  { id: 'theme-one-piece', category: 'theme', name: 'One Piece', description: 'Set sail.', price: 250, value: 'one-piece' },
  { id: 'theme-aot', category: 'theme', name: 'Attack on Titan', description: 'Behind the walls, with its own board and pieces.', price: 250, value: 'aot' },
  { id: 'identity-collage', category: 'identity', name: 'Collage Art', description: 'Layered, editorial, expressive.', price: 300, value: 'collage' },
  { id: 'identity-pixel', category: 'identity', name: 'Pixel Art', description: 'Retro, precise, hard-edged.', price: 300, value: 'pixel' },
  { id: 'identity-handwritten', category: 'identity', name: 'Handwritten', description: 'Personal, notebook-inspired.', price: 300, value: 'handwritten' },
  { id: 'identity-aurora-night', category: 'identity', name: 'Aurora', description: 'Atmospheric, luminous.', price: 350, value: 'aurora-night' },
];

export const shopItem = (id: string) => SHOP_ITEMS.find(i => i.id === id);

/** The shop item that unlocks a theme or identity id, if that theme is sold. Every other theme is free. */
export const themeItemFor = (themeId: string) =>
  SHOP_ITEMS.find(i => (i.category === 'theme' || i.category === 'identity') && i.value === themeId);

/** Theme and identity ids this account may apply, from its owned item ids. */
export const ownedThemeIds = (owned: readonly string[]) =>
  owned.map(id => shopItem(id)).filter((i): i is ShopItem => !!i && (i.category === 'theme' || i.category === 'identity')).map(i => i.value);

/**
 * KÛRO packs sold for real money through Stripe Checkout. The game server looks the pack up
 * here by id; the browser never sends an amount or a price. Prices are in the smallest unit
 * of the currency (cents).
 */
export interface KuroPack { id: string; kuro: number; priceCents: number; currency: 'usd'; label: string }
export const KURO_PACKS: KuroPack[] = [
  { id: 'pack-500', kuro: 500, priceCents: 199, currency: 'usd', label: 'Pouch' },
  { id: 'pack-1200', kuro: 1200, priceCents: 399, currency: 'usd', label: 'Purse' },
  { id: 'pack-3000', kuro: 3000, priceCents: 899, currency: 'usd', label: 'Chest' },
];
export const kuroPack = (id: unknown) => KURO_PACKS.find(p => p.id === id);
export const formatPrice = (cents: number, currency = 'usd') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);

/** The default ink when none is equipped: the Midnight Industrial blue. */
export const DEFAULT_INK = '#426B91';

export const utcDay = (now: Date) => now.toISOString().slice(0, 10);
