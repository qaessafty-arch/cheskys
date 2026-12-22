/**
 * Game Film, the story: turns a finished game and the engine's evaluations into a
 * short film. It finds the moves that decided the game and lays every move out on
 * a timeline. Pure functions, no DOM: drawing is in draw.ts.
 */
import { Chess } from 'chess.js';
import type { EngineSearchResponse } from '../engine/protocol';
import { winningChance } from '../utils/chessEngine';
import { detectOpening } from '../utils/openings';
import type { Side, Winner } from './fromRecord';

export type { Side, Winner } from './fromRecord';

export interface FilmPly {
  san: string;
  uci: string;
  color: Side;
  from: string;
  to: string;
  piece: string;
  /** Piece letter taken, and the square it stood on (differs from `to` for en passant). */
  captured: string | null;
  capturedOn: string | null;
  promotion: string | null;
  /** The rook's trip when castling. */
  rook: { from: string; to: string } | null;
  check: boolean;
  mate: boolean;
  fenBefore: string;
  fenAfter: string;
}

export interface FilmGame {
  startFen: string;
  plies: FilmPly[];
  white: string;
  black: string;
  opening: string;
}

/** What the engine says about one position. `win` is White's winning chance, 0-100. */
export interface PositionEval { win: number; best: string | null }

export interface FilmMoment {
  ply: number;
  /** turning: the largest swing; swing: another large one; only: the one move that held the position. */
  kind: 'turning' | 'swing' | 'only';
  /** White's winning chance before and after the move. */
  before: number;
  after: number;
  /** The move that should have been played, for turning and swing. */
  bestUci: string | null;
  bestSan: string | null;
  weight: number;
}

export type Segment =
  | { kind: 'intro'; start: number; dur: number }
  | { kind: 'move'; start: number; dur: number; ply: number }
  | { kind: 'moment'; start: number; dur: number; ply: number; moment: FilmMoment }
  | { kind: 'finish'; start: number; dur: number; ply: number }
  | { kind: 'outro'; start: number; dur: number };

export interface Film {
  game: FilmGame;
  evals: PositionEval[];
  moments: FilmMoment[];
  segments: Segment[];
  duration: number;
  winner: Winner;
  playerColor: Side | null;
}

/** Fewer half-moves than this is not a story. */
export const MIN_PLIES = 6;
export const MAX_MOMENTS = 3;
/** Winning chances (points) a move must give away to count as a swing. */
export const SWING = 15;
/** How much worse the second-best move must be for the best one to be "the only move". */
export const ONLY_GAP = 22;

/** Seconds. A moment is: move in, play the move, hold, move out. */
export const MOMENT = { lead: 1.1, move: 0.7, hold: 2.5, out: 0.5 } as const;
export const FINISH = { lead: 0.4, move: 0.8, hold: 1.5 } as const;
const INTRO = 2.2;
const OUTRO = 3.6;
/** Time for all ordinary moves together, and the limits for one of them. */
const MOVES_BUDGET = 14;
const MOVE_MIN = 0.13;
const MOVE_MAX = 0.5;

/** Reads a game; null when it cannot be read or has too few moves for a film. */
export function readGame(pgn: string): FilmGame | null {
  const game = new Chess();
  try {
    game.loadPgn(pgn);
  } catch {
    return null;
  }
  const moves = game.history({ verbose: true });
  if (moves.length < MIN_PLIES) return null;
  const headers = game.getHeaders();
  const plies = moves.map((m): FilmPly => {
    const rank = m.from[1];
    const ep = m.flags.includes('e');
    return {
      san: m.san,
      uci: m.from + m.to + (m.promotion ?? ''),
      color: m.color,
      from: m.from,
      to: m.to,
      piece: m.piece,
      captured: m.captured ?? null,
      capturedOn: m.captured ? (ep ? m.to[0] + rank : m.to) : null,
      promotion: m.promotion ?? null,
      rook: m.flags.includes('k') ? { from: 'h' + rank, to: 'f' + rank } : m.flags.includes('q') ? { from: 'a' + rank, to: 'd' + rank } : null,
      check: /[+#]$/.test(m.san),
      mate: m.san.endsWith('#'),
      fenBefore: m.before,
      fenAfter: m.after,
    };
  });
  const name = (v: string | null | undefined) => (v && v !== '?' ? v : '');
  // Opening names only make sense from the normal starting position.
  const opening = headers.FEN ? '' : detectOpening(moves.map(m => m.san))?.name ?? '';
  return { startFen: moves[0].before, plies, white: name(headers.White), black: name(headers.Black), opening };
}

/** White's winning chance from a search made with `turn` to move. */
export function evalFrom(res: EngineSearchResponse, turn: Side): PositionEval {
  const pawns = res.mateIn !== null ? Math.sign(res.mateIn || 1) * 50 : res.score / 100;
  return { win: winningChance(turn === 'w' ? pawns : -pawns), best: res.bestMove };
}

/** A finished position is judged by its result, not by a search. */
export function terminalEval(fen: string): PositionEval | null {
  const g = new Chess(fen);
  if (g.isCheckmate()) return { win: g.turn() === 'w' ? 0 : 100, best: null };
  if (g.isStalemate() || g.isInsufficientMaterial()) return { win: 50, best: null };
  return null;
}

const swingOf = (p: FilmPly, before: number, after: number) => (p.color === 'w' ? before - after : after - before);

function sanOf(fen: string, uci: string | null): string | null {
  if (!uci) return null;
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return null;
  }
}

/**
 * Moves worth a second, wider search for "the only move": the engine's own choice,
 * in a position still being fought over. Recaptures and forced replies are left
 * out, because anyone would find them.
 */
export function onlyMoveCandidates(game: FilmGame, evals: PositionEval[], limit = 8): number[] {
  return game.plies
    .map((p, i) => ({ p, i, own: p.color === 'w' ? evals[i].win : 100 - evals[i].win }))
    .filter(({ p, i, own }) => {
      if (i < 8 || i === game.plies.length - 1 || p.uci !== evals[i].best || own < 30 || own > 92) return false;
      const prev = game.plies[i - 1];
      if (prev.captured && prev.to === p.to) return false;
      return new Chess(p.fenBefore).moves().length > 5;
    })
    // the further from level, the more one wrong move throws away
    .sort((a, b) => Math.abs(b.own - 50) - Math.abs(a.own - 50))
    .slice(0, limit)
    .map(c => c.i);
}

/** The moves that decided the game, in game order. `gaps` holds the wider searches' results by ply. */
export function findMoments(game: FilmGame, evals: PositionEval[], gaps: Map<number, number> = new Map()): FilmMoment[] {
  const last = game.plies.length - 1;
  const found: FilmMoment[] = [];
  game.plies.forEach((p, i) => {
    if (i === last) return; // the last move has its own scene
    const before = evals[i].win;
    const after = evals[i + 1].win;
    const swing = swingOf(p, before, after);
    if (swing >= SWING && evals[i].best && evals[i].best !== p.uci) {
      found.push({ ply: i, kind: 'swing', before, after, bestUci: evals[i].best, bestSan: sanOf(p.fenBefore, evals[i].best), weight: swing });
      return;
    }
    const gap = gaps.get(i) ?? 0;
    if (gap >= ONLY_GAP && swing < 5) found.push({ ply: i, kind: 'only', before, after, bestUci: null, bestSan: null, weight: gap * 0.8 });
  });
  const chosen: FilmMoment[] = [];
  for (const m of found.sort((a, b) => b.weight - a.weight)) {
    if (chosen.length === MAX_MOMENTS) break;
    // two stops close together would tell the same story twice
    if (chosen.every(c => Math.abs(c.ply - m.ply) >= 3)) chosen.push(m);
  }
  const biggest = chosen.filter(m => m.kind === 'swing')[0];
  if (biggest) biggest.kind = 'turning';
  return chosen.sort((a, b) => a.ply - b.ply);
}

export function buildFilm(game: FilmGame, evals: PositionEval[], gaps: Map<number, number>, winner: Winner, playerColor: Side | null): Film {
  const moments = findMoments(game, evals, gaps);
  const byPly = new Map(moments.map(m => [m.ply, m]));
  const ordinary = game.plies.length - moments.length - 1;
  const step = Math.min(MOVE_MAX, Math.max(MOVE_MIN, MOVES_BUDGET / Math.max(1, ordinary)));
  const segments: Segment[] = [];
  let t = 0;
  const add = (s: { kind: Segment['kind']; dur: number; ply?: number; moment?: FilmMoment }) => {
    segments.push({ ...s, start: t } as Segment);
    t += s.dur;
  };
  add({ kind: 'intro', dur: INTRO });
  game.plies.forEach((_, ply) => {
    const moment = byPly.get(ply);
    if (ply === game.plies.length - 1) add({ kind: 'finish', ply, dur: FINISH.lead + FINISH.move + FINISH.hold });
    else if (moment) add({ kind: 'moment', ply, moment, dur: MOMENT.lead + MOMENT.move + MOMENT.hold + MOMENT.out });
    else add({ kind: 'move', ply, dur: step });
  });
  add({ kind: 'outro', dur: OUTRO });
  return { game, evals, moments, segments, duration: t, winner, playerColor };
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export interface FrameState {
  segment: Segment;
  /** Seconds into the segment. */
  local: number;
  /** The half-move on screen, and how far the piece has travelled. -1 before the first move. */
  ply: number;
  progress: number;
  /** 0 = whole board, 1 = fully moved in on the moment. */
  zoom: number;
}

/** What the film shows at a time. The same time always gives the same picture. */
export function frameAt(film: Film, time: number): FrameState {
  const t = Math.max(0, Math.min(film.duration, time));
  const segment = film.segments.find(s => t < s.start + s.dur) ?? film.segments[film.segments.length - 1];
  const local = t - segment.start;
  const last = film.game.plies.length - 1;
  switch (segment.kind) {
    case 'intro': return { segment, local, ply: -1, progress: 1, zoom: 0 };
    case 'outro': return { segment, local, ply: last, progress: 1, zoom: 0 };
    // the piece lands before the next one leaves
    case 'move': return { segment, local, ply: segment.ply, progress: clamp01(local / (segment.dur * 0.7)), zoom: 0 };
    case 'finish': return { segment, local, ply: segment.ply, progress: clamp01((local - FINISH.lead) / FINISH.move), zoom: 0 };
    case 'moment': {
      const out = segment.dur - MOMENT.out;
      return {
        segment, local, ply: segment.ply,
        progress: clamp01((local - MOMENT.lead) / MOMENT.move),
        zoom: local > out ? 1 - clamp01((local - out) / MOMENT.out) : clamp01(local / (MOMENT.lead * 0.8)),
      };
    }
  }
}

export type CueSound = 'move' | 'castling' | 'promotion' | 'en_passant' | 'check' | 'checkmate' | 'victory' | 'defeat' | 'draw' | `capture_${'pawn' | 'knight' | 'bishop' | 'rook' | 'queen'}`;
const CAPTURE: Record<string, CueSound> = { p: 'capture_pawn', n: 'capture_knight', b: 'capture_bishop', r: 'capture_rook', q: 'capture_queen' };

/** When each sound starts, in seconds. */
export function soundCues(film: Film): { at: number; sound: CueSound; level: number }[] {
  const cues: { at: number; sound: CueSound; level: number }[] = [];
  for (const s of film.segments) {
    if (s.kind === 'intro' || s.kind === 'outro') continue;
    const p = film.game.plies[s.ply];
    const land = s.kind === 'move' ? s.dur * 0.7 : s.kind === 'moment' ? MOMENT.lead + MOMENT.move : FINISH.lead + FINISH.move;
    const quick = s.kind === 'move';
    const base: CueSound = p.promotion ? 'promotion' : p.rook ? 'castling' : p.captured ? CAPTURE[p.captured] ?? 'capture_pawn' : 'move';
    // rows of fast moves stay under the moments
    cues.push({ at: s.start + land, sound: quick && base === 'promotion' ? 'move' : base, level: quick ? 0.55 : 1 });
    if (p.mate) cues.push({ at: s.start + land + 0.05, sound: 'checkmate', level: 1 });
    else if (p.check && !quick) cues.push({ at: s.start + land + 0.1, sound: 'check', level: 0.8 });
  }
  const outro = film.segments[film.segments.length - 1];
  const won = film.playerColor ? film.winner === film.playerColor : film.winner === 'w' || film.winner === 'b';
  cues.push({ at: outro.start + 0.2, sound: film.winner === 'draw' || film.winner === null ? 'draw' : won ? 'victory' : 'defeat', level: 0.9 });
  return cues;
}
