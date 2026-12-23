/**
 * Reactions players can send during an online game, and the limits that keep
 * them friendly: a short cooldown between reactions and a cap per window.
 * Pure functions, so the rules are the same for sending and for showing.
 */

export interface Reaction {
  emoji: string;
  /** English label, also the fallback when a translation is missing. */
  label: string;
  /** Translation key under `reactions.` in the locale files. */
  key: string;
}

export const REACTIONS: Reaction[] = [
  { emoji: '👏', label: 'Well played', key: 'wellPlayed' },
  { emoji: '🔥', label: 'Brilliant', key: 'brilliant' },
  { emoji: '😮', label: 'Wow', key: 'wow' },
  { emoji: '🤝', label: 'Respect', key: 'respect' },
  { emoji: '🤔', label: 'Thinking', key: 'thinking' },
  { emoji: '👑', label: 'Good game', key: 'goodGame' },
];

/** English label for an emoji; empty for older emotes that have none. */
export const reactionLabel = (emoji: string) => REACTIONS.find(r => r.emoji === emoji)?.label ?? '';

/** The reaction an emoji belongs to, if any. */
export const reactionFor = (emoji: string) => REACTIONS.find(r => r.emoji === emoji);

export const REACTION_COOLDOWN_MS = 2500;
export const REACTION_WINDOW_MS = 30_000;
export const REACTION_WINDOW_MAX = 5;

/**
 * Whether a reaction may be sent (or shown) at `now`, given the times of the
 * sender's earlier reactions. Returns the milliseconds to wait when it may not.
 */
export function reactionAllowed(previous: number[], now: number): { ok: boolean; waitMs: number } {
  const recent = previous.filter(t => now - t < REACTION_WINDOW_MS).sort((a, b) => a - b);
  const last = recent[recent.length - 1];
  if (last !== undefined && now - last < REACTION_COOLDOWN_MS) {
    return { ok: false, waitMs: REACTION_COOLDOWN_MS - (now - last) };
  }
  if (recent.length >= REACTION_WINDOW_MAX) {
    return { ok: false, waitMs: REACTION_WINDOW_MS - (now - recent[0]) };
  }
  return { ok: true, waitMs: 0 };
}

/**
 * Stickers travel as an 'emote' whose text is the picture's address. Anyone can post any text,
 * so the receiving side draws a picture only when the address is on the staff's own list.
 */
export function stickerStatus(text: string, approved: readonly string[]): 'approved' | 'hidden' | null {
  if (!/^https?:\/\//i.test(text)) return null;
  return approved.includes(text) ? 'approved' : 'hidden';
}
