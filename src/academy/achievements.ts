/**
 * Academy achievements, all derived from graded performance (never from a claim by the page).
 */
import { LESSONS, LEVELS } from './curriculum';
import { allMastery, type ProgressState } from './mastery';

export interface Achievement { id: string; name: string; detail: string; earned: boolean }

export function achievementsFor(p: ProgressState, purchases: number): Achievement[] {
  const lessons = LESSONS.filter(l => p.lessons[l.id]).length;
  const mastered = allMastery(p).filter(m => m.mastered).length;
  const correct = Object.values(p.correct).filter(Boolean).length;
  const firstTry = Object.values(p.firstTry).filter(Boolean).length;
  return [
    { id: 'first-lesson', name: 'First steps', detail: 'Complete a lesson.', earned: lessons >= 1 },
    { id: 'ten-lessons', name: 'Diligent', detail: 'Complete ten lessons.', earned: lessons >= 10 },
    { id: 'all-lessons', name: 'Every page read', detail: `Complete all ${LESSONS.length} lessons.`, earned: lessons >= LESSONS.length },
    { id: 'first-mastery', name: 'Level up', detail: 'Master a level.', earned: mastered >= 1 },
    { id: 'five-levels', name: 'Halfway up the mountain', detail: 'Master five levels.', earned: mastered >= 5 },
    { id: 'all-levels', name: 'Summit', detail: `Master all ${LEVELS.length} levels.`, earned: mastered >= LEVELS.length },
    { id: 'sharp-eye', name: 'Sharp eye', detail: 'Answer 50 questions right on the first try.', earned: firstTry >= 50 },
    { id: 'scholar', name: 'Scholar', detail: 'Answer 250 different questions correctly.', earned: correct >= 250 },
    { id: 'first-purchase', name: 'Patron', detail: 'Buy something in the shop.', earned: purchases >= 1 },
  ];
}
