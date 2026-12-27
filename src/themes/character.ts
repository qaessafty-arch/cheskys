/**
 * How each theme is built and how it answers: its corners, and how a pressed button feels.
 * Pages and dialogs open the same way in every theme (src/styles/theme-motion.css).
 */
export type MotionId = 'still' | 'settle' | 'push';

/** Corner families for the colour presets. Identities bring their own `shape`. */
export type ShapeId = 'sharp' | 'crisp' | 'tailored' | 'soft';

export interface ThemeCharacter { motion: MotionId; shape?: ShapeId }

const SHAPES: Record<ShapeId, { xs: number; sm: number; md: number; lg: number; xl: number }> = {
  sharp: { xs: 0, sm: 2, md: 2, lg: 3, xl: 4 },
  crisp: { xs: 3, sm: 4, md: 6, lg: 8, xl: 10 },
  tailored: { xs: 6, sm: 8, md: 10, lg: 12, xl: 14 },
  soft: { xs: 6, sm: 8, md: 12, lg: 14, xl: 18 },
};

export const THEME_CHARACTERS: Record<string, ThemeCharacter> = {
  // Presets
  'obsidian-cobalt': { motion: 'settle', shape: 'tailored' },
  'obsidian-blue': { motion: 'settle', shape: 'crisp' },
  'night-summit': { motion: 'settle', shape: 'crisp' },
  'midnight-industrial': { motion: 'push', shape: 'sharp' },
  falcon: { motion: 'push', shape: 'sharp' },
  midnight: { motion: 'settle', shape: 'soft' },
  daylight: { motion: 'settle', shape: 'soft' },
  brutalist: { motion: 'push' },
  bluesky: { motion: 'settle', shape: 'soft' },
  'high-contrast-dark': { motion: 'still', shape: 'crisp' },
  'one-piece': { motion: 'settle', shape: 'crisp' },
  aot: { motion: 'push', shape: 'sharp' },
  peshmerga: { motion: 'settle', shape: 'sharp' },
  ukh: { motion: 'still', shape: 'crisp' },
  'midnight-cyber': { motion: 'push', shape: 'sharp' },
  'emerald-grandmaster': { motion: 'settle', shape: 'crisp' },
  'obsidian-amber': { motion: 'settle', shape: 'crisp' },
  'royal-amethyst': { motion: 'settle', shape: 'crisp' },
  'sunset-crimson': { motion: 'settle', shape: 'sharp' },
  'arctic-glacier': { motion: 'settle', shape: 'crisp' },
  'cyberpunk-matrix': { motion: 'push', shape: 'sharp' },
  'monochrome-slate': { motion: 'push', shape: 'sharp' },
  'midnight-indigo': { motion: 'settle', shape: 'crisp' },
  aurora: { motion: 'settle', shape: 'crisp' },
  sunset: { motion: 'settle', shape: 'soft' },
  ocean: { motion: 'settle', shape: 'soft' },
  forest: { motion: 'settle', shape: 'soft' },
  // Identities
  minimalism: { motion: 'still' },
  collage: { motion: 'push' },
  clay: { motion: 'push' },
  pixel: { motion: 'push' },
  editorial: { motion: 'still' },
  bohemian: { motion: 'settle' },
  'aurora-night': { motion: 'settle' },
  handwritten: { motion: 'still' },
  'brutal-bw': { motion: 'push' },
  'brutal-grey': { motion: 'push' },
  'brutal-orange': { motion: 'push' },
};

/** Custom themes and anything unknown. */
const FALLBACK: ThemeCharacter = { motion: 'settle', shape: 'crisp' };

export const characterOf = (themeId: string): ThemeCharacter => THEME_CHARACTERS[themeId] ?? FALLBACK;

/** The corner tokens of a preset; empty for themes that bring their own shape. */
export function shapeVars(themeId: string): Record<string, string> {
  const { shape } = characterOf(themeId);
  if (!shape) return {};
  return Object.fromEntries(Object.entries(SHAPES[shape]).map(([step, px]) => [`--ds-radius-${step}`, `${px}px`]));
}

let applied: string[] = [];

/** Puts a theme's character on <html>. Call before the identity layer, which may override the corners. */
export function applyCharacter(themeId: string): void {
  const root = document.documentElement;
  for (const name of applied) root.style.removeProperty(name);
  const vars = shapeVars(themeId);
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  applied = Object.keys(vars);
  root.setAttribute('data-motion', characterOf(themeId).motion);
}
