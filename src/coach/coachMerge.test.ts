import { mergeMemory, mergeMistakes, readMemory, readMistakes, HISTORY_CAP, MISTAKES_CAP } from './coachMerge';
import { emptyMemory, type CoachMemory } from '../services/coachMemory';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => { if (ok) pass++; else fail++; console.log((ok ? 'PASS: ' : 'FAIL: ') + name); };

const rec = (o: Partial<CoachMemory['exercises'][string]>) => ({ attempts: 1, solved: 0, mistakes: 0, bestTimeMs: null, lastAttemptAt: 1, lastSolvedAt: null, ...o });
const phone: CoachMemory = { ...emptyMemory(), exercises: { a: rec({ attempts: 3, solved: 1, bestTimeMs: 9000, lastAttemptAt: 50, lastSolvedAt: 50 }), onlyPhone: rec({}) },
  history: [{ id: 'a', theme: 'fork', solved: true, mistakes: 0, at: 50 }], movesAnalysed: 10, movesMatchingEngine: 6, sessions: 4, lastSessionAt: 50 };
const laptop: CoachMemory = { ...emptyMemory(), exercises: { a: rec({ attempts: 2, solved: 2, bestTimeMs: 7000, lastAttemptAt: 40, lastSolvedAt: 40 }), onlyLaptop: rec({}) },
  history: [{ id: 'a', theme: 'fork', solved: false, mistakes: 1, at: 40 }, { id: 'a', theme: 'fork', solved: true, mistakes: 0, at: 50 }], movesAnalysed: 20, movesMatchingEngine: 5, sessions: 2, lastSessionAt: 30 };
const m = mergeMemory(phone, laptop);
check('exercises from both devices are kept', !!m.exercises.onlyPhone && !!m.exercises.onlyLaptop);
check('counts take the larger side', m.exercises.a.attempts === 3 && m.exercises.a.solved === 2);
check('best time is the faster one', m.exercises.a.bestTimeMs === 7000);
check('latest dates win', m.exercises.a.lastAttemptAt === 50 && m.exercises.a.lastSolvedAt === 50);
check('history is united without duplicates, newest first', m.history.length === 2 && m.history[0].at === 50);
check('counters take the larger side', m.movesAnalysed === 20 && m.sessions === 4 && m.lastSessionAt === 50);
check('engine matches never exceed moves analysed', m.movesMatchingEngine <= m.movesAnalysed);
check('merging is symmetric', JSON.stringify(mergeMemory(laptop, phone).exercises.a) === JSON.stringify(m.exercises.a));
check('merging with empty changes nothing', JSON.stringify(mergeMemory(phone, emptyMemory())) === JSON.stringify(mergeMemory(phone, phone)));
const big = { ...emptyMemory(), history: Array.from({ length: 150 }, (_, i) => ({ id: 'x' + i, theme: 't', solved: true, mistakes: 0, at: i })) };
check('history stays capped', mergeMemory(big, emptyMemory()).history.length === HISTORY_CAP);

check('malformed memory reads as empty', JSON.stringify(readMemory('junk')) === JSON.stringify(emptyMemory()));
const r = readMemory({ exercises: { a: { attempts: -5, solved: 'x' }, b: null }, history: [null, { id: 'q', at: 3 }], movesAnalysed: 4, movesMatchingEngine: 99 });
check('bad numbers become 0 and bad entries are dropped', r.exercises.a.attempts === 0 && r.exercises.a.solved === 0 && !r.exercises.b && r.history.length === 1);
check('stored engine matches are capped by moves', r.movesMatchingEngine === 4);

const mk = (fen: string, san: string, date: number) => ({ id: fen + date, motif: 'hanging' as any, label: 'x', fenBefore: fen, playedSan: san, bestSan: null, explanation: '', severity: 'mistake' as any, moveLabel: '1.', opponent: 'o', date });
const ma = [mk('f1', 'e4', 10), mk('f2', 'd4', 5)];
const mb = [mk('f1', 'e4', 8), mk('f3', 'c4', 20)];
const mm = mergeMistakes(ma, mb);
check('mistakes are united by position and move', mm.length === 3);
check('mistakes are newest first', mm[0].fenBefore === 'f3');
check('mistakes stay capped', mergeMistakes(Array.from({ length: 300 }, (_, i) => mk('p' + i, 'e4', i)), []).length === MISTAKES_CAP);
check('malformed mistakes are dropped', readMistakes([null, { fenBefore: 'a' }, mk('ok', 'e4', 1)]).length === 1 && readMistakes('x').length === 0);

console.log(`\nResults: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
