/**
 * Checking a practice attempt. The same function runs in the lesson player (to react to each
 * move) and on the game server (to confirm a lesson was really completed before paying KÛRO).
 */
import { Chess, type Move } from 'chess.js';
import type { PracticeTask } from './types';

/** A move as the board reports it. */
export interface BoardMove { from: string; to: string; promotion?: string }

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export function parseUci(uci: string): BoardMove | null {
  if (typeof uci !== 'string' || !UCI.test(uci)) return null;
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] };
}

/** Plays a move on a copy-free game; null when it is illegal. */
function tryMove(game: Chess, m: BoardMove | string): Move | null {
  try { return game.move(m as any); } catch { return null; }
}

/** Number of pieces giving check to the side to move. */
export function checkers(game: Chess): number {
  const turn = game.turn();
  const board = game.board();
  let king = '';
  for (const row of board) for (const sq of row) if (sq && sq.type === 'k' && sq.color === turn) king = sq.square;
  if (!king) return 0;
  return game.attackers(king as any, turn === 'w' ? 'b' : 'w').length;
}

export type StepVerdict =
  | { kind: 'illegal' }
  | { kind: 'wrong'; san: string }
  | { kind: 'progress'; san: string; reply?: string }
  | { kind: 'solved'; san: string };

/**
 * Judges the learner's move number `ply` (0, 2, 4, ... in the line) for a task, on a game that
 * is at that point of the task. Does not change `game` unless the move is right; when right,
 * also plays the board's reply.
 */
export function judgeStep(task: PracticeTask, game: Chess, move: BoardMove, ply: number): StepVerdict {
  const probe = new Chess(game.fen());
  const played = tryMove(probe, move);
  if (!played) return { kind: 'illegal' };
  const san = played.san;
  if (task.goal !== 'exact') {
    const ok = task.goal === 'mate' ? probe.isCheckmate()
      : task.goal === 'check' ? probe.inCheck()
      : checkers(probe) >= 2;
    if (!ok) return { kind: 'wrong', san };
    game.move(move as any);
    return { kind: 'solved', san };
  }
  const expected = task.line[ply];
  const before = game.fen();
  const isMain = sameMove(before, expected, played);
  const isAlt = !isMain && ply === 0 && (task.alsoAccept ?? []).some(a => sameMove(before, a, played));
  if (!isMain && !isAlt) return { kind: 'wrong', san };
  game.move(move as any);
  // An accepted alternative first move ends the task: the written line no longer applies.
  if (isAlt) return { kind: 'solved', san };
  const reply = task.line[ply + 1];
  if (!reply) return { kind: 'solved', san };
  game.move(reply);
  if (ply + 2 >= task.line.length) return { kind: 'solved', san };
  return { kind: 'progress', san, reply };
}

function sameMoveOnGame(game: Chess, san: string | undefined, played: Move): boolean {
  if (!san) return false;
  const m = tryMove(game, san);
  return !!m && m.from === played.from && m.to === played.to && (m.promotion ?? '') === (played.promotion ?? '');
}

/** Whether SAN `san`, played from `fen`, is the same move as `played`. */
function sameMove(fen: string, san: string | undefined, played: Move): boolean {
  return sameMoveOnGame(new Chess(fen), san, played);
}

/**
 * Replays a whole attempt (the learner's moves only, in UCI) and says whether it solves the
 * task. Used by the server: it trusts nothing but the moves.
 */
export function solves(task: PracticeTask, uciMoves: unknown): boolean {
  if (!Array.isArray(uciMoves) || uciMoves.length === 0 || uciMoves.length > 20) return false;
  let game: Chess;
  try { game = new Chess(task.fen); } catch { return false; }
  for (let i = 0; i < uciMoves.length; i++) {
    const move = parseUci(uciMoves[i] as string);
    if (!move) return false;
    const v = judgeStep(task, game, move, i * 2);
    if (v.kind === 'solved') return i === uciMoves.length - 1;
    if (v.kind !== 'progress') return false;
  }
  return false;
}

/** The learner's side in a task. */
export const learnerColor = (task: PracticeTask): 'w' | 'b' => (task.fen.split(' ')[1] === 'b' ? 'b' : 'w');
