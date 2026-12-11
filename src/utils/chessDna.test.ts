// Run with: npx tsx src/utils/chessDna.test.ts
import { MatchLogRecord } from '../types/chess';
import { emptyMemory } from '../services/coachMemory';
import { computeChessDna, isEndgame, DNA_MIN } from './chessDna';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ENDING = '8/5k2/8/3R4/8/8/5K2/8 w - - 0 60';
const log = (i: number, result: MatchLogRecord['result'], extra: Partial<MatchLogRecord> = {}): MatchLogRecord => ({
  id: `g${i}`, date: new Date(Date.UTC(2026, 0, i + 1)).toISOString(), mode: 'ai', opponentName: 'Bot', opponentElo: 1200,
  playerColor: 'w', result, reason: '', movesCount: 40, timeControlName: '5 min', pgn: '1. e4 e5', finalFen: START,
  respectChange: 0, eloChange: 0, ...extra,
});
const opening = (pgn: string) => (pgn.startsWith('1. e4') ? "King's Pawn" : 'Unknown');

check('a rook ending is an endgame', isEndgame(ENDING));
check('the starting position is not', !isEndgame(START));
check('queens on and one rook is an endgame; more is not', isEndgame('3qk3/8/8/8/8/8/8/3QK2R w - - 0 50') && !isEndgame('3qk3/8/8/8/8/8/8/R2QK2r w - - 0 50'));
check('a malformed FEN is not', !isEndgame('not a fen') && !isEndgame(undefined));

// Nothing recorded: nothing measured, each area says what it needs.
const empty = computeChessDna([], emptyMemory(), opening);
check('nothing recorded: no area is measured', empty.measured.length === 0 && empty.areas.every(a => a.score === null && !!a.needs));
check('nothing recorded: no strongest/weakest, no radar', !empty.strongest && !empty.weakest && !empty.radar);
check('strategy is not invented', !empty.areas.some(a => /strategy/i.test(a.label)));

// Openings: 6 games with an opening: 3 wins, 2 draws, 1 loss = 4/6 = 67%.
const games = [log(0, 'win'), log(1, 'win'), log(2, 'win'), log(3, 'draw'), log(4, 'draw'), log(5, 'loss'),
  log(6, 'win', { pgn: '1. d4 d5' })];
const dna = computeChessDna(games, emptyMemory(), opening);
const area = (d: typeof dna, id: string) => d.areas.find(a => a.id === id)!;
check('openings: points in games with a recognised opening', area(dna, 'openings').score === 67, String(area(dna, 'openings').score));
check('openings: sample counts those games only', area(dna, 'openings').sample === '6 games');
check('puzzle logs are not games', computeChessDna([log(0, 'win', { mode: 'daily_puzzle' })], emptyMemory(), opening).areas.find(a => a.id === 'openings')!.sample === '0 games');

// Endgames: below the minimum, then measured.
const endings = [log(10, 'win', { finalFen: ENDING }), log(11, 'loss', { finalFen: ENDING })];
check('endgames: under the minimum stays unmeasured', area(computeChessDna(endings, emptyMemory(), opening), 'endgames').score === null);
const endings3 = [...endings, log(12, 'draw', { finalFen: ENDING })];
check('endgames: 1.5 of 3 = 50%', area(computeChessDna(endings3, emptyMemory(), opening), 'endgames').score === 50);

// Accuracy: average of analysed games only.
const acc = [log(20, 'win', { accuracy: 80 }), log(21, 'loss', { accuracy: 60 }), log(22, 'draw', { accuracy: 70 }), log(23, 'win')];
check('accuracy: average of analysed games', area(computeChessDna(acc, emptyMemory(), opening), 'accuracy').score === 70);

// Coach: tactics from exercises, calculation from reviewed moves.
const coach = emptyMemory();
coach.exercises = { a: { attempts: 6, solved: 3, mistakes: 3, bestTimeMs: 1, lastAttemptAt: 1, lastSolvedAt: 1 }, b: { attempts: 2, solved: 2, mistakes: 0, bestTimeMs: 1, lastAttemptAt: 1, lastSolvedAt: 1 } };
coach.movesAnalysed = DNA_MIN.moves; coach.movesMatchingEngine = 30;
const full = computeChessDna([...games, ...endings3, ...acc], coach, opening);
check('tactics: solved / attempted', area(full, 'tactics').score === 63, String(area(full, 'tactics').score));
check('calculation: engine matches / reviewed moves', area(full, 'calculation').score === 60);
check('five areas measured, so the radar can compare them', full.measured.length === 5 && full.radar);
check('strongest and weakest come from the measured scores', full.strongest!.score! >= full.weakest!.score!);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
