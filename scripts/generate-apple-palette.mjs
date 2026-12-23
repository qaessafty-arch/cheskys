#!/usr/bin/env node
// Generates src/styles/apple-palette.css.
//
// Every colour utility used in src/ (text-white, bg-slate-800, border-amber-500/30 ...)
// is remapped onto the semantic theme tokens (--ds-*) that
// src/utils/themeTokens.ts derives from the active theme: greys onto the
// theme's surface and text ramp, coloured utilities onto the theme's accent or
// the matching category colour, and the app's gold/olive brand accents onto
// the theme accent. Because the rules reference tokens, not colours, every
// theme renders through the same rules, and the tokens carry the WCAG
// guarantees (text, muted text, labels on fills, control outlines).
// Rules are scoped to [data-ui-style='apple'][data-color-mode='dark'|'light'].
// Re-run after adding new colour utilities:  npm run theme:apple
import { join } from 'node:path';
import { SRC, clamp, makeParseColor, collectTokens, buildPaletteCss, writeCss, TOKEN, classSelector } from './palette-common.mjs';

const OUT = join(SRC, 'styles', 'apple-palette.css');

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

// A token, optionally at a share of full strength
const v = name => `var(--ds-${name})`;
const tint = (name, a) => (a >= 0.995 ? v(name) : `color-mix(in srgb, ${v(name)} ${Math.round(a * 100)}%, transparent)`);
const black = a => (a >= 0.995 ? 'rgb(0 0 0)' : `rgb(0 0 0 / ${Number(a.toFixed(3))})`);
// A coloured fill at 70% or more is a solid fill; below that it is a faint tint, never heavier than 30%
// (a heavier tint of one colour makes text of another colour on it unreadable)
const asTint = (a, floor = 0) => (a >= 0.7 ? 1 : Math.max(floor, Math.min(a, 0.3)));
const fill = name => `c-${name}`;
const label = name => `c-${name}-text`;

// Brand colours: the gold and olive accents become the theme accent, Kurdish red the red
const BRAND = {
  '52673a': { system: 'blue' },
  'f5c453': { system: 'blue' },
  'f59e0b': { system: 'blue' },
  '8c2425': { system: 'red' },
  // the gold of the Settings tabs and Save button
  'ffd700': { system: 'blue' },
};
const parseColor = makeParseColor({ brand: BRAND, varAccent: '[#f5c453]' });
const hueOf = c => (c.brand ? c.brand.system : systemName(c.h));

// A gradient that starts on a brand colour is a branded call to action: it
// becomes a solid accent button. Under 20% it is only a faint wash behind ordinary text.
const isBrandFill = c => Boolean(c.brand) && c.alpha >= 0.2;
const brandGradientStart = (mode, background) => c => (isBrandFill(c) ? v(fill('blue')) : background(c));

const dark = {
  text(c) {
    if (!c.neutral) return v(label(hueOf(c)));
    if (c.l < 0.35) return v('ink'); // dark ink meant for light chips
    if (c.l < 0.55) return v('text-3');
    if (c.l < 0.85) return v('text-2');
    if (c.alpha >= 0.85) return v('text');
    if (c.alpha >= 0.5) return v('text-2');
    return v('text-3');
  },
  background(c) {
    if (!c.neutral) return tint(fill(hueOf(c)), asTint(c.alpha));
    if (c.l < 0.08) return black(c.alpha);
    if (c.l < 0.2) return tint('surface', c.alpha);
    if (c.l < 0.3) return tint('surface-2', c.alpha);
    if (c.l < 0.42) return tint('elevated', c.alpha);
    if (c.l < 0.6) return tint('mid', c.alpha);
    // Light greys: translucent tints stay tints, solid ones become the light chip
    return c.alpha >= 0.95 ? v('text') : tint('text', clamp(c.alpha, 0.03, 0.16));
  },
  border(c) {
    if (!c.neutral) return tint(fill(hueOf(c)), clamp(c.alpha, 0.25, 0.6));
    return tint('text', c.alpha >= 0.3 || (c.l > 0.3 && c.l < 0.6) ? 0.16 : 0.1);
  },
};

const light = {
  text(c) {
    if (!c.neutral) return v(label(hueOf(c)));
    if (c.l < 0.35) return v('text');
    if (c.l < 0.55) return v('text-3');
    if (c.l < 0.85) return v('text-2');
    if (c.alpha >= 0.85) return v('text');
    if (c.alpha >= 0.5) return v('text-2');
    return v('text-3');
  },
  background(c) {
    if (!c.neutral) return tint(fill(hueOf(c)), asTint(c.alpha, 0.08));
    // Dark surfaces of the dark-first design become cards, or a faint inset when they were translucent
    if (c.l < 0.45) return c.alpha >= 0.7 ? v('surface') : tint('text', clamp(c.alpha * 0.12, 0.03, 0.06));
    if (c.l < 0.6) return v('mid');
    return c.alpha >= 0.95 ? v('surface') : tint('text', clamp(c.alpha * 0.6, 0.03, 0.08));
  },
  border(c) {
    if (!c.neutral) return tint(fill(hueOf(c)), clamp(c.alpha, 0.3, 0.7));
    return tint('text', c.alpha >= 0.3 || (c.l > 0.3 && c.l < 0.6) ? 0.14 : 0.1);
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

// Light or dark label text on a solid colour fill takes that colour's own label colour
// (--ds-c-<hue>-on), which the token engine picks to read at 4.5:1 or better.
const fillsByHue = new Map();
for (const token of [...tokens].sort()) {
  TOKEN.lastIndex = 0;
  const m = TOKEN.exec(token);
  if (!m || m[1] || !['bg', 'from'].includes(m[2])) continue;
  const c = parseColor(m[3], m[4]);
  if (!c || c.role) continue;
  const solid = (m[2] === 'from' && isBrandFill(c)) || (!c.neutral && c.alpha >= 0.7);
  if (!solid) continue;
  // Branded gradients are all painted in the accent, whichever brand colour they start on
  const hue = m[2] === 'from' && isBrandFill(c) ? 'blue' : hueOf(c);
  if (!fillsByHue.has(hue)) fillsByHue.set(hue, []);
  fillsByHue.get(hue).push(classSelector(token));
}
// Text classes that mean "the label on a coloured button": pure white and the near-white greys, and the near-black inks
const labelTexts = [];
for (const token of [...tokens].sort()) {
  TOKEN.lastIndex = 0;
  const m = TOKEN.exec(token);
  if (!m || m[1] || m[2] !== 'text') continue;
  const c = parseColor(m[3], m[4]);
  if (!c || !c.neutral || c.alpha < 0.85) continue;
  if (c.l < 0.35 || c.l >= 0.85) labelTexts.push(classSelector(token));
}
const LABEL_TEXT = labelTexts.join(', ');
// Text (and icons) in the same colour as the fill they sit on would vanish, so they take the label colour too
const sameHueTexts = new Map();
for (const token of [...tokens].sort()) {
  TOKEN.lastIndex = 0;
  const m = TOKEN.exec(token);
  if (!m || m[1] || m[2] !== 'text') continue;
  const c = parseColor(m[3], m[4]);
  if (!c || c.role || c.neutral) continue;
  const hue = hueOf(c);
  if (!sameHueTexts.has(hue)) sameHueTexts.set(hue, []);
  sameHueTexts.get(hue).push(classSelector(token));
}
body += '/* ---- labels on solid fills ---- */\n\n';
for (const [hue, list] of [...fillsByHue].sort()) {
  const fills = list.join(',\n  ');
  const WHITE_TEXT = [LABEL_TEXT, ...(sameHueTexts.get(hue) ?? [])].join(', ');
  body += `[data-ui-style='apple'][data-color-mode] :is(\n  ${fills}\n):is(${WHITE_TEXT})${NOT_KEPT},
[data-ui-style='apple'][data-color-mode] :is(\n  ${fills}\n) :is(${WHITE_TEXT})${NOT_KEPT} {
  color: var(--ds-c-${hue}-on);
}

`;
}

writeCss(OUT, `/* GENERATED by scripts/generate-apple-palette.mjs. Do not edit by hand.
 * Remaps the hard-coded colour utilities used in src/ onto the theme's semantic
 * tokens (--ds-*, derived and contrast-checked by src/utils/themeTokens.ts),
 * so any theme renders through the same rules.
 * ${tokens.size} utilities scanned, ${skippedCount} skipped (unsupported variants).
 */\n\n${body}`);
console.log(`wrote ${OUT}: ${tokens.size} utilities, ${total} rules, ${skippedCount} skipped`);
