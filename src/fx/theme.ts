// ThemeAnimationManager: how each theme looks and sounds when an event plays.
// A theme changes colours, materials, motion style and sound pack. It never changes what happens.

export type FxStyle = 'electric' | 'battlefield' | 'minimal' | 'royal' | 'neutral';
export type SoundPackId = 'obsidian' | 'peshmerga' | 'classic' | 'standard';

export interface FxThemeProfile {
  id: string;
  style: FxStyle;
  sound: SoundPackId;
  /** Main accent: rings, waves, highlights. */
  accent: string;
  /** Second accent: trails, fragments. */
  accent2: string;
  /** Warning colour for check and checkmate. */
  danger: string;
  /** Mercy light. */
  mercy: string;
  /** Draws and neutral outcomes. */
  neutral: string;
  /** Glow on the winning side's pieces. */
  victory: string;
  /** Board darkening colour. */
  shade: string;
  /** How the mated king goes down in an execution. */
  executionKing: 'shatter' | 'fall' | 'topple';
  /** Motion scale on top of the intensity setting: Classic stays restrained. */
  motion: number;
}

const OBSIDIAN: FxThemeProfile = {
  id: 'obsidian',
  style: 'electric',
  sound: 'obsidian',
  accent: '#3B9DFF',
  accent2: '#9AD4FF',
  danger: '#FF4D5E',
  mercy: '#BFE3FF',
  neutral: '#8FA8C8',
  victory: '#5CB8FF',
  shade: '#020611',
  executionKing: 'shatter',
  motion: 1,
};

const PESHMERGA: FxThemeProfile = {
  id: 'peshmerga',
  style: 'battlefield',
  sound: 'peshmerga',
  accent: '#E8B04B',
  accent2: '#FF7A2E',
  danger: '#E5372B',
  mercy: '#F4E3B5',
  neutral: '#B9A98A',
  victory: '#F2C14E',
  shade: '#120C05',
  executionKing: 'fall',
  motion: 1,
};

const CLASSIC: FxThemeProfile = {
  id: 'classic',
  style: 'minimal',
  sound: 'classic',
  accent: '#D9C7A0',
  accent2: '#F5EBD6',
  danger: '#C2413A',
  mercy: '#FFF6E0',
  neutral: '#BDB5A6',
  victory: '#E7D3A3',
  shade: '#0B0906',
  executionKing: 'topple',
  motion: 0.55,
};

const STANDARD: FxThemeProfile = {
  id: 'standard',
  style: 'neutral',
  sound: 'standard',
  accent: '#6EA8FF',
  accent2: '#C8DCFF',
  danger: '#FF453A',
  mercy: '#FFF4D6',
  neutral: '#A7B0BE',
  victory: '#FFD60A',
  shade: '#05070C',
  executionKing: 'topple',
  motion: 0.85,
};

/** Board themes with their own look; the rest use the standard profile tinted by the board's own colour. */
const BY_BOARD: Record<string, Partial<FxThemeProfile> & { base: FxThemeProfile }> = {
  cobalt: { base: OBSIDIAN },
  'obsidian-blue': { base: OBSIDIAN },
  obsidian: { base: OBSIDIAN },
  peshmerga: { base: PESHMERGA },
  classic: { base: CLASSIC },
  wood: { base: CLASSIC, accent: '#E2B77A' },
  'natural-wood': { base: CLASSIC, accent: '#E2B77A' },
  marble: { base: CLASSIC, accent: '#E9E4DA', accent2: '#FFFFFF' },
  ivory: { base: CLASSIC, accent: '#EFE6CF' },
  brutalist: { base: CLASSIC, accent: '#F2F2F2', accent2: '#FFFFFF', danger: '#FF3B30', motion: 0.5 },
  aot: { base: PESHMERGA, accent: '#7FB069', accent2: '#C9E4A8', victory: '#9BD47A', executionKing: 'fall' },
  'wall-maria': { base: PESHMERGA, accent: '#B59B6A', executionKing: 'fall' },
  batman: { base: STANDARD, accent: '#FFD400', accent2: '#FFF3A3', victory: '#FFD400', shade: '#000000', style: 'royal' },
  'gotham-city': { base: STANDARD, accent: '#FFD400', accent2: '#FFF3A3', victory: '#FFD400', shade: '#000000', style: 'royal' },
  'one-piece': { base: STANDARD, accent: '#5CC8C0', accent2: '#C9F2EE', victory: '#FFCF5A', style: 'royal' },
  ukh: { base: STANDARD, accent: '#C9A227', accent2: '#F3E2A3', victory: '#C9A227', style: 'royal' },
  premium: { base: STANDARD, accent: '#D4AF37', accent2: '#F6E7B0', victory: '#D4AF37', style: 'royal' },
  emerald: { base: STANDARD, accent: '#34D399', accent2: '#A7F3D0', victory: '#34D399' },
  ocean: { base: STANDARD, accent: '#38BDF8', accent2: '#BAE6FD', victory: '#38BDF8' },
  midnight: { base: OBSIDIAN, accent: '#60A5FA', accent2: '#BFDBFE', victory: '#93C5FD', style: 'neutral' },
  'apple-midnight': { base: STANDARD, accent: '#0A84FF', accent2: '#64D2FF', victory: '#30D158', motion: 0.75 },
  titanium: { base: STANDARD, accent: '#C7C7CC', accent2: '#F2F2F7', victory: '#E5E5EA', motion: 0.75 },
  silver: { base: STANDARD, accent: '#D1D5DB', accent2: '#F9FAFB', victory: '#E5E7EB', motion: 0.75 },
};

/**
 * The profile for a board theme. With theme effects off every theme uses the standard
 * profile (same events and timing, plain colours and the standard sound pack).
 */
export function fxThemeFor(boardTheme: string | undefined, themeEffects = true): FxThemeProfile {
  if (!themeEffects) return STANDARD;
  const entry = boardTheme ? BY_BOARD[boardTheme] : undefined;
  if (!entry) return STANDARD;
  const { base, ...over } = entry;
  return { ...base, ...over, id: boardTheme! };
}

export const FX_PROFILES = { obsidian: OBSIDIAN, peshmerga: PESHMERGA, classic: CLASSIC, standard: STANDARD };
