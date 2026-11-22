/**
 * Reactions players can send during an online game, and the limits that keep
 * them friendly: a short cooldown between reactions and a cap per window.
 * Pure functions, so the rules are the same for sending and for showing.
 */

export interface Reaction {
  emoji: string;
  label: string;
}

export const REACTIONS: Reaction[] = [
  { emoji: '👏', label: 'Well played' },
  { emoji: '🔥', label: 'Brilliant' },
  { emoji: '😮', label: 'Wow' },
  { emoji: '🤝', label: 'Respect' },
  { emoji: '🤔', label: 'Thinking' },
  { emoji: '👑', label: 'Good game' },
];

/** Label for an emoji, or the emoji itself for older emotes. */
export const reactionLabel = (emoji: string) => REACTIONS.find(r => r.emoji === emoji)?.label ?? '';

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
