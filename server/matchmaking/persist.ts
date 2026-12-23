// Turning a match into its saved record and back. Pure functions, no I/O.
//
// The saved record is the browser-facing online_matches document. The server writes the game
// state fields below; browsers keep writing only lobby fields (seats while the room is open,
// chat, tournament links). A record the server has never written (no serverVersion) is a lobby
// record: its position, clocks and result are ignored and the game starts from the opening.

import { Chess } from 'chess.js';
import type { MatchSession, MatchStatus, TimeControl } from './types.js';
import type { StoredMatch } from './matchStore.js';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** Fields only the server writes (firestore.rules refuses them from browsers). */
export const SERVER_FIELDS = [
  'fen', 'pgn', 'turn', 'moves', 'ucis', 'moveCount', 'winner', 'result',
  'whiteSecondsRemaining', 'blackSecondsRemaining',
  'lastMoveFrom', 'lastMoveTo', 'lastMoveTimestamp',
  'fateDeadline', 'drawOfferFrom', 'rematchOfferFrom',
  'serverVersion', 'serverUpdatedAt', 'serverMeta',
] as const;

/** Server-played opponents in the worldwide queue. */
export function isBotUid(uid: unknown): boolean {
  return typeof uid === 'string' && uid.startsWith('ww_');
}

const isGuestPlaceholder = (uid: string) => !uid || uid === 'guest_white' || uid === 'guest_black';

/** A time control from a record, kept within sane bounds (the record's creator chose it). */
export function clampTimeControl(tc: any): TimeControl {
  const initial = Number(tc?.initialSeconds);
  const inc = Number(tc?.incrementSeconds);
  return {
    name: typeof tc?.name === 'string' && tc.name ? tc.name.slice(0, 40) : 'Rapid 10 min',
    initialSeconds: Number.isFinite(initial) ? Math.min(10800, Math.max(15, Math.round(initial))) : 600,
    incrementSeconds: Number.isFinite(inc) ? Math.min(180, Math.max(0, Math.round(inc))) : 0,
  };
}

/** The record's status word for a match ('in_progress', 'awaiting_fate', 'resigned', ...). */
export function recordStatus(match: MatchSession): string {
  if (match.pendingFate) return 'awaiting_fate';
  switch (match.status) {
    case 'waiting': return 'waiting';
    case 'starting':
    case 'active': return 'in_progress';
    case 'aborted':
    case 'cancelled':
    case 'expired': return 'aborted';
    default:
      if (match.endReason === 'resignation') return 'resigned';
      if (match.endWinner === 'draw') return 'draw';
      return 'completed';
  }
}

const nameOf = (match: MatchSession, side: 'w' | 'b') =>
  (side === 'w' ? match.whiteName : match.blackName) || (side === 'w' ? 'White' : 'Black');

/** The sentence shown under the result. */
export function resultText(match: MatchSession): string | null {
  if (match.fateChoice) return match.fateChoice === 'execute' ? 'Executed' : 'Spared';
  const r = match.endReason;
  const w = match.endWinner;
  if (!r) return null;
  const loser = w === 'w' ? 'b' : 'w';
  switch (r) {
    case 'checkmate': return w === 'w' || w === 'b' ? `Checkmate! ${nameOf(match, w)} wins the match.` : 'Checkmate.';
    case 'resignation': return `${nameOf(match, loser)} resigned the match.`;
    case 'timeout': return `${nameOf(match, loser)} ran out of time.`;
    case 'abandoned': return `${nameOf(match, loser)} left the game.`;
    case 'agreement': return 'Draw agreed by both players.';
    case 'stalemate': return 'Stalemate.';
    case 'draw': return 'Game drawn.';
    default: return r;
  }
}

/** How many moves led to a position from the normal starting position. */
function pliesAt(fen: string): number {
  const [, turn, , , , fullmove] = fen.split(' ');
  return (Number(fullmove) - 1) * 2 + (turn === 'b' ? 1 : 0);
}

/**
 * The moves so far. The match keeps its own list; asking chess.js means replaying the whole game,
 * which is only done when the list does not cover it (a game that began from a set position).
 */
function playedMoves(match: MatchSession, fen: string): Array<{ from: string; to: string; san: string }> {
  return match.movesList.length === pliesAt(fen) ? match.movesList : match.chess.history({ verbose: true });
}

/**
 * The game's PGN. chess.js writes it by replaying the whole game, once per move for every game on
 * the server; here the newest move is added to the text of the position before it. The result is
 * the same text (persist.test.ts), and anything unusual is still written by chess.js.
 */
export function pgnOf(match: MatchSession, fen: string = match.chess.fen()): string {
  const kept = match.pgnAt;
  if (kept?.fen === fen) return kept.pgn;
  const plies = pliesAt(fen);
  const newest = match.movesList[plies - 1];
  let pgn: string;
  if (kept && newest && plies === match.movesList.length && pliesAt(kept.fen) === plies - 1 && kept.pgn.endsWith(' *')) {
    const number = plies % 2 === 1 ? `${plies === 1 ? '\n' : ' '}${(plies + 1) / 2}.` : '';
    pgn = `${kept.pgn.slice(0, -2)}${number} ${newest.san} *`;
  } else {
    pgn = match.chess.pgn();
  }
  match.pgnAt = { fen, pgn };
  return pgn;
}

/** The fields the server saves for a match. */
export function snapshotOf(match: MatchSession): StoredMatch {
  const fen = match.chess.fen();
  const history = playedMoves(match, fen);
  const last = history[history.length - 1];
  return {
    fen,
    pgn: pgnOf(match, fen),
    turn: match.chess.turn(),
    moves: history.map((m) => m.san),
    moveCount: history.length,
    lastMoveFrom: last?.from ?? null,
    lastMoveTo: last?.to ?? null,
    lastMoveTimestamp: match.lastMoveAt,
    whiteSecondsRemaining: Math.max(0, Math.round(match.whiteSecondsRemaining * 10) / 10),
    blackSecondsRemaining: Math.max(0, Math.round(match.blackSecondsRemaining * 10) / 10),
    status: recordStatus(match),
    winner: match.endWinner ?? null,
    reason: resultText(match),
    drawOfferFrom: match.drawOfferedBy ?? null,
    rematchOfferFrom: match.rematchOfferedBy ?? null,
    fateDeadline: match.pendingFate?.deadline ?? null,
    serverVersion: match.version ?? 0,
    ...(match.isPrivate ? { visibility: 'private' } : {}),
    serverMeta: {
      fromOpening: !!match.fromOpening,
      movedVerified: [...(match.movedVerified ?? [])],
      resultRecorded: !!match.resultRecorded,
      endReason: match.endReason ?? null,
      fateWinner: match.pendingFate?.winner ?? null,
      fateRated: !!match.pendingFate?.rated,
      gameNumber: match.gameNumber ?? 1,
    },
    updatedAt: new Date().toISOString(),
  };
}

/** How long a game the browsers were writing may sit idle and still carry on under the server. */
export const LEGACY_MAX_AGE_MS = 6 * 60 * 60 * 1000;

/**
 * The game in a record the browsers wrote before the server owned it: its moves replayed from the
 * PGN (or the move list), and only if they are legal, reach the position the record shows, and
 * the record changed in the last few hours. Anything else is null.
 */
export function legacyGame(data: StoredMatch, now = Date.now()): Chess | null {
  const touched = Date.parse(String(data?.updatedAt ?? data?.lastMoveTimestamp ?? data?.createdAt ?? ''));
  if (!Number.isFinite(touched) || now - touched > LEGACY_MAX_AGE_MS) return null;
  const chess = new Chess();
  try {
    if (typeof data?.pgn === 'string' && data.pgn.trim()) chess.loadPgn(data.pgn);
    else if (Array.isArray(data?.moves) && data.moves.length > 0) {
      for (const m of data.moves) chess.move(String(typeof m === 'string' ? m : m?.san ?? ''));
    } else return null;
  } catch {
    return null;
  }
  if (chess.history().length === 0 || chess.isGameOver()) return null;
  // The position must be the one the record shows (same board, side to move and castling rights; en passant is written differently by different libraries).
  if (typeof data?.fen === 'string' && data.fen.split(' ').slice(0, 3).join(' ') !== chess.fen().split(' ').slice(0, 3).join(' ')) return null;
  return chess;
}

export type RestoredMatch =
  | { kind: 'live'; match: MatchSession; fate?: { winner: 'w' | 'b'; deadline: number; rated: boolean } }
  | { kind: 'finished' }
  | { kind: 'unusable'; why: string };

const FINISHED = new Set(['completed', 'resigned', 'draw', 'aborted', 'checkmate', 'timeout', 'abandoned', 'cancelled', 'expired']);

/**
 * A match rebuilt from its saved record. A record the server never wrote is a lobby: the game
 * starts from the opening with full clocks, whatever the browser put in it. A lobby record that
 * already shows moves was written by a browser before the server owned the game (or forged),
 * and is not used.
 */
export function matchFromStored(id: string, data: StoredMatch, now = Date.now()): RestoredMatch {
  const status = String(data?.status ?? '');
  if (FINISHED.has(status)) return { kind: 'finished' };

  const tc = clampTimeControl(data?.timeControl);
  const serverOwned = typeof data?.serverVersion === 'number';
  let legacyInProgress = false;
  let chess: Chess;
  if (serverOwned) {
    chess = new Chess();
    try {
      if (typeof data.pgn === 'string' && data.pgn.trim()) chess.loadPgn(data.pgn);
      if (typeof data.fen === 'string' && chess.fen() !== data.fen) chess = new Chess(data.fen);
    } catch {
      return { kind: 'unusable', why: 'saved position does not load' };
    }
  } else {
    const hasMoves = (Array.isArray(data?.moves) && data.moves.length > 0)
      || (typeof data?.pgn === 'string' && data.pgn.trim() !== '')
      || (typeof data?.fen === 'string' && data.fen !== START_FEN);
    chess = new Chess();
    if (hasMoves) {
      // A game already under way when the server took over the record (written by the browsers
      // under the old rules). It carries on only if it is recent and its moves replay legally to
      // the position it shows; it is never rated (the server did not see it from the opening).
      const legacy = legacyGame(data, now);
      if (!legacy) return { kind: 'unusable', why: 'game record was not written by the game server' };
      chess = legacy;
      legacyInProgress = true;
    }
  }

  const whiteUid = String(data?.whitePlayer?.uid || data?.whiteId || '');
  const blackUid = String(data?.blackPlayer?.uid || data?.blackId || '');
  const plies = chess.history().length;
  const meta = serverOwned ? (data.serverMeta ?? {}) : {};

  let matchStatus: MatchStatus;
  if (status === 'awaiting_fate') matchStatus = 'completed';
  else if (plies > 0) matchStatus = 'active';
  else if (!isGuestPlaceholder(whiteUid) && !isGuestPlaceholder(blackUid)) matchStatus = 'starting';
  else matchStatus = 'waiting';

  const capturedByWhite: string[] = [];
  const capturedByBlack: string[] = [];
  const movesList = chess.history({ verbose: true }).map((m) => {
    if (m.captured) (m.color === 'w' ? capturedByWhite : capturedByBlack).push(m.captured);
    return { from: m.from, to: m.to, san: m.san, piece: m.piece, captured: m.captured, timestamp: 0 };
  });

  const secs = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(tc.initialSeconds + 600 + plies * tc.incrementSeconds, Math.max(0, n)) : tc.initialSeconds;
  };

  const match: MatchSession = {
    matchId: id,
    gameCode: String(data?.code || (id.length <= 8 ? id.toUpperCase() : id.slice(-6).toUpperCase())),
    whiteUid,
    blackUid,
    whiteName: data?.whitePlayer?.displayName ?? 'White',
    blackName: data?.blackPlayer?.displayName ?? 'Black',
    whiteRating: Number(data?.whitePlayer?.elo) || 1200,
    blackRating: Number(data?.blackPlayer?.elo) || 1200,
    pool: 'custom',
    rated: false,
    timeControl: tc,
    status: matchStatus,
    createdAt: now,
    lastMoveAt: now,
    whiteSecondsRemaining: serverOwned || legacyInProgress ? secs(data.whiteSecondsRemaining) : tc.initialSeconds,
    blackSecondsRemaining: serverOwned || legacyInProgress ? secs(data.blackSecondsRemaining) : tc.initialSeconds,
    movesCount: plies,
    movesList,
    capturedByWhite,
    capturedByBlack,
    chess,
    blurCountWhite: 0,
    blurCountBlack: 0,
    fromOpening: serverOwned ? !!meta.fromOpening : !legacyInProgress,
    movedVerified: new Set(Array.isArray(meta.movedVerified) ? meta.movedVerified.filter((u: unknown) => typeof u === 'string') : []),
    resultRecorded: !!meta.resultRecorded,
    drawOfferedBy: serverOwned && typeof data.drawOfferFrom === 'string' ? data.drawOfferFrom : null,
    version: serverOwned ? data.serverVersion : 0,
    gameNumber: serverOwned && Number.isInteger(meta.gameNumber) && meta.gameNumber > 0 ? meta.gameNumber : 1,
    docPlayers: { white: data?.whitePlayer ?? null, black: data?.blackPlayer ?? null },
  };

  if (status === 'awaiting_fate') {
    const winner = meta.fateWinner === 'w' || meta.fateWinner === 'b' ? meta.fateWinner
      : data?.winner === 'w' || data?.winner === 'b' ? data.winner : null;
    if (!winner) return { kind: 'unusable', why: 'awaiting a choice with no winner' };
    match.endReason = 'checkmate';
    match.endWinner = winner;
    const deadline = Number(data.fateDeadline) || now;
    return { kind: 'live', match, fate: { winner, deadline, rated: !!meta.fateRated } };
  }
  return { kind: 'live', match };
}
