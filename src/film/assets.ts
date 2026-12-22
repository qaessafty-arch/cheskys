/** Game Film, the materials: the player's own pieces, theme colours and sound pack, made ready for the canvas. */
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { ChessPiece } from '../components/ChessPiece';
import type { BoardThemeId, PieceColor, PieceThemeId, PieceType } from '../types/chess';
import { boardLook } from '../utils/boardPalette';
import { chessSound, scheduleSound } from '../fx/sound';
import type { FilmStyle, PieceImages } from './draw';
import { Film, soundCues } from './story';

const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('piece image failed'));
  img.src = src;
});

const SIZE = 240;

/** The piece sets are drawn as React components; this turns each piece into a picture once. */
export async function loadPieces(theme: PieceThemeId, whiteTheme?: PieceThemeId, blackTheme?: PieceThemeId): Promise<PieceImages> {
  const images: PieceImages = new Map();
  const jobs: Promise<void>[] = [];
  for (const color of ['w', 'b'] as PieceColor[]) for (const type of ['p', 'n', 'b', 'r', 'q', 'k'] as PieceType[]) {
    const holder = document.createElement('div');
    const root = createRoot(holder);
    flushSync(() => root.render(createElement(ChessPiece, { type, color, theme: (color === 'w' ? whiteTheme : blackTheme) || theme })));
    const svg = holder.querySelector('svg');
    const picture = holder.querySelector('img');
    let src = picture?.src ?? '';
    if (svg) {
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      svg.setAttribute('width', String(SIZE));
      svg.setAttribute('height', String(SIZE));
      src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.outerHTML)}`;
    }
    root.unmount();
    jobs.push(load(src).then(img => {
      // Drawn once onto its own canvas: an SVG would be laid out again on every frame.
      const c = document.createElement('canvas');
      const k = SIZE / Math.max(img.naturalWidth || SIZE, img.naturalHeight || SIZE);
      c.width = Math.round((img.naturalWidth || SIZE) * k);
      c.height = Math.round((img.naturalHeight || SIZE) * k);
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
      images.set(color === 'w' ? type.toUpperCase() : type, c);
    }));
  }
  await Promise.all(jobs);
  return images;
}

/** The colours and typefaces on screen right now. */
export async function readStyle(board: BoardThemeId): Promise<FilmStyle> {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const look = boardLook(board);
  const style: FilmStyle = {
    bg: v('--ds-bg', '#08090b'), surface: v('--ds-elevated', v('--ds-surface', '#1a2230')),
    text: v('--ds-text', '#f5f5f7'), text2: v('--ds-text-2', '#a1a7b3'), border: v('--ds-border', '#2a3344'),
    accent: v('--ds-accent', '#4ea8ff'), onAccent: v('--ds-on-accent', '#0b0b0f'),
    danger: v('--ds-danger-text', v('--ds-danger', '#ff6b61')), success: v('--ds-success-text', v('--ds-success', '#34d058')),
    light: look.light, dark: look.dark,
    display: v('--ds-font-display', 'system-ui, sans-serif'), body: v('--ds-font-text', 'system-ui, sans-serif'),
    rtl: document.documentElement.dir === 'rtl',
  };
  try {
    await Promise.all([document.fonts.load(`700 84px ${style.display}`), document.fonts.load(`500 42px ${style.body}`)]);
  } catch {
    // the system fonts in the same list are used
  }
  return style;
}

/** The whole soundtrack, made once, so playing from any point stays in time with the picture. */
export async function renderSoundtrack(film: Film): Promise<AudioBuffer | null> {
  try {
    const rate = 44100;
    const ctx = new OfflineAudioContext(1, Math.ceil(film.duration * rate), rate);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 4;
    limiter.connect(ctx.destination);
    const pack = chessSound.getPack();
    for (const cue of soundCues(film)) scheduleSound(ctx, limiter, cue.sound, cue.at, pack, cue.level);
    return await ctx.startRendering();
  } catch {
    return null; // a silent film is better than none
  }
}

/** The best video format this browser can record; MP4 first, because phones and social apps all take it. */
export function videoFormat(): { mime: string; ext: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
  for (const mime of ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E028,mp4a.40.2', 'video/mp4;codecs=avc1.640028,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']) {
    if (MediaRecorder.isTypeSupported(mime)) return { mime, ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' };
  }
  return null;
}
