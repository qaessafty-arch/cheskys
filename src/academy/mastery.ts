/**
 * Mastery, from performance only: lessons count once the server has replayed every practice
 * task, and quiz accuracy uses each question's first graded attempt. Shared by the server (to
 * decide level rewards) and the page (to draw progress).
 */
import { LEVELS } from './curriculum';
import { QUIZ_BANK } from './quizBank';
import { MASTERY_ACCURACY, MASTERY_MIN_ANSWERS } from './economy';

/** What the server keeps per learner (the parts that mastery reads). */
export interface ProgressState {
  /** Lesson id -> completion time (ms). */
  lessons: Record<string, number>;
  /** Question id -> whether its first graded attempt was right. */
  firstTry: Record<string, boolean>;
  /** Question ids answered correctly at least once. */
  correct: Record<string, boolean>;
  /** Levels whose reward was paid. */
  levelsClaimed: Record<string, boolean>;
}

export const EMPTY_PROGRESS: ProgressState = { lessons: {}, firstTry: {}, correct: {}, levelsClaimed: {} };

export interface LevelMastery {
  level: number;
  lessonsDone: number;
  lessonsTotal: number;
  answered: number;
  firstTryRight: number;
  /** First-try accuracy, 0..1 (0 when nothing answered). */
  accuracy: number;
  /** 0..100: half lessons, half quiz performance. */
  score: number;
  mastered: boolean;
  claimed: boolean;
}

const LEVEL_OF_QUESTION = new Map(QUIZ_BANK.map(q => [q.id, q.level]));

export function levelMastery(state: ProgressState, level: number): LevelMastery {
  const lv = LEVELS[level];
  const lessonsTotal = lv?.lessons.length ?? 0;
  const lessonsDone = lv ? lv.lessons.filter(l => state.lessons[l.id]).length : 0;
  let answered = 0, firstTryRight = 0;
  for (const [id, ok] of Object.entries(state.firstTry)) {
    if (LEVEL_OF_QUESTION.get(id) !== level) continue;
    answered++;
    if (ok) firstTryRight++;
  }
  const accuracy = answered ? firstTryRight / answered : 0;
  const quizPart = Math.min(1, answered / MASTERY_MIN_ANSWERS) * accuracy;
  const score = Math.round(((lessonsTotal ? lessonsDone / lessonsTotal : 0) * 50) + quizPart * 50);
  const mastered = lessonsTotal > 0 && lessonsDone === lessonsTotal && answered >= MASTERY_MIN_ANSWERS && accuracy >= MASTERY_ACCURACY;
  return { level, lessonsDone, lessonsTotal, answered, firstTryRight, accuracy, score, mastered, claimed: !!state.levelsClaimed[String(level)] };
}

export const allMastery = (state: ProgressState) => LEVELS.map(l => levelMastery(state, l.n));

/** The highest level mastered, or -1. */
export const highestMastered = (state: ProgressState) => allMastery(state).filter(m => m.mastered).reduce((h, m) => Math.max(h, m.level), -1);
