/** The app's colours for a world, worked out from one accent and its board, always with readable contrast. */

const parts = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const toHex = (rgb: number[]) => `#${rgb.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;

function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = parts(hex), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
export function hsl(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([r + m, g + m, b + m]);
}
/** `share` of b in a. */
export const mix = (a: string, b: string, share: number) => { const y = parts(b); return toHex(parts(a).map((v, i) => v + (y[i] - v) * share)); };

const light = (hex: string) => { const [r, g, b] = parts(hex).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** The same colour, made lighter or darker only as far as `ratio` against `on` needs. */
function readable(hex: string, on: string, ratio: number, way: 1 | -1): string {
  const [h, s, l] = toHsl(hex);
  for (let at = l; at >= 0 && at <= 1; at += way * 0.01) { const c = hsl(h, s, at); if (contrast(c, on) >= ratio) return c; }
  return way > 0 ? '#ffffff' : '#000000';
}

export type Palette = Record<string, string>;
/** `ground` tints the surfaces when they should not take the accent's own colour. */
export interface Tones { accent: string; light: string; dark: string; ground?: string }

export function paletteOf({ accent, light: pale, dark, ground = accent }: Tones): Palette {
  const [h, s] = toHsl(ground), tint = Math.min(0.34, s * 0.45);
  const background = hsl(h, tint, 0.045), raised = readable(hsl(h, tint, 0.16), '#F0716B', 4.6, -1); // Green looks lighter than blue at one lightness; the red text must still read.
  const strong = readable(accent, '#ffffff', 4.8, -1);
  return {
    background, surface: hsl(h, tint, 0.09), 'surface-raised': raised, border: hsl(h, tint, 0.18), 'border-strong': hsl(h, tint * 0.8, 0.29),
    'text-primary': hsl(h, 0.25, 0.96), 'text-secondary': hsl(h, 0.11, 0.7), 'text-muted': hsl(h, 0.09, 0.56),
    accent: readable(accent, raised, 3.1, 1), 'accent-strong': strong, 'accent-hover': mix(strong, '#000000', 0.16), 'accent-text': readable(accent, raised, 4.8, 1),
    'board-light': readable(pale, background, 7, 1), 'board-dark': readable(dark, '#ffffff', 4.6, -1),
  };
}
