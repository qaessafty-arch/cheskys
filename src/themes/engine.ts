/**
 * Applies a theme identity on top of the colour engine.
 *
 * Colours are applied by applyThemeToDOM (src/utils/themePresets.ts). That function calls
 * applyIdentityLayer last, which sets what colours cannot carry: fonts, corner radii,
 * elevation and motion as CSS custom properties, plus a data-identity attribute that
 * scopes the identity's stylesheet. Switching is a handful of property writes on <html>,
 * with no React re-render and no page reload. Fonts and the stylesheet are fetched the
 * first time an identity is used, never at startup.
 */
import { identityById } from './registry';
import type { IdentityId, ThemeIdentity } from './types';

const STYLESHEETS: Record<IdentityId, () => Promise<unknown>> = {
  minimalism: () => import('./identities/minimalism.css'),
  collage: () => import('./identities/collage.css'),
  clay: () => import('./identities/clay.css'),
  pixel: () => import('./identities/pixel.css'),
  editorial: () => import('./identities/editorial.css'),
  bohemian: () => import('./identities/bohemian.css'),
  'aurora-night': () => import('./identities/aurora.css'),
  handwritten: () => import('./identities/handwritten.css'),
  'brutal-bw': () => import('./identities/brutal.css'),
  'brutal-grey': () => import('./identities/brutal.css'),
  'brutal-orange': () => import('./identities/brutal.css'),
};

let appliedVars: string[] = [];
const loadedSheets = new Set<IdentityId>();
const fontLinks = new Map<string, 'loading' | 'ready' | 'failed'>();

/** The CSS custom properties an identity sets. Pure, so it can be tested without a DOM. */
export function identityVars(identity: ThemeIdentity): Record<string, string> {
  const { shape, type, elevation, motion, chess } = identity;
  return {
    '--ds-font-display': type.display,
    '--ds-font-text': type.text,
    '--ds-font-mono': type.mono,
    '--ds-radius-xs': `${shape.xs}px`,
    '--ds-radius-sm': `${shape.sm}px`,
    '--ds-radius-md': `${shape.md}px`,
    '--ds-radius-lg': `${shape.lg}px`,
    '--ds-radius-xl': `${shape.xl}px`,
    '--ds-radius-control': `${shape.control}px`,
    '--ds-radius-card': `${shape.card}px`,
    '--ds-shadow-sm': elevation.sm,
    '--ds-shadow': elevation.md,
    '--ds-shadow-lg': elevation.lg,
    '--ds-duration-fast': `${motion.fast}ms`,
    '--ds-duration': `${motion.normal}ms`,
    '--ds-duration-slow': `${motion.slow}ms`,
    '--ds-ease': motion.ease,
    '--ds-ease-out': motion.ease,
    '--ds-board-last': chess.markers.last,
    '--ds-board-selected': chess.markers.selected,
    '--ds-board-legal': chess.markers.legal,
    '--ds-board-check': chess.markers.check,
  };
}

/** Loads an identity's web fonts once. Resolves false if they cannot be fetched (the stack falls back to system fonts). */
export function ensureFonts(identity: ThemeIdentity): Promise<boolean> {
  const href = identity.type.fontsHref;
  if (!href || typeof document === 'undefined') return Promise.resolve(true);
  const known = fontLinks.get(href);
  if (known === 'ready') return Promise.resolve(true);
  return new Promise(resolve => {
    if (known === 'loading') { resolve(true); return; }
    fontLinks.set(href, 'loading');
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.setAttribute('data-identity-fonts', identity.id);
    link.onload = () => { fontLinks.set(href, 'ready'); resolve(true); };
    link.onerror = () => { fontLinks.delete(href); link.remove(); resolve(false); };
    document.head.appendChild(link);
  });
}

/** Loads an identity's stylesheet once. */
export async function ensureStylesheet(id: IdentityId): Promise<boolean> {
  if (loadedSheets.has(id)) return true;
  try {
    await STYLESHEETS[id]();
    loadedSheets.add(id);
    return true;
  } catch {
    return false;
  }
}

/** Sets or clears the identity layer for a theme id. Safe to call for any theme id. */
export function applyIdentityLayer(themeId: string): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const name of appliedVars) root.style.removeProperty(name);
  appliedVars = [];
  const identity = identityById(themeId);
  if (!identity) {
    root.removeAttribute('data-identity');
    return;
  }
  const vars = identityVars(identity);
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  appliedVars = Object.keys(vars);
  root.setAttribute('data-identity', identity.id);
  // Fetched on first use; the first frame already has the colours, shape and motion.
  void ensureStylesheet(identity.id);
  void ensureFonts(identity);
}
