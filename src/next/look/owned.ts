import { WORLDS, type Place, type World } from '../arena/worlds';
import { mix, type Tones } from './palette';

/** A theme from the shop as a world: which arena it is built in, and its own colours. `id` is the theme's id in the shop. */
const own = (id: string, name: string, base: Place, tones: Tones, second = tones.accent): World => {
  const b = WORLDS.find(w => w.id === base)!, dim = (c: string, n: number) => mix(c, '#000000', n);
  return {
    ...b, id: `own-${id}`, name, about: `Your ${name} theme, built in ${b.name}`, tones,
    light: { ...b.light, color: dim(tones.light, 0.36), vein: dim(tones.light, 0.52) },
    dark: { ...b.dark, color: dim(tones.dark, 0.62), vein: dim(tones.dark, 0.35) },
    frame: { ...b.frame, color: dim(tones.dark, 0.82), vein: dim(second, 0.6) },
    floor: { ...b.floor, color: dim(tones.dark, 0.9), vein: b.floor.glow ? tones.accent : dim(tones.dark, 0.6) },
    black: { ...b.black, ...(b.black.grain === 'wood' ? {} : { vein: tones.accent }), rim: second },
    edge: tones.accent, accent: mix(tones.accent, '#ffffff', 0.3), last: second,
    sky: { top: dim(tones.dark, 0.95), low: dim(tones.dark, 0.82), glow: dim(tones.accent, 0.5) },
    back: { color: mix(b.back.color, tones.accent, 0.6), power: b.back.power * 0.7 }, fill: { ...b.fill, sky: mix(tones.accent, '#ffffff', 0.4), ground: dim(second, 0.8) },
  };
};

/** One for every theme the shop sells. Only its owner is offered it. */
export const OWNED_WORLDS: World[] = [
  own('sunset', 'Sunset', 'ember', { accent: '#FF7070', light: '#fed7aa', dark: '#a83a10' }, '#FFD93D'),
  own('ocean', 'Ocean', 'frost', { accent: '#05A8FC', ground: '#0b6fd0', light: '#bae6fd', dark: '#0b5f93' }, '#38bdf8'),
  own('forest', 'Forest', 'salon', { accent: '#1FBD5A', light: '#d6ecd9', dark: '#256b3f' }, '#eab308'),
  own('midnight-cyber', 'Midnight Cyber', 'circuit', { accent: '#71A4F8', ground: '#22222a', light: '#c8d3ea', dark: '#3b5486' }, '#5EE0D0'),
  own('obsidian-amber', 'Obsidian Amber', 'arena', { accent: '#f59e0b', light: '#f3e2b8', dark: '#8d4a10' }, '#fbbf24'),
  own('sunset-crimson', 'Sunset Crimson', 'ember', { accent: '#F7798F', light: '#fbdadd', dark: '#a01b3c' }, '#FA7F2A'),
  own('arctic-glacier', 'Arctic Glacier', 'frost', { accent: '#06b6d4', light: '#d9ecf6', dark: '#2a6483' }, '#38bdf8'),
  own('aurora', 'Aurora', 'frost', { accent: '#4ECDC4', light: '#cdeee6', dark: '#1c6d66' }, '#A3E36B'),
  own('emerald-grandmaster', 'Emerald Grandmaster', 'salon', { accent: '#10b981', light: '#eeeed2', dark: '#5b7a40' }, '#d3b04c'),
  own('royal-amethyst', 'Royal Amethyst', 'salon', { accent: '#E8B65C', light: '#F1E4CF', dark: '#8C2F39' }, '#F08A8A'),
  own('cyberpunk-matrix', 'Cyberpunk Matrix', 'circuit', { accent: '#22c55e', light: '#c9e8d2', dark: '#1b6b38' }, '#eab308'),
  own('one-piece', 'One Piece', 'salon', { accent: '#d4a359', light: '#e3c186', dark: '#23416f' }, '#5CC8C0'),
  own('aot', 'Attack on Titan', 'arena', { accent: '#92A589', light: '#a9b79f', dark: '#465241' }, '#F47C7C'),
  own('collage', 'Collage Art', 'salon', { accent: '#E65A3D', light: '#e9dcc3', dark: '#7a4a36' }, '#D3AD52'),
  own('pixel', 'Pixel Art', 'circuit', { accent: '#64D7A4', light: '#c5dccb', dark: '#3a6b58' }, '#E5B95C'),
  own('handwritten', 'Handwritten', 'salon', { accent: '#C9705B', light: '#f0e6cf', dark: '#64785E' }, '#8ea387'),
  own('aurora-night', 'Aurora Night', 'frost', { accent: '#4BDCC5', light: '#c3dfe0', dark: '#3a5183' }, '#9177E8'),
];
