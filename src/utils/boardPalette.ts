/**
 * How each board theme looks as a physical 3D board: square colours, the
 * material they are made of (wood, marble, stone), the frame and its inlay.
 * Every theme of the 2D board has an entry, so the 3D board shows the board
 * the player picked.
 */
import { BoardThemeId } from '../types/chess';
import { ensureContrast, parseColor, toHex } from './colorMath';

export type Grain = 'wood' | 'marble' | 'stone' | 'none';

export interface BoardLook {
  light: string;
  dark: string;
  /** The frame around the squares. */
  frame: string;
  /** A thin line inlaid between the frame and the squares. */
  inlay: string;
  grain: Grain;
  roughness: number;
  /** 0 matte, 1 a polished, lacquered surface. */
  clearcoat: number;
  /** 0 for wood and stone; metallic frames use it. */
  frameMetal: number;
  /** A small emblem set into the frame. */
  emblem?: 'sun';
  /** A picture of all 64 squares (file a at the left, rank 8 at the top) laid over the squares. */
  squaresImage?: string;
}

const look = (light: string, dark: string, frame: string, inlay: string, grain: Grain, extra: Partial<BoardLook> = {}): BoardLook => ({
  light, dark, frame, inlay, grain, roughness: 0.6, clearcoat: 0.25, frameMetal: 0, ...extra,
});

const LOOKS: Record<Exclude<BoardThemeId, 'custom'>, BoardLook> = {
  cobalt: look('#DCE5EF', '#52749A', '#0D1625', '#2878DB', 'none', { roughness: 0.3, clearcoat: 0.7, frameMetal: 0.8 }),
  'obsidian-blue': look('#C8D2DF', '#43617F', '#0D1422', '#2878DB', 'none', { roughness: 0.28, clearcoat: 0.75, frameMetal: 0.85 }),
  ivory: look('#F0E9DA', '#B7977A', '#3a2d22', '#c9b48a', 'wood', { clearcoat: 0.4 }),
  'apple-midnight': look('#8E97A8', '#4E5768', '#17191e', '#6d7687', 'none', { roughness: 0.45, clearcoat: 0.5, frameMetal: 0.5 }),
  titanium: look('#D9D6D0', '#8F8B84', '#4b4e53', '#b8b4ac', 'none', { roughness: 0.35, clearcoat: 0.3, frameMetal: 0.85 }),
  'natural-wood': look('#EBD3AE', '#B5835A', '#4a2f1c', '#d8b987', 'wood', { clearcoat: 0.45 }),
  silver: look('#F2F3F5', '#B9BFC9', '#8d939d', '#e3e6ea', 'none', { roughness: 0.3, clearcoat: 0.5, frameMetal: 0.9 }),
  obsidian: look('#3f3f46', '#09090b', '#050506', '#52525b', 'stone', { roughness: 0.3, clearcoat: 0.7 }),
  'one-piece': look('#d4a359', '#0b1d3a', '#3b2410', '#e7c27a', 'wood', { clearcoat: 0.5 }),
  batman: look('#39445A', '#0E141D', '#07090d', '#4d5b76', 'stone', { roughness: 0.4, clearcoat: 0.5 }),
  'gotham-city': look('#39445A', '#0E141D', '#07090d', '#4d5b76', 'stone', { roughness: 0.4, clearcoat: 0.5 }),
  aot: look('#4A5D43', '#1C221A', '#2a2d27', '#6e7d62', 'stone', { roughness: 0.85 }),
  'wall-maria': look('#4A5D43', '#1C221A', '#2a2d27', '#6e7d62', 'stone', { roughness: 0.85 }),
  classic: look('#f0d9b5', '#b58863', '#4a3020', '#d6b987', 'wood', { clearcoat: 0.4 }),
  brutalist: look('#FFF1C1', '#5B8CFF', '#111111', '#FFF1C1', 'none', { roughness: 0.8, clearcoat: 0 }),
  peshmerga: look('#DFD0B0', '#435433', '#2b3620', '#C9A227', 'wood', { clearcoat: 0.45, emblem: 'sun' }),
  ukh: look('#E8EEF5', '#1A3B5C', '#10263b', '#b9c7d8', 'marble', { clearcoat: 0.6 }),
  emerald: look('#eeeed2', '#769656', '#2f3b25', '#c8cba0', 'none', { clearcoat: 0.3 }),
  wood: look('#e2c499', '#9c6a38', '#4a3018', '#cfa66a', 'wood', { clearcoat: 0.45 }),
  ocean: look('#dee3e6', '#678292', '#2b3d4a', '#a9bcc7', 'marble', { clearcoat: 0.5 }),
  midnight: look('#3b4a7a', '#1a1a2e', '#0b0d17', '#4d5f96', 'none', { roughness: 0.4, clearcoat: 0.5 }),
  premium: look('#334155', '#0f172a', '#070b14', '#64748b', 'marble', { roughness: 0.3, clearcoat: 0.7 }),
  marble: look('#e8ebf0', '#8ca2b0', '#3b4650', '#c6d0d8', 'marble', { roughness: 0.25, clearcoat: 0.75 }),
  // Inlaid maple and walnut with an antique-gold border, as in the Kurdish board art.
  kurdish: look('#E2C595', '#6B4129', '#4a2c1c', '#C9A45C', 'wood', { clearcoat: 0.4, emblem: 'sun', squaresImage: 'kurdish/board-squares.webp' }),
};

const cssColor = (name: string, fallback: string): string => {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  } catch {
    return fallback;
  }
};

/** Blends two #rrggbb colours; `t` is the share of `b`. */
export function mixHex(a: string, b: string, t: number): string {
  const p = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const [ar, ag, ab] = p(a);
  const [br, bg, bb] = p(b);
  const h = (x: number) => Math.round(x).toString(16).padStart(2, '0');
  return `#${h(ar + (br - ar) * t)}${h(ag + (bg - ag) * t)}${h(ab + (bb - ab) * t)}`;
}

const asHex = (c: string, fallback: string): string => (/^#[0-9a-f]{6}$/i.test(c) ? c : fallback);

export function boardLook(theme: BoardThemeId): BoardLook {
  if (theme === 'custom') {
    const light = asHex(cssColor('--board-light', '#eeeed2'), '#eeeed2');
    const dark = asHex(cssColor('--board-dark', '#769656'), '#769656');
    return look(light, dark, mixHex(dark, '#000000', 0.6), mixHex(light, dark, 0.3), 'none');
  }
  return LOOKS[theme] ?? LOOKS.ivory;
}

/**
 * Colours for the rank and file labels on each kind of square. They start from the
 * other square's colour (the engraved look) and move only as far along lightness as
 * needed to read at 4.5:1 on the square they sit on.
 */
export function coordinateColors(theme: BoardThemeId): { onLight: string; onDark: string } {
  const look = boardLook(theme);
  const light = parseColor(look.light)!;
  const dark = parseColor(look.dark)!;
  return {
    onLight: toHex(ensureContrast(dark, light, 4.5)),
    onDark: toHex(ensureContrast(light, dark, 4.5)),
  };
}
