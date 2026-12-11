/**
 * The Academy's shapes. Everything here is plain data shared by the app and the game server:
 * the server replays practice lines and grades quiz answers from the same files, so what the
 * page shows and what the ledger pays for can never disagree.
 */

/** Six steps, from first contact with the board to master-level ideas. */
export const DIFFICULTIES = ['beginner', 'novice', 'intermediate', 'advanced', 'expert', 'master'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** One step of a guided demonstration: a move (SAN) and what it shows. */
export interface DemoStep {
  san: string;
  say: string;
  /** Squares to outline after this move. */
  mark?: string[];
}

export interface Demo {
  fen: string;
  /** Read before the first move. */
  intro: string;
  /** Squares to outline before the first move. */
  mark?: string[];
  steps: DemoStep[];
}

/**
 * What a practice task asks for.
 * - exact: play the line as written (the learner's moves, the board's replies);
 * - mate / check / double-check: any one move with that effect (single-move tasks).
 */
export type PracticeGoal = 'exact' | 'mate' | 'check' | 'double-check';

export interface PracticeTask {
  id: string;
  prompt: string;
  fen: string;
  goal: PracticeGoal;
  /** SAN moves, alternating: the learner's move, then the board's reply. For 'exact' tasks. */
  line: string[];
  /** Other first moves that also solve an 'exact' task (SAN). */
  alsoAccept?: string[];
  hint: string;
  /** Said once the task is solved. */
  why: string;
}

export interface Lesson {
  id: string;
  level: number;
  title: string;
  summary: string;
  objectives: string[];
  /** The explanation, one paragraph per entry. */
  explain: string[];
  demo: Demo;
  practice: PracticeTask[];
  mistakes: string[];
  /** The idea to carry away, shown at the checkpoint. */
  checkpoint: string;
}

export interface Level {
  n: number;
  title: string;
  /** A short line under the title. */
  tagline: string;
  difficulty: Difficulty;
  lessons: Lesson[];
}

/** Ways a quiz question is answered. */
export type QuizFormat = 'choice' | 'true-false' | 'square' | 'move' | 'number';

export interface QuizQuestion {
  id: string;
  level: number;
  difficulty: Difficulty;
  format: QuizFormat;
  topic: string;
  prompt: string;
  /** A position to show (and, for 'square' and 'move', to answer on). */
  fen?: string;
  /** For 'choice' and 'true-false'. */
  choices?: string[];
  /**
   * The answer: a choice's text ('choice', 'true-false'), a square ('square'), a SAN move
   * ('move', compared after normalising through chess.js) or a whole number ('number').
   */
  answer: string;
  /** For 'square': every square that is right (the answer is one of them). */
  acceptSquares?: string[];
  /** For 'move' asking for mate: any mating move is right. */
  anyMate?: boolean;
  explain: string;
}
