import { Chess } from 'chess.js';
import { drawReason } from '../../utils/gameRules';
import type { MatchLogRecord, PieceColor } from '../../types/chess';
import type { Bot, Moment } from './cast';

/** A game against a bot, as it is kept on the device. Everything else is worked out from the moves. */
export interface BotGame { id: string; bot: string; side: PieceColor; coach: boolean; uci: string[]; resigned?: boolean; help: number }
export interface Outcome { result: 'win' | 'loss' | 'draw'; reason: string }

const KEY = 'cheskys_next_bot_game';
export const START_FEN = new Chess().fen();
export const uciOf = (m: { from: string; to: string; promotion?: string }) => m.from + m.to + (m.promotion ?? '');
export const newGame = (bot: string, side: PieceColor, coach: boolean, now = Date.now()): BotGame => ({ id: `bot-${now}`, bot, side, coach, uci: [], help: 0 });

export function boardOf(g: BotGame): Chess {
  const c = new Chess();
  for (const u of g.uci) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  return c;
}

/** How the game ended for the player, or null while it runs. */
export function outcomeOf(g: BotGame, board = boardOf(g)): Outcome | null {
  if (board.isCheckmate()) return { result: board.turn() === g.side ? 'loss' : 'win', reason: 'Checkmate.' };
  if (board.isDraw()) return { result: 'draw', reason: drawReason(board) };
  return g.resigned ? { result: 'loss', reason: 'You resigned.' } : null;
}

/** Back to before the player's last move: one move while the bot thinks, two after its answer. */
export function takeBack(g: BotGame): BotGame {
  const mine = g.side === 'w' ? 0 : 1, n = g.uci.length;
  const last = (n - 1) % 2 === mine ? n - 1 : n - 2;
  return last < 0 ? g : { ...g, uci: g.uci.slice(0, last), help: g.help + 1 };
}

/** The moment to speak about after the newest move, if there is one. */
export function momentOf(g: BotGame, board = boardOf(g)): Moment | null {
  const end = outcomeOf(g, board);
  if (end) return ({ win: 'beaten', loss: 'won', draw: 'draw' } as const)[end.result];
  const last = board.history({ verbose: true }).at(-1);
  if (!last) return 'hello';
  const byBot = last.color !== g.side;
  if (byBot && board.inCheck()) return 'check';
  // Only pieces: a pawn is not worth a word.
  if (last.captured && last.captured !== 'p') return byBot ? 'takes' : 'loses';
  return null;
}

/** For the player's history. Bot games never move the rating. */
export function logOf(g: BotGame, bot: Bot, end: Outcome): Omit<MatchLogRecord, 'date'> {
  const board = boardOf(g);
  board.setHeader('White', g.side === 'w' ? 'You' : bot.name); board.setHeader('Black', g.side === 'w' ? bot.name : 'You');
  board.setHeader('Result', end.result === 'draw' ? '1/2-1/2' : (end.result === 'win') === (g.side === 'w') ? '1-0' : '0-1');
  return {
    id: g.id, mode: 'ai', opponentName: bot.name, opponentElo: bot.elo, playerColor: g.side, result: end.result, reason: end.reason, movesCount: g.uci.length,
    timeControlName: 'No clock', pgn: board.pgn(), finalFen: board.fen(), respectChange: 0, eloChange: 0, practice: true,
  };
}

export const savedBotGame = {
  get(): BotGame | null {
    try {
      const g = JSON.parse(localStorage.getItem(KEY) ?? 'null') as BotGame | null;
      if (!g || !Array.isArray(g.uci) || (g.side !== 'w' && g.side !== 'b')) return null;
      boardOf(g); return g;
    } catch { return null; }
  },
  set(g: BotGame | null) { try { if (g) localStorage.setItem(KEY, JSON.stringify(g)); else localStorage.removeItem(KEY); } catch { /* storage blocked: the game lasts for this visit */ } },
};
