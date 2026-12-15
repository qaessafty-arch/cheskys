/**
 * Profile pictures uploaded inside the app. The browser resizes the picture and sends it
 * as a data URL; the server checks it again before storing it, so a bad file never lands.
 */
export const AVATAR_MAX_BYTES = 200_000;
export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AvatarType = (typeof AVATAR_TYPES)[number];

export type AvatarCheck =
  | { ok: true; type: AvatarType; base64: string; bytes: number }
  | { ok: false; status: number; error: string };

const MAGIC: Record<AvatarType, (b: Buffer) => boolean> = {
  'image/jpeg': b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': b => b.length > 4 && b.subarray(0, 4).toString('hex') === '89504e47',
  'image/webp': b => b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
};

/** Checks the body's dataUrl: an allowed image type, a real image signature, and a size limit. */
export function checkAvatarBody(body: unknown): AvatarCheck {
  const dataUrl = (body as { dataUrl?: unknown } | null | undefined)?.dataUrl;
  if (typeof dataUrl !== 'string') return { ok: false, status: 400, error: 'Choose a picture to upload.' };
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return { ok: false, status: 400, error: 'Only JPG, PNG or WebP pictures are allowed.' };
  const type = m[1] as AvatarType;
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length === 0) return { ok: false, status: 400, error: 'The picture is empty.' };
  if (buf.length > AVATAR_MAX_BYTES) return { ok: false, status: 413, error: 'The picture is too large. Choose a smaller one.' };
  if (!MAGIC[type](buf)) return { ok: false, status: 400, error: 'That file is not a valid picture.' };
  return { ok: true, type, base64: m[2], bytes: buf.length };
}

/** The address the picture is served from; the version changes on each upload so browsers refresh it. */
export function avatarPath(uid: string, version: number): string {
  return `/api/avatar/${uid}?v=${version}`;
}

/** Only an uploaded picture's own address, with an optional version. */
export function isAvatarPath(s: string): boolean {
  return /^\/api\/avatar\/[A-Za-z0-9_-]{6,128}(\?v=\d{1,15})?$/.test(s);
}
