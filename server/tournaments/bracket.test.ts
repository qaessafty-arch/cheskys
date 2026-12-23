// Tournament brackets moved on by the game server: who may start a game, what a result changes,
// who may join, and that a record cannot claim a bracket game it is not.
import { applyResult, planStart, planJoin, blockedFromTournaments, bracketMatchRecord, bracketTimeControl, TournamentError, tournamentStore, type BracketDoc } from './bracket';
import { memoryMatchStore } from '../matchmaking/matchStore';
import { generateBracket } from '../../src/utils/tournamentBracket';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS ${name}`); } else { failed++; console.log(`FAIL ${name}${detail ? ` :: ${detail}` : ''}`); }
};
const throws = (fn: () => unknown, status: number) => {
  try { fn(); return false; } catch (e) { return e instanceof TournamentError && e.status === status; }
};

const p = (uid: string) => ({ uid, displayName: uid.toUpperCase(), elo: 1200 });
const four = [p('a'), p('b'), p('c'), p('d')];
const started = (): BracketDoc & { maxPlayers: number } => ({ status: 'in_progress', maxPlayers: 4, players: four, matches: generateBracket(four as any, 4) as any });

// ---- Joining ----
{
  const reg = { status: 'registration' as const, maxPlayers: 4, players: [p('a')], matches: [] };
  const one = planJoin(reg, p('b'));
  check('a player takes the next seat', (one.players as any[]).length === 2 && !('status' in one));
  check('nobody joins twice', throws(() => planJoin({ ...reg, players: [p('a'), p('b')] }, p('b')), 409));
  check('nobody joins a full tournament', throws(() => planJoin({ ...reg, players: four }, p('e')), 409));
  check('nobody joins a started tournament', throws(() => planJoin(started(), p('e')), 409));
  const full = planJoin({ ...reg, players: four.slice(0, 3) }, p('d'));
  const nodes = full.matches as any[];
  check('the last seat starts it with the bracket built on the server',
    full.status === 'in_progress' && nodes.length === 3 && nodes.every((n) => n.winnerId === null && n.matchSessionId === null)
    && nodes[0].status === 'ready' && nodes[2].status === 'pending');
}

// ---- Starting a bracket game ----
{
  const t = started();
  check('only one of the two players may start the game', throws(() => planStart(t, 'm_1', 'c'), 403));
  check('a game without both players cannot start', throws(() => planStart(t, 'm_3', 'a'), 409));
  check('an unknown game is not found', throws(() => planStart(t, 'm_9', 'a'), 404));
  const plan = planStart(t, 'm_1', 'b');
  check('a player of the game starts it', plan.kind === 'new' && plan.node.id === 'm_1');
  t.matches[0] = { ...t.matches[0], status: 'in_progress', matchSessionId: 'match_1' };
  const again = planStart(t, 'm_1', 'a');
  check('asking again opens the same game', again.kind === 'existing' && again.matchId === 'match_1');
  const rec = bracketMatchRecord('match_1', 'T1', t.matches[0], bracketTimeControl({ initialSeconds: 99999, incrementSeconds: -4 }), true, 'now');
  check('the match record is a fresh lobby naming the bracket game, with sane clocks',
    rec.fen.startsWith('rnbqkbnr/pppppppp') && rec.moves.length === 0 && rec.winner === null && rec.tournamentId === 'T1' && rec.tournamentMatchId === 'm_1'
    && rec.whiteId === 'a' && rec.blackId === 'b' && rec.timeControl.initialSeconds === 10800 && rec.timeControl.incrementSeconds === 0);
}

// ---- Results ----
{
  const t = started();
  t.matches[0] = { ...t.matches[0], status: 'in_progress', matchSessionId: 'match_1' };
  check('a result from another match does not count', applyResult(t, 'm_1', 'match_other', 'a') === null);
  check('a winner who is not in the game does not count', applyResult(t, 'm_1', 'match_1', 'c') === null);
  const r1 = applyResult(t, 'm_1', 'match_1', 'b')!;
  check('the winner moves into the next round', r1.matches[0].status === 'completed' && r1.matches[0].winnerId === 'b' && r1.matches[2].player1?.uid === 'b' && r1.matches[2].status === 'pending' && !r1.status);
  t.matches = r1.matches;
  check('a decided game is not decided again', applyResult(t, 'm_1', 'match_1', 'a') === null);
  t.matches[1] = { ...t.matches[1], status: 'in_progress', matchSessionId: 'match_2' };
  const r2 = applyResult(t, 'm_2', 'match_2', 'c')!;
  check('the other half fills the second seat and the final is ready', r2.matches[2].player2?.uid === 'c' && r2.matches[2].status === 'ready');
  t.matches = r2.matches;
  t.matches[2] = { ...t.matches[2], status: 'in_progress', matchSessionId: 'match_3' };
  const r3 = applyResult(t, 'm_3', 'match_3', 'c')!;
  check('winning the final ends the tournament', r3.status === 'completed' && r3.winnerId === 'c');
  check('nothing changes in a finished tournament', applyResult({ ...t, status: 'completed' }, 'm_3', 'match_3', 'c') === null);
}

// ---- The store: the bracket in one database, the games in the game server's own ----
{
  const docs = new Map<string, any>([['tournaments/T1', { ...started(), players: four }]]);
  const snap = (path: string) => ({ exists: docs.has(path), data: () => docs.get(path), get: (f: string) => docs.get(path)?.[f] });
  const db: any = {
    doc: (path: string) => ({ path, get: async () => snap(path) }),
    runTransaction: async (fn: any) => fn({ get: async (r: any) => snap(r.path), update: (r: any, patch: any) => docs.set(r.path, { ...docs.get(r.path), ...patch }) }),
  };
  const games = memoryMatchStore();
  let n = 0;
  const store = tournamentStore(db, () => games, () => `g${++n}`);
  const node = (i: number) => docs.get('tournaments/T1').matches[i];
  const finish = (id: string, over: object) => games.save(id, { status: 'completed', ...over });

  const [one, two] = await Promise.all([store.startMatch('T1', 'm_1', 'a'), store.startMatch('T1', 'm_1', 'b')]);
  check('the game is stored where the game server reads it, one for both players', one === 'g1' && two === 'g1' && games.docs.get('g1')?.status === 'in_progress' && games.docs.size === 1);
  games.docs.delete('g1');
  check('a bracket game that is missing is made when it is opened', await store.startMatch('T1', 'm_1', 'a') === 'g1' && !!games.docs.get('g1'));
  await finish('g1', { status: 'draw', winner: 'draw' });
  check('after a draw the two play again', await store.startMatch('T1', 'm_1', 'b') === 'g2' && node(0).matchSessionId === 'g2');
  await finish('g2', { status: 'aborted', winner: null });
  check('after a cancelled game too', await store.startMatch('T1', 'm_1', 'a') === 'g3');
  await finish('g3', { winner: 'w' });
  const winner = games.docs.get('g3')!.whiteId;
  check('a result moves the bracket on', await store.recordResult('g3', winner) === true && node(0).winnerId === winner && node(2).player1.uid === winner);
  const g4 = await store.startMatch('T1', 'm_2', 'c');
  await finish(g4, { winner: 'b' });
  const refused = await store.startMatch('T1', 'm_2', 'd').then(() => 0, (e) => e.status);
  check('a decided game whose bracket was not moved on is recorded when opened', refused === 409 && node(1).winnerId === games.docs.get(g4)!.blackId && node(2).status === 'ready');
}

// ---- Restrictions ----
{
  const now = 1_000_000;
  check('a ban keeps a player out', blockedFromTournaments({ type: 'ban' }, now));
  check('a tournament limit keeps a player out', blockedFromTournaments({ type: 'limit', scopes: ['tournaments'] }, now));
  check('a chat limit does not', !blockedFromTournaments({ type: 'limit', scopes: ['chat'] }, now));
  check('an expired suspension does not', !blockedFromTournaments({ type: 'suspension', expiresAtMs: now - 1 }, now));
  check('an accepted appeal does not', !blockedFromTournaments({ type: 'ban', appeal: { status: 'accepted' } }, now));
  check('no restriction does not', !blockedFromTournaments(null, now));
}

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
