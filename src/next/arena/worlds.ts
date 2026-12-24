import type { SoundPackId } from '../../fx/theme';

/** How a surface looks. `vein` runs through it as real relief in the stone, not a flat picture. */
export interface Finish {
  color: string; rough: number; metal: number; coat: number;
  grain?: 'stone' | 'wood';
  vein?: string; veinAmount?: number; veinScale?: number;
  /** Light coming out of the veins. */
  glow?: number;
  /** Light along the outline, so dark pieces stand out from dark squares. */
  rim?: string; rimPower?: number;
}

/** Where the board stands: what is built around it and the sky over it. */
export type Place = 'arena' | 'circuit' | 'frost' | 'ember' | 'salon';
export type WorldId = Place | `own-${string}`;

export interface World {
  id: WorldId; place: Place; name: string; about: string;
  /** What the app wears in this world. None: the Cheskys colours. */
  tones?: { accent: string; light: string; dark: string; ground?: string };
  sound: SoundPackId;
  white: Finish; black: Finish;
  light: Finish; dark: Finish; frame: Finish; floor: Finish;
  /** The line round the board: its colour and how strongly it shines (1 and more blooms). */
  edge: string; edgeGlow: number;
  /** How much of the pieces shows in the polished squares, 0 to 1. */
  polish: number;
  sky: { top: string; low: string; glow: string };
  key: { color: string; power: number; from: [number, number, number] };
  back: { color: string; power: number };
  fill: { sky: string; ground: string; power: number };
  env: number; exposure: number; bloom: number;
  /** Selected square and moves; danger is check. */
  accent: string; last: string;
  air: 'motes' | 'bits' | 'snow' | 'embers';
}

export const WORLDS: World[] = [
  {
    id: 'arena', place: 'arena', name: 'Obsidian Arena', sound: 'obsidian', about: 'Marble against gold-veined obsidian, under stage light',
    white: { color: '#cfc7b8', rough: 0.3, metal: 0, coat: 0.6, vein: '#7d7362', veinAmount: 0.6, veinScale: 2.6, rim: '#fff1d6', rimPower: 0.25 },
    black: { color: '#0d0f14', rough: 0.26, metal: 0.1, coat: 1, vein: '#e0a63c', veinAmount: 0.8, veinScale: 1.5, glow: 0.25, rim: '#6fa8ff', rimPower: 0.7 },
    light: { color: '#8f8b83', rough: 0.2, metal: 0, coat: 0.8, vein: '#6d6a64', veinAmount: 0.5, veinScale: 0.9 },
    dark: { color: '#1a1e27', rough: 0.14, metal: 0.1, coat: 1, vein: '#3b465c', veinAmount: 0.3, veinScale: 0.8 },
    frame: { color: '#0b0d12', rough: 0.5, metal: 0.4, coat: 0.8, vein: '#8a6526', veinAmount: 0.35, veinScale: 0.7 },
    floor: { color: '#14171e', rough: 0.42, metal: 0.2, coat: 0.3, vein: '#242b39', veinAmount: 0.5, veinScale: 0.3 },
    edge: '#ffc65c', edgeGlow: 1.5, polish: 0.3,
    sky: { top: '#030509', low: '#101a2c', glow: '#36507e' },
    key: { color: '#ffe9c9', power: 3.4, from: [4.5, 11, 5] }, back: { color: '#5b93ff', power: 3.2 },
    fill: { sky: '#8fb0e8', ground: '#1a1208', power: 0.35 },
    env: 0.5, exposure: 0.98, bloom: 0.4, accent: '#ffc65c', last: '#ffb43a', air: 'motes',
  },
  {
    id: 'circuit', place: 'circuit', tones: { accent: '#2fc3ff', ground: '#1d2023', light: '#bccbd8', dark: '#3d5f78' }, name: 'Circuit', sound: 'obsidian', about: 'Glass and light on a racing grid',
    white: { color: '#a9bccd', rough: 0.24, metal: 0.2, coat: 0.8, vein: '#38c8ff', veinAmount: 0.5, veinScale: 1.6, glow: 0.5, rim: '#58d4ff', rimPower: 0.8 },
    black: { color: '#10131c', rough: 0.12, metal: 0.5, coat: 1, vein: '#ff5a3c', veinAmount: 0.8, veinScale: 3, glow: 1.6, rim: '#ff6a45', rimPower: 1.8 },
    light: { color: '#495b70', rough: 0.12, metal: 0.35, coat: 1 },
    dark: { color: '#0c1119', rough: 0.1, metal: 0.4, coat: 1 },
    frame: { color: '#080b11', rough: 0.5, metal: 0.7, coat: 1 },
    floor: { color: '#04070c', rough: 0.2, metal: 0.6, coat: 1 },
    edge: '#2fc3ff', edgeGlow: 2.3, polish: 0.42,
    sky: { top: '#02040a', low: '#071527', glow: '#0f5c94' },
    key: { color: '#e4f1ff', power: 1.5, from: [3, 11, 5] }, back: { color: '#ff5a3c', power: 4 },
    fill: { sky: '#58b9ff', ground: '#200a06', power: 0.55 },
    env: 0.36, exposure: 1, bloom: 0.5, accent: '#4fd8ff', last: '#23a9ff', air: 'bits',
  },
  {
    id: 'frost', place: 'frost', tones: { accent: '#7fd8ef', ground: '#2f9e8a', light: '#cfe3ea', dark: '#43758a' }, name: 'Frost Hall', sound: 'obsidian', about: 'Carved ice and dark steel below the northern lights',
    white: { color: '#b9d6e4', rough: 0.2, metal: 0, coat: 0.9, vein: '#5fa9c9', veinAmount: 0.7, veinScale: 1.6, glow: 0.05, rim: '#c9f4ff', rimPower: 0.5 },
    black: { color: '#1c2f40', rough: 0.2, metal: 0.55, coat: 1, vein: '#7fd8ef', veinAmount: 0.6, veinScale: 2, glow: 0.35, rim: '#8fe6ff', rimPower: 0.9 },
    light: { color: '#6f97ac', rough: 0.14, metal: 0, coat: 1, vein: '#a9d3e4', veinAmount: 0.5, veinScale: 0.9 },
    dark: { color: '#12303f', rough: 0.12, metal: 0.1, coat: 1, vein: '#3f7f98', veinAmount: 0.35, veinScale: 0.9 },
    frame: { color: '#0e2430', rough: 0.5, metal: 0.1, coat: 0.4, vein: '#3d7389', veinAmount: 0.4, veinScale: 0.7 },
    floor: { color: '#0a1b26', rough: 0.16, metal: 0.1, coat: 1, vein: '#2f6479', veinAmount: 0.5, veinScale: 0.3 },
    edge: '#9beeff', edgeGlow: 1.2, polish: 0.36,
    sky: { top: '#04101c', low: '#123548', glow: '#39c49a' },
    key: { color: '#e6f6ff', power: 1.75, from: [-4, 11, 5] }, back: { color: '#5ff0c0', power: 1.3 },
    fill: { sky: '#9fe0ff', ground: '#0c2230', power: 0.35 },
    env: 0.26, exposure: 1, bloom: 0.3, accent: '#8ff3ff', last: '#58d9f5', air: 'snow',
  },
  {
    id: 'ember', place: 'ember', tones: { accent: '#ff7a30', light: '#dcc6b5', dark: '#85442f' }, name: 'Ember Forge', sound: 'standard', about: 'Pale basalt against cracked lava stone',
    white: { color: '#d9cbb8', rough: 0.5, metal: 0, coat: 0.25, vein: '#7a6552', veinAmount: 0.6, veinScale: 2.6, rim: '#ffd2a0', rimPower: 0.4 },
    black: { color: '#15100e', rough: 0.55, metal: 0.1, coat: 0.2, vein: '#ff5314', veinAmount: 1, veinScale: 1.5, glow: 2.6, rim: '#ff8848', rimPower: 0.8 },
    light: { color: '#8a7a6b', rough: 0.45, metal: 0, coat: 0.35, vein: '#56483d', veinAmount: 0.6, veinScale: 0.9 },
    dark: { color: '#231a17', rough: 0.35, metal: 0.1, coat: 0.5, vein: '#3c261e', veinAmount: 0.5, veinScale: 0.9 },
    frame: { color: '#17110f', rough: 0.5, metal: 0.1, coat: 0.2, vein: '#2c1d17', veinAmount: 0.6, veinScale: 0.8 },
    floor: { color: '#120c0a', rough: 0.8, metal: 0, coat: 0, vein: '#ff4a10', veinAmount: 1, veinScale: 0.34, glow: 2.6 },
    edge: '#ff7a30', edgeGlow: 2, polish: 0.12,
    sky: { top: '#080404', low: '#2a0d06', glow: '#a3300b' },
    key: { color: '#ffe0c2', power: 3, from: [4, 11, 4] }, back: { color: '#ff5a1c', power: 2.8 },
    fill: { sky: '#ffb892', ground: '#7a1f05', power: 0.35 },
    env: 0.4, exposure: 1.02, bloom: 0.62, accent: '#ffc27a', last: '#ff8a3a', air: 'embers',
  },
  {
    id: 'salon', place: 'salon', tones: { accent: '#d9a550', light: '#e6d2ae', dark: '#855c36' }, name: 'The Salon', sound: 'classic', about: 'Boxwood and rosewood on a polished table, by lamplight',
    white: { color: '#dcb67c', rough: 0.36, metal: 0, coat: 0.7, grain: 'wood', vein: '#a97b43', veinAmount: 0.55, veinScale: 7, rim: '#ffe3b5', rimPower: 0.2 },
    black: { color: '#3b1a12', rough: 0.3, metal: 0, coat: 0.95, grain: 'wood', vein: '#180806', veinAmount: 0.7, veinScale: 7, rim: '#ffb978', rimPower: 0.45 },
    light: { color: '#d3a86c', rough: 0.34, metal: 0, coat: 0.65, grain: 'wood', vein: '#a87a42', veinAmount: 0.5, veinScale: 3 },
    dark: { color: '#653520', rough: 0.3, metal: 0, coat: 0.75, grain: 'wood', vein: '#38190d', veinAmount: 0.6, veinScale: 3 },
    frame: { color: '#43200f', rough: 0.5, metal: 0, coat: 0.9, grain: 'wood', vein: '#210d05', veinAmount: 0.65, veinScale: 1.6 },
    floor: { color: '#2b1509', rough: 0.24, metal: 0, coat: 1, grain: 'wood', vein: '#140802', veinAmount: 0.6, veinScale: 0.5 },
    edge: '#d9a550', edgeGlow: 0.55, polish: 0.1,
    sky: { top: '#0b0604', low: '#2c180d', glow: '#c98238' },
    key: { color: '#ffdcae', power: 3.3, from: [-4.5, 10, 3.5] }, back: { color: '#ffb366', power: 1.6 },
    fill: { sky: '#ffe2bd', ground: '#2a1206', power: 0.5 },
    env: 0.5, exposure: 1, bloom: 0.28, accent: '#ffe08a', last: '#f0b84a', air: 'motes',
  },
];
