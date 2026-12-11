// Run with: npx tsx src/utils/profileStats.test.ts
import { MatchLogRecord } from '../types/chess';
import { TIME_CONTROLS } from './chessEngine';
import { categoryOf, computeAchievements, computeProfileStats, outcomeOf } from './profileStats';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

const log = (i: number, result: MatchLogRecord['result'], eloChange: number, extra: Partial<MatchLogRecord> = {}): MatchLogRecord => ({
  id: `log-${i}`, date: new Date(Date.UTC(2026, 0, i + 1)).toISOString(), mode: 'ai', opponentName: 'Bot', opponentElo: 1500,
  playerColor: 'w', result, reason: '', movesCount: 40, timeControlName: '5 | 3', pgn: '1. e4 e5', finalFen: '',
  respectChange: 0, eloChange, ...extra,
});

check('executed and mercied count as wins', outcomeOf('executed') === 'win' && outcomeOf('mercied') === 'win');
check('time controls map to their category', categoryOf('1 min', TIME_CONTROLS) === 'bullet' && categoryOf('10 | 5', TIME_CONTROLS) === 'rapid');
check('unknown names fall back sensibly', categoryOf('Blitz 5 min', TIME_CONTROLS) === 'blitz' && categoryOf('Daily Puzzle', TIME_CONTROLS) === 'other');

const empty = computeProfileStats([], 1200, TIME_CONTROLS, () => 'Opening');
check('no games: empty history, peak is the current rating', empty.history.length === 0 && empty.peak === 1200 && empty.total.winRate === null);

// +20, +15, -10 ending at 1225: ratings were 1200 -> 1220 -> 1235 -> 1225
const logs = [log(0, 'win', 20), log(1, 'win', 15), log(2, 'loss', -10), log(3, 'draw', 0, { timeControlName: '1 min' })];
const stats = computeProfileStats([...logs].reverse(), 1225, TIME_CONTROLS, () => "King's Pawn");
check('history is rebuilt from the changes', JSON.stringify(stats.history.map(p => p.rating)) === JSON.stringify([1200, 1220, 1235, 1225]), JSON.stringify(stats.history.map(p => p.rating)));
check('peak is the highest real rating', stats.peak === 1235);
// Practice games (against the computer) move the practice rating, not the main rating's history.
const withPractice = computeProfileStats([...logs, log(4, 'win', 30, { practice: true })], 1225, TIME_CONTROLS, () => '');
check('practice games are left out of the rating history', JSON.stringify(withPractice.history.map(p => p.rating)) === JSON.stringify([1200, 1220, 1235, 1225]), JSON.stringify(withPractice.history.map(p => p.rating)));
check('a practice game does not raise the peak', withPractice.peak === 1235);
check('practice games still count as games played', withPractice.total.games === stats.total.games + 1);
check('totals add up', stats.total.games === 4 && stats.total.wins === 2 && stats.total.losses === 1 && stats.total.draws === 1 && stats.total.winRate === 50);
check('records split by time control', stats.byCategory.blitz.games === 3 && stats.byCategory.bullet.games === 1 && stats.byCategory.rapid.games === 0);
check('longest win streak', stats.longestWinStreak === 2);
check('openings counted', stats.openings[0]?.name === "King's Pawn" && stats.openings[0].games === 4 && stats.openings[0].wins === 2);
check('best win is the strongest opponent beaten', stats.bestWinAgainst === 1500);

const ach = computeAchievements(stats, 40);
const byId = Object.fromEntries(ach.map(a => [a.id, a]));
check('earned only with the facts', byId.first_win.earned && !byId.games_10.earned && !byId.streak_5.earned && !byId.giant_slayer.earned && !byId.respect_150.earned);
check('progress shows how far along', byId.games_10.progress === '4 / 10' && byId.streak_5.progress === '2 / 5');
check('puzzle wins do not count as beating a player', computeProfileStats([log(0, 'win', 0, { mode: 'daily_puzzle', opponentElo: 1950 })], 1200, TIME_CONTROLS, () => '').bestWinAgainst === null);


// Colour, form, activity, length, accuracy: all from the games, none invented
const mixed = [
  log(0, 'win', 10, { playerColor: 'w', movesCount: 30 }),
  log(1, 'loss', -8, { playerColor: 'b', movesCount: 50, accuracy: 80 }),
  log(2, 'win', 9, { playerColor: 'b', movesCount: 40, accuracy: 90 }),
  log(3, 'win', 0, { mode: 'daily_puzzle', playerColor: 'w' }),
];
const now = new Date(Date.UTC(2026, 0, 3, 12)).getTime();
const m = computeProfileStats(mixed, 1211, TIME_CONTROLS, () => '', now);
check('puzzles are not counted as games', m.total.games === 3);
check('records by colour', m.byColor.w.games === 1 && m.byColor.w.wins === 1 && m.byColor.b.games === 2 && m.byColor.b.winRate === 50);
check('form lists the results, oldest first', JSON.stringify(m.form) === JSON.stringify(['win', 'loss', 'win']));
check('average game length', m.avgMoves === 40);
check('accuracy averages only analysed games', m.accuracy.games === 2 && m.accuracy.average === 85);
check('activity covers 14 days ending today', m.activity.length === 14 && m.activity[13].date.length === 10);
check('a day with a game is counted', m.activity.reduce((n, d) => n + d.games, 0) === 3);
check('no analysed games means no accuracy figure', computeProfileStats([log(0, 'win', 5)], 1205, TIME_CONTROLS, () => '').accuracy.average === null);
check('an empty account has empty colour records', empty.byColor.w.games === 0 && empty.byColor.b.winRate === null && empty.form.length === 0 && empty.avgMoves === null);

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
