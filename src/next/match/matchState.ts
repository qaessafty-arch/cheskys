import { Chess } from 'chess.js';
import type { OnlineMatchSession, PieceColor } from '../../types/chess';

/**
 * What the board shows, from three sources: the saved record (who plays, status, offers),
 * the game server's messages (moves, clocks) and the player's own move while it is checked.
 * The server decides everything; nothing here is sent back as fact.
 */
export interface MatchState {
  record: OnlineMatchSession | null;
  fen: string;
  pgn: string;
  moves: string[];
  last: { from: string; to: string } | null;
  /** Seconds left when `at` (ms) was read. */
  clock: { w: number; b: number; at: number };
  /** My move is on the board but the server has not answered. */
  waiting: boolean;
}

export const START_FEN = new Chess().fen();
export const START: MatchState = { record: null, fen: START_FEN, pgn: '', moves: [], last: null, clock: { w: 0, b: 0, at: 0 }, waiting: false };

export function plyOf(fen: string): number {
  const [, turn, , , , full] = fen.split(' ');
  return (Number(full) - 1) * 2 + (turn === 'b' ? 1 : 0);
}

export const turnOf = (fen: string): PieceColor => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

const LIVE = ['in_progress', 'active', 'ready'];
export const isLive = (r: OnlineMatchSession | null): boolean => !!r && LIVE.includes(r.status);

/** The game with its moves when the record holds them, otherwise the bare position. */
export function gameOf(pgn: string | null | undefined, fen: string): Chess {
  if (pgn?.trim()) {
    try {
      const g = new Chess();
      g.loadPgn(pgn);
      if (g.fen() === fen) return g;
    } catch { /* an unreadable record: show the position */ }
  }
  return new Chess(fen);
}

function board(pgn: string | null | undefined, fen: string): Pick<MatchState, 'fen' | 'pgn' | 'moves' | 'last'> {
  const history = gameOf(pgn, fen).history({ verbose: true });
  const end = history[history.length - 1];
  return { fen, pgn: pgn ?? '', moves: history.map(m => m.san), last: end ? { from: end.from, to: end.to } : null };
}

/** The saved record changed. An older position never takes back a newer one, except when a new game starts. */
export function fromRecord(s: MatchState, record: OnlineMatchSession, now: number): MatchState {
  if (!record.fen) return s;
  const newGame = !!s.record && !isLive(s.record) && isLive(record);
  if (s.record && !newGame && plyOf(record.fen) < plyOf(s.fen)) return { ...s, record };
  const turn = turnOf(record.fen);
  const spent = isLive(record) && plyOf(record.fen) > 0 && record.lastMoveTimestamp ? Math.max(0, (now - record.lastMoveTimestamp) / 1000) : 0;
  return {
    ...board(record.pgn, record.fen),
    record,
    clock: {
      w: Math.max(0, record.whiteSecondsRemaining - (turn === 'w' ? spent : 0)),
      b: Math.max(0, record.blackSecondsRemaining - (turn === 'b' ? spent : 0)),
      at: now,
    },
    waiting: false,
  };
}

/** The server's answer to joining, also after a refused move: its position is the game. */
export function fromJoined(s: MatchState, d: any, now: number): MatchState {
  if (!d?.success || typeof d.fen !== 'string') return s;
  return { ...s, ...board(d.pgn, d.fen), clock: { w: d.whiteSecondsRemaining, b: d.blackSecondsRemaining, at: now }, waiting: false };
}

export function fromMoveMade(s: MatchState, d: any, now: number): MatchState {
  if (typeof d?.fen !== 'string') return s;
  const next = board(d.pgn, d.fen);
  return {
    ...s, ...next,
    last: d.from && d.to ? { from: d.from, to: d.to } : next.last,
    clock: { w: d.whiteSecondsRemaining ?? s.clock.w, b: d.blackSecondsRemaining ?? s.clock.b, at: now },
    waiting: false,
  };
}

export function fromClock(s: MatchState, d: any, now: number): MatchState {
  if (typeof d?.whiteMs !== 'number' || typeof d?.blackMs !== 'number') return s;
  return { ...s, clock: { w: d.whiteMs / 1000, b: d.blackMs / 1000, at: now } };
}

/** The player's own move, shown at once. Null when it is not legal. */
export function applyMove(s: MatchState, from: string, to: string, promotion = 'q'): MatchState | null {
  const g = gameOf(s.pgn, s.fen);
  try { g.move({ from, to, promotion }); } catch { return null; }
  return { ...s, ...board(g.pgn(), g.fen()), last: { from, to }, waiting: true };
}

export function clockAt(s: MatchState, side: PieceColor, now: number): number {
  const left = s.clock[side];
  const running = isLive(s.record) && plyOf(s.fen) > 0 && turnOf(s.fen) === side;
  return running ? Math.max(0, left - Math.max(0, now - s.clock.at) / 1000) : left;
}

export type Outcome = 'won' | 'lost' | 'draw' | 'white' | 'black' | 'cancelled';

export function outcome(r: OnlineMatchSession | null, seat: PieceColor | null): Outcome | null {
  if (!r || isLive(r) || r.status === 'waiting') return null;
  if (r.status === 'aborted') return 'cancelled';
  if (r.winner === 'w' || r.winner === 'b') return seat ? (r.winner === seat ? 'won' : 'lost') : r.winner === 'w' ? 'white' : 'black';
  return r.winner === 'draw' || r.status === 'draw' ? 'draw' : 'cancelled';
}
