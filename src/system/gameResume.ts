import { Chess } from 'chess.js';
import type { MoveLog, OnlineMatchSession, PieceColor, PieceType, TimeControl } from '../types/chess';

/**
 * An unfinished game against the bot (or pass-and-play) kept in sessionStorage so a
 * refresh can offer to resume it. Only the moves and the game's settings are kept:
 * no account data, names or tokens. sessionStorage is per tab and cleared when the
 * tab closes, which matches how long a casual game should be recoverable.
 */
export const LOCAL_GAME_KEY = 'cheskys_local_game_v1';

export interface SavedLocalGame {
  v: 1;
  mode: 'ai' | 'pass_and_play';
  botId: string;
  timeControl: TimeControl;
  playerColor: PieceColor;
  /** Moves in order, as from-to squares and an optional promotion piece. */
  moves: { from: string; to: string; promotion?: PieceType }[];
  whiteTime: number;
  blackTime: number;
  savedAt: number;
}

/** A saved game older than this is not offered (the player has moved on). */
export const LOCAL_GAME_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const SQUARE = /^[a-h][1-8]$/;
const PROMOTION = new Set(['q', 'r', 'b', 'n']);
const CATEGORIES = new Set(['bullet', 'blitz', 'rapid', 'classical', 'unlimited']);

function isTimeControl(v: any): v is TimeControl {
  return !!v && typeof v.id === 'string' && typeof v.name === 'string'
    && Number.isFinite(v.initialSeconds) && v.initialSeconds >= 0
    && Number.isFinite(v.incrementSeconds) && v.incrementSeconds >= 0
    && CATEGORIES.has(v.category);
}

/** Checks a parsed value and returns it as a saved game, or null when anything is off. */
export function parseSavedLocalGame(raw: unknown, now = Date.now()): SavedLocalGame | null {
  const v = raw as any;
  if (!v || v.v !== 1) return null;
  if (v.mode !== 'ai' && v.mode !== 'pass_and_play') return null;
  if (typeof v.botId !== 'string' || !isTimeControl(v.timeControl)) return null;
  if (v.playerColor !== 'w' && v.playerColor !== 'b') return null;
  if (!Array.isArray(v.moves) || v.moves.length === 0 || v.moves.length > 1000) return null;
  for (const m of v.moves) {
    if (!m || !SQUARE.test(m.from) || !SQUARE.test(m.to)) return null;
    if (m.promotion !== undefined && !PROMOTION.has(m.promotion)) return null;
  }
  if (!Number.isFinite(v.whiteTime) || !Number.isFinite(v.blackTime) || v.whiteTime < 0 || v.blackTime < 0) return null;
  if (!Number.isFinite(v.savedAt) || now - v.savedAt > LOCAL_GAME_MAX_AGE_MS || v.savedAt > now + 60_000) return null;
  // The moves must replay into a game that is still going.
  const replay = replayMoves(v.moves);
  if (!replay || replay.game.isGameOver()) return null;
  return v as SavedLocalGame;
}

/**
 * Replays saved moves into a game and its move list. Returns null if any move is
 * illegal (a tampered or outdated save is dropped, not half-restored).
 */
export function replayMoves(moves: SavedLocalGame['moves']): { game: Chess; logs: MoveLog[] } | null {
  const game = new Chess();
  const logs: MoveLog[] = [];
  try {
    for (const m of moves) {
      const r = game.move({ from: m.from, to: m.to, promotion: m.promotion });
      if (!r) return null;
      logs.push({
        san: r.san, from: r.from, to: r.to, piece: r.piece as PieceType, color: r.color as PieceColor,
        captured: r.captured as PieceType | undefined, promotion: r.promotion as PieceType | undefined, fen: game.fen(),
      });
    }
  } catch {
    return null;
  }
  return { game, logs };
}

export function loadSavedLocalGame(storage: Pick<Storage, 'getItem' | 'removeItem'> | null = safeSession()): SavedLocalGame | null {
  if (!storage) return null;
  try {
    const text = storage.getItem(LOCAL_GAME_KEY);
    if (!text) return null;
    const game = parseSavedLocalGame(JSON.parse(text));
    if (!game) storage.removeItem(LOCAL_GAME_KEY);
    return game;
  } catch {
    return null;
  }
}

export function storeLocalGame(game: SavedLocalGame, storage: Pick<Storage, 'setItem'> | null = safeSession()): void {
  try { storage?.setItem(LOCAL_GAME_KEY, JSON.stringify(game)); } catch { /* storage full or blocked: no resume */ }
}

export function clearLocalGame(storage: Pick<Storage, 'removeItem'> | null = safeSession()): void {
  try { storage?.removeItem(LOCAL_GAME_KEY); } catch { /* nothing to clear */ }
}

function safeSession(): Storage | null {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; }
}

/** Whether a signed-in player has a seat in an online match (spectators do not). */
export function isMatchParticipant(session: Pick<OnlineMatchSession, 'hostId' | 'guestId' | 'whiteId' | 'blackId' | 'whitePlayer' | 'blackPlayer'> | null | undefined, uid: string | null | undefined): boolean {
  if (!session || !uid) return false;
  return [session.hostId, session.guestId, session.whiteId, session.blackId, session.whitePlayer?.uid, session.blackPlayer?.uid]
    .some(id => typeof id === 'string' && id !== '' && id === uid);
}
