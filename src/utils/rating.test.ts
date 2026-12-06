// Rating and Respect rules: npx tsx src/utils/rating.test.ts
import { gameOutcome, resultMetrics, endingFromReason, baseRatingChange, isProvisional, STARTING_RATING, RESPECT_FOR } from './rating';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++; else { failed++; console.error('FAIL', name, detail ?? ''); }
};
const o = (score: 0 | 0.5 | 1, ending: Parameters<typeof gameOutcome>[0]['ending'], own = 1200, opp = 1200, games = 0) =>
  gameOutcome({ own, opponent: opp, score, ending, gamesPlayed: games });

// Starting point
check('everyone starts at 800', STARTING_RATING === 800);
check('new players are provisional', isProvisional(0) && isProvisional(29) && !isProvisional(30));
check('new players move fast (K 40)', baseRatingChange(1200, 1200, 1, 0) === 20);
check('settled players move slower (K 20)', baseRatingChange(1200, 1200, 1, 60) === 10);

// Execute vs spare: both give rating and Respect, in different amounts
const ex = o(1, 'execute'), sp = o(1, 'spare');
check('execute: full rating gain', ex.elo === 20, ex);
check('execute: Respect too', ex.respectPoints === RESPECT_FOR.execute && ex.executions === 1, ex);
check('spare: rating gain too', sp.elo > 0 && sp.elo < ex.elo, sp);
check('spare: more Respect than execute', sp.respectPoints === RESPECT_FOR.spare && sp.respectPoints > ex.respectPoints && sp.merciesGranted === 1, sp);

// Losses differ by how the game ended
const exL = o(0, 'execute'), spL = o(0, 'spare');
check('executed: full loss', exL.elo === -20, exL);
check('spared: smaller loss', spL.elo < 0 && spL.elo > exL.elo, spL);
check('a loss never costs Respect', exL.respectPoints === 0 && spL.respectPoints === 0 && o(0, 'resign').respectPoints === 0);
check('spare is fair to both: gain and loss match', sp.elo === -spL.elo, { sp, spL });

// Other endings
check('win by resignation: rating and a little Respect', o(1, 'resign').elo === 20 && o(1, 'resign').respectPoints === RESPECT_FOR.resign);
check('win on time: rating only', o(1, 'timeout').elo === 20 && o(1, 'timeout').respectPoints === 0);
check('draw: Respect for a fair result', o(0.5, 'draw').respectPoints === RESPECT_FOR.draw && o(0.5, 'draw').elo === 0);

// Rating gap
check('beating a stronger player pays more', o(1, 'execute', 1000, 1400).elo > o(1, 'execute', 1400, 1000).elo);
check('losing to a weaker player costs more', o(0, 'execute', 1400, 1000).elo < o(0, 'execute', 1000, 1400).elo);
check('one game moves at most 50', o(1, 'execute', 100, 3000).elo <= 50 && o(0, 'execute', 3000, 100).elo >= -50);
check('a win never lowers the rating', o(1, 'timeout', 3000, 100, 100).elo >= 0);
check('a loss never raises it', o(0, 'timeout', 100, 3000, 100).elo <= 0);
check('server figure is used, ending still applies', gameOutcome({ own: 1, opponent: 1, score: 1, ending: 'spare', serverDelta: 20 }).elo === 15);

// Reasons from bot and online games
check('reason: bot checkmate', endingFromReason('by checkmate') === 'execute');
check('reason: online spared', endingFromReason('Spared', 'completed') === 'spare');
check('reason: online executed', endingFromReason('Executed', 'completed') === 'execute');
check('reason: resigned', endingFromReason('White resigned') === 'resign');
check('reason: time', endingFromReason('Black ran out of time') === 'timeout');

// The stats write matches what the Firestore rules accept: one result, one game, within ±50
const m: any = resultMetrics(1, sp);
check('write: one win, one game, mercy counted', m.wins === 1 && m.gamesPlayed === 1 && m.merciesGranted === 1 && !('losses' in m), m);
check('write: loss has no Respect field', !('respectPoints' in resultMetrics(0, exL)));

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
