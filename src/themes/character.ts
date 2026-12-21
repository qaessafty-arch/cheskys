/**
 * How each theme is built and how it answers: its corners and its motion.
 *
 * A theme is still at rest. It moves only when the player does something (opens a page or a
 * dialog, presses a button, picks a theme), once, for at most 400 ms, and it does so in its own
 * way. The movements themselves are in src/styles/theme-motion.css, keyed by `data-motion`.
 */
export type MotionId =
  | 'still' | 'settle' | 'shutter' | 'climb' | 'stoop' | 'cut' | 'stamp' | 'steps'
  | 'drop' | 'press' | 'rule' | 'unroll' | 'write' | 'drift' | 'tide' | 'gate' | 'sink';

/** Corner families for the colour presets. Identities bring their own `shape`. */
export type ShapeId = 'sharp' | 'crisp' | 'soft';

export interface ThemeCharacter { motion: MotionId; shape?: ShapeId }

const SHAPES: Record<ShapeId, { xs: number; sm: number; md: number; lg: number; xl: number }> = {
  sharp: { xs: 0, sm: 2, md: 2, lg: 3, xl: 4 },
  crisp: { xs: 3, sm: 4, md: 6, lg: 8, xl: 10 },
  soft: { xs: 6, sm: 8, md: 12, lg: 14, xl: 18 },
};

export const THEME_CHARACTERS: Record<string, ThemeCharacter> = {
  // Presets
  'obsidian-blue': { motion: 'settle', shape: 'crisp' },
  'night-summit': { motion: 'climb', shape: 'crisp' },
  'midnight-industrial': { motion: 'shutter', shape: 'sharp' },
  falcon: { motion: 'stoop', shape: 'sharp' },
  midnight: { motion: 'settle', shape: 'soft' },
  daylight: { motion: 'settle', shape: 'soft' },
  brutalist: { motion: 'stamp' },
  bluesky: { motion: 'drift', shape: 'soft' },
  'high-contrast-dark': { motion: 'still', shape: 'crisp' },
  'one-piece': { motion: 'tide', shape: 'crisp' },
  aot: { motion: 'gate', shape: 'sharp' },
  peshmerga: { motion: 'unroll', shape: 'sharp' },
  ukh: { motion: 'rule', shape: 'crisp' },
  'midnight-cyber': { motion: 'steps', shape: 'sharp' },
  'emerald-grandmaster': { motion: 'climb', shape: 'crisp' },
  'obsidian-amber': { motion: 'sink', shape: 'crisp' },
  'royal-amethyst': { motion: 'unroll', shape: 'crisp' },
  'sunset-crimson': { motion: 'sink', shape: 'sharp' },
  'arctic-glacier': { motion: 'drift', shape: 'crisp' },
  'cyberpunk-matrix': { motion: 'steps', shape: 'sharp' },
  'monochrome-slate': { motion: 'cut', shape: 'sharp' },
  'midnight-indigo': { motion: 'settle', shape: 'crisp' },
  aurora: { motion: 'drift', shape: 'crisp' },
  sunset: { motion: 'sink', shape: 'soft' },
  ocean: { motion: 'tide', shape: 'soft' },
  forest: { motion: 'climb', shape: 'soft' },
  // Identities
  minimalism: { motion: 'still' },
  collage: { motion: 'drop' },
  clay: { motion: 'press' },
  pixel: { motion: 'steps' },
  editorial: { motion: 'rule' },
  bohemian: { motion: 'unroll' },
  'aurora-night': { motion: 'drift' },
  handwritten: { motion: 'write' },
  'brutal-bw': { motion: 'cut' },
  'brutal-grey': { motion: 'cut' },
  'brutal-orange': { motion: 'cut' },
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

/**
 * Plays the open page's entrance again, so a newly chosen theme arrives in its own movement.
 * Turning the animation off and on in one frame restarts it; nothing is left running.
 */
export function replayEntrance(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-motion-hold', '');
  void root.offsetWidth; // apply the pause before lifting it
  root.removeAttribute('data-motion-hold');
}
