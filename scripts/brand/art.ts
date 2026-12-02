/**
 * The small Cheskys mark for browser tabs at 16 px, where the full logo
 * (public/brand/logo-*.png, built by photo_brand.py) is too detailed to read:
 * a silver knight silhouette and the exact flag of Kurdistan from
 * src/brand/kurdistanFlag.ts.
 */
import { flagSvg } from '../../src/brand/kurdistanFlag';

const KNIGHT_HEAD = 'M95 330C92 296 102 268 124 248C114 238 98 232 74 228C60 226 50 222 42 218C30 214 20 208 16 198C10 186 12 172 22 164C40 146 60 118 82 92C92 80 100 70 106 60L118 16L138 50C176 52 214 80 236 120C256 160 266 220 264 270C263 296 260 316 256 330Z';

/**
 * Favicon: the same mark simplified for 16–48 px. Bigger flag and knight
 * silhouette, no fine details that would blur.
 */
export function faviconSvg(): string {
  const p = 'fv-';
  const fw = 38;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Cheskys">
<defs>
  <linearGradient id="${p}bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#25104D"/><stop offset="1" stop-color="#0A0616"/></linearGradient>
  <linearGradient id="${p}k" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".6" stop-color="#D6D5E3"/><stop offset="1" stop-color="#8E8CA6"/></linearGradient>
</defs>
<rect width="64" height="64" rx="14" fill="url(#${p}bg)"/>
<g transform="translate(23 6)">${flagSvg(fw)}</g>
<g transform="translate(5 9) scale(0.122)">
  <path d="${KNIGHT_HEAD}" fill="url(#${p}k)" stroke="#120A24" stroke-width="14"/>
  <path d="M40 372C40 356 60 340 90 340H260C290 340 310 356 310 372Z" fill="url(#${p}k)" stroke="#120A24" stroke-width="10"/>
  <rect x="24" y="372" width="302" height="30" rx="8" fill="url(#${p}k)" stroke="#120A24" stroke-width="10"/>
  <ellipse cx="92" cy="118" rx="13" ry="8" fill="#8B5CF6"/>
</g>
<rect x="1" y="1" width="62" height="62" rx="13" fill="none" stroke="#8B5CF6" stroke-width="2"/>
</svg>`;
}
