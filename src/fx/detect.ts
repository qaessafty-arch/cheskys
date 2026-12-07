// Reads chess events from the engine. Pure functions over chess.js: they never change a game,
// and they only ever describe moves chess.js accepted and results the game recorded.
import type { Chess, Move } from 'chess.js';
import { reasonKey } from '../utils/resultReasons';
import type { CheckmateVariant, MoveEvent, MoveInfo, OutcomeEvent, PlacedPiece, Side } from './types';

const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');

export function kingSquare(game: Chess, color: Side): string | undefined {
  for (const row of game.board()) for (const c of row) if (c && c.type === 'k' && c.color === color) return c.square;
  return undefined;
}

function moveInfo(m: Move): MoveInfo {
  const info: MoveInfo = { from: m.from, to: m.to, san: m.san, piece: m.piece, color: m.color };
  if (m.captured) {
    info.captured = m.captured;
    // En passant takes the pawn beside the target square, on the mover's starting rank.
    info.capturedSquare = m.flags.includes('e') ? `${m.to[0]}${m.from[1]}` : m.to;
  }
  if (m.promotion) info.promotion = m.promotion;
  if (m.flags.includes('k') || m.flags.includes('q')) {
    const rank = m.from[1];
    const kingSide = m.flags.includes('k');
    info.rookFrom = `${kingSide ? 'h' : 'a'}${rank}`;
    info.rookTo = `${kingSide ? 'f' : 'd'}${rank}`;
  }
  return info;
}

/**
 * The events of the last move of `game`, most important last. A quiet move yields a single
 * 'move' event; a capture that gives check yields 'capture' then 'check', and so on.
 * Returns [] when no move has been played.
 */
export function detectMoveEvents(game: Chess): MoveEvent[] {
  const history = game.history({ verbose: true }) as Move[];
  const last = history[history.length - 1];
  if (!last) return [];
  const fen = game.fen();
  const ply = history.length;
  const move = moveInfo(last);
  const base = { fen, ply, move };
  const events: MoveEvent[] = [];

  if (last.flags.includes('k') || last.flags.includes('q')) events.push({ ...base, type: 'castling' });
  else if (last.flags.includes('e')) events.push({ ...base, type: 'en_passant' });
  else if (last.captured) events.push({ ...base, type: 'capture' });
  if (last.promotion) events.push({ ...base, type: 'promotion' });
  if (events.length === 0) events.push({ ...base, type: 'move' });

  if (game.inCheck()) {
    const side = game.turn();
    const king = kingSquare(game, side);
    // The pieces that attack the king now: one, or two for a double check.
    const checkers = king ? game.attackers(king as never, other(side)) : [];
    events.push({ ...base, type: 'check', kingSquare: king, checkers });
  }
  return events;
}

/** Pieces that moved in the last few half-moves, where they stood before: the repeated positions. */
function repetitionEchoes(game: Chess): PlacedPiece[] {
  const history = game.history({ verbose: true }) as Move[];
  const seen = new Set<string>();
  const echoes: PlacedPiece[] = [];
  for (const m of history.slice(-8).reverse()) {
    if (seen.has(m.from)) continue;
    seen.add(m.from);
    echoes.push({ square: m.from, type: m.piece, color: m.color });
    if (echoes.length >= 6) break;
  }
  return echoes;
}

function halfmoveClock(fen: string): number {
  const n = Number(fen.split(' ')[4]);
  return Number.isFinite(n) ? n : 0;
}

/**
 * The outcome the position itself decides (checkmate or one of the automatic draws), in the
 * same order as utils/gameRules drawReason, or null when the game goes on.
 */
export function detectPositionOutcome(game: Chess, variant?: CheckmateVariant, variantChosen = false): OutcomeEvent | null {
  const ply = game.history().length;
  if (ply === 0 && !game.isGameOver()) return null;
  const fen = game.fen();
  const kings = { w: kingSquare(game, 'w'), b: kingSquare(game, 'b') };
  const base = { fen, ply, kingSquares: kings };
  if (game.isCheckmate()) {
    const loser = game.turn();
    const king = kings[loser];
    return {
      ...base,
      type: 'checkmate',
      winner: other(loser),
      loser,
      checkers: king ? game.attackers(king as never, other(loser)) : [],
      variant,
      variantChosen,
      reason: 'Checkmate',
    };
  }
  if (game.isStalemate()) return { ...base, type: 'stalemate', winner: 'draw', loser: game.turn(), reason: 'Stalemate' };
  if (game.isThreefoldRepetition()) return { ...base, type: 'threefold', winner: 'draw', echoes: repetitionEchoes(game), reason: 'Threefold repetition' };
  if (game.isInsufficientMaterial()) return { ...base, type: 'insufficient', winner: 'draw', reason: 'Insufficient material' };
  if (game.isDrawByFiftyMoves()) return { ...base, type: 'fifty_move', winner: 'draw', halfmoves: halfmoveClock(fen), reason: 'Fifty-move rule' };
  return null;
}

export interface RecordedResult {
  winner: Side | 'draw' | null;
  reason: string;
  /** Online match status, when there is one ('resigned', 'timeout', 'abandoned', ...). */
  status?: string | null;
}

/**
 * The outcome event for a result the game recorded (by the engine, a player, the clock or the
 * server), checked against the final position. Returns null for results it cannot place
 * (a cancelled match, an unknown reason), which then get no cinematic, only the result panel.
 */
export function outcomeFromResult(result: RecordedResult, game: Chess, fallbackVariant: CheckmateVariant = 'classic'): OutcomeEvent | null {
  const reason = (result.reason || '').trim();
  const lower = `${result.status || ''} ${reason}`.toLowerCase();
  const fen = game.fen();
  const ply = game.history().length;
  const kings = { w: kingSquare(game, 'w'), b: kingSquare(game, 'b') };
  const winner: Side | 'draw' = result.winner === 'w' || result.winner === 'b' ? result.winner : 'draw';
  const base = { fen, ply, kingSquares: kings, winner, reason };
  const key = reasonKey(reason)?.key;
  const sideOf = (w: string | undefined): Side | undefined => (w === 'white' ? 'w' : w === 'black' ? 'b' : undefined);
  const named = reasonKey(reason)?.sides;

  // Checkmate: only shown when the final position really is checkmate, so a king is never
  // shown falling in a position where it is not mated.
  const executed = /execut/.test(lower);
  const spared = /\bspare|mercy|merc(i|y)/.test(lower);
  if (executed || spared || key === 'checkmate' || key === 'checkmateWins' || /checkmate/.test(lower)) {
    const mate = game.isCheckmate() ? detectPositionOutcome(game) : null;
    if (!mate) return null;
    const variant: CheckmateVariant = executed ? 'execution' : spared ? 'mercy' : fallbackVariant;
    return { ...mate, reason, variant, variantChosen: executed || spared };
  }

  if (key === 'resigned' || key === 'resignedNamed' || key === 'resignation' || /resign/.test(lower)) {
    if (winner === 'draw') return null;
    return { ...base, type: 'resignation', loser: sideOf(named?.side) ?? other(winner) };
  }

  if (key === 'timeout' || key === 'timeoutPlain' || key === 'timeoutNoMaterial' || key === 'timeoutDraw' || /time ?out|ran out of time|flag/.test(lower)) {
    const flagged = sideOf(named?.side) ?? (winner !== 'draw' ? other(winner) : game.turn());
    return { ...base, type: 'timeout', loser: flagged };
  }

  if (key === 'agreed' || /agreed/.test(lower)) return { ...base, type: 'draw_agreed', winner: 'draw' };

  if (key === 'abandoned' || /abandon|left the game|disconnected/.test(lower)) {
    if (winner === 'draw') return null;
    return { ...base, type: 'abandoned', loser: other(winner) };
  }

  if (key === 'stalemate' || key === 'repetition' || key === 'insufficientMaterial' || key === 'fiftyMoves' || key === 'drawn' || winner === 'draw') {
    const fromBoard = detectPositionOutcome(game);
    if (fromBoard && fromBoard.winner === 'draw') return { ...fromBoard, reason };
    if (key === 'stalemate' || key === 'repetition' || key === 'insufficientMaterial' || key === 'fiftyMoves') return null; // the board disagrees: show nothing
    if (key === 'drawn' && result.winner === 'draw') return { ...base, type: 'draw', winner: 'draw' };
    return null;
  }
  return null;
}
