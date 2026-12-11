/**
 * Theme identities: eight art-directed looks that sit on top of the existing colour
 * engine (src/utils/themePresets.ts, src/utils/themeTokens.ts).
 *
 * An identity is the colour set the engine already understands (`ui`) plus what colours
 * alone cannot carry: typography, shape, elevation, motion, the chess board and pieces,
 * and a lazily loaded stylesheet of component treatments. Chess logic never reads this.
 */
import type { UITheme } from '../types/theme';
import type { BoardThemeId, PieceThemeId } from '../types/chess';

export type IdentityId =
  | 'minimalism' | 'collage' | 'clay' | 'pixel'
  | 'editorial' | 'bohemian' | 'aurora-night' | 'handwritten'
  | 'brutal-bw' | 'brutal-grey' | 'brutal-orange';

/** 'free' themes are open to everyone. 'pro' themes need a server-verified entitlement. */
export type Availability = 'free' | 'pro';

export interface IdentityTypography {
  /** Headings and large numbers. */
  display: string;
  /** Interface text and paragraphs. Always a legible face. */
  text: string;
  /** Chess notation, clocks and tabular data. */
  mono: string;
  /** Stylesheet that loads the web fonts, fetched only when the theme is first used. */
  fontsHref?: string;
}

export interface IdentityShape {
  xs: number; sm: number; md: number; lg: number; xl: number;
  /** Corner of buttons, inputs and chips. */
  control: number;
  /** Corner of cards, panels and sheets. */
  card: number;
}

export interface IdentityMotion {
  /** Milliseconds for fast, normal and slow transitions. */
  fast: number; normal: number; slow: number;
  ease: string;
}

export interface ThemeIdentity {
  id: IdentityId;
  /** Bumped when the look changes, so cached copies of remote assets are replaced. */
  version: number;
  name: string;
  tagline: string;
  description: string;
  availability: Availability;
  mode: 'light' | 'dark';
  /** Colours for the existing token engine, which checks contrast and derives every surface. */
  ui: UITheme;
  type: IdentityTypography;
  shape: IdentityShape;
  /** Box shadows, from resting to floating. */
  elevation: { sm: string; md: string; lg: string };
  motion: IdentityMotion;
  /** What the board and pieces use while this identity is applied. */
  chess: {
    boardTheme: BoardThemeId;
    pieceTheme: PieceThemeId;
    /** Colours of the board's feedback: last move, selected square, legal-move dot and capture ring, king in check. */
    markers: { last: string; selected: string; legal: string; check: string };
  };
  /** Six colours the Theme Studio card draws its preview from. */
  swatches: [string, string, string, string, string, string];
}

/** What the server catalog says about a theme. It can add themes and change availability. */
export interface CatalogEntry {
  id: string;
  version: number;
  name: string;
  description: string;
  availability: Availability;
  /** Where the theme's assets live (stylesheet, fonts), same-site or HTTPS. Optional for built-in themes. */
  assetsBase?: string;
  previewUrl?: string;
}
