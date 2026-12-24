import type { AppSettings, BoardThemeId, PieceThemeId } from '../../types/chess';
import { WORLDS, type Finish, type Place, type World } from '../../next/arena/worlds';
import { boardLook, mixHex, type BoardLook } from '../../utils/boardPalette';
import type { PieceFinish } from './pieceLooks';

/**
 * The worlds of the 3D arena as rooms of this app: the player picks one beside the library or the
 * terrace, and it is built with their own board and pieces unless they ask for the world's.
 */
export type SpatialRoomId = NonNullable<AppSettings['spatialRoom']>;
export const WORLD_IDS: Place[] = WORLDS.map(w => w.place);
export const isWorldRoom = (id: string | null | undefined): id is Place => !!id && (WORLD_IDS as string[]).includes(id);

const SUITS: Partial<Record<BoardThemeId, Place>> = {
  ocean: 'frost', silver: 'frost', ukh: 'frost', 'apple-midnight': 'frost',
  batman: 'circuit', 'gotham-city': 'circuit', midnight: 'circuit', brutalist: 'circuit',
  aot: 'ember', 'wall-maria': 'ember',
};

/** Where the board stands until the player chooses: the Kurdish set on the Zagros terrace, wood in the salon, the rest where they suit. */
export function defaultRoom(pieces: PieceThemeId | undefined, board?: BoardThemeId): SpatialRoomId {
  if (pieces === 'kurdish' || board === 'kurdish') return 'terrace';
  if (!board) return 'arena';
  return SUITS[board] ?? (boardLook(board).grain === 'wood' ? 'salon' : 'arena');
}

const dark = (c: string, share: number) => mixHex(c, '#000000', share);
const pale = (c: string, share: number) => mixHex(c, '#ffffff', share);
const bright = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };

/** Night boards have two near-equal darks. By lamp light the pale one needs to be paler. */
function apart(look: BoardLook): BoardLook {
  let { light, dark: low } = look;
  for (let i = 0; i < 12 && bright(light) - bright(look.dark) < 0.33; i++) light = pale(light, 0.08);
  // Silver has two near-equal pales: there the dark one steps down.
  for (let i = 0; i < 12 && bright(light) * 0.64 - bright(low) * 0.7 < 0.15; i++) low = dark(low, 0.06);
  return { ...look, light, dark: low };
}

function tile(look: BoardLook, color: string, light: boolean): Finish {
  // The arena is lit far brighter than a flat board, so its stone starts darker.
  const base = dark(color, light ? 0.36 : bright(color) > 0.3 ? 0.3 : 0.05), veined = look.grain !== 'none';
  return {
    color: base, rough: Math.max(0.16, look.roughness * 0.55), metal: 0, coat: Math.max(0.3, look.clearcoat),
    grain: look.grain === 'wood' ? 'wood' : 'stone', vein: bright(base) > 0.3 ? dark(base, 0.35) : pale(base, 0.16),
    veinAmount: look.grain === 'wood' ? 0.5 : veined ? 0.55 : 0.18, veinScale: look.grain === 'wood' ? 3 : 0.9,
  };
}

function piece(f: PieceFinish, side: 'w' | 'b', w: World): Finish {
  const low = bright(f.color) < 0.3, wood = f.metalness === 0 && f.roughness >= 0.45 && f.roughness < 0.8;
  const color = low ? f.color : dark(f.color, 0.13);
  return {
    color, rough: Math.max(0.12, f.roughness), metal: f.metalness, coat: f.clearcoat,
    grain: wood ? 'wood' : 'stone', vein: low ? pale(color, 0.22) : dark(color, 0.4), veinAmount: f.roughness >= 0.85 ? 0 : wood ? 0.55 : 0.4, veinScale: wood ? 7 : 2,
    // Light along the outline, so dark pieces stand out from dark squares.
    rim: side === 'w' ? w.white.rim ?? '#ffffff' : pale(w.accent, 0.2), rimPower: low ? 0.85 : 0.25,
  };
}

/** `place` built with this board and these pieces. */
export function dressWorld(place: Place, board: BoardLook, set: { w: PieceFinish; b: PieceFinish }): World {
  const look = apart(board);
  const w = WORLDS.find(x => x.place === place)!;
  const line = bright(look.inlay) < 0.3 ? pale(look.inlay, 0.3) : look.inlay;
  return {
    ...w, light: tile(look, look.light, true), dark: tile(look, look.dark, false),
    frame: { ...w.frame, color: dark(look.frame, 0.25), metal: look.frameMetal * 0.6, grain: look.grain === 'wood' ? 'wood' : 'stone', vein: pale(dark(look.frame, 0.25), 0.1), veinAmount: 0.35, veinScale: look.grain === 'wood' ? 1.6 : 0.7 },
    white: piece(set.w, 'w', w), black: piece(set.b, 'b', w), edge: line, edgeGlow: Math.min(1.4, w.edgeGlow), polish: Math.min(0.3, w.polish),
  };
}

export const worldOf = (place: Place): World => WORLDS.find(x => x.place === place)!;
