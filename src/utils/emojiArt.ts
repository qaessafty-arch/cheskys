/**
 * The emojis Cheskys draws itself, so they look the same on every device. Each has a picture in
 * public/emoji named after its code points. Any other emoji stays a normal character.
 */
export const EMOJI_ART = [...'👏🔥😮🤝🤔👑🤯😂💀🏆☀⚡♟💥🍀🎯😅⏳⚔👋🌾🗡🛡🌿🦅🦁🦋🏳✊🕊💎👍👎🙏💪❤🎉😀😊😍😎😢😭😡'];

const plain = (emoji: string) => emoji.replace(/\uFE0F/g, '');

/** Address of the picture for an emoji, or null when there is none. */
export function emojiArtUrl(emoji: string): string | null {
  const key = plain(emoji);
  if (!EMOJI_ART.includes(key)) return null;
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/';
  return `${base}emoji/${key.codePointAt(0)!.toString(16)}.webp`;
}

// Not when a joiner, skin tone or keycap follows: that makes another emoji (a white flag plus a rainbow).
const KNOWN = new RegExp(`((?:${EMOJI_ART.join('|')})\\uFE0F?(?![\\uFE0F\\u200D\\u20E3\\u{1F3FB}-\\u{1F3FF}]))`, 'u');

/** Splits a text into plain parts and emojis that have a picture. */
export function splitEmoji(text: string): { text: string; art: string | null }[] {
  return text.split(KNOWN).filter(Boolean).map((part, i, all) => {
    const joined = i > 0 && all[i - 1].endsWith('\u200D');
    return { text: part, art: joined ? null : emojiArtUrl(part) };
  });
}
