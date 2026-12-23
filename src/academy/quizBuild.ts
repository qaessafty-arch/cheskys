/**
 * The Academy quiz library. Hand-written questions (quizFacts.ts) plus questions generated from
 * real positions: every generated answer is computed with chess.js here and recomputed by
 * quizBank.test.ts, so no question can carry a wrong answer. The list is in a fixed order,
 * so ids are stable between the app and the game server.
 *
 * Building it plays thousands of moves, too slow for a phone, so the app reads the finished list
 * from quizBank.json (see quizBank.ts). Run `npm run quiz:build` after changing a lesson, puzzle,
 * opening or fact; quizBank.test.ts fails while the file is out of date.
 */
import { Chess, type Square } from 'chess.js';
import { OPENINGS_DATABASE } from '../utils/openings';
import { VERIFIED_PUZZLES } from '../data/verifiedPuzzles';
import { LESSONS } from './curriculum';
import { FACTS } from './quizFacts';
import type { Difficulty, QuizQuestion } from './types';

const FILES = 'abcdefgh';
const ALL_SQUARES: string[] = [];
for (let r = 1; r <= 8; r++) for (const f of FILES) ALL_SQUARES.push(`${f}${r}`);

/** Small deterministic generator, so the bank is the same everywhere. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Choices with the answer placed at a position fixed by the question index. */
function arrange(answer: string, wrong: string[], index: number): string[] {
  const unique = [...new Set(wrong.filter(w => w !== answer))].slice(0, 3);
  const at = index % (unique.length + 1);
  return [...unique.slice(0, at), answer, ...unique.slice(at)];
}

export const isLightSquare = (sq: string) => (FILES.indexOf(sq[0]) + Number(sq[1])) % 2 === 1;

const KNIGHT_JUMPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
export function knightMoves(sq: string): number {
  const f = FILES.indexOf(sq[0]), r = Number(sq[1]) - 1;
  return KNIGHT_JUMPS.filter(([df, dr]) => f + df >= 0 && f + df < 8 && r + dr >= 0 && r + dr < 8).length;
}
export function bishopMoves(sq: string): number {
  const f = FILES.indexOf(sq[0]), r = Number(sq[1]) - 1;
  return Math.min(f, r) + Math.min(7 - f, r) + Math.min(f, 7 - r) + Math.min(7 - f, 7 - r);
}

/** A position reached from an opening line plus a few seeded random moves. */
function positionsFromOpenings(extraPlies: number, seed: number): { fen: string; moves: string[] }[] {
  const rand = rng(seed);
  const out: { fen: string; moves: string[] }[] = [];
  const seen = new Set<string>();
  for (const o of OPENINGS_DATABASE) {
    const g = new Chess();
    try { o.moves.forEach(m => g.move(m)); } catch { continue; }
    for (let i = 0; i < extraPlies && !g.isGameOver(); i++) {
      const ms = g.moves();
      g.move(ms[Math.floor(rand() * ms.length)]);
    }
    const key = g.fen().split(' ').slice(0, 4).join(' ');
    if (!seen.has(key) && !g.isGameOver()) { seen.add(key); out.push({ fen: g.fen(), moves: g.history() }); }
  }
  return out;
}

const moveList = (sans: string[]) => sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}.${s}` : s)).join(' ');

export function buildQuizBank(): QuizQuestion[] {
  const qs: QuizQuestion[] = [];
  const add = (q: QuizQuestion) => qs.push(q);

  // Hand-written rules, ideas and terms.
  FACTS.forEach(([level, difficulty, topic, prompt, choices, right, explain], i) => {
    add({ id: `fact-${i}`, level, difficulty, format: choices.length === 2 && choices[0] === 'True' ? 'true-false' : 'choice', topic, prompt, choices, answer: choices[right], explain });
  });

  // Square colours.
  const colourSquares = ALL_SQUARES.filter((_, i) => i % 3 !== 1);
  colourSquares.forEach(sq => {
    const light = isLightSquare(sq);
    add({ id: `colour-${sq}`, level: 0, difficulty: 'beginner', format: 'choice', topic: 'board', prompt: `What colour is the square ${sq}?`, choices: ['Light', 'Dark'], answer: light ? 'Light' : 'Dark', explain: `a1 is dark; ${sq} is ${light ? 'light' : 'dark'}.` });
  });

  // Find a square on the board.
  const findSquares = ALL_SQUARES.filter((_, i) => i % 2 === 0);
  findSquares.forEach(sq => {
    add({ id: `find-${sq}`, level: 0, difficulty: 'beginner', format: 'square', topic: 'board', prompt: `Click the square ${sq}.`, fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', answer: sq, acceptSquares: [sq], explain: `File ${sq[0]}, rank ${sq[1]}.` });
  });

  // Knight and bishop reach on an empty board.
  ALL_SQUARES.filter((_, i) => i % 3 === 0).forEach(sq => {
    const n = knightMoves(sq);
    add({ id: `knight-${sq}`, level: 0, difficulty: n === 8 ? 'beginner' : 'novice', format: 'number', topic: 'pieces', prompt: `On an empty board, how many squares can a knight on ${sq} move to?`, answer: String(n), explain: `${n} of its eight jumps stay on the board.` });
  });
  ALL_SQUARES.filter((_, i) => i % 4 === 1).forEach(sq => {
    const n = bishopMoves(sq);
    add({ id: `bishop-${sq}`, level: 0, difficulty: 'novice', format: 'number', topic: 'pieces', prompt: `On an empty board, how many squares can a bishop on ${sq} move to?`, answer: String(n), explain: `Count each diagonal to the edge: ${n}.` });
  });

  // Piece values: which is worth more, and material sums.
  const VAL: Record<string, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9 };
  const names = Object.keys(VAL);
  for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) {
    if (VAL[names[a]] === VAL[names[b]]) continue;
    const hi = VAL[names[a]] > VAL[names[b]] ? names[a] : names[b];
    add({ id: `value-${names[a]}-${names[b]}`, level: 2, difficulty: 'beginner', format: 'choice', topic: 'values', prompt: `Which is usually worth more: a ${names[a]} or a ${names[b]}?`, choices: [cap(names[a]), cap(names[b])], answer: cap(hi), explain: `${cap(names[a])} ${VAL[names[a]]}, ${names[b]} ${VAL[names[b]]}.` });
  }
  const mrand = rng(11);
  const seenSums = new Set<string>();
  for (let i = 0; seenSums.size < 30 && i < 500; i++) {
    const pick = () => { const k = 1 + Math.floor(mrand() * 3); return Array.from({ length: k }, () => names[1 + Math.floor(mrand() * 4)]).sort(); };
    const w = pick(), b = pick();
    const key = `${w.join('+')}|${b.join('+')}`;
    if (seenSums.has(key)) continue;
    seenSums.add(key);
    const sw = w.reduce((s, p) => s + VAL[p], 0), sb = b.reduce((s, p) => s + VAL[p], 0);
    const answer = sw > sb ? 'White' : sb > sw ? 'Black' : 'Equal';
    add({ id: `material-${seenSums.size}`, level: 2, difficulty: 'novice', format: 'choice', topic: 'values', prompt: `White has ${w.join(', ')}; Black has ${b.join(', ')}. Who has more material by the usual count?`, choices: ['White', 'Black', 'Equal'], answer, explain: `White ${sw}, Black ${sb}.` });
  }

  // Openings: play the named move, and name the opening.
  const openingSeen = new Set<string>();
  OPENINGS_DATABASE.forEach((o, i) => {
    const g = new Chess();
    try { o.moves.slice(0, -1).forEach(m => g.move(m)); } catch { return; }
    const last = o.moves[o.moves.length - 1];
    const lead = o.moves.length > 1 ? `After ${moveList(o.moves.slice(0, -1))}, play ` : 'Play ';
    const num = Math.floor((o.moves.length - 1) / 2) + 1;
    const prompt = `${lead}${num}.${(o.moves.length - 1) % 2 === 1 ? '..' : ''}${last}.`;
    if (!openingSeen.has(prompt)) {
      openingSeen.add(prompt);
      add({ id: `notation-${i}`, level: 2, difficulty: o.moves.length <= 3 ? 'novice' : 'intermediate', format: 'move', topic: 'notation', prompt, fen: g.fen(), answer: last, explain: `${last}: this is the ${o.name}${o.variation ? `, ${o.variation}` : ''}.` });
    }
  });
  const fullNames = OPENINGS_DATABASE.map(o => (o.variation ? `${o.name}: ${o.variation}` : o.name));
  const nameSeen = new Set<string>();
  OPENINGS_DATABASE.forEach((o, i) => {
    const name = fullNames[i];
    const line = moveList(o.moves);
    if (nameSeen.has(line) || fullNames.filter(n => n === name).length > 1) return;
    nameSeen.add(line);
    const pool = fullNames.filter(n => n !== name && n.split(':')[0] !== o.name);
    const r = rng(100 + i);
    const wrong = Array.from({ length: 6 }, () => pool[Math.floor(r() * pool.length)]);
    add({ id: `opening-${i}`, level: 4, difficulty: o.moves.length <= 3 ? 'intermediate' : 'advanced', format: 'choice', topic: 'openings', prompt: `Which opening is ${line}?`, choices: arrange(name, wrong, i), answer: name, explain: `${line} is the ${name} (ECO ${o.eco}).` });
  });

  // Positions after short games: check, castling rights, attackers, legal moves.
  const pos = positionsFromOpenings(6, 21);
  let checkYes = 0, checkNo = 0;
  pos.forEach((p, i) => {
    const g = new Chess(p.fen);
    const inCheck = g.inCheck();
    if ((inCheck && checkYes < 15) || (!inCheck && checkNo < 25)) {
      inCheck ? checkYes++ : checkNo++;
      add({ id: `incheck-${i}`, level: 1, difficulty: 'novice', format: 'true-false', topic: 'check', prompt: `${g.turn() === 'w' ? 'White' : 'Black'} is in check in this position.`, fen: p.fen, choices: ['True', 'False'], answer: inCheck ? 'True' : 'False', explain: inCheck ? 'An enemy piece attacks the king.' : 'No enemy piece attacks the king.' });
    }
  });
  const pos2 = positionsFromOpenings(10, 33);
  pos2.forEach((p, i) => {
    const g = new Chess(p.fen);
    const side = g.turn() === 'w' ? 'White' : 'Black';
    const can = g.moves().includes('O-O');
    if (i % 2 === 0) add({ id: `castle-${i}`, level: 1, difficulty: 'intermediate', format: 'true-false', topic: 'special', prompt: `${side} can castle kingside right now.`, fen: p.fen, choices: ['True', 'False'], answer: can ? 'True' : 'False', explain: can ? 'King and rook unmoved, path clear and safe.' : 'One of the castling conditions is not met.' });
    if (i % 3 === 0) add({ id: `legal-${i}`, level: 9, difficulty: g.moves().length > 30 ? 'master' : 'expert', format: 'number', topic: 'calculation', prompt: `How many legal moves does ${side} have here?`, fen: p.fen, answer: String(g.moves().length), explain: `Count every piece's legal moves: ${g.moves().length}.` });
  });
  const pos3 = positionsFromOpenings(8, 55);
  pos3.forEach((p, i) => {
    const g = new Chess(p.fen);
    const r = rng(300 + i);
    const occupied = g.board().flat().filter(Boolean).map(s => s!.square as string);
    const targets = occupied.filter(sq => g.attackers(sq as Square, g.get(sq as Square)!.color === 'w' ? 'b' : 'w').length > 0);
    if (!targets.length) return;
    const sq = targets[Math.floor(r() * targets.length)];
    const piece = g.get(sq as Square)!;
    const enemy = piece.color === 'w' ? 'b' : 'w';
    const n = g.attackers(sq as Square, enemy).length;
    add({ id: `attackers-${i}`, level: 5, difficulty: n >= 3 ? 'expert' : 'advanced', format: 'number', topic: 'tactics', prompt: `How many ${enemy === 'w' ? 'white' : 'black'} pieces attack ${sq}?`, fen: p.fen, answer: String(n), explain: `${n} ${enemy === 'w' ? 'white' : 'black'} piece${n === 1 ? '' : 's'} attack${n === 1 ? 's' : ''} ${sq}.` });
  });

  // Mates: from verified puzzles and the curriculum.
  const mateSources: { id: string; fen: string; level: number; difficulty: Difficulty }[] = [];
  for (const p of VERIFIED_PUZZLES) if (p.category === 'Mate in 1') mateSources.push({ id: p.id, fen: p.fen, level: 3, difficulty: 'intermediate' });
  for (const l of LESSONS) for (const t of l.practice) if (t.goal === 'mate') mateSources.push({ id: t.id, fen: t.fen, level: Math.max(3, l.level), difficulty: l.level >= 10 ? 'expert' : l.level >= 6 ? 'advanced' : 'intermediate' });
  for (const p of VERIFIED_PUZZLES) {
    const last = p.solutionMoves[p.solutionMoves.length - 1];
    if (!last.endsWith('#') || p.solutionMoves.length < 2) continue;
    const g = new Chess(p.fen);
    try { p.solutionMoves.slice(0, -1).forEach(m => g.move(m)); } catch { continue; }
    mateSources.push({ id: `${p.id}-final`, fen: g.fen(), level: 10, difficulty: 'master' });
  }
  const mateSeen = new Set<string>();
  mateSources.forEach((m, i) => {
    if (mateSeen.has(m.fen)) return;
    mateSeen.add(m.fen);
    const g = new Chess(m.fen);
    const all = g.moves({ verbose: true });
    const mates = all.filter(x => { const p = new Chess(m.fen); p.move(x.san); return p.isCheckmate(); }).map(x => x.san);
    if (!mates.length) return;
    const side = g.turn() === 'w' ? 'White' : 'Black';
    add({ id: `mate-move-${m.id}`, level: m.level, difficulty: m.difficulty, format: 'move', topic: 'mates', prompt: `${side} to move: play the checkmate.`, fen: m.fen, answer: mates[0], anyMate: true, explain: `${mates.join(' or ')} mates.` });
    if (mates.length === 1) {
      const checks = all.filter(x => x.san.includes('+')).map(x => x.san);
      const others = all.map(x => x.san).filter(s => s !== mates[0]);
      const wrong = [...checks, ...others].filter(s => s !== mates[0]);
      add({ id: `mate-choice-${m.id}`, level: m.level, difficulty: m.difficulty, format: 'choice', topic: 'mates', prompt: `${side} to move. Which move is checkmate?`, fen: m.fen, choices: arrange(mates[0], wrong, i), answer: mates[0], explain: `${mates[0]} leaves no escape.` });
    }
  });

  // Checkmate, stalemate or neither: after every move from the curriculum's mate positions.
  const classSeen = new Set<string>();
  let classCount = 0;
  for (const l of LESSONS) for (const t of l.practice) {
    if (t.goal !== 'mate') continue;
    const g = new Chess(t.fen);
    for (const mv of g.moves()) {
      const p = new Chess(t.fen); p.move(mv);
      const kind = p.isCheckmate() ? 'Checkmate' : p.isStalemate() ? 'Stalemate' : p.inCheck() ? 'Check, but not mate' : 'None of these';
      if (kind === 'None of these' && classCount % 4 !== 0) { classCount++; continue; }
      const key = p.fen();
      if (classSeen.has(key)) continue;
      classSeen.add(key);
      classCount++;
      add({ id: `classify-${t.id}-${mv.replace(/[^A-Za-z0-9]/g, '')}`, level: 1, difficulty: kind === 'Stalemate' ? 'advanced' : 'intermediate', format: 'choice', topic: 'mate', prompt: `After ${mv}, what is the position?`, fen: key, choices: ['Checkmate', 'Stalemate', 'Check, but not mate', 'None of these'], answer: kind, explain: kind === 'Stalemate' ? 'No legal move and no check: a draw.' : kind === 'Checkmate' ? 'Check with no escape.' : kind === 'Check, but not mate' ? 'The king can still escape.' : 'No check, and moves remain.' });
    }
  }

  // Practice tasks as "find the move" questions (with the same goals).
  for (const l of LESSONS) for (const t of l.practice) {
    if (t.goal !== 'exact' || t.id.startsWith('pz-')) continue;
    add({ id: `lesson-move-${t.id}`, level: l.level, difficulty: difficultyForLevel(l.level), format: 'move', topic: l.id, prompt: t.prompt, fen: t.fen, answer: t.line[0], explain: t.why });
  }

  return qs;
}

function difficultyForLevel(level: number): Difficulty {
  return (['beginner', 'beginner', 'novice', 'novice', 'intermediate', 'intermediate', 'advanced', 'advanced', 'expert', 'expert', 'master'] as Difficulty[])[level];
}

function cap(s: string) { return s[0].toUpperCase() + s.slice(1); }
