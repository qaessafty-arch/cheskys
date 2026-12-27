/**
 * The semantic design tokens every theme is rendered through.
 *
 * A theme (preset or custom) supplies a handful of colours: page, card,
 * text, accent. From them this derives the complete token set the interface
 * reads (`--ds-*`, with `--color-*` aliases), and guarantees readability:
 * text, muted text, coloured text, button labels, borders of controls and the
 * focus ring each meet WCAG 2.2 AA against the surfaces they sit on. When a
 * colour has to move to get there, it moves the smallest amount along
 * lightness (hue kept) and the move is reported, so nothing is changed
 * silently: the editor shows it and the presets are tested not to need it.
 */
import { UITheme } from '../types/theme';
import {
  RGBA, composite, contrast, contrastOn, ensureContrast, hslToRgb, mix, parseColor, readableOn, rgbToHsl, toHex, luminance,
} from './colorMath';

export type ThemeMode = 'dark' | 'light';

/** The standard thresholds (WCAG 2.2 AA). */
export const MIN_TEXT = 4.5;
export const MIN_LARGE_TEXT = 3;
export const MIN_GRAPHIC = 3;

export interface ContrastCheck {
  id: string;
  label: string;
  fg: string;
  bg: string;
  ratio: number;
  min: number;
  pass: boolean;
}

export interface Adjustment {
  token: string;
  label: string;
  from: string;
  to: string;
  reason: string;
}

export interface ThemeTokens {
  mode: ThemeMode;
  /** False when a custom page colour replaced the theme's own cards and text. */
  ownSurfaces: boolean;
  /** CSS custom properties to set on :root. */
  vars: Record<string, string>;
  /** Checks of the final tokens; every one passes. */
  checks: ContrastCheck[];
  /** The theme's own colours that had to move, and why. Empty when the theme was readable as written. */
  adjustments: Adjustment[];
  /** Checks of the colours as the theme wrote them, before any correction. */
  rawChecks: ContrastCheck[];
}

const WHITE: RGBA = { r: 255, g: 255, b: 255, a: 1 };
const BLACK: RGBA = { r: 0, g: 0, b: 0, a: 1 };
const INK: RGBA = { r: 11, g: 11, b: 15, a: 1 };

const rgbaStr = (c: RGBA, a: number) => `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${Number(a.toFixed(3))})`;
const fixed = (n: number) => Number(n.toFixed(2));

/** Categorical colours, as fills; the first of each pair is for dark mode. */
const CATEGORY_BASE: Record<string, [string, string]> = {
  red: ['#ff6b61', '#d92d20'],
  orange: ['#ff9f0a', '#c2570c'],
  yellow: ['#ffd60a', '#a16207'],
  green: ['#34d97b', '#1a8a43'],
  mint: ['#63e6e2', '#0b7f78'],
  cyan: ['#64d2ff', '#0a6c9c'],
  blue: ['#0a84ff', '#0060df'],
  // No purple anywhere: indigo and purple utilities become the brand blues (as in Obsidian Blue)
  indigo: ['#49A5FF', '#2878DB'],
  purple: ['#49A5FF', '#193B65'],
  pink: ['#ff6b95', '#c42a5a'],
};
export const CATEGORY_NAMES = Object.keys(CATEGORY_BASE);

function opaque(input: string, over: RGBA, fallback: RGBA): RGBA {
  const c = parseColor(input);
  if (!c) return fallback;
  return c.a < 1 ? composite(c, over) : c;
}

const labelOf = (id: string) => id;

export interface DeriveOptions {
  /** A page colour that replaces the theme's own (a custom background); text and surfaces adapt to it. */
  background?: string;
  /** Further colours the page text must also read on (the far end of a gradient). */
  extraBackgrounds?: string[];
  /** The page colour was chosen to go behind the theme's own cards: keep them, and its accent, when it is as dark as the theme's page. */
  keepSurfaces?: boolean;
}

export function deriveTokens(base: UITheme, options: DeriveOptions = {}): ThemeTokens {
  // A custom page colour replaces the theme's page, cards and text together: its cards and text
  // were chosen for the theme's own page and would not read on the new one
  let theme: UITheme = base;
  const asked = options.background ? parseColor(options.background) : null;
  const ownPage = parseColor(base.colors.appBg);
  const pageOnly = !!(options.keepSurfaces && base.exact && asked && ownPage && luminance(asked) <= luminance(ownPage));
  if (pageOnly) {
    theme = { ...base, colors: { ...base.colors, appBg: options.background! } };
  } else if (options.background) {
    const page = parseColor(options.background) ?? BLACK;
    const pageText = readableOn(page, WHITE, INK);
    theme = {
      ...base,
      colors: {
        ...base.colors,
        appBg: options.background,
        cardBg: 'rgba(0, 0, 0, 0)',
        panelBg: 'rgba(0, 0, 0, 0)',
        textMain: toHex(pageText),
        textMuted: toHex(ensureContrast(mix(pageText, page, 0.28), page, MIN_TEXT)),
        cardBorder: rgbaStr(pageText, 0.16),
      },
    };
  }
  const c = theme.colors;
  const adjustments: Adjustment[] = [];
  const checks: ContrastCheck[] = [];
  const rawChecks: ContrastCheck[] = [];

  const pushCheck = (list: ContrastCheck[], id: string, label: string, fg: RGBA, bg: RGBA, min: number) => {
    const ratio = fixed(contrastOn(fg, bg));
    list.push({ id, label, fg: toHex(fg.a < 1 ? composite(fg, bg) : fg), bg: toHex(bg), ratio, min, pass: ratio >= min });
  };

  // Page, surfaces
  const bg = opaque(c.appBg, BLACK, BLACK);
  const surfaceRaw = opaque(c.cardBg, bg, bg);
  const rawText = opaque(c.textMain, surfaceRaw, WHITE);
  // The mode follows the theme's own text: light text on a darker page is a dark theme
  const mode: ThemeMode = luminance(rawText) > luminance(bg) ? 'dark' : 'light';
  const toward = mode === 'dark' ? rawText : rawText; // surfaces step toward the text colour
  // A card must stand apart from the page it sits on; a near-transparent card colour does not
  const lifted = mode === 'dark' ? mix(bg, rawText, 0.05) : mix(bg, WHITE, 0.6);
  const surface = contrast(surfaceRaw, bg) < 1.06 ? lifted : surfaceRaw;
  const exact = options.background && !pageOnly ? undefined : theme.exact;
  const given = (value: string | undefined, worked: RGBA) => (value ? opaque(value, bg, worked) : worked);
  const surface2 = given(exact?.surface2, mix(surface, toward, 0.06));
  const elevated = given(exact?.elevated, mode === 'dark' ? mix(surface, toward, 0.1) : mix(surface, WHITE, 0.6));
  const raised = given(exact?.raised, mix(surface, toward, 0.14));
  const mid = given(exact?.mid, mix(surface, toward, 0.22));
  const panel = opaque(c.panelBg, bg, surface);
  // Everything text can sit on: the page, cards, raised cards and the darker pills and hover fills
  const extra = (options.extraBackgrounds ?? []).map(b => opaque(b, BLACK, bg));
  const grounds = [bg, surface, surface2, elevated, raised, ...extra];
  // An exact theme has no surface lighter than its own `mid`; the others are held to a worked-out one
  const strongGrounds = [...grounds, ...extra, exact ? mid : mix(surface, toward, 0.26)];

  // Text
  const adjust = (token: string, label: string, raw: RGBA, fixedColor: RGBA, reason: string) => {
    if (toHex(raw) !== toHex(fixedColor)) adjustments.push({ token, label, from: toHex(raw), to: toHex(fixedColor), reason });
  };
  const text = ensureContrast(rawText, strongGrounds, MIN_TEXT);
  adjust('--ds-text', 'Main text', rawText, text, `Needed at least ${MIN_TEXT}:1 against the page and cards.`);
  const mutedRaw = opaque(c.textMuted, surface, rawText);
  const text2 = ensureContrast(mutedRaw, strongGrounds, MIN_TEXT);
  adjust('--ds-text-2', 'Secondary text', mutedRaw, text2, `Needed at least ${MIN_TEXT}:1 against the page and cards.`);
  const text3 = ensureContrast(given(exact?.textFaint, mix(text2, bg, 0.22)), grounds, MIN_TEXT);

  // Accent colours
  const accentRaw = opaque(c.primary, bg, parseColor('#0a84ff')!);
  const accent2Raw = opaque(c.secondary, bg, accentRaw);
  const accentGrounds = [bg, surface];
  // Accent colours are used as text as often as as fills (links, active tabs, numbers),
  // so the accent itself must read as text (4.5:1) on the page and cards
  const accentMin = MIN_TEXT;
  const asFill = (raw: RGBA, token: string, label: string) => {
    // a fill that reads as text against the page and cards, and under a readable label
    let fill = ensureContrast(raw, grounds, accentMin);
    let on = readableOn(fill, WHITE, INK);
    if (contrast(on, fill) < MIN_TEXT) {
      const [h, s, l] = rgbToHsl(fill);
      // move toward the lightness the label needs, keeping the 3:1 against the page when possible
      const dir = on === WHITE ? -1 : 1;
      for (let step = 1; step <= 60; step++) {
        const cand = hslToRgb(h, s, Math.min(1, Math.max(0, l + dir * step / 100)));
        const o = readableOn(cand, WHITE, INK);
        if (contrast(o, cand) >= MIN_TEXT) { fill = cand; on = o; break; }
      }
    }
    adjust(token, label, raw, fill, `Used as text and as a button fill: needed at least ${MIN_TEXT}:1 against the page and cards, with a readable label on it.`);
    // as text it also sits on its own faint tint (selected rows, badges)
    const asText = ensureContrast(fill, [...grounds, mix(surface, fill, 0.3)], MIN_TEXT);
    return { fill, on, asText };
  };
  /** A fill the theme named itself: kept as it is, moved only if a white label would not read on it. */
  const asSolid = (raw: RGBA, ink: string) => {
    const fill = ensureContrast(raw, WHITE, MIN_TEXT);
    adjust('--ds-accent', 'Accent', raw, fill, `A white label on it needed at least ${MIN_TEXT}:1.`);
    return { fill, on: WHITE, asText: ensureContrast(opaque(ink, bg, raw), [...grounds, mix(surface, fill, 0.3)], MIN_TEXT) };
  };
  const accent = exact ? asSolid(accentRaw, exact.accentText) : asFill(accentRaw, '--ds-accent', 'Accent');
  const accent2 = asFill(accent2Raw, '--ds-accent-2', 'Second accent');
  const accentHover = exact ? opaque(exact.accentHover, bg, accent.fill) : mode === 'dark' ? mix(accent.fill, WHITE, 0.14) : mix(accent.fill, BLACK, 0.12);

  // Categorical colours. As with the accent, a colour is used as text as often as a
  // fill, so each one reads as text (4.5:1) on the page, cards and on the faint
  // tint of any other category colour, with a readable label colour for use as a fill.
  const categoryBase = (name: string) => (theme.categoryColors?.[name as keyof NonNullable<UITheme['categoryColors']>] ?? CATEGORY_BASE[name])[mode === 'dark' ? 0 : 1];
  const tintGrounds = [
    ...CATEGORY_NAMES.map(n => mix(surface, parseColor(categoryBase(n))!, 0.3)),
    mix(surface, accent.fill, 0.3),
    mix(surface, accent2.fill, 0.3),
  ];
  const category: Record<string, { fill: RGBA; text: RGBA; on: RGBA }> = {};
  for (const name of CATEGORY_NAMES) {
    if (name === 'blue') {
      category[name] = { fill: accent.fill, text: accent.asText, on: accent.on };
      continue;
    }
    const base = parseColor(categoryBase(name))!;
    let fill = ensureContrast(base, [...grounds, ...tintGrounds], MIN_TEXT);
    let on = readableOn(fill, WHITE, INK);
    if (contrast(on, fill) < MIN_TEXT) {
      const [h, s, l] = rgbToHsl(fill);
      const dir = on === WHITE ? -1 : 1;
      for (let step = 1; step <= 60; step++) {
        const cand = hslToRgb(h, s, Math.min(1, Math.max(0, l + dir * step / 100)));
        const o = readableOn(cand, WHITE, INK);
        if (contrast(o, cand) >= MIN_TEXT) { fill = cand; on = o; break; }
      }
    }
    category[name] = { fill, text: ensureContrast(fill, [...grounds, ...tintGrounds], MIN_TEXT), on };
  }

  // Borders: a quiet divider, and a control outline that reads (3:1) for fields and switches
  const borderRaw = parseColor(c.cardBorder);
  const dividerBase = borderRaw && borderRaw.a > 0 ? { ...borderRaw, a: 1 } : text;
  const dividerAlpha = borderRaw && borderRaw.a > 0 ? Math.min(0.28, Math.max(0.1, borderRaw.a)) : 0.12;
  const controlBorder = ensureContrast(mix(surface, text, 0.5), [surface, bg], MIN_GRAPHIC);

  // Focus: the accent when it reads against both page and card, otherwise the text colour
  const focus = exact ? accent.asText : contrast(accent.fill, surface) >= MIN_GRAPHIC && contrast(accent.fill, bg) >= MIN_GRAPHIC ? accent.fill : text;

  // Board overlays
  const boardLight = opaque(c.boardLight || '#eeeed2', bg, WHITE);
  const boardDark = opaque(c.boardDark || '#769656', bg, BLACK);

  const vars: Record<string, string> = {
    '--ds-bg': toHex(bg),
    // The bars that stay on screen while the page scrolls under them: always a solid colour
    '--ds-bg-deep': toHex(mode === 'dark' ? mix(bg, BLACK, 0.35) : surface),
    '--ds-surface': toHex(surface),
    '--ds-surface-2': toHex(surface2),
    '--ds-elevated': toHex(elevated),
    '--ds-raised': toHex(raised),
    '--ds-mid': toHex(mid),
    '--ds-panel': toHex(panel),
    '--ds-text': toHex(text),
    '--ds-text-2': toHex(text2),
    '--ds-text-3': toHex(text3),
    '--ds-text-disabled': rgbaStr(text, 0.4),
    '--ds-ink': toHex(mode === 'dark' ? INK : text),
    '--ds-border': rgbaStr(dividerBase, dividerAlpha),
    '--ds-border-strong': rgbaStr(dividerBase, Math.min(0.4, dividerAlpha + 0.1)),
    '--ds-control-border': toHex(controlBorder),
    '--ds-fill': rgbaStr(text, mode === 'dark' ? 0.07 : 0.05),
    '--ds-fill-hover': rgbaStr(text, mode === 'dark' ? 0.12 : 0.09),
    '--ds-disabled-bg': rgbaStr(text, 0.06),
    '--ds-accent': toHex(accent.fill),
    '--ds-accent-hover': toHex(accentHover),
    '--ds-accent-soft': rgbaStr(accent.fill, mode === 'dark' ? 0.18 : 0.12),
    '--ds-accent-text': toHex(accent.asText),
    '--ds-on-accent': toHex(accent.on),
    '--ds-accent-2': toHex(accent2.fill),
    '--ds-accent-2-text': toHex(accent2.asText),
    '--ds-on-accent-2': toHex(accent2.on),
    ...(exact && { '--ds-accent-ink': toHex(accent.asText) }),
    '--ds-focus': toHex(focus),
    '--ds-overlay': mode === 'dark' ? 'rgba(0, 0, 0, 0.62)' : 'rgba(10, 12, 20, 0.4)',
    '--ds-material': rgbaStr(panel, 0.96),
    '--ds-shadow-sm': mode === 'dark' ? '0 1px 2px rgba(0, 0, 0, 0.4)' : '0 1px 2px rgba(0, 0, 0, 0.08)',
    // Short, close shadows: panels lie on the page, only dialogs lift off it
    '--ds-shadow': mode === 'dark' ? '0 2px 0 rgba(0, 0, 0, 0.4)' : '0 2px 0 rgba(0, 0, 0, 0.08)',
    '--ds-shadow-lg': mode === 'dark' ? '0 3px 0 rgba(0, 0, 0, 0.45), 0 8px 16px rgba(0, 0, 0, 0.3)' : '0 3px 0 rgba(0, 0, 0, 0.1), 0 8px 16px rgba(0, 0, 0, 0.08)',
    '--ds-board-light': toHex(boardLight),
    '--ds-board-dark': toHex(boardDark),
    '--ds-board-last': mode === 'dark' ? 'rgba(255, 214, 10, 0.42)' : 'rgba(255, 190, 0, 0.5)',
    '--ds-board-legal': 'rgba(10, 10, 12, 0.34)',
    '--ds-board-check': toHex(category.red.fill),
  };
  for (const name of CATEGORY_NAMES) {
    vars[`--ds-c-${name}`] = toHex(category[name].fill);
    vars[`--ds-c-${name}-text`] = toHex(category[name].text);
    vars[`--ds-c-${name}-on`] = toHex(category[name].on);
  }
  vars['--ds-success'] = vars['--ds-c-green-text'];
  vars['--ds-warning'] = vars['--ds-c-orange-text'];
  vars['--ds-danger'] = vars['--ds-c-red-text'];
  vars['--ds-info'] = vars['--ds-c-cyan-text'];
  vars['--ds-success-text'] = vars['--ds-c-green-text'];
  vars['--ds-warning-text'] = vars['--ds-c-orange-text'];
  vars['--ds-danger-text'] = vars['--ds-c-red-text'];
  vars['--ds-info-text'] = vars['--ds-c-cyan-text'];

  // Semantic aliases: the names the design brief asks for
  const alias: Record<string, string> = {
    '--color-background': '--ds-bg',
    '--color-background-secondary': '--ds-surface-2',
    '--color-surface': '--ds-surface',
    '--color-surface-elevated': '--ds-elevated',
    '--color-text-primary': '--ds-text',
    '--color-text-secondary': '--ds-text-2',
    '--color-text-muted': '--ds-text-3',
    '--color-accent': '--ds-accent',
    '--color-accent-secondary': '--ds-accent-2',
    '--color-border': '--ds-border',
    '--color-border-control': '--ds-control-border',
    '--color-success': '--ds-success',
    '--color-warning': '--ds-warning',
    '--color-danger': '--ds-danger',
    '--color-info': '--ds-info',
    '--color-focus': '--ds-focus',
    '--color-overlay': '--ds-overlay',
    '--color-modal': '--ds-panel',
  };
  for (const [k, v] of Object.entries(alias)) vars[k] = `var(${v})`;

  if (exact?.vars) Object.assign(vars, exact.vars);

  // Checks of the final tokens
  const T = (id: string) => parseColor(vars[id])!;
  pushCheck(checks, 'text-bg', 'Main text on the page', text, bg, MIN_TEXT);
  pushCheck(checks, 'text-surface', 'Main text on cards', text, surface, MIN_TEXT);
  pushCheck(checks, 'text-elevated', 'Main text on raised cards', text, elevated, MIN_TEXT);
  pushCheck(checks, 'text2-surface', 'Secondary text on cards', text2, surface, MIN_TEXT);
  pushCheck(checks, 'text3-surface', 'Muted text on cards', text3, surface, MIN_TEXT);
  pushCheck(checks, 'accent-text', 'Accent-coloured text on cards', accent.asText, surface, MIN_TEXT);
  pushCheck(checks, 'accent-label', 'Button label on the accent', accent.on, accent.fill, MIN_TEXT);
  if (!theme.outlined) pushCheck(checks, 'accent-graphic', 'Accent against the page', accent.fill, bg, MIN_GRAPHIC);
  pushCheck(checks, 'control-border', 'Field and switch outlines', controlBorder, surface, MIN_GRAPHIC);
  pushCheck(checks, 'focus', 'Focus ring', focus, surface, MIN_GRAPHIC);
  pushCheck(checks, 'success-text', 'Success text', T('--ds-success-text'), surface, MIN_TEXT);
  pushCheck(checks, 'warning-text', 'Warning text', T('--ds-warning-text'), surface, MIN_TEXT);
  pushCheck(checks, 'danger-text', 'Error text', T('--ds-danger-text'), surface, MIN_TEXT);

  // The same on the colours as written
  const rawAccentFill = accentRaw;
  pushCheck(rawChecks, 'text-bg', 'Main text on the page', rawText, bg, MIN_TEXT);
  pushCheck(rawChecks, 'text-surface', 'Main text on cards', rawText, surface, MIN_TEXT);
  pushCheck(rawChecks, 'text2-surface', 'Secondary text on cards', mutedRaw, surface, MIN_TEXT);
  // The accent as text must read on the page and every card tone, so check against the weakest of them
  const rawInk = exact ? opaque(exact.accentText, bg, accentRaw) : accentRaw;
  const weakest = grounds.reduce((w, g) => (contrast(rawInk, g) < contrast(rawInk, w) ? g : w), grounds[0]);
  pushCheck(rawChecks, 'accent-text', 'Accent-coloured text on cards', rawInk, weakest, MIN_TEXT);
  pushCheck(rawChecks, 'accent-label', 'Button label on the accent', readableOn(rawAccentFill, WHITE, INK), rawAccentFill, MIN_TEXT);
  if (!theme.outlined) pushCheck(rawChecks, 'accent-graphic', 'Accent against the page', rawAccentFill, bg, MIN_GRAPHIC);
  void labelOf;

  return { mode, ownSurfaces: !options.background || pageOnly, vars, checks, adjustments, rawChecks };
}

/** Sets the derived tokens on an element (the document root). */
export function applyTokens(root: HTMLElement, tokens: ThemeTokens) {
  for (const [k, v] of Object.entries(tokens.vars)) root.style.setProperty(k, v);
}

/** The inline style that scopes a theme's tokens to a preview box. */
export function tokensToStyle(tokens: ThemeTokens): Record<string, string> {
  return { ...tokens.vars, colorScheme: tokens.mode };
}
