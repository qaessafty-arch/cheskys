// Shared parts of the theme palette generators (generate-brutalist-palette.mjs,
// generate-apple-palette.mjs).
//
// The app was designed dark-first, so most components hard-code dark-theme
// Tailwind colours (text-white, bg-black/40, border-white/10, text-[#F5C453] ...).
// A UI style that looks different remaps every colour utility used in src/ with
// rules scoped to its own selector. This module finds the utilities, parses their
// colours and writes the CSS; each generator only supplies the colour mapping.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SRC = join(ROOT, 'src');

// Tailwind palette, read from the installed tailwindcss theme (oklch values)
function oklchToRgb(l, c, h) {
  const hr = (h * Math.PI) / 180;
  const a = c * Math.cos(hr);
  const b = c * Math.sin(hr);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return lin.map(v => {
    const x = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, x)) * 255);
  });
}

/**
 * The class selector for a utility token, escaped like CSS.escape().
 * `.x` matches exactly the elements `[class~="x"]` does (HTML in standards mode),
 * with the same specificity, but browsers index rules by class name, so a class
 * selector is only tested against elements that carry the class. Attribute
 * selectors are tested against every element on every style recalculation,
 * which made these generated palettes the main cost of style recalc.
 */
export function classSelector(token) {
  let out = '';
  for (let i = 0; i < token.length; i++) {
    const code = token.charCodeAt(i);
    const ch = token[i];
    if (code === 0) { out += '\uFFFD'; continue; }
    if ((code >= 0x01 && code <= 0x1f) || code === 0x7f
      || (i === 0 && code >= 0x30 && code <= 0x39)
      || (i === 1 && code >= 0x30 && code <= 0x39 && token.charCodeAt(0) === 0x2d)) {
      out += `\\${code.toString(16)} `;
      continue;
    }
    if (i === 0 && token.length === 1 && code === 0x2d) { out += '\\-'; continue; }
    if (code >= 0x80 || code === 0x2d || code === 0x5f || /[0-9A-Za-z]/.test(ch)) { out += ch; continue; }
    out += `\\${ch}`;
  }
  return `.${out}`;
}

export const PALETTE = {};
const themeCss = readFileSync(join(ROOT, 'node_modules', 'tailwindcss', 'theme.css'), 'utf8');
for (const m of themeCss.matchAll(/--color-([a-z]+)-(\d+):\s*oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)\)/g)) {
  PALETTE[`${m[1]}-${m[2]}`] = oklchToRgb(Number(m[3]) / 100, Number(m[4]), Number(m[5]));
}
PALETTE.white = [255, 255, 255];
PALETTE.black = [0, 0, 0];

const NEUTRAL_FAMILIES = new Set(['slate', 'gray', 'zinc', 'neutral', 'stone', 'white', 'black']);

function hexToRgb(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3 || h.length === 4) h = h.split('').map(ch => ch + ch).join('');
  const rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  const alpha = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  return { rgb, alpha };
}

function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l, chroma: 0 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l, chroma: d };
}

// Hue rounded to 5 degrees so near-identical colours share one rule
export const hsl = (h, s, l) => `hsl(${(Math.round(h / 5) * 5) % 360} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Parses a utility's colour into hue/saturation/lightness, alpha and whether it
 * behaves like a neutral. `brand` maps the app's hard-coded brand hexes (first
 * six hex digits, lower case) to fixed counterparts; `varAccent` is the colour
 * the gold accent CSS variables stand for.
 */
export function makeParseColor({ brand = {}, varAccent = '[#f5c453]' } = {}) {
  return function parseColor(colorToken, opacityToken) {
    // Shared colours (src/styles/colours.css) already name their job: nothing to guess
    if (colorToken.startsWith('ui-')) return opacityToken ? null : { role: colorToken };
    let rgb, alpha = 1, neutral = false;
    if (colorToken.startsWith('[var(')) colorToken = varAccent;
    if (colorToken.startsWith('[')) {
      const parsed = hexToRgb(colorToken.slice(1, -1));
      rgb = parsed.rgb; alpha = parsed.alpha;
    } else {
      rgb = PALETTE[colorToken];
      if (!rgb) return null;
      neutral = NEUTRAL_FAMILIES.has(colorToken.split('-')[0]);
    }
    if (opacityToken) {
      const raw = opacityToken.replace(/[[\]%]/g, '');
      const n = Number(raw);
      alpha *= opacityToken.includes('.') && n <= 1 ? n : n / 100;
    }
    const info = rgbToHsl(rgb);
    const brandEntry = colorToken.startsWith('[') ? brand[colorToken.slice(2, -1).toLowerCase().slice(0, 6)] : undefined;
    if (brandEntry) return { ...info, alpha, neutral: false, brand: brandEntry };
    // Low-chroma colours (beiges, greys) and very dark tints behave like neutrals
    if (info.chroma < 0.25 || info.l < 0.2) neutral = true;
    return { ...info, alpha, neutral };
  };
}

const VARIANTS = {
  hover: { pseudo: ':hover' },
  focus: { pseudo: ':focus' },
  'focus-visible': { pseudo: ':focus-visible' },
  'focus-within': { pseudo: ':focus-within' },
  active: { pseudo: ':active' },
  disabled: { pseudo: ':disabled' },
  first: { pseudo: ':first-child' },
  last: { pseudo: ':last-child' },
  odd: { pseudo: ':nth-child(odd)' },
  even: { pseudo: ':nth-child(even)' },
  placeholder: { pseudo: '::placeholder' },
  'group-hover': { ancestor: '.group:hover ' },
  sm: { media: 640 }, md: { media: 768 }, lg: { media: 1024 }, xl: { media: 1280 }, '2xl': { media: 1536 },
};

const COLOR = String.raw`(white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950)|\[#[0-9a-fA-F]{3,8}\]|ui-[a-z0-9]+(?:-[a-z0-9]+)*|\[var\(--(?:primary-accent|primary-accent-hover|accent-gold|accent-gold-soft)\)\])`;
export const TOKEN = new RegExp(
  String.raw`(?<![\w:\-\[\]/])((?:[a-z0-9-]+:)*)(text|bg|border(?:-[trblxy])?|ring|divide|outline|from|fill|stroke|placeholder)-${COLOR}(?:/(\d{1,3}|\[[\d.]+%?\]))?(?![\w\-/\[])`,
  'g'
);

function collectFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    // Cheskys 2.0 has its own stylesheet and none of these themes.
    if (p === join(SRC, 'next')) continue;
    if (statSync(p).isDirectory()) collectFiles(p, out);
    else if (/\.(tsx|ts|jsx|js)$/.test(name) && !/\.test\./.test(name)) out.push(p);
  }
  return out;
}

export function collectTokens() {
  const tokens = new Set();
  for (const file of collectFiles(SRC)) {
    for (const m of readFileSync(file, 'utf8').matchAll(TOKEN)) tokens.add(m[0]);
  }
  return tokens;
}

const PROP_ORDER = ['from', 'bg', 'text', 'fill', 'stroke', 'placeholder', 'border', 'ring', 'outline', 'divide'];

/**
 * Builds the remapping CSS for every colour utility in `tokens`.
 * `map` is { text(c), background(c), border(c), gradientStart?(c) } returning CSS
 * colours (a gradient's from- colour uses gradientStart when given, else background);
 * `scope` prefixes every rule and `notKept` excludes elements that keep their
 * own colours. Returns { css, ruleCount, skipped }.
 */
export function buildPaletteCss({ tokens, parseColor, map: guess, scope, notKept }) {
  const map = Object.fromEntries(Object.entries(guess).map(([k, fn]) => [k, c => (c.role ? `var(--${c.role})` : fn(c))]));
  const rules = new Map(); // key: media|order|declaration -> selectors
  let skipped = 0;

  for (const token of [...tokens].sort()) {
    TOKEN.lastIndex = 0;
    const m = TOKEN.exec(token);
    if (!m) continue;
    const [, variantStr, prop, colorToken, opacity] = m;
    const color = parseColor(colorToken, opacity);
    if (!color) { skipped++; continue; }

    let pseudo = '', ancestor = '', media = 0, ok = true;
    for (const v of variantStr.split(':').filter(Boolean)) {
      const def = VARIANTS[v];
      if (!def) { ok = false; break; }
      if (def.pseudo) pseudo += def.pseudo;
      if (def.ancestor) ancestor += def.ancestor;
      if (def.media) media = Math.max(media, def.media);
    }
    if (!ok) { skipped++; continue; }

    const base = prop.startsWith('border') ? 'border' : prop;
    let decl;
    switch (base) {
      case 'text': decl = `color: ${map.text(color)}`; break;
      case 'fill': decl = `fill: ${map.text(color)}`; break;
      case 'stroke': decl = `stroke: ${map.text(color)}`; break;
      case 'placeholder': decl = `color: ${map.text(color)}`; pseudo += '::placeholder'; break;
      case 'bg': decl = `background-color: ${map.background(color)}`; break;
      case 'from': decl = `background-color: ${(map.gradientStart ?? map.background)(color)}`; break;
      case 'border': case 'divide': decl = `border-color: ${map.border(color)}`; break;
      case 'ring': decl = `--tw-ring-color: ${map.border(color)}`; break;
      case 'outline': decl = `outline-color: ${map.border(color)}`; break;
    }

    // Variant rules come after base rules so they win on equal specificity
    const order = PROP_ORDER.indexOf(base) + (pseudo || ancestor ? 100 : 0);
    const key = [media, String(order).padStart(3, '0'), ancestor, pseudo, base === 'divide' ? ' > :not(:last-child)' : '', decl].join('|');
    if (!rules.has(key)) rules.set(key, []);
    rules.get(key).push(classSelector(token));
  }

  const byMedia = new Map();
  for (const key of [...rules.keys()].sort()) {
    const [media, , ancestor, pseudo, child, decl] = key.split('|');
    if (!byMedia.has(media)) byMedia.set(media, []);
    // One selector per class instead of :is(.a, .b): same matches and specificity,
    // but each rule can be indexed by its class (see classSelector).
    const list = rules.get(key).map(cls => `${scope} ${ancestor}${cls}${notKept}${pseudo}${child}`).join(',\n');
    byMedia.get(media).push(`${list} {\n  ${decl};\n}`);
  }

  let css = '';
  for (const media of [...byMedia.keys()].sort((a, b) => Number(a) - Number(b))) {
    const block = byMedia.get(media).join('\n\n');
    css += media === '0' ? `${block}\n\n` : `@media (min-width: ${media}px) {\n${block.replace(/^/gm, '  ')}\n}\n\n`;
  }
  return { css, ruleCount: rules.size, skipped };
}

// With PALETTE_CHECK=1 nothing is written: the run fails if the committed file
// differs from what the generator produces now (stale palette after a UI change).
export function writeCss(path, css) {
  const next = css.trimEnd() + '\n';
  if (process.env.PALETTE_CHECK === '1') {
    let current = '';
    try { current = readFileSync(path, 'utf8'); } catch { /* missing counts as stale */ }
    if (current !== next) {
      console.error(`STALE: ${path} is out of date. Run: npm run theme:apple && npm run theme:brutalist`);
      process.exitCode = 1;
    } else {
      console.log(`up to date: ${path}`);
    }
    return;
  }
  writeFileSync(path, next);
}
