#!/usr/bin/env node
// Generates src/styles/apple-palette.css.
//
// The Midnight (dark) and Daylight (light) themes share the Apple-inspired UI
// style. Every colour utility used in src/ is remapped: greys onto the Midnight
// or Daylight surface and text ramp, colours onto the nearest system colour
// (blue, green, orange, red ...), and the app's gold accent onto the accent blue.
// Rules are scoped to [data-ui-style='apple'][data-color-mode='dark'|'light'].
// Re-run after adding new colour utilities:  npm run theme:apple
import { join } from 'node:path';
import { SRC, clamp, makeParseColor, collectTokens, buildPaletteCss, writeCss, TOKEN } from './palette-common.mjs';

const OUT = join(SRC, 'styles', 'apple-palette.css');

// System colours as [r, g, b]. `text` is the variant used for coloured text,
// which on a light background needs the darker, accessible shade.
const SYSTEM = {
  dark: {
    red: [255, 69, 58], orange: [255, 159, 10], yellow: [255, 214, 10], green: [48, 209, 88],
    mint: [99, 230, 226], cyan: [100, 210, 255], blue: [10, 132, 255], indigo: [94, 92, 230],
    purple: [191, 90, 242], pink: [255, 55, 95],
  },
  light: {
    red: [255, 59, 48], orange: [255, 149, 0], yellow: [255, 204, 0], green: [52, 199, 89],
    mint: [0, 199, 190], cyan: [50, 173, 230], blue: [0, 122, 255], indigo: [88, 86, 214],
    purple: [175, 82, 222], pink: [255, 45, 85],
  },
  lightText: {
    red: [215, 0, 21], orange: [201, 52, 0], yellow: [160, 90, 0], green: [36, 138, 61],
    mint: [12, 129, 123], cyan: [0, 113, 164], blue: [0, 64, 221], indigo: [54, 52, 163],
    purple: [137, 68, 171], pink: [211, 15, 69],
  },
};

function systemName(h) {
  if (h < 12 || h >= 345) return 'red';
  if (h < 40) return 'orange';
  if (h < 62) return 'yellow';
  if (h < 160) return 'green';
  if (h < 185) return 'mint';
  if (h < 205) return 'cyan';
  if (h < 240) return 'blue';
  if (h < 262) return 'indigo';
  if (h < 300) return 'purple';
  return 'pink';
}

const rgba = ([r, g, b], a) => (a >= 0.995 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${Number(a.toFixed(3))})`);

// Brand colours: the gold and olive accents become the accent blue, Kurdish red the red
const BRAND = {
  '52673a': { system: 'blue' },
  'f5c453': { system: 'blue' },
  'f59e0b': { system: 'blue' },
  '8c2425': { system: 'red' },
};
const parseColor = makeParseColor({ brand: BRAND, varAccent: '[#f5c453]' });
const hueOf = c => (c.brand ? c.brand.system : systemName(c.h));

const DARK = {
  text: [245, 245, 247], text2: [161, 161, 170], text3: [107, 114, 128], ink: [29, 29, 31],
  surface: [17, 19, 23], surface2: [25, 28, 33], elevated: [34, 38, 44], raised: [44, 48, 54], mid: [58, 63, 71],
};
const LIGHT = {
  text: [29, 29, 31], text2: [110, 110, 115], text3: [142, 142, 147],
  surface: [255, 255, 255], inset: [0, 0, 0], fill: [235, 235, 240], mid: [229, 229, 234],
};

// A gradient that starts on a brand colour is a branded call to action: it
// becomes a solid accent-blue button
const brandGradientStart = (mode, background) => c => (c.brand ? rgba(SYSTEM[mode].blue, 1) : background(c));

const dark = {
  text(c) {
    if (!c.neutral) return rgba(SYSTEM.dark[hueOf(c)], Math.max(c.alpha, 0.85));
    if (c.l < 0.35) return rgba(DARK.ink, 1); // dark ink meant for light chips
    if (c.l < 0.55) return rgba(DARK.text3, 1);
    if (c.l < 0.85) return rgba(DARK.text2, 1);
    if (c.alpha >= 0.85) return rgba(DARK.text, 1);
    if (c.alpha >= 0.5) return rgba(DARK.text2, 1);
    return rgba(DARK.text3, 1);
  },
  background(c) {
    if (!c.neutral) return rgba(SYSTEM.dark[hueOf(c)], c.alpha);
    if (c.l < 0.08) return rgba([0, 0, 0], c.alpha);
    if (c.l < 0.2) return rgba(DARK.surface, c.alpha);
    if (c.l < 0.3) return rgba(DARK.surface2, c.alpha);
    if (c.l < 0.42) return rgba(DARK.elevated, c.alpha);
    if (c.l < 0.6) return rgba(DARK.mid, c.alpha);
    // Light greys: translucent white tints stay tints, solid ones become the light chip
    return c.alpha >= 0.95 ? rgba(DARK.text, 1) : rgba([255, 255, 255], clamp(c.alpha, 0.03, 0.16));
  },
  border(c) {
    if (!c.neutral) return rgba(SYSTEM.dark[hueOf(c)], clamp(c.alpha, 0.25, 0.6));
    return rgba([255, 255, 255], c.alpha >= 0.3 || (c.l > 0.3 && c.l < 0.6) ? 0.14 : 0.08);
  },
};

const light = {
  text(c) {
    if (!c.neutral) return rgba(SYSTEM.lightText[hueOf(c)], 1);
    if (c.l < 0.35) return rgba(LIGHT.text, 1);
    if (c.l < 0.55) return rgba(LIGHT.text3, 1);
    if (c.l < 0.85) return rgba(LIGHT.text2, 1);
    if (c.alpha >= 0.85) return rgba(LIGHT.text, 1);
    if (c.alpha >= 0.5) return rgba(LIGHT.text2, 1);
    return rgba(LIGHT.text3, 1);
  },
  background(c) {
    if (!c.neutral) return rgba(SYSTEM.light[hueOf(c)], c.alpha >= 0.95 ? 1 : clamp(c.alpha, 0.08, 0.9));
    // Dark surfaces of the dark-first design become white cards, or a faint
    // grey inset when they were translucent
    if (c.l < 0.45) return c.alpha >= 0.7 ? rgba(LIGHT.surface, 1) : rgba(LIGHT.inset, clamp(c.alpha * 0.12, 0.03, 0.06));
    if (c.l < 0.6) return rgba(LIGHT.mid, 1);
    return c.alpha >= 0.95 ? rgba(LIGHT.surface, 1) : rgba(LIGHT.inset, clamp(c.alpha * 0.6, 0.03, 0.08));
  },
  border(c) {
    if (!c.neutral) return rgba(SYSTEM.light[hueOf(c)], clamp(c.alpha, 0.3, 0.7));
    return rgba([0, 0, 0], c.alpha >= 0.3 || (c.l > 0.3 && c.l < 0.6) ? 0.12 : 0.08);
  },
};

const tokens = collectTokens();
// Boards keep their own colours; data-nb-keep / data-ds-keep opt any element out
const NOT_KEPT = ':not(:where(.board-3d-frame *, [data-nb-keep], [data-nb-keep] *, [data-ds-keep], [data-ds-keep] *))';

let body = '';
let total = 0;
let skippedCount = 0;
for (const [mode, map] of [['dark', dark], ['light', light]]) {
  const { css, ruleCount, skipped } = buildPaletteCss({
    tokens,
    parseColor,
    map: { ...map, gradientStart: brandGradientStart(mode, map.background) },
    scope: `[data-ui-style='apple'][data-color-mode='${mode}']`,
    notKept: NOT_KEPT,
  });
  body += `/* ---- ${mode} ---- */\n\n${css}`;
  total += ruleCount;
  skippedCount = skipped;
}

// Light mode darkens text-white for white cards. On a solid colour fill (a
// blue button, a green badge, a red banner) that would put dark text on a
// saturated background, so text-white stays white on and inside those fills.
const solidFills = [];
for (const token of [...tokens].sort()) {
  TOKEN.lastIndex = 0;
  const m = TOKEN.exec(token);
  if (!m || m[1] || !['bg', 'from'].includes(m[2])) continue;
  const c = parseColor(m[3], m[4]);
  if (!c) continue;
  const solid = (m[2] === 'from' && c.brand) || (!c.neutral && c.alpha >= 0.95 && !['yellow', 'orange'].includes(hueOf(c)));
  if (solid) solidFills.push(`[class~="${token.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`);
}
const WHITE_TEXT = ['text-white', 'text-white/90', 'text-white/85', 'text-white/80'].map(t => `[class~="${t}"]`).join(', ');
const fills = solidFills.join(',\n  ');
body += `/* ---- white text on solid fills (light) ---- */

[data-ui-style='apple'][data-color-mode='light'] :is(\n  ${fills}\n):is(${WHITE_TEXT})${NOT_KEPT},
[data-ui-style='apple'][data-color-mode='light'] :is(\n  ${fills}\n) :is(${WHITE_TEXT})${NOT_KEPT} {
  color: rgb(255 255 255);
}
`;

writeCss(OUT, `/* GENERATED by scripts/generate-apple-palette.mjs. Do not edit by hand.
 * Remaps the hard-coded dark-theme colour utilities used in src/ to the
 * Midnight (dark) and Daylight (light) palettes of the Apple-inspired style.
 * ${tokens.size} utilities scanned, ${skippedCount} skipped (unsupported variants).
 */\n\n${body}`);
console.log(`wrote ${OUT}: ${tokens.size} utilities, ${total} rules, ${skippedCount} skipped`);
