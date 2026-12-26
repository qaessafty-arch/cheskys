/**
 * The puzzle race: solve as many as you can, each a little harder than the last.
 * The rules and the score live here, apart from the screen, so they can be tested.
 */
import { Chess, Move } from 'chess.js';
import { isCorrectPuzzleMove, isPuzzleFinished } from '../utils/puzzleCheck';

export type RaceKind = 'three' | 'five' | 'untimed';
export const RACE_KINDS: RaceKind[] = ['three', 'five', 'untimed'];
/** How long each race lasts, in milliseconds; none for the one without a clock. */
export const RACE_MS: Record<RaceKind, number | null> = { three: 180_000, five: 300_000, untimed: null };
export const MISSES_ALLOWED = 3;

export interface RacePuzzle { fen: string; moves: string[]; rating: number; kind: string }
export interface Tried { puzzle: RacePuzzle; solved: boolean }
export interface Race {
  kind: RaceKind;
  startedAt: number;
  /** The moment the clock runs out, or null without a clock. */
  endsAt: number | null;
  puzzle: RacePuzzle;
  /** The position on the board now. */
  fen: string;
  /** Which move of the solution comes next. */
  step: number;
  tried: Tried[];
  /** Puzzles that may not come again in this race. */
  used: Set<string>;
  over: null | 'time' | 'misses' | 'ended' | 'cleared';
}

export const solvedCount = (r: Race) => r.tried.filter(t => t.solved).length;
export const missedCount = (r: Race) => r.tried.length - solvedCount(r);
export const hardestSolved = (r: Race): number => r.tried.reduce((top, t) => (t.solved ? Math.max(top, t.puzzle.rating) : top), 0);
export const mover = (fen: string): 'w' | 'b' => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

/** How hard puzzle number `n` (from 0) should be: easy to begin with, then steadily up. */
export const wantedRating = (n: number): number => Math.min(2300, 600 + n * 42);

/** The next puzzle: one of the few closest to the wanted difficulty that has not been used. */
export function pickPuzzle(all: RacePuzzle[], n: number, used: ReadonlySet<string>, random: () => number = Math.random): RacePuzzle | null {
  const want = wantedRating(n);
  const left = all.filter(p => !used.has(p.fen));
  if (!left.length) return null;
  const near = left.map(p => ({ p, off: Math.abs(p.rating - want) })).sort((a, b) => a.off - b.off).slice(0, 10);
  return near[Math.floor(random() * near.length)].p;
}

export function startRace(kind: RaceKind, all: RacePuzzle[], now: number, seenBefore: Iterable<string> = [], random?: () => number): Race {
  // Puzzles from recent races stay out, unless too few would be left
  const seen = new Set(seenBefore), fresh = all.filter(p => !seen.has(p.fen));
  const used = new Set(fresh.length >= Math.min(60, all.length / 2) ? seen : []);
  const puzzle = pickPuzzle(all, 0, used, random);
  if (!puzzle) throw new Error('no puzzles to race with');
  used.add(puzzle.fen);
  const ms = RACE_MS[kind];
  return { kind, startedAt: now, endsAt: ms === null ? null : now + ms, puzzle, fen: puzzle.fen, step: 0, tried: [], used, over: null };
}

export type Played =
  /** Not a legal move, or not the player's turn: nothing happens. */
  | { result: 'none' }
  | { result: 'wrong'; race: Race }
  /** Right, and the answer to it comes next. */
  | { result: 'right'; race: Race; move: Move }
  | { result: 'solved'; race: Race; move: Move };

/** The player's move. After 'wrong' and 'solved' the caller shows it for a moment, then calls `nextPuzzle`. */
export function playMove(race: Race, from: string, to: string): Played {
  if (race.over || race.step % 2 === 1) return { result: 'none' };
  const board = new Chess(race.fen), wanted = race.puzzle.moves[race.step];
  // Whoever taps the last rank means the piece the solution asks for; only queens are ever wanted here.
  let move: Move;
  try { move = board.move({ from, to, promotion: 'q' }); } catch { return { result: 'none' }; }
  if (!isCorrectPuzzleMove(race.fen, move, wanted)) {
    return { result: 'wrong', race: { ...race, tried: [...race.tried, { puzzle: race.puzzle, solved: false }] } };
  }
  const step = race.step + 1, after = { ...race, fen: board.fen(), step };
  if (isPuzzleFinished(move, step, race.puzzle.moves.length)) {
    return { result: 'solved', move, race: { ...after, tried: [...race.tried, { puzzle: race.puzzle, solved: true }] } };
  }
  return { result: 'right', move, race: after };
}

/** The other side's answer, once the player's right move is on the board. */
export function reply(race: Race): { race: Race; move: Move } {
  const board = new Chess(race.fen), move = board.move(race.puzzle.moves[race.step]);
  return { move, race: { ...race, fen: board.fen(), step: race.step + 1 } };
}

export function nextPuzzle(race: Race, all: RacePuzzle[], now: number, random?: () => number): Race {
  if (race.over) return race;
  if (missedCount(race) >= MISSES_ALLOWED) return { ...race, over: 'misses' };
  if (race.endsAt !== null && now >= race.endsAt) return { ...race, over: 'time' };
  const puzzle = pickPuzzle(all, solvedCount(race), race.used, random);
  if (!puzzle) return { ...race, over: 'cleared' };
  return { ...race, puzzle, fen: puzzle.fen, step: 0, used: new Set(race.used).add(puzzle.fen) };
}

export const endRace = (race: Race, why: 'time' | 'ended'): Race => (race.over ? race : { ...race, over: why });

/** Minutes and seconds; the last ten seconds show tenths. */
export function clockText(ms: number): string {
  const left = Math.max(0, ms);
  if (left < 10_000) return `0:0${(Math.floor(left / 100) / 10).toFixed(1)}`;
  const s = Math.ceil(left / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/* ---- kept on this device ---- */

const BEST_KEY = 'cheskys_race_best', SEEN_KEY = 'cheskys_race_seen', SEEN_MAX = 160;
export type Bests = Partial<Record<RaceKind, number>>;

export function loadBests(): Bests {
  try {
    const raw = JSON.parse(localStorage.getItem(BEST_KEY) || '{}'), out: Bests = {};
    for (const k of RACE_KINDS) if (Number.isInteger(raw?.[k]) && raw[k] > 0) out[k] = raw[k];
    return out;
  } catch { return {}; }
}
/** Saves the score if it beats the old one. Says whether it did. */
export function saveScore(kind: RaceKind, score: number): boolean {
  const bests = loadBests();
  if (score <= (bests[kind] ?? 0)) return false;
  try { localStorage.setItem(BEST_KEY, JSON.stringify({ ...bests, [kind]: score })); } catch { /* storage is full or off: the score still shows */ }
  return true;
}
export function loadSeen(): string[] {
  try { const raw = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); return Array.isArray(raw) ? raw.filter(x => typeof x === 'string') : []; } catch { return []; }
}
export function rememberSeen(tried: Tried[]) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...loadSeen(), ...tried.map(t => t.puzzle.fen)].slice(-SEEN_MAX))); } catch { /* only means a puzzle may come back sooner */ }
}
