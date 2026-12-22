/**
 * Game Film, the picture: draws one moment of a film on a 1080 x 1920 canvas (the
 * upright 9:16 size of Stories, Reels and TikTok). The same time always draws the
 * same frame, so scrubbing, playing and recording show exactly the same film.
 * Flat colours only, taken from the theme the player is using.
 */
import { FINISH, Film, FilmMoment, FilmPly, frameAt, MOMENT, PositionEval, Side } from './story';

export const FILM_W = 1080;
export const FILM_H = 1920;

export interface FilmStyle {
  bg: string; surface: string; text: string; text2: string; border: string;
  accent: string; onAccent: string; danger: string; success: string;
  light: string; dark: string;
  display: string; body: string;
  rtl: boolean;
}

/** Every word on screen, already translated. */
export interface FilmWords {
  outcome: string;
  outcomeTone: 'good' | 'bad' | 'even';
  reason: string;
  score: string;
  top: string;
  bottom: string;
  opening: string;
  moves: string;
  chances: string;
  momentTitle: (m: FilmMoment) => string;
  momentPlayed: (m: FilmMoment) => string;
  momentBetter: (m: FilmMoment) => string | null;
  site: string;
}

export type PieceImages = Map<string, CanvasImageSource & { width: number; height: number }>;

const PAD = 60;
const BOARD = FILM_W - PAD * 2;
const CELL = BOARD / 8;
const BOARD_Y = 440;
const GRAPH = { x: PAD, y: 1690, w: BOARD, h: 120 };

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const easeOut = (x: number) => 1 - (1 - x) ** 3;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Column and row on screen for a square, from the viewer's side of the board. */
export function cellOf(square: string, flipped: boolean): [number, number] {
  const f = square.charCodeAt(0) - 97;
  const r = 8 - Number(square[1]);
  return flipped ? [7 - f, 7 - r] : [f, r];
}

/** [square, piece letter as in FEN] for every piece of a position. */
export function piecesOf(fen: string): [string, string][] {
  const out: [string, string][] = [];
  fen.split(' ')[0].split('/').forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else { out.push([String.fromCharCode(97 + f) + (8 - r), ch]); f++; }
    }
  });
  return out;
}

interface Ink { font: string; color: string; align?: CanvasTextAlign; max?: number }

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, ink: Ink, rtl: boolean) {
  if (!s) return;
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = ink.align ?? 'start';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = ink.color;
  // Long names and translations shrink to fit; they are never cut off.
  let font = ink.font;
  ctx.font = font;
  if (ink.max) {
    const w = ctx.measureText(s).width;
    if (w > ink.max) {
      font = font.replace(/(\d+(?:\.\d+)?)px/, (_, n) => `${Math.floor(Number(n) * (ink.max! / w))}px`);
      ctx.font = font;
    }
  }
  ctx.fillText(s, x, y);
}

function drawPiece(ctx: CanvasRenderingContext2D, images: PieceImages, letter: string, col: number, row: number, scale = 1, alpha = 1) {
  const img = images.get(letter);
  if (!img || alpha <= 0) return;
  const size = CELL * 0.92 * scale;
  // Figures are taller than wide; keep their proportions inside the square.
  const k = Math.min(size / img.width, size / img.height);
  const w = img.width * k, h = img.height * k;
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, (col + 0.5) * CELL - w / 2, (row + 0.5) * CELL - h / 2, w, h);
  ctx.globalAlpha = 1;
}

function drawBoard(ctx: CanvasRenderingContext2D, film: Film, style: FilmStyle, images: PieceImages, ply: number, progress: number, zoom: number, moment: FilmMoment | null, hint: number) {
  const flipped = film.playerColor === 'b';
  const p: FilmPly | null = ply >= 0 ? film.game.plies[ply] : null;
  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD, BOARD_Y, BOARD, BOARD);
  ctx.clip();
  ctx.translate(PAD, BOARD_Y);
  if (p && zoom > 0) {
    // Move in on the middle of the move, without ever showing past the board's edge.
    const z = 1 + 0.45 * ease(zoom);
    const [fx, fy] = cellOf(p.from, flipped), [tx, ty] = cellOf(p.to, flipped);
    const cx = ((fx + tx) / 2 + 0.5) * CELL, cy = ((fy + ty) / 2 + 0.5) * CELL;
    const keep = (c: number) => Math.min(0, Math.max(BOARD - BOARD * z, BOARD / 2 - c * z));
    ctx.translate(keep(cx), keep(cy));
    ctx.scale(z, z);
  }
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    ctx.fillStyle = (r + c) % 2 === 0 ? style.light : style.dark;
    // half a pixel over, so no seams show between squares while moving in
    ctx.fillRect(c * CELL, r * CELL, CELL + 0.5, CELL + 0.5);
  }
  if (p) {
    const tone = moment && progress >= 1 ? (moment.kind === 'only' ? style.success : style.danger) : style.accent;
    for (const sq of [p.from, p.to]) {
      const [c, r] = cellOf(sq, flipped);
      ctx.globalAlpha = sq === p.from ? 0.35 : 0.35 + 0.25 * progress;
      ctx.fillStyle = tone;
      ctx.fillRect(c * CELL, r * CELL, CELL, CELL);
      ctx.globalAlpha = 1;
    }
  }
  const travelling = p !== null && progress < 1;
  const position = p ? (travelling ? p.fenBefore : p.fenAfter) : film.game.startFen;
  const k = ease(progress);
  let mover: [string, string, string] | null = null;
  for (const [sq, letter] of piecesOf(position)) {
    const [c, r] = cellOf(sq, flipped);
    if (travelling && p) {
      if (sq === p.from) { mover = [letter, p.from, p.to]; continue; }
      if (p.rook && sq === p.rook.from) {
        const [c2, r2] = cellOf(p.rook.to, flipped);
        drawPiece(ctx, images, letter, c + (c2 - c) * k, r + (r2 - r) * k);
        continue;
      }
      if (sq === p.capturedOn) {
        // taken pieces shrink away as the capturing piece arrives
        const gone = clamp01((progress - 0.6) / 0.4);
        drawPiece(ctx, images, letter, c, r, 1 - 0.4 * gone, 1 - gone);
        continue;
      }
    }
    drawPiece(ctx, images, letter, c, r);
  }
  if (mover) {
    const [letter, from, to] = mover;
    const [c1, r1] = cellOf(from, flipped), [c2, r2] = cellOf(to, flipped);
    drawPiece(ctx, images, letter, c1 + (c2 - c1) * k, r1 + (r2 - r1) * k, 1 + 0.12 * Math.sin(Math.PI * k));
  }
  if (moment?.bestUci && hint > 0) {
    const [c1, r1] = cellOf(moment.bestUci.slice(0, 2), flipped), [c2, r2] = cellOf(moment.bestUci.slice(2, 4), flipped);
    drawArrow(ctx, (c1 + 0.5) * CELL, (r1 + 0.5) * CELL, (c2 + 0.5) * CELL, (r2 + 0.5) * CELL, easeOut(hint), style.success, style.bg);
  }
  ctx.restore();
}

function drawArrow(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, k: number, color: string, edge: string) {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  const start = CELL * 0.3, end = start + (len - start) * k;
  const head = Math.min(CELL * 0.42, (end - start) * 0.7), half = CELL * 0.1, wing = CELL * 0.26;
  const at = (d: number, side: number): [number, number] => [x1 + ux * d - uy * side, y1 + uy * d + ux * side];
  ctx.beginPath();
  ([[start, -half], [end - head, -half], [end - head, -wing], [end, 0], [end - head, wing], [end - head, half], [start, half]] as const)
    .forEach(([d, s], i) => { const [x, y] = at(d, s); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 6;
  ctx.strokeStyle = edge;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
}

/**
 * The winning-chances graph. Two flat areas, White's and Black's, meeting at the
 * evaluation. `upTo` is how many positions are shown (fractions slide between two).
 */
export function drawGraph(ctx: CanvasRenderingContext2D, evals: PositionEval[], total: number, upTo: number, style: FilmStyle, box: { x: number; y: number; w: number; h: number }, moments: FilmMoment[] = [], pov: Side = 'w') {
  const { x, y, w, h } = box;
  const own = (e: PositionEval) => (pov === 'w' ? e.win : 100 - e.win);
  const px = (i: number) => x + (w * i) / Math.max(1, total - 1);
  const py = (v: number) => y + h - (h * v) / 100;
  ctx.fillStyle = style.surface;
  ctx.fillRect(x, y, w, h);
  const n = Math.min(evals.length - 1, upTo);
  if (evals.length && n >= 0) {
    const whole = Math.floor(n), frac = n - whole;
    const endV = frac > 0 && evals[whole + 1] ? own(evals[whole]) + (own(evals[whole + 1]) - own(evals[whole])) * frac : own(evals[whole]);
    ctx.beginPath();
    ctx.moveTo(px(0), y + h);
    for (let i = 0; i <= whole; i++) ctx.lineTo(px(i), py(own(evals[i])));
    ctx.lineTo(px(n), py(endV));
    ctx.lineTo(px(n), y + h);
    ctx.closePath();
    ctx.fillStyle = style.accent;
    ctx.fill();
    for (const m of moments) {
      if (m.ply + 1 > n) continue;
      ctx.beginPath();
      ctx.arc(px(m.ply + 1), py(own(evals[m.ply + 1])), h * 0.085, 0, Math.PI * 2);
      ctx.fillStyle = m.kind === 'only' ? style.success : style.danger;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = style.bg;
      ctx.stroke();
    }
  }
  // level line
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = style.text2;
  ctx.fillRect(x, y + h / 2 - 1, w, 2);
  ctx.globalAlpha = 1;
}

/** Opens a block from its reading edge, so words are uncovered rather than faded in. */
function uncover(ctx: CanvasRenderingContext2D, k: number, rtl: boolean, y: number, h: number, draw: () => void) {
  if (k <= 0) return;
  ctx.save();
  ctx.beginPath();
  const w = FILM_W * easeOut(clamp01(k));
  ctx.rect(rtl ? FILM_W - w : 0, y, w, h);
  ctx.clip();
  draw();
  ctx.restore();
}

export function drawFilm(ctx: CanvasRenderingContext2D, film: Film, time: number, style: FilmStyle, words: FilmWords, images: PieceImages, options: { still?: boolean } = {}) {
  const s = frameAt(film, time);
  const { segment, local, ply, progress } = s;
  const rtl = style.rtl;
  const lead = rtl ? FILM_W - PAD : PAD;
  const trail = rtl ? PAD : FILM_W - PAD;
  const total = film.game.plies.length;
  const moment = segment.kind === 'moment' ? segment.moment : null;
  const pov: Side = film.playerColor ?? 'w';
  const hold = moment ? local - MOMENT.lead - MOMENT.move : 0;
  // The better move is often on the other side of the board: the camera moves back to show both.
  const back = moment?.bestUci ? clamp01((hold - 0.45) / 0.45) : 0;
  const zoom = options.still ? 0 : s.zoom * (1 - back);

  ctx.fillStyle = style.bg;
  ctx.fillRect(0, 0, FILM_W, FILM_H);

  // The name on every frame, so a clip cut from the film still says where it is from.
  text(ctx, 'CHESKYS', PAD, 118, { font: `700 44px ${style.display}`, color: style.text, align: 'left' }, false);
  text(ctx, words.site, FILM_W - PAD, 118, { font: `500 32px ${style.body}`, color: style.text2, align: 'right' }, false);
  ctx.fillStyle = style.accent;
  ctx.fillRect(PAD, 142, BOARD * (time / film.duration), 6);

  // Headline above the board
  const headTone = words.outcomeTone === 'good' ? style.success : words.outcomeTone === 'bad' ? style.danger : style.text;
  if (segment.kind === 'intro') {
    uncover(ctx, local / 0.5, rtl, 150, 170, () => text(ctx, `${words.top}  ×  ${words.bottom}`, lead, 280, { font: `700 84px ${style.display}`, color: style.text, max: BOARD }, rtl));
    uncover(ctx, (local - 0.35) / 0.5, rtl, 304, 80, () => text(ctx, words.opening || words.moves, lead, 356, { font: `500 42px ${style.body}`, color: style.text2, max: BOARD }, rtl));
  } else if (segment.kind === 'outro' || (segment.kind === 'finish' && local > FINISH.lead + FINISH.move)) {
    const k = segment.kind === 'outro' ? 1 : (local - FINISH.lead - FINISH.move) / 0.45;
    uncover(ctx, k, rtl, 150, 170, () => text(ctx, words.outcome, lead, 284, { font: `800 118px ${style.display}`, color: headTone, max: BOARD * 0.72 }, rtl));
    uncover(ctx, k, rtl, 170, 130, () => text(ctx, words.score, trail, 284, { font: `700 84px ${style.display}`, color: style.text, align: rtl ? 'left' : 'right', max: BOARD * 0.26 }, false));
    uncover(ctx, k - 0.5, rtl, 304, 80, () => text(ctx, words.reason, lead, 356, { font: `500 42px ${style.body}`, color: style.text2, max: BOARD }, rtl));
  } else if (moment) {
    const k = local / 0.45;
    uncover(ctx, k, rtl, 165, 140, () => text(ctx, words.momentTitle(moment), lead, 284, { font: `800 92px ${style.display}`, color: moment.kind === 'only' ? style.success : style.danger, max: BOARD }, rtl));
  } else {
    const p = film.game.plies[Math.max(0, ply)];
    const num = `${Math.floor(ply / 2) + 1}${p.color === 'w' ? '.' : '…'}`;
    text(ctx, `${num} ${p.san}`, lead, 284, { font: `700 84px ${style.display}`, color: style.text, align: rtl ? 'right' : 'left' }, false);
    // The opening is named while it is being played.
    if (ply < 12) text(ctx, words.opening, lead, 356, { font: `500 42px ${style.body}`, color: style.text2, max: BOARD }, rtl);
  }

  // Players, on their own sides of the board
  const turn = ply >= 0 ? film.game.plies[ply].color : null;
  const bottomSide: Side = film.playerColor === 'b' ? 'b' : 'w';
  ([[words.top, BOARD_Y - 18, bottomSide === 'w' ? 'b' : 'w'], [words.bottom, BOARD_Y + BOARD + 50, bottomSide]] as const).forEach(([name, y, side]) => {
    ctx.fillStyle = side === 'w' ? '#F4F1EA' : '#15171B';
    ctx.strokeStyle = style.text2;
    ctx.lineWidth = 2;
    const bx = rtl ? FILM_W - PAD - 26 : PAD;
    ctx.fillRect(bx, y - 26, 26, 26);
    ctx.strokeRect(bx + 1, y - 25, 24, 24);
    text(ctx, name, rtl ? lead - 42 : lead + 42, y - 2, { font: `${turn === side ? 700 : 500} 34px ${style.body}`, color: turn === side ? style.text : style.text2, max: BOARD - 60 }, rtl);
  });

  const leaving = moment ? clamp01((local - (segment.dur - MOMENT.out)) / MOMENT.out) : 0;
  drawBoard(ctx, film, style, images, ply, progress, zoom, moment, moment ? clamp01((hold - 0.7) / 0.35) * (leaving > 0 ? 0 : 1) : 0);

  // Below the board: what the moment meant, with the numbers it changed
  if (moment && hold > 0) {
    const chance = (v: number) => Math.round(pov === 'w' ? v : 100 - v);
    uncover(ctx, hold / 0.4, rtl, 1490, 70, () => text(ctx, words.momentPlayed(moment), lead, 1544, { font: `700 46px ${style.body}`, color: style.text, max: BOARD }, rtl));
    const better = words.momentBetter(moment);
    if (better) uncover(ctx, (hold - 0.7) / 0.4, rtl, 1562, 60, () => text(ctx, better, lead, 1606, { font: `600 40px ${style.body}`, color: style.success, max: BOARD }, rtl));
    // the number runs from the old chance to the new one
    const now = Math.round(chance(moment.before) + (chance(moment.after) - chance(moment.before)) * easeOut(clamp01(hold / 0.9)));
    text(ctx, words.chances, lead, 1672, { font: `500 32px ${style.body}`, color: style.text2 }, rtl);
    text(ctx, `${chance(moment.before)}% → ${now}%`, trail, 1672, { font: `700 40px ${style.display}`, color: style.text, align: rtl ? 'left' : 'right' }, false);
  } else if (segment.kind === 'outro') {
    text(ctx, words.moves, lead, 1544, { font: `600 44px ${style.body}`, color: style.text, max: BOARD }, rtl);
    if (words.opening) text(ctx, words.opening, lead, 1606, { font: `500 38px ${style.body}`, color: style.text2, max: BOARD }, rtl);
    text(ctx, words.chances, lead, 1672, { font: `500 32px ${style.body}`, color: style.text2 }, rtl);
  } else {
    text(ctx, words.chances, lead, 1672, { font: `500 32px ${style.body}`, color: style.text2 }, rtl);
  }

  drawGraph(ctx, film.evals, total + 1, ply < 0 ? 0 : ply + progress, style, GRAPH, film.moments, pov);
}
