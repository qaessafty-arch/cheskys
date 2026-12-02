// Run with: npx tsx src/brand/brand.test.ts
// Checks that every brand asset carries the exact, official flag of Kurdistan.
import { readFileSync } from 'node:fs';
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

// The published assets. The logo and the banner must both carry the flag.
const dir = join(process.cwd(), 'public', 'brand');
for (const [file, required] of [['logo.svg', true], ['banner.svg', true], ['og.svg', true], ['favicon.svg', true], ['flag-kurdistan.svg', true]] as const) {
  const svg = readFileSync(join(dir, file), 'utf8');
  const n = verifyFlags(svg, file);
  check(`${file} contains the flag of Kurdistan`, !required || n >= 1, `found ${n}`);
  check(`${file} never recolours the flag (no filter or opacity on it)`, !/data-flag="kurdistan"[^>]*(filter|opacity)/.test(svg));
}
check('public/favicon.svg is the brand favicon', readFileSync(join(process.cwd(), 'public', 'favicon.svg'), 'utf8') === readFileSync(join(dir, 'favicon.svg'), 'utf8'));
check('wordmark says Cheskys', /aria-label="Cheskys/.test(readFileSync(join(dir, 'banner.svg'), 'utf8')));

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
