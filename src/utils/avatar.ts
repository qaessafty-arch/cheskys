/**
 * Avatars: a player's real photo, or their initials when they have none.
 *
 * Earlier versions filled missing photos with stock pictures of strangers
 * (images.unsplash.com), and some profiles still store one; those are treated
 * as "no photo" so nobody is shown with someone else's face.
 */

const STOCK_PHOTO = /(^|\/\/)images\.unsplash\.com\//i;

/** The URL when it is a real photo of this player, otherwise null. */
export const realPhoto = (url?: string | null): string | null => (url && !STOCK_PHOTO.test(url) ? url : null);

const initialsOf = (name?: string | null) =>
  (name ?? '')
    .trim()
    .split(/\s+/)
    .map(word => word.match(/[\p{L}\p{N}]/u)?.[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase() || '♟';

const escapeXml = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** A small SVG with the player's initials, as a data URL usable in <img src>. */
export function initialsAvatar(name?: string | null): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#22262C"/><text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="26" font-weight="600" fill="#F5F5F7">${escapeXml(initialsOf(name))}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Image source for a player: their real photo, or their initials. */
export const avatarSrc = (url: string | null | undefined, name?: string | null): string => realPhoto(url) ?? initialsAvatar(name);

/** A badge emblem (an emoji or chess glyph on a two-tone disc), for avatar presets. */
export function emblemAvatar(glyph: string, background: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><radialGradient id="g" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="${escapeXml(accent)}" stop-opacity=".55"/><stop offset="1" stop-color="${escapeXml(background)}"/></radialGradient></defs><rect width="128" height="128" fill="${escapeXml(background)}"/><circle cx="64" cy="64" r="54" fill="url(#g)" stroke="${escapeXml(accent)}" stroke-opacity=".6" stroke-width="3"/><text x="50%" y="50%" dy=".36em" text-anchor="middle" font-size="58">${escapeXml(glyph)}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
