import { flagGeometry, KURDISTAN_COLORS } from '../brand/kurdistanFlag';
/**
 * Draws the shareable game card (1080 x 1350, the 4:5 size social feeds show
 * in full) and shares it through the device's share sheet, or downloads it
 * where sharing files is not possible. Nothing leaves the device by itself:
 * the player chooses to share. The card carries no name by default.
 */
import { buildGameCard, GameCardData, GLYPH, Outcome } from './gameCard';

const W = 1080;
const H = 1350;
const FONT_SYMBOLS = '"Noto Sans Symbols 2", "Segoe UI Symbol", "Apple Symbols", "DejaVu Sans", serif';
const FONT_TEXT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

// The default Peshmerga board colours, so the card matches the app
const LIGHT = '#dfd0b0';
const DARK = '#435433';
const INK = '#0b0d12';
const GOLD = '#f5c453';
const RED = '#8c2425';

const OUTCOME_COLOUR: Record<Outcome, string> = { victory: '#34d058', defeat: '#ff6b61', draw: '#9aa0a6' };
const OUTCOME_WORD: Record<Outcome, string> = { victory: 'Victory', defeat: 'Defeat', draw: 'Draw' };

async function ensureFont(): Promise<void> {
  try {
    await document.fonts?.load(`120px ${FONT_SYMBOLS}`);
  } catch {
    // Without the symbol font the pieces still draw with a system fallback
  }
}

/** Draws the card on a canvas and returns it. */
export async function drawGameCard(data: GameCardData): Promise<HTMLCanvasElement> {
  await ensureFont();
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');

  // Background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0b0d12');
  bg.addColorStop(1, '#17213a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = GOLD;
  ctx.font = `700 46px ${FONT_TEXT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('CHESKYS', 80, 110);
  ctx.fillStyle = RED;
  ctx.fillRect(80, 132, 120, 8);
  // The flag of Kurdistan, top right (official proportions and colours).
  drawKurdistanFlag(ctx, W - 80 - 150, 64, 150);

  // Outcome
  ctx.fillStyle = OUTCOME_COLOUR[data.outcome];
  ctx.font = `800 118px ${FONT_TEXT}`;
  ctx.fillText(OUTCOME_WORD[data.outcome], 80, 280);
  ctx.fillStyle = '#e8e6e3';
  ctx.font = `500 46px ${FONT_TEXT}`;
  ctx.fillText(data.headline, 80, 344);

  // Board
  const size = 800;
  const cell = size / 8;
  const x0 = (W - size) / 2;
  const y0 = 400;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const light = (r + f) % 2 === 0;
      ctx.fillStyle = light ? LIGHT : DARK;
      ctx.fillRect(x0 + f * cell, y0 + r * cell, cell, cell);
      const piece = data.rows[r][f];
      if (piece) {
        const white = piece === piece.toUpperCase();
        ctx.font = `${Math.round(cell * 0.86)}px ${FONT_SYMBOLS}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        // White pieces: the outlined glyph in cream with a dark edge; black: the filled glyph in ink
        ctx.fillStyle = white ? '#fbf7ee' : INK;
        ctx.strokeStyle = white ? INK : '#fbf7ee';
        ctx.lineWidth = white ? 4 : 2;
        const glyph = GLYPH[piece];
        ctx.strokeText(glyph, x0 + f * cell + cell / 2, y0 + r * cell + cell / 2 + 4);
        ctx.fillText(glyph, x0 + f * cell + cell / 2, y0 + r * cell + cell / 2 + 4);
      }
    }
  }
  // Coordinates on the left and bottom edges, from the viewer's side
  ctx.font = `600 26px ${FONT_TEXT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (let r = 0; r < 8; r++) {
    ctx.fillStyle = r % 2 === 0 ? DARK : LIGHT;
    ctx.fillText(String(data.flipped ? r + 1 : 8 - r), x0 + 8, y0 + r * cell + 6);
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  for (let f = 0; f < 8; f++) {
    ctx.fillStyle = (7 - f) % 2 === 0 ? LIGHT : DARK;
    const file = data.flipped ? 'hgfedcba'[f] : 'abcdefgh'[f];
    ctx.fillText(file, x0 + (f + 1) * cell - 8, y0 + size - 6);
  }

  // Footer: opening and moves
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#e8e6e3';
  ctx.font = `600 40px ${FONT_TEXT}`;
  const opening = data.opening || 'Game played on Cheskys';
  ctx.fillText(truncate(ctx, opening, W - 160), 80, 1262);
  ctx.fillStyle = '#9aa0a6';
  ctx.font = `500 34px ${FONT_TEXT}`;
  ctx.fillText(`${data.moves} ${data.moves === 1 ? 'move' : 'moves'}`, 80, 1312);
  ctx.textAlign = 'right';
  ctx.fillStyle = GOLD;
  ctx.font = `600 34px ${FONT_TEXT}`;
  ctx.fillText('cheskys.vercel.app', W - 80, 1312);

  return canvas;
}

/** The flag from the brand geometry (2:3, red/white/green, golden 21-ray sun). */
function drawKurdistanFlag(ctx: CanvasRenderingContext2D, x: number, y: number, width: number) {
  const g = flagGeometry(width);
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = KURDISTAN_COLORS.red; ctx.fillRect(0, 0, g.width, g.stripe);
  ctx.fillStyle = KURDISTAN_COLORS.white; ctx.fillRect(0, g.stripe, g.width, g.stripe);
  ctx.fillStyle = KURDISTAN_COLORS.green; ctx.fillRect(0, g.stripe * 2, g.width, g.height - g.stripe * 2);
  ctx.fillStyle = KURDISTAN_COLORS.sun;
  ctx.beginPath(); ctx.arc(g.sun.cx, g.sun.cy, g.sun.disc, 0, Math.PI * 2); ctx.fill();
  ctx.fill(new Path2D(g.sun.rays.join('')));
  ctx.restore();
}

function truncate(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('could not encode the card'))), 'image/png'));

/** Shares the card as an image where the device allows it, otherwise downloads it. Returns what happened. */
export async function shareGameCard(pgn: string, winner: 'w' | 'b' | 'draw' | null, playerColor: 'w' | 'b' | null): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const canvas = await drawGameCard(buildGameCard(pgn, winner, playerColor));
  const blob = await toBlob(canvas);
  const file = new File([blob], 'chesskys-game.png', { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: 'Cheskys', text: 'My game on Cheskys' });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
      // fall through to a download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'chesskys-game.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
