import { Chess } from 'chess.js';
import type { PieceColor } from '../../types/chess';

/** A game being looked at: where it starts, every move, and how many of them are on the board. */
export interface Line { start: string; uci: string[]; san: string[]; at: number }

export const START = new Chess().fen();
export const emptyLine = (start = START): Line => ({ start, uci: [], san: [], at: 0 });

const uciOf = (m: { from: string; to: string; promotion?: string }) => m.from + m.to + (m.promotion ?? '');

/** The position after `n` moves. */
export function positionAt(line: Line, n = line.at): Chess {
  const g = new Chess(line.start);
  for (const u of line.uci.slice(0, n)) g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  return g;
}

/** Plays a move from the shown position. The same move steps forward; another one replaces what followed. */
export function playMove(line: Line, from: string, to: string, promotion?: string): Line | null {
  try {
    const m = positionAt(line).move({ from, to, promotion });
    const uci = uciOf(m);
    if (line.uci[line.at] === uci) return { ...line, at: line.at + 1 };
    return { ...line, uci: [...line.uci.slice(0, line.at), uci], san: [...line.san.slice(0, line.at), m.san], at: line.at + 1 };
  } catch { return null; }
}

function fromGame(g: Chess): Line {
  const moves = g.history({ verbose: true });
  return { start: moves[0]?.before ?? g.fen(), uci: moves.map(uciOf), san: moves.map(m => m.san), at: moves.length };
}

/** Pasted text: a position (FEN) or a game (PGN). Null when it is neither. */
export function readGame(text: string): Line | null {
  const t = text.trim();
  if (!t) return null;
  try { return emptyLine(new Chess(t).fen()); } catch { /* not a position */ }
  try {
    const g = new Chess();
    g.loadPgn(t);
    return g.history().length ? { ...fromGame(g), at: 0 } : null;
  } catch { return null; }
}

/** The address part that holds a game, so a refresh or a shared link opens the same one. */
export function toParams(line: Line, side: PieceColor): string {
  const p = new URLSearchParams();
  if (line.start !== START) p.set('fen', line.start);
  if (line.uci.length) p.set('moves', line.uci.join('.'));
  if (line.at !== line.uci.length) p.set('at', String(line.at));
  if (side === 'b') p.set('side', 'b');
  return p.toString();
}

/** Moves that cannot be played are dropped, with everything after them. */
export function fromParams(search: string): { line: Line; side: PieceColor } {
  const p = new URLSearchParams(search);
  let line = emptyLine();
  try { if (p.get('fen')) line = emptyLine(new Chess(p.get('fen')!).fen()); } catch { /* bad position: the start */ }
  const g = new Chess(line.start);
  for (const u of (p.get('moves') ?? '').split('.').filter(Boolean).slice(0, 600)) {
    try { const m = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); line.uci.push(uciOf(m)); line.san.push(m.san); } catch { break; }
  }
  const at = p.has('at') ? Number(p.get('at')) : NaN;
  line.at = Number.isInteger(at) && at >= 0 && at <= line.uci.length ? at : line.uci.length;
  return { line, side: p.get('side') === 'b' ? 'b' : 'w' };
}

/** An evaluation from White's side, in words a screen reader can say: "+1.3", "White mates in 3". */
export function scoreText(score: number, mateIn: number | null, turn: PieceColor): string {
  if (mateIn !== null) return `${(mateIn >= 0) === (turn === 'w') ? 'White' : 'Black'} mates in ${Math.abs(mateIn)}`;
  const pawns = (turn === 'w' ? score : -score) / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}
