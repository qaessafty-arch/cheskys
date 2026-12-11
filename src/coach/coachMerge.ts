/**
 * Joining the coach's records from two places (this device and the account) without losing
 * either side. Pure functions: used by the account sync and tested on their own.
 */
import { emptyMemory, type CoachMemory, type ExerciseRecord } from '../services/coachMemory';
import type { LoggedMistake } from './mistakeLog';

export const HISTORY_CAP = 100;
export const MISTAKES_CAP = 200;

const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback);
const numOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

/** Reads a stored memory defensively: anything malformed becomes empty, never a crash. */
export function readMemory(raw: unknown): CoachMemory {
  const m = emptyMemory();
  if (!raw || typeof raw !== 'object') return m;
  const r = raw as Record<string, unknown>;
  if (r.exercises && typeof r.exercises === 'object') {
    for (const [id, rec] of Object.entries(r.exercises as Record<string, unknown>)) {
      if (!rec || typeof rec !== 'object') continue;
      const e = rec as Record<string, unknown>;
      m.exercises[id] = {
        attempts: num(e.attempts), solved: num(e.solved), mistakes: num(e.mistakes),
        bestTimeMs: numOrNull(e.bestTimeMs), lastAttemptAt: num(e.lastAttemptAt), lastSolvedAt: numOrNull(e.lastSolvedAt),
      };
    }
  }
  if (Array.isArray(r.history)) {
    m.history = r.history
      .filter((h): h is Record<string, unknown> => !!h && typeof h === 'object' && typeof (h as any).id === 'string')
      .map(h => ({ id: String(h.id), theme: String(h.theme ?? ''), solved: h.solved === true, mistakes: num(h.mistakes), at: num(h.at) }));
  }
  m.movesAnalysed = num(r.movesAnalysed);
  m.movesMatchingEngine = Math.min(num(r.movesMatchingEngine), m.movesAnalysed);
  m.sessions = num(r.sessions);
  m.lastSessionAt = numOrNull(r.lastSessionAt);
  return m;
}

const minNullable = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));
const maxNullable = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b));

function mergeRecord(a: ExerciseRecord, b: ExerciseRecord): ExerciseRecord {
  return {
    attempts: Math.max(a.attempts, b.attempts),
    solved: Math.max(a.solved, b.solved),
    mistakes: Math.max(a.mistakes, b.mistakes),
    bestTimeMs: minNullable(a.bestTimeMs, b.bestTimeMs),
    lastAttemptAt: Math.max(a.lastAttemptAt, b.lastAttemptAt),
    lastSolvedAt: maxNullable(a.lastSolvedAt, b.lastSolvedAt),
  };
}

/** Both sides joined: per exercise the larger counts and latest dates, history united by attempt. */
export function mergeMemory(a: CoachMemory, b: CoachMemory): CoachMemory {
  const exercises: Record<string, ExerciseRecord> = { ...a.exercises };
  for (const [id, rec] of Object.entries(b.exercises)) exercises[id] = exercises[id] ? mergeRecord(exercises[id], rec) : rec;
  const seen = new Set<string>();
  const history = [...a.history, ...b.history]
    .sort((x, y) => y.at - x.at)
    .filter(h => { const k = `${h.id}|${h.at}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, HISTORY_CAP);
  const movesAnalysed = Math.max(a.movesAnalysed, b.movesAnalysed);
  return {
    version: 1,
    exercises,
    history,
    movesAnalysed,
    movesMatchingEngine: Math.min(Math.max(a.movesMatchingEngine, b.movesMatchingEngine), movesAnalysed),
    sessions: Math.max(a.sessions, b.sessions),
    lastSessionAt: maxNullable(a.lastSessionAt, b.lastSessionAt),
  };
}

/** Reads a stored mistake list defensively. */
export function readMistakes(raw: unknown): LoggedMistake[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((m): m is LoggedMistake =>
    !!m && typeof m === 'object' && typeof (m as any).fenBefore === 'string' && typeof (m as any).playedSan === 'string' && typeof (m as any).date === 'number');
}

/** Both lists joined by position and move played, newest first, capped. */
export function mergeMistakes(a: LoggedMistake[], b: LoggedMistake[]): LoggedMistake[] {
  const seen = new Set<string>();
  return [...a, ...b]
    .sort((x, y) => y.date - x.date)
    .filter(m => { const k = `${m.fenBefore}|${m.playedSan}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, MISTAKES_CAP);
}

export const sameJson = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
