import type { PieceThemeId } from '../../types/chess';

/** How one side's 3D pieces are finished: colour and surface. */
export interface PieceFinish {
  color: string;
  roughness: number;
  metalness: number;
  clearcoat: number;
}

/**
 * The 3D board has one set of piece shapes; the chosen piece style sets their
 * colour and finish, so picking a style in Settings shows on the 3D board too.
 */
export const PIECE_LOOKS_3D: Record<PieceThemeId, { w: PieceFinish; b: PieceFinish }> = {
  // ivory and ebony, lacquered
  classic:      { w: { color: '#efe6d3', roughness: 0.34, metalness: 0, clearcoat: 0.7 }, b: { color: '#1b1918', roughness: 0.26, metalness: 0.08, clearcoat: 1 } },
  fide_3d:      { w: { color: '#efe6d3', roughness: 0.34, metalness: 0, clearcoat: 0.7 }, b: { color: '#1b1918', roughness: 0.26, metalness: 0.08, clearcoat: 1 } },
  alpha:        { w: { color: '#f4f1ea', roughness: 0.4, metalness: 0, clearcoat: 0.4 }, b: { color: '#26262a', roughness: 0.4, metalness: 0, clearcoat: 0.4 } },
  // Cheskys: pearl against deep blue
  obsidian:     { w: { color: '#e9eef7', roughness: 0.22, metalness: 0.05, clearcoat: 1 }, b: { color: '#14305e', roughness: 0.2, metalness: 0.25, clearcoat: 1 } },
  'one-piece':  { w: { color: '#e9eef7', roughness: 0.22, metalness: 0.05, clearcoat: 1 }, b: { color: '#14305e', roughness: 0.2, metalness: 0.25, clearcoat: 1 } },
  batman:       { w: { color: '#e9eef7', roughness: 0.22, metalness: 0.05, clearcoat: 1 }, b: { color: '#14305e', roughness: 0.2, metalness: 0.25, clearcoat: 1 } },
  // steel guards against bronze giants
  aot:          { w: { color: '#c9ced6', roughness: 0.3, metalness: 0.85, clearcoat: 0.3 }, b: { color: '#7a4a2a', roughness: 0.35, metalness: 0.8, clearcoat: 0.3 } },
  // sand and gold against olive
  peshmerga:    { w: { color: '#f3e6c4', roughness: 0.3, metalness: 0.15, clearcoat: 0.8 }, b: { color: '#3a4a2a', roughness: 0.3, metalness: 0.2, clearcoat: 0.8 } },
  // university: cream against navy with a gold sheen
  ukh:          { w: { color: '#f5efe0', roughness: 0.3, metalness: 0.1, clearcoat: 0.8 }, b: { color: '#1d2a55', roughness: 0.25, metalness: 0.35, clearcoat: 1 } },
  // glass: clear against violet
  crystal_neon: { w: { color: '#d8f3ff', roughness: 0.05, metalness: 0.1, clearcoat: 1 }, b: { color: '#5b2a9a', roughness: 0.05, metalness: 0.2, clearcoat: 1 } },
  neo:          { w: { color: '#eaf4ff', roughness: 0.18, metalness: 0.1, clearcoat: 1 }, b: { color: '#1f6fd1', roughness: 0.18, metalness: 0.2, clearcoat: 1 } },
  // carved wood: boxwood against walnut
  vintage:      { w: { color: '#d9b98a', roughness: 0.65, metalness: 0, clearcoat: 0.2 }, b: { color: '#5a3820', roughness: 0.6, metalness: 0, clearcoat: 0.2 } },
  // Kurdish figures: carved ivory-boxwood against dark walnut
  kurdish:      { w: { color: '#d8ba89', roughness: 0.52, metalness: 0, clearcoat: 0.25 }, b: { color: '#5a3823', roughness: 0.46, metalness: 0, clearcoat: 0.4 } },
  // pixel: flat, matte, bright
  pixel:        { w: { color: '#ffffff', roughness: 0.9, metalness: 0, clearcoat: 0 }, b: { color: '#2b2f45', roughness: 0.9, metalness: 0, clearcoat: 0 } },
};

/** Which shapes the 3D pieces take: the turned Staunton set, or the Kurdish figures. */
export type PieceShape = 'staunton' | 'kurdish';
export const pieceShapeFor = (theme: PieceThemeId | undefined): PieceShape => (theme === 'kurdish' ? 'kurdish' : 'staunton');

/** What the figures add to their side's wood: gilding, and how strongly the grain shows. */
export const FIGURE_FINISH = { w: { gold: '#b57a1e', grain: 0.12 }, b: { gold: '#d6a344', grain: 0.3 } };

/** The figures fill more of their square than the slim Staunton pieces. */
export const pieceScale = (shape: PieceShape): number => (shape === 'kurdish' ? 1 : 0.88);

/** The room a player gets until they choose one: the Kurdish set belongs on the Zagros terrace. */
export const defaultRoom = (theme: PieceThemeId | undefined) => (theme === 'kurdish' ? 'terrace' : 'library') as 'terrace' | 'library';

/** Staunton inlays contrast with the side. */
export function pieceTrim(color: 'w' | 'b') {
  return { accent: color === 'w' ? '#3a3128' : '#d2c5a4', felt: '#2a241e' };
}

/** How a piece stands: Staunton knights turn three-quarters; the figures face the opponent, turned
 * a little toward the player so faces and shields read. */
export function pieceYaw(shape: PieceShape, type: string, color: 'w' | 'b'): number {
  if (shape === 'kurdish') return color === 'w' ? Math.PI - Math.PI / 6 : -Math.PI / 6;
  if (type === 'n') return color === 'w' ? Math.PI / 4 : Math.PI + Math.PI / 4;
  return 0;
}

export function pieceLook3D(theme: PieceThemeId | undefined) {
  return PIECE_LOOKS_3D[theme ?? 'classic'] ?? PIECE_LOOKS_3D.classic;
}
