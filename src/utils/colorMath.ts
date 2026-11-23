/**
 * Colour maths for the theme engine: parsing, compositing, WCAG contrast and
 * a minimal-change adjustment that keeps a colour's hue while making it
 * readable. Pure functions, no DOM.
 */

export interface RGBA {
  r: number; // 0-255
  g: number;
  b: number;
  a: number; // 0-1
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Parses #rgb, #rrggbb, #rrggbbaa, rgb(), rgba() and "transparent". Returns null when it cannot. */
export function parseColor(input: string | undefined | null): RGBA | null {
  if (!input) return null;
  const s = input.trim().toLowerCase();
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (s.startsWith('#')) {
    let h = s.slice(1);
    if (h.length === 3 || h.length === 4) h = h.split('').map(c => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    if (!/^[0-9a-f]+$/.test(h)) return null;
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
    };
  }
  const m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/);
  if (!m) return null;
  const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  return { r: clamp(+m[1], 0, 255), g: clamp(+m[2], 0, 255), b: clamp(+m[3], 0, 255), a: clamp(a, 0, 1) };
}

export const toHex = ({ r, g, b }: RGBA): string =>
  `#${[r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;

/** Lays `top` over an opaque `bottom` and returns the opaque result. */
export function composite(top: RGBA, bottom: RGBA): RGBA {
  const a = top.a;
  return {
    r: top.r * a + bottom.r * (1 - a),
    g: top.g * a + bottom.g * (1 - a),
    b: top.b * a + bottom.b * (1 - a),
    a: 1,
  };
}

/** Blends two opaque colours; `t` is the share of `b`. */
export const mix = (a: RGBA, b: RGBA, t: number): RGBA => ({
  r: a.r + (b.r - a.r) * t,
  g: a.g + (b.g - a.g) * t,
  b: a.b + (b.b - a.b) * t,
  a: 1,
});

const lin = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

/** WCAG relative luminance, 0 (black) to 1 (white). */
export const luminance = ({ r, g, b }: RGBA): number => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);

/** WCAG contrast ratio of two opaque colours, 1 to 21. */
export function contrast(a: RGBA, b: RGBA): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Contrast of `fg` over `bg`; a translucent `fg` is laid over `bg` first. */
export const contrastOn = (fg: RGBA, bg: RGBA): number => contrast(fg.a < 1 ? composite(fg, bg) : fg, bg);

export function rgbToHsl({ r, g, b }: RGBA): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

export function hslToRgb(h: number, s: number, l: number): RGBA {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return { r: f(0) * 255, g: f(8) * 255, b: f(4) * 255, a: 1 };
}

/**
 * Returns `fg` moved the smallest amount along lightness (hue and saturation
 * kept) until it reaches `min` contrast against every colour in `against`.
 * It moves away from the backgrounds' lightness; when that cannot reach the
 * target it falls back to black or white, whichever is further from them.
 */
export function ensureContrast(fg: RGBA, against: RGBA | RGBA[], min: number): RGBA {
  const bgs = Array.isArray(against) ? against : [against];
  const worst = (c: RGBA) => Math.min(...bgs.map(bg => contrast(c, bg)));
  const base = { ...fg, a: 1 };
  if (worst(base) >= min) return base;
  const [h, s, l] = rgbToHsl(base);
  const bgLum = bgs.reduce((acc, bg) => acc + luminance(bg), 0) / bgs.length;
  const dir = bgLum > 0.4 ? -1 : 1; // light backgrounds need darker text, dark ones lighter
  for (let step = 1; step <= 100; step++) {
    const cand = hslToRgb(h, s, clamp(l + dir * (step / 100), 0, 1));
    if (worst(cand) >= min) return cand;
  }
  const white: RGBA = { r: 255, g: 255, b: 255, a: 1 };
  const black: RGBA = { r: 0, g: 0, b: 0, a: 1 };
  return worst(white) >= worst(black) ? white : black;
}

/** Black or white, whichever reads better on `bg`. */
export function readableOn(bg: RGBA, light: RGBA = { r: 255, g: 255, b: 255, a: 1 }, dark: RGBA = { r: 17, g: 17, b: 20, a: 1 }): RGBA {
  return contrast(light, bg) >= contrast(dark, bg) ? light : dark;
}
