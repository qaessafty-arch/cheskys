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

export type ShopCategory = 'title' | 'emblem' | 'ink';

export interface ShopItem {
  id: string;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  /** Titles: the text shown. Emblems: an icon name. Inks: a colour. */
  value: string;
  /** The level that must be mastered before buying, if any. */
  requiresLevel?: number;
}

export const SHOP_CATEGORIES: { id: ShopCategory; label: string; blurb: string }[] = [
  { id: 'title', label: 'Titles', blurb: 'A name shown on your Academy card.' },
  { id: 'emblem', label: 'Emblems', blurb: 'A mark beside your title.' },
  { id: 'ink', label: 'Board inks', blurb: 'The colour of hints and highlights on the learning board.' },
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
];

export const shopItem = (id: string) => SHOP_ITEMS.find(i => i.id === id);

/** The default ink when none is equipped: the Midnight Industrial blue. */
export const DEFAULT_INK = '#426B91';

export const utcDay = (now: Date) => now.toISOString().slice(0, 10);
