/** The Academy quiz library, ready to use. It is made by quizBuild.ts (`npm run quiz:build`). */
import questions from './quizBank.json';
import type { QuizQuestion } from './types';

export const QUIZ_BANK = questions as QuizQuestion[];

const BY_ID = new Map(QUIZ_BANK.map(q => [q.id, q]));
export const questionById = (id: string) => BY_ID.get(id);
