export interface UITheme {
  id: string;
  name: string;
  description: string;
  isCustom?: boolean;
  /** The theme draws boundaries with thick outlines, so its accent colour need not stand out from the page by itself. */
  outlined?: boolean;
  category?: 'vibrant' | 'nature' | 'luxury' | 'dark' | 'custom';
  colors: {
    primary: string; // e.g. '#3b82f6'
    primaryHover: string; // e.g. '#2563eb'
    secondary: string; // e.g. '#a855f7'
    accentGlow: string; // e.g. 'rgba(59, 130, 246, 0.35)'
    appBg: string; // e.g. '#0a0a0c'
    mesh1: string; // e.g. 'rgba(59, 130, 246, 0.18)'
    mesh2: string; // e.g. 'rgba(139, 92, 246, 0.18)'
    mesh3: string; // e.g. 'rgba(236, 72, 153, 0.14)'
    cardBg: string; // e.g. 'rgba(255, 255, 255, 0.06)'
    cardBorder: string; // e.g. 'rgba(255, 255, 255, 0.12)'
    cardHoverBg: string; // e.g. 'rgba(255, 255, 255, 0.1)'
    cardHoverBorder: string; // e.g. 'rgba(255, 255, 255, 0.22)'
    panelBg: string; // e.g. 'rgba(15, 18, 28, 0.75)'
    textMain: string; // e.g. '#f8fafc'
    textMuted: string; // e.g. 'rgba(255, 255, 255, 0.6)'
    boardLight?: string; // e.g. '#eeeed2'
    boardDark?: string; // e.g. '#769656'
    boardBorder?: string; // e.g. '#4a6333'
  };
  backgroundImage?: string;
  /**
   * A theme designed as a full system names its surfaces and its button colour instead of having them
   * worked out from the page colour. `accent` is then used only as a fill, under a white label;
   * accent-coloured words and icons use `accentText`. Contrast is still checked and corrected.
   */
  exact?: {
    surface2: string; elevated: string; raised: string; mid: string;
    accent: string; accentHover: string; accentText: string; textFaint: string;
    /** Extra design tokens, set as written. */
    vars?: Record<string, string>;
  };
  /**
   * Replaces the standard category colours (the ones Tailwind colour classes map to), as
   * [dark mode, light mode]. Obsidian Blue uses it to turn purple and indigo into its blues
   * and to set its own success, warning and danger colours.
   */
  categoryColors?: Partial<Record<'red' | 'orange' | 'yellow' | 'green' | 'mint' | 'cyan' | 'blue' | 'indigo' | 'purple' | 'pink', [string, string]>>;
}

export type CustomThemeInput = Omit<UITheme, 'id' | 'isCustom'>;
