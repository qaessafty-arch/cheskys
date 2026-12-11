/**
 * Grading a quiz answer. The quiz player uses it for instant feedback; the game server uses the
 * same function before recording a result or paying KÛRO, so a client cannot claim a right
 * answer it did not give.
 */
import { Chess } from 'chess.js';
import type { QuizQuestion } from './types';
import { parseUci } from './practice';

/** The answer as sent: text for choices, a square, a UCI or SAN move, or a number. */
export type QuizAnswer = string;

const MAX_ANSWER = 160;

export function grade(q: QuizQuestion, answer: unknown): boolean {
  if (typeof answer !== 'string' || answer.length === 0 || answer.length > MAX_ANSWER) return false;
  switch (q.format) {
    case 'choice':
    case 'true-false':
      return !!q.choices?.includes(answer) && answer === q.answer;
    case 'square':
      return /^[a-h][1-8]$/.test(answer) && (q.acceptSquares ?? [q.answer]).includes(answer);
    case 'number':
      return /^\d{1,4}$/.test(answer.trim()) && Number(answer.trim()) === Number(q.answer);
    case 'move': {
      if (!q.fen) return false;
      const game = new Chess(q.fen);
      let played;
      try {
        const uci = parseUci(answer);
        played = game.move(uci ?? answer);
      } catch {
        return false;
      }
      if (q.anyMate) return game.isCheckmate();
      const expected = new Chess(q.fen).move(q.answer);
      return played.from === expected.from && played.to === expected.to && (played.promotion ?? '') === (expected.promotion ?? '');
    }
    default:
      return false;
  }
}

/** How many questions a full quiz of one level asks, and the score that passes it. */
export const QUIZ_LENGTH = 10;
export const PASS_SCORE = 8;

/**
 * Picks a level quiz: a fixed number of questions from that level, mixing formats, in an order
 * set by `seed`. Questions the learner has not yet answered correctly come first.
 */
export function pickQuiz(bank: QuizQuestion[], level: number, seed: number, mastered: ReadonlySet<string> = new Set()): QuizQuestion[] {
  const pool = bank.filter(q => q.level === level);
  let s = (seed >>> 0) || 1;
  const rand = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const shuffled = pool.map(q => ({ q, k: rand() + (mastered.has(q.id) ? 1 : 0) })).sort((a, b) => a.k - b.k).map(x => x.q);
  return shuffled.slice(0, Math.min(QUIZ_LENGTH, shuffled.length));
}
