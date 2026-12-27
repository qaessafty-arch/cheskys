// Run with: npx tsx src/brand/brand.test.ts
// Checks that every brand asset carries the exact, official flag of Kurdistan.
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { join } from 'node:path';
import { FLAG_RATIO, KURDISTAN_COLORS, SUN_RAYS, flagGeometry, flagSvg } from './kurdistanFlag';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

/** Every <g data-flag="kurdistan"> in an SVG document, verified against the official design. */
function verifyFlags(svg: string, label: string): number {
  const groups = [...svg.matchAll(/<g[^>]*data-flag="kurdistan"[^>]*>([\s\S]*?<\/g>)<\/g>/g)].map(m => m[1]);
  groups.forEach((g, i) => {
    const rects = [...g.matchAll(/<rect([^>]*)\/>/g)].map(m => {
      const a = (n: string) => { const v = m[1].match(new RegExp(`\\b${n}="([^"]+)"`)); return v ? v[1] : null; };
      return { y: Number(a('y') ?? 0), w: Number(a('width')), h: Number(a('height')), fill: a('fill') };
    });
    const tag = `${label} flag ${i + 1}`;
    check(`${tag}: three stripes red, white, green (top to bottom)`, rects.length === 3
      && rects[0].fill === KURDISTAN_COLORS.red && rects[1].fill === KURDISTAN_COLORS.white && rects[2].fill === KURDISTAN_COLORS.green,
      JSON.stringify(rects.map(r => r.fill)));
    const w = rects[0]?.w ?? 0;
    const h = rects.reduce((s, r) => s + r.h, 0);
    check(`${tag}: proportions 2:3`, near(w / h, FLAG_RATIO), `${w}x${h}`);
    check(`${tag}: equal stripes`, rects.every(r => near(r.h, h / 3)) && near(rects[1].y, h / 3) && near(rects[2].y, (2 * h) / 3));
    const sun = g.match(/<g fill="([^"]+)" data-sun="true"><circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"\/><path d="([^"]+)"\/><\/g>/);
    check(`${tag}: golden sun present`, !!sun && sun[1] === KURDISTAN_COLORS.sun, sun?.[1]);
    if (sun) {
      const rays = sun[5].split('Z').filter(Boolean);
      check(`${tag}: sun has ${SUN_RAYS} rays`, rays.length === SUN_RAYS, String(rays.length));
      check(`${tag}: sun centred on the white stripe`, near(Number(sun[2]), w / 2) && near(Number(sun[3]), h / 2));
      // Every ray tip stays inside the white stripe.
      const tips = rays.map(r => r.split('L')[1].split(' ').map(Number));
      check(`${tag}: sun within the white stripe`, tips.every(([, y]) => y > h / 3 && y < (2 * h) / 3));
    }
  });
  return groups.length;
}

// The source geometry.
const g = flagGeometry(300);
check('geometry: 2:3', near(g.width / g.height, 1.5));
check('geometry: 21 rays', g.sun.rays.length === 21);
check('colors match the brand brief', KURDISTAN_COLORS.red === '#ED1C24' && KURDISTAN_COLORS.white === '#FFFFFF' && KURDISTAN_COLORS.green === '#00A651' && KURDISTAN_COLORS.sun === '#FFD700');
verifyFlags(`<svg>${flagSvg(300)}</svg>`, 'source');

// The vector files: the standalone flag and the 16 px tab mark.
const dir = join(process.cwd(), 'public', 'brand');
for (const file of ['flag-kurdistan.svg', 'favicon.svg']) {
  const svg = readFileSync(join(dir, file), 'utf8');
  const n = verifyFlags(svg, file);
  check(`${file} contains the flag of Kurdistan`, n >= 1, `found ${n}`);
  check(`${file} never recolours the flag (no filter or opacity on it)`, !/data-flag="kurdistan"[^>]*(filter|opacity)/.test(svg));
}
check('public/favicon.svg is the brand favicon', readFileSync(join(process.cwd(), 'public', 'favicon.svg'), 'utf8') === readFileSync(join(dir, 'favicon.svg'), 'utf8'));

/* ---- The logo, banner and icons are images: check the flag in their pixels. ---- */

/** Minimal PNG reader (8-bit RGB or RGBA, not interlaced), enough for our own exports. */
function readPng(file: string) {
  const buf = readFileSync(file);
  let pos = 8; let w = 0; let h = 0; let type = 0; const idat: Buffer[] = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos); const name = buf.toString('ascii', pos + 4, pos + 8); const data = buf.subarray(pos + 8, pos + 8 + len);
    if (name === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4); type = data[9];
      if (data[8] !== 8 || (type !== 2 && type !== 6) || data[12] !== 0) throw new Error(`${file}: unsupported PNG format`);
    } else if (name === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const bpp = type === 6 ? 4 : 3; const stride = w * bpp;
  const raw = inflateSync(Buffer.concat(idat)); const px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? px[y * stride + x - bpp] : 0; const b = y ? px[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0;
      const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
      const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      px[y * stride + x] = (v + pred) & 255;
    }
  }
  const at = (x: number, y: number): [number, number, number] => {
    const i = Math.min(h - 1, Math.max(0, Math.round(y))) * stride + Math.min(w - 1, Math.max(0, Math.round(x))) * bpp;
    return [px[i], px[i + 1], px[i + 2]];
  };
  return { w, h, at };
}
const hsvOf = ([r, g, b]: [number, number, number]) => {
  const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const d = mx - mn || 1e-6;
  const hue = mx === r ? (((g - b) / d) % 6) * 60 : mx === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
  return { h: (hue + 360) % 360, s: mx ? (mx - mn) / mx : 0, v: mx / 255 };
};
const isGold = (c: [number, number, number]) => { const { h, s, v } = hsvOf(c); return h > 38 && h < 62 && s > 0.55 && v > 0.45; };
const isRed = (c: [number, number, number]) => { const { h, s } = hsvOf(c); return (h < 16 || h > 340) && s > 0.5; };
const isGreen = (c: [number, number, number]) => { const { h, s } = hsvOf(c); return h > 95 && h < 175 && s > 0.4; };

type Sun = { cx: number; cy: number; stripe: number; rot: number };
const placements: Record<string, Sun[]> = JSON.parse(readFileSync(join(process.cwd(), 'scripts', 'brand', 'photo-flags.json'), 'utf8'));
for (const file of ['logo-512.png', 'banner-1500x500.png', 'og-1200x630.jpg', 'banner-1200.webp', 'logo-128.webp', 'apple-touch-icon.png', 'icon-192.png']) {
  check(`${file} exists and its flag is recorded`, existsSync(join(dir, file)) && !!placements[file]?.length);
}
for (const file of ['logo-512.png', 'icon-192.png', 'apple-touch-icon.png', 'banner-1500x500.png']) {
  const img = readPng(join(dir, file));
  for (const sun of placements[file]) {
    const { cx, cy, stripe, rot } = sun;
    // A point at distance d along angle a, where angle 0 is "up" on the flag (which may be tilted by rot).
    const pt = (a: number, d: number) => img.at(cx + Math.sin(a + rot) * d, cy - Math.cos(a + rot) * d);
    check(`${file}: golden sun at the centre of the white stripe`, isGold(pt(0, 0)), JSON.stringify(pt(0, 0)));
    // Count the rays on rings between the disc (0.26 stripe) and the tips (0.47). Gaps under 2 degrees are
    // anti-aliasing inside one ray. Rays are only countable where they are several pixels wide.
    if (stripe >= 60) {
      const counts = [0.32, 0.34, 0.36, 0.38].map(r => {
        const N = 1440; const ring = Array.from({ length: N }, (_, i) => isGold(pt((i / N) * 2 * Math.PI, stripe * r)));
        // Bridge gaps of up to 7 samples (under 2 degrees; real gaps between rays are about 11 degrees).
        for (let i = 0; i < N; i++) if (ring[i] && !ring[(i + 1) % N]) {
          let j = 1; while (j <= 8 && !ring[(i + j) % N]) j++;
          if (j <= 7) for (let k = 1; k < j; k++) ring[(i + k) % N] = true;
        }
        let n = 0; for (let i = 0; i < N; i++) if (ring[i] && !ring[(i + N - 1) % N]) n++;
        return n;
      });
      check(`${file}: sun has ${SUN_RAYS} rays`, counts.every(n => n === SUN_RAYS), counts.join(','));
    }
    // Nothing golden beyond the ray tips: the sun stays inside the white stripe.
    const outside = Array.from({ length: 360 }, (_, i) => pt((i / 360) * 2 * Math.PI, stripe * 0.53)).filter(isGold).length;
    check(`${file}: sun within the white stripe`, outside === 0, `${outside} golden points outside`);
    // Red above, green below.
    check(`${file}: red stripe above, green below`, isRed(pt(0, stripe * 0.8)) && isGreen(pt(Math.PI, stripe * 0.8)),
      JSON.stringify([pt(0, stripe * 0.8), pt(Math.PI, stripe * 0.8)]));
  }
}
check('the logo and the banner both carry the flag', !!placements['logo-512.png']?.length && !!placements['banner-1500x500.png']?.length);

// The owner's logo is the logo in every theme: a theme may not hide it or put another mark in its place.
const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
check('the header shows the brand logo', read('src/components/Header.tsx').includes('<BrandLogo'));
check('the sign-in page shows the brand banner', read('src/components/LoginPage.tsx').includes('<BrandBanner'));
check('the default theme leaves the logo and name alone', !/header-logo|login-banner|brand-wordmark|brand-logo/.test(read('src/styles/cobalt.css')));

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
