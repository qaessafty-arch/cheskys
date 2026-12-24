/**
 * The one way the app changes its theme.
 *
 * Every theme picker (the Themes room, the Shop, the header light/dark switch, the custom-theme
 * editor and account sync) goes through here, so a change is always saved on this device,
 * painted on the page, and handed back as one settings patch for the account. Previews paint
 * only and are undone with `restoreTheme`.
 */
import type { UITheme } from '../types/theme';
import type { AppSettings } from '../types/chess';
import { DEFAULT_THEME_ID, PRESET_THEMES, applyThemeToDOM, getActiveTheme, getSavedCustomThemes, setActiveThemeId } from '../utils/themePresets';
import { IDENTITIES } from './registry';
import { isLookLocked } from './lookLock';

export type ThemePatch = Partial<Pick<AppSettings, 'uiThemeId' | 'boardTheme' | 'pieceTheme'>>;

/** The theme with this id: a saved custom theme, a preset or an identity; Obsidian Blue when none matches. */
export function themeById(id: string | null | undefined): UITheme {
  if (id) {
    const custom = getSavedCustomThemes().find(t => t.id === id);
    if (custom) return custom;
    const preset = PRESET_THEMES.find(t => t.id === id);
    if (preset) return preset;
    const identity = IDENTITIES.find(i => i.id === id);
    if (identity) return identity.ui;
  }
  return PRESET_THEMES.find(t => t.id === DEFAULT_THEME_ID) ?? PRESET_THEMES[0];
}

/** Themes that bring their own board and pieces, as Settings has always paired them. */
const PAIRED: Record<string, Omit<ThemePatch, 'uiThemeId'>> = {
  brutalist: { boardTheme: 'brutalist' },
  aot: { boardTheme: 'aot', pieceTheme: 'aot' },
  ukh: { boardTheme: 'ukh', pieceTheme: 'ukh' },
  peshmerga: { boardTheme: 'peshmerga', pieceTheme: 'peshmerga' },
};

/** The settings a theme change writes: its id, plus the board and pieces that belong to it. */
export function themePatch(theme: UITheme, opts: { withBoard?: boolean } = {}): ThemePatch {
  const patch: ThemePatch = { uiThemeId: theme.id };
  if (opts.withBoard === false) return patch;
  const identity = IDENTITIES.find(i => i.id === theme.id);
  if (identity) return { ...patch, boardTheme: identity.chess.boardTheme, pieceTheme: identity.chess.pieceTheme };
  if (PAIRED[theme.id]) return { ...patch, ...PAIRED[theme.id] };
  if (theme.isCustom) return { ...patch, boardTheme: 'custom' as AppSettings['boardTheme'] };
  return patch;
}

/**
 * Makes a theme the active one: saved on this device and painted now. Returns the settings
 * patch to pass to `updateSettings`, which stamps it and syncs it to the account. During a game
 * nothing changes and the patch is empty.
 */
export function commitTheme(idOrTheme: string | UITheme, opts: { withBoard?: boolean } = {}): ThemePatch {
  if (isLookLocked()) return {};
  const theme = typeof idOrTheme === 'string' ? themeById(idOrTheme) : idOrTheme;
  setActiveThemeId(theme.id);
  applyThemeToDOM(theme);
  return themePatch(theme, opts);
}

/** Paints a theme without saving it (a preview). */
export function previewTheme(theme: UITheme): void {
  applyThemeToDOM(theme);
}

/** Paints the saved theme again, ending any preview. */
export function restoreTheme(): UITheme {
  const theme = getActiveTheme();
  applyThemeToDOM(theme);
  return theme;
}
