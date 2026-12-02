/**
 * Cheskys brand artwork, drawn as SVG. Original vector art (knight, crown,
 * ribbon, scenery); the wordmark is Inter Display Black Italic converted to
 * outlines (SIL Open Font License). The Kurdistan flag comes from
 * src/brand/kurdistanFlag.ts so every asset shows the same, exact flag.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flagGeometry, flagSvg } from '../../src/brand/kurdistanFlag';

const here = dirname(fileURLToPath(import.meta.url));
const outlines = JSON.parse(readFileSync(join(here, 'wordmark-outlines.json'), 'utf8'));

export const BRAND = {
  violet: '#8B5CF6',
  violetBright: '#A78BFA',
  violetDeep: '#5B21B6',
  ink: '#07050D',
  night: '#120A24',
  silver: '#E9E9F2',
};

/* ---------------- shared definitions ---------------- */

function defs(p: string) {
  return `<defs>
  <linearGradient id="${p}silver" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#FFFFFF"/><stop offset=".38" stop-color="#E4E4EE"/><stop offset=".7" stop-color="#A9A8BD"/><stop offset="1" stop-color="#66647E"/>
  </linearGradient>
  <linearGradient id="${p}shade" x1="1" y1="0" x2="0" y2="0">
    <stop offset="0" stop-color="#1B1430" stop-opacity=".55"/><stop offset=".55" stop-color="#2A2145" stop-opacity=".18"/><stop offset="1" stop-color="#2A2145" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="${p}base" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#D9D8E6"/><stop offset=".5" stop-color="#8E8CA6"/><stop offset="1" stop-color="#3C3754"/>
  </linearGradient>
  <linearGradient id="${p}crown" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="#C9C7DA"/><stop offset="1" stop-color="#7B7894"/>
  </linearGradient>
  <linearGradient id="${p}word" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="#E2E1EC"/><stop offset="1" stop-color="#A4A2BA"/>
  </linearGradient>
  <linearGradient id="${p}wordV" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#C4B5FD"/><stop offset=".5" stop-color="#8B5CF6"/><stop offset="1" stop-color="#6D28D9"/>
  </linearGradient>
  <linearGradient id="${p}cloth" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#000" stop-opacity=".05"/><stop offset=".25" stop-color="#fff" stop-opacity=".04"/>
    <stop offset=".5" stop-color="#000" stop-opacity=".03"/><stop offset=".75" stop-color="#fff" stop-opacity=".03"/><stop offset="1" stop-color="#000" stop-opacity=".06"/>
  </linearGradient>
  <filter id="${p}glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>
  <filter id="${p}glowS" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>
  <filter id="${p}soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter>
</defs>`;
}

/* ---------------- knight (faces left), local box x 20..320, y -10..400 ---------------- */

const KNIGHT_HEAD = 'M95 330C92 296 102 268 124 248C114 238 98 232 74 228C60 226 50 222 42 218C30 214 20 208 16 198C10 186 12 172 22 164C40 146 60 118 82 92C92 80 100 70 106 60L118 16L138 50C176 52 214 80 236 120C256 160 266 220 264 270C263 296 260 316 256 330Z';
const KNIGHT_FACETS = [
  // sculpted planes: cheek, jaw, neck and the shadowed back
  { d: 'M82 92C70 120 66 150 74 176L120 150L118 100Z', o: 0.10 },
  { d: 'M74 176C84 196 100 214 124 226L132 186L120 150Z', o: 0.22 },
  { d: 'M138 50C176 52 214 80 236 120L178 132L150 92Z', o: 0.30 },
  { d: 'M178 132L236 120C256 160 266 220 264 270L206 250Z', o: 0.45 },
  { d: 'M124 248L206 250L264 270C263 296 260 316 256 330H160Z', o: 0.38 },
  { d: 'M124 226L132 186L178 132L206 250L124 248C118 242 120 234 124 226Z', o: 0.16 },
];
const KNIGHT_HIGHLIGHT = 'M106 60C100 70 92 80 82 92C60 118 40 146 22 164C38 156 56 150 72 140C88 122 100 96 112 72Z';
const MANE = 'M138 50L156 58L150 70L172 70L168 84L192 88L186 102L210 108L204 124L228 132L222 148L244 160L238 176L254 190L248 206L262 222L256 240L266 256L262 276L268 292L262 312L266 330H256C260 316 263 296 264 270C266 220 256 160 236 120C214 80 176 52 138 50Z';

function knight(p: string, opts: { eye?: boolean } = {}) {
  const eye = opts.eye !== false;
  return `<g data-art="knight">
  <path d="${KNIGHT_HEAD}" fill="url(#${p}silver)"/>
  ${KNIGHT_FACETS.map(f => `<path d="${f.d}" fill="#221B38" fill-opacity="${f.o}"/>`).join('')}
  <path d="${MANE}" fill="#2B2346"/>
  <path d="${MANE}" fill="url(#${p}silver)" fill-opacity=".18"/>
  <path d="${KNIGHT_HEAD}" fill="url(#${p}shade)"/>
  <path d="${KNIGHT_HIGHLIGHT}" fill="#FFFFFF" fill-opacity=".6"/>
  <path d="M18 182C24 176 30 176 34 182" stroke="#3B3355" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M44 216C52 212 62 211 70 214" stroke="#4A4266" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M106 60L118 16L130 46Z" fill="#FFFFFF" fill-opacity=".35"/>
  ${eye ? `<ellipse cx="92" cy="118" rx="13" ry="7" fill="${BRAND.violet}" filter="url(#${p}glowS)"/>
  <path d="M80 120C86 112 100 110 106 116C100 123 88 124 80 120Z" fill="#F1EAFF"/>
  <circle cx="94" cy="117" r="2.6" fill="#7C3AED"/>` : ''}
  <path d="M84 330H268L276 350H76Z" fill="url(#${p}base)"/>
  <path d="M56 380C56 362 76 350 104 350H248C276 350 296 362 296 380Z" fill="url(#${p}base)"/>
  <rect x="40" y="380" width="272" height="24" rx="6" fill="url(#${p}base)"/>
  <rect x="40" y="380" width="272" height="4" rx="2" fill="#FFFFFF" fill-opacity=".4"/>
  <path d="M84 330H268" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="2"/>
</g>`;
}

/** A royal crown, centred on x=0, sitting on y=0. */
function crown(p: string, w = 120) {
  const s = w / 120;
  return `<g transform="scale(${s})" data-art="crown">
  <path d="M-58 0L-64 -58L-34 -30L-14 -74L0 -40L14 -74L34 -30L64 -58L58 0Z" fill="url(#${p}crown)" stroke="#5B5675" stroke-width="2" stroke-linejoin="round"/>
  <rect x="-62" y="-4" width="124" height="16" rx="4" fill="url(#${p}crown)" stroke="#5B5675" stroke-width="2"/>
  <circle cx="-64" cy="-60" r="6" fill="#F4F3FA"/><circle cx="64" cy="-60" r="6" fill="#F4F3FA"/>
  <circle cx="-14" cy="-76" r="6" fill="#F4F3FA"/><circle cx="14" cy="-76" r="6" fill="#F4F3FA"/>
  <path d="M0 -60L9 -46L0 -32L-9 -46Z" fill="${BRAND.violet}"/>
  <circle cx="0" cy="4" r="5" fill="${BRAND.violet}"/><circle cx="-34" cy="4" r="4" fill="${BRAND.violetBright}"/><circle cx="34" cy="4" r="4" fill="${BRAND.violetBright}"/>
</g>`;
}

/** Violet energy ribbon wrapped round the knight (behind part, front part). */
function ribbon(p: string, which: 'back' | 'front') {
  if (which === 'back') return '';
  const d = 'M44 364C96 384 196 372 250 340C292 314 300 280 272 258C254 244 226 240 200 246';
  return `<g data-art="ribbon">
  <path d="${d}" stroke="${BRAND.violet}" stroke-width="24" fill="none" stroke-linecap="round" filter="url(#${p}glow)" opacity=".75"/>
  <path d="${d}" stroke="url(#${p}wordV)" stroke-width="11" fill="none" stroke-linecap="round"/>
  <path d="${d}" stroke="#F3EEFF" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".85" transform="translate(0 -3)"/>
</g>`;
}

/** The flag with soft cloth lighting on top (geometry and colours untouched). */
function litFlag(p: string, width: number) {
  const g = flagGeometry(width);
  return `<g>${flagSvg(width)}<rect width="${g.width}" height="${g.height}" fill="url(#${p}cloth)"/>`
    + `<rect width="${g.width}" height="${g.height}" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="${Math.max(1, width / 160)}"/></g>`;
}

/* ---------------- wordmark ---------------- */

/** "Cheskys" in outlined Inter Display Black Italic, "ys" in violet. Baseline at y=0, size 100. */
function wordmark(p: string) {
  const w = outlines.word;
  return `<g data-art="wordmark">${w.glyphs.map((g: any, i: number) =>
    `<path d="${g.d}" fill="url(#${p}${i >= 5 ? 'wordV' : 'word'})"/>`).join('')}</g>`;
}
export const WORDMARK_WIDTH = outlines.word.width as number;
export const WORDMARK_CAP = outlines.word.capHeight as number;

function tagline(size: number) {
  // "PLAY · CHALLENGE · IMPROVE", outlined; returns markup and width at the given size.
  const k = size / 20;
  const gap = 34 * k;
  const parts = [outlines.tag, outlines.tag2, outlines.tag3];
  let x = 0;
  let out = '';
  parts.forEach((t: any, i: number) => {
    out += `<g transform="translate(${x} 0) scale(${k})">${t.glyphs.map((g: any) => `<path d="${g.d}"/>`).join('')}</g>`;
    x += t.width * k;
    if (i < parts.length - 1) { out += `<circle cx="${x + gap / 2}" cy="${-7 * k}" r="${2.6 * k}" fill="${BRAND.violet}"/>`; x += gap; }
  });
  return { markup: `<g fill="#D8D6E6">${out}</g>`, width: x };
}

/* ---------------- logo (app icon) ---------------- */

/** The official logo: app-icon tile with the knight, crown, flag and ribbon. 512×512. */
export function logoSvg(): string {
  const p = 'lg-';
  const fw = 224;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Cheskys logo: crowned chess knight with the flag of Kurdistan">
${defs(p)}
<defs>
  <radialGradient id="${p}bg" cx=".45" cy=".3" r=".85"><stop offset="0" stop-color="#2B1258"/><stop offset=".55" stop-color="#140A2B"/><stop offset="1" stop-color="#07040F"/></radialGradient>
  <linearGradient id="${p}rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C4B5FD"/><stop offset=".5" stop-color="#7C3AED"/><stop offset="1" stop-color="#C4B5FD"/></linearGradient>
  <clipPath id="${p}tile"><rect x="16" y="16" width="480" height="480" rx="108"/></clipPath>
</defs>
<rect x="16" y="16" width="480" height="480" rx="108" fill="url(#${p}bg)"/>
<g clip-path="url(#${p}tile)">
  <ellipse cx="300" cy="200" rx="200" ry="150" fill="${BRAND.violetDeep}" opacity=".35" filter="url(#${p}soft)"/>
  <g transform="translate(236 76) rotate(-4)">
    <g transform="translate(4 0)">${litFlag(p, fw)}</g>
  </g>
  <g transform="translate(68 112) scale(1.02)">
    ${ribbon(p, 'back')}
    ${knight(p)}
    ${ribbon(p, 'front')}
    <g transform="translate(146 60) rotate(-16)">${crown(p, 104)}</g>
  </g>
</g>
<rect x="16" y="16" width="480" height="480" rx="108" fill="none" stroke="url(#${p}rim)" stroke-width="6"/>
<rect x="24" y="24" width="464" height="464" rx="100" fill="none" stroke="#FFFFFF" stroke-opacity=".08" stroke-width="2"/>
</svg>`;
}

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

/* ---------------- scenery for banners ---------------- */

function board(p: string, x0: number, x1: number, horizon: number, bottom: number) {
  // Perspective chessboard floor.
  const rows = 7, cols = 16;
  let out = '';
  const ys = Array.from({ length: rows + 1 }, (_, i) => horizon + (bottom - horizon) * Math.pow(i / rows, 1.8));
  const mid = (x0 + x1) / 2;
  for (let r = 0; r < rows; r++) {
    const t0 = (ys[r] - horizon) / (bottom - horizon), t1 = (ys[r + 1] - horizon) / (bottom - horizon);
    const w0 = (x1 - x0) * (0.35 + 0.65 * t0), w1 = (x1 - x0) * (0.35 + 0.65 * t1);
    for (let c = 0; c < cols; c++) {
      if ((r + c) % 2) continue;
      const a0 = mid - w0 / 2 + (w0 / cols) * c, a1 = a0 + w0 / cols;
      const b0 = mid - w1 / 2 + (w1 / cols) * c, b1 = b0 + w1 / cols;
      out += `M${a0.toFixed(1)} ${ys[r].toFixed(1)}L${a1.toFixed(1)} ${ys[r].toFixed(1)}L${b1.toFixed(1)} ${ys[r + 1].toFixed(1)}L${b0.toFixed(1)} ${ys[r + 1].toFixed(1)}Z`;
    }
  }
  return `<g data-art="board"><rect x="${x0}" y="${horizon}" width="${x1 - x0}" height="${bottom - horizon}" fill="#0C0818"/>
  <path d="${out}" fill="#2A2048" opacity=".9"/>
  <rect x="${x0}" y="${horizon}" width="${x1 - x0}" height="${(bottom - horizon) * 0.5}" fill="url(#${p}fade)"/></g>`;
}

/** Citadel on a hill (a nod to Erbil's citadel), silhouetted with warm windows. */
function citadel(x: number, y: number, s: number) {
  return `<g transform="translate(${x} ${y}) scale(${s})" data-art="citadel">
  <path d="M-260 120C-200 40 -120 10 -40 4C60 -4 160 20 260 120Z" fill="#1A1230"/>
  <path d="M-150 20V-30H-130V-42H-115V-30H-80V-46H-62V-30H-20V-58H0V-30H40V-44H58V-30H100V-40H118V-30H150V24Z" fill="#2A1F44"/>
  <path d="M-150 -30H150" stroke="#4B3C72" stroke-width="2"/>
  ${[-120, -90, -50, -10, 30, 70, 110].map(wx => `<rect x="${wx}" y="-14" width="5" height="8" fill="#F5B74A" opacity=".75"/>`).join('')}
</g>`;
}

function bgPiece(kind: 'king' | 'rook' | 'pawn', x: number, y: number, s: number, op = 1) {
  const paths: Record<string, string> = {
    king: 'M-14 0H14L10 -14H-10ZM-9 -14C-10 -40 -16 -52 -16 -60H16C16 -52 10 -40 9 -14ZM-14 -60H14V-66H-14ZM-3 -66V-76H-9V-80H-3V-86H3V-80H9V-76H3V-66Z',
    rook: 'M-14 0H14L10 -14H-10ZM-9 -14V-44H9V-14ZM-13 -44H13V-58H8V-52H3V-58H-3V-52H-8V-58H-13Z',
    pawn: 'M-12 0H12L9 -12H-9ZM-6 -12C-6 -22 -9 -26 -9 -30H9C9 -26 6 -22 6 -12ZM0 -30A9 9 0 1 1 0.1 -30Z',
  };
  return `<path transform="translate(${x} ${y}) scale(${s})" d="${paths[kind]}" fill="#1E1834" stroke="#4A3D72" stroke-width="${1.2 / s}" opacity="${op}"/>`;
}

/* ---------------- banner ---------------- */

/**
 * The official banner: cinematic night scene, the flag behind the crowned
 * knight, the wordmark and tagline. Default 1500×500 (social header).
 */
export function bannerSvg(w = 1500, h = 500): string {
  const p = 'bn-';
  const scale = h / 500;
  const sceneW = w / scale;
  const wm = 0.98;
  const tag = tagline(19);
  const textX = 770;
  const wordW = WORDMARK_WIDTH * wm;
  const fw = 480;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Cheskys banner: crowned chess knight before the flag of Kurdistan. Play, challenge, improve.">
${defs(p)}
<defs>
  <linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#07040F"/><stop offset=".55" stop-color="#1A0D36"/><stop offset="1" stop-color="#0A0616"/></linearGradient>
  <radialGradient id="${p}halo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#7C3AED" stop-opacity=".55"/><stop offset="1" stop-color="#7C3AED" stop-opacity="0"/></radialGradient>
  <linearGradient id="${p}fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0A0616"/><stop offset="1" stop-color="#0A0616" stop-opacity="0"/></linearGradient>
  <linearGradient id="${p}vign" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#05030A" stop-opacity=".55"/><stop offset=".2" stop-color="#05030A" stop-opacity="0"/><stop offset=".8" stop-color="#05030A" stop-opacity="0"/><stop offset="1" stop-color="#05030A" stop-opacity=".55"/></linearGradient>
</defs>
<g transform="scale(${scale})">
  <rect width="${sceneW}" height="500" fill="url(#${p}sky)"/>
  <ellipse cx="${sceneW * 0.62}" cy="140" rx="420" ry="160" fill="#4C1D95" opacity=".35" filter="url(#${p}soft)"/>
  <circle cx="${sceneW - 190}" cy="92" r="34" fill="#D9D3F0" opacity=".85"/><circle cx="${sceneW - 178}" cy="86" r="34" fill="#1A0D36" opacity=".55"/>
  <path d="M0 330L120 250L210 300L320 220L430 300L560 240L700 310L860 230L1000 300L1130 220L1260 290L1380 230L${sceneW} 280V380H0Z" fill="#150E2A" transform="scale(${sceneW / 1500} 1)"/>
  ${citadel(sceneW - 150, 262, 0.7)}
  ${board(p, 0, sceneW, 360, 500)}
  ${bgPiece('rook', sceneW - 150, 430, 2.0)}${bgPiece('king', sceneW - 70, 462, 2.6)}${bgPiece('pawn', sceneW - 230, 400, 1.3, .8)}
  ${bgPiece('pawn', 40, 452, 1.6, .9)}
  <g transform="translate(${sceneW - 330} 470) rotate(-78)">${bgPiece('king', 0, 0, 2.0)}</g>
  <path d="M${sceneW * 0.08} 470C${sceneW * 0.3} 430 ${sceneW * 0.55} 470 ${sceneW * 0.95} 420" stroke="${BRAND.violet}" stroke-width="2" fill="none" opacity=".7" filter="url(#${p}glowS)"/>

  <!-- Flag of Kurdistan behind the knight; the sun stays clear of the knight -->
  <ellipse cx="470" cy="210" rx="300" ry="170" fill="url(#${p}halo)"/>
  <g transform="translate(236 44) rotate(-2)">
    <g transform="translate(4 0)">${litFlag(p, fw)}</g>
  </g>

  <!-- Crowned knight -->
  <g transform="translate(70 76) scale(1.0)">
    ${ribbon(p, 'back')}
    ${knight(p)}
    ${ribbon(p, 'front')}
    <g transform="translate(146 60) rotate(-16)">${crown(p, 104)}</g>
  </g>

  <!-- Wordmark -->
  <g transform="translate(${textX} 0)">
    <g transform="translate(${wordW / 2} 150)">${crown(p, 56)}</g>
    <path d="M0 172H${wordW * 0.36}M${wordW * 0.64} 172H${wordW}" stroke="${BRAND.violet}" stroke-opacity=".6" stroke-width="2"/>
    <g transform="translate(0 290) scale(${wm})">${wordmark(p)}</g>
    <g transform="translate(${(wordW - tag.width) / 2} 345)">${tag.markup}</g>
  </g>
  <rect width="${sceneW}" height="500" fill="url(#${p}vign)"/>
</g>
</svg>`;
}

/** Social share image (Open Graph), 1200×630: the banner scene on a taller sky. */
export function ogSvg(): string {
  const inner = bannerSvg(1500, 500)
    .replace(/^<svg[^>]*>/, '<svg x="0" y="115" width="1200" height="400" viewBox="0 0 1500 500">');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" role="img" aria-label="Cheskys: crowned chess knight before the flag of Kurdistan. Play, challenge, improve.">
<rect width="1200" height="120" fill="#07040F"/><rect y="510" width="1200" height="120" fill="#0A0616"/>
${inner}
</svg>`;
}
