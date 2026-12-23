import { generateBracket } from '../../utils/tournamentBracket';
import { myGame, realPlayers, roundsOf, stateOf } from './rules';
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${JSON.stringify(got)}`}`); };
const players = ['a', 'b', 'c', 'd'].map(uid => ({ uid, displayName: uid.toUpperCase(), elo: 800 }));
const t: any = { status: 'in_progress', maxPlayers: 4, players, matches: generateBracket(players, 4) };

check('pinned rows are left out and ranks start at 1', JSON.stringify(realPlayers([{ uid: 'x', pinned: 'owner', rank: 0 }, { uid: 'y', rank: 2 }] as any).map(r => [r.uid, r.rank])) === '[["y",1]]');
check('four players: semi-finals, then the final', roundsOf(t).map(r => `${r.name} ${r.games.length}`).join() === 'Semi-finals 2,Final 1', roundsOf(t));
check('each player has their own first game', myGame(t, 'a')?.id === 'm_1' && myGame(t, 'd')?.id === 'm_2');
check('a visitor has none', myGame(t, 'z') === null && myGame(t, null) === null);
t.matches[0].winnerId = 'a'; t.matches[0].status = 'completed';
check('a player who lost has no more games', myGame(t, 'b') === null && myGame(t, 'a') === null);
check('the state in words', stateOf({ ...t, status: 'registration', players: players.slice(0, 1) }) === 'Open, 1 of 4 joined' && stateOf({ ...t, status: 'completed', winnerId: 'c' }) === 'Won by C');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
