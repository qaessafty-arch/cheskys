// Run with: npx tsx server/matchmaking/matchAuthority.test.ts
// C1/C2: the game server is the only writer of a match's game state, saves every accepted move
// with a version, and picks live games up again after a restart. Real engine and socket clients;
// the store is the in-memory stand-in for online_matches.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import { MatchmakingEngine } from './engine';
import { memoryMatchStore } from './matchStore';
import { startMatchTimers } from './matchState';
import { matchFromStored, snapshotOf, START_FEN } from './persist';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const MATE_FEN = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';

const lobby = (extra: Record<string, unknown> = {}) => ({
  status: 'in_progress',
  fen: START_FEN, pgn: '', moves: [], turn: 'w', winner: null,
  timeControl: { name: 'Rapid', initialSeconds: 300, incrementSeconds: 2 },
  whiteSecondsRemaining: 300, blackSecondsRemaining: 300,
  ...extra,
});
const seats = (w: string, b: string) => ({
  whitePlayer: { uid: w, displayName: `P-${w}`, elo: 1500 }, blackPlayer: { uid: b, displayName: `P-${b}`, elo: 1500 },
  whiteId: w, blackId: b, hostId: w, guestId: b,
});

async function startServer(store: ReturnType<typeof memoryMatchStore>, opts: Record<string, unknown> = {}) {
  const saves: any[] = [];
  const writer = {
    async save(input: any) {
      saves.push(input);
      return { matchId: input.matchId, alreadySaved: false,
        white: { uid: input.whiteUid, ratingDelta: 5, newRating: 805, respectDelta: 0, saved: true },
        black: { uid: input.blackUid, ratingDelta: -5, newRating: 795, respectDelta: 0, saved: true } };
    },
  };
  const server = http.createServer();
  const io = new Server(server);
  // Stand-ins for server.ts: `verified` is a checked sign-in, `guestVerified` a checked guest token.
  io.use((socket, next) => {
    const v = socket.handshake.auth?.verified;
    if (typeof v === 'string') (socket.data as any).verifiedUid = v;
    const g = socket.handshake.auth?.guestVerified;
    if (typeof g === 'string') (socket.data as any).verifiedGuest = g;
    next();
  });
  const engine: any = new MatchmakingEngine(io, { ratings: writer as any, store, botDelayMs: () => 20, resumeGraceMs: 2000, ...opts });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const sockets: Socket[] = [];
  const player = async (uid: string, verified = true): Promise<Socket> => {
    const s = connect(url, { transports: ['websocket'], reconnection: false, auth: verified ? { verified: uid } : { uid } });
    sockets.push(s);
    await new Promise<void>((r) => s.on('connect', () => r()));
    return s;
  };
  const stop = async () => {
    sockets.forEach(s => s.disconnect());
    await engine.flushSaves();
    io.close();
    server.close();
  };
  return { engine, io, saves, player, stop };
}

const join = (s: Socket, matchId: string, session?: object) =>
  new Promise<any>(r => s.emit('join_match', { matchId, ...(session ? { session } : {}) }, r));
const move = (s: Socket, matchId: string, from: string, to: string, extra: object = {}) =>
  new Promise<any>(r => s.emit('make_move', { matchId, from, to, clientTimestamp: Date.now(), ...extra }, r));
const ask = (s: Socket, event: string, data: object) => new Promise<any>(r => s.emit(event, data, r));

async function main() {
  // ---- Out of time on a busy server: whichever timer notices first, the game ends once ----
  {
    const r = matchFromStored('FLAG11', lobby({ ...seats('a', 'b') }));
    if (r.kind !== 'live') throw new Error('expected a live match');
    const m: any = r.match;
    m.status = 'active';
    m.whiteSecondsRemaining = 0.7;
    const flags: string[] = [];
    startMatchTimers(m, () => {}, () => {}, (c) => flags.push(c));
    const until = Date.now() + 1300;
    while (Date.now() < until) { /* the server is busy past both timers */ }
    await wait(700);
    check('a player out of time on a busy server loses, once', flags.join() === 'w' && m.status === 'timeout', JSON.stringify([flags, m.status]));
  }

  // ---- Pure record conversion ----
  {
    const r = matchFromStored('X1', lobby({ ...seats('a', 'b'), fen: MATE_FEN }));
    check('a record the server never wrote, showing moves, is not used', r.kind === 'unusable');
    const forgedClock = matchFromStored('X2', lobby({ ...seats('a', 'b'), whiteSecondsRemaining: 99999, timeControl: { initialSeconds: 99999, incrementSeconds: 999 } }));
    check('a lobby record starts from the opening with clamped clocks',
      forgedClock.kind === 'live' && forgedClock.match.chess.fen() === START_FEN
      && forgedClock.match.whiteSecondsRemaining === 10800 && forgedClock.match.timeControl.incrementSeconds === 180,
      JSON.stringify(forgedClock.kind === 'live' ? forgedClock.match.timeControl : forgedClock));
    check('a finished record is never restored', matchFromStored('X3', { status: 'resigned', serverVersion: 4 }).kind === 'finished');
    const live = matchFromStored('X4', lobby({ ...seats('a', 'b') }));
    if (live.kind === 'live') {
      live.match.chess.move('e4'); live.match.version = 1;
      const snap = snapshotOf(live.match);
      const back = matchFromStored('X4', { ...lobby(seats('a', 'b')), ...snap });
      check('a saved record comes back with the same position and move list',
        back.kind === 'live' && back.match.chess.fen() === live.match.chess.fen() && back.match.movesCount === 1 && back.match.status === 'active');
    }
  }

  // ---- Games the browsers were writing when the server took over ----
  {
    const after = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
    const recent = new Date().toISOString();
    const legacy = matchFromStored('L1', lobby({ ...seats('a', 'b'), pgn: '1. e4 e5', moves: ['e4', 'e5'], fen: after, whiteSecondsRemaining: 250, blackSecondsRemaining: 260, updatedAt: recent }));
    check('a recent game in progress carries on from its replayed moves and saved clocks',
      legacy.kind === 'live' && legacy.match.movesCount === 2 && legacy.match.status === 'active'
      && legacy.match.whiteSecondsRemaining === 250 && legacy.match.blackSecondsRemaining === 260 && legacy.match.fromOpening === false,
      JSON.stringify(legacy.kind === 'live' ? { n: legacy.match.movesCount, w: legacy.match.whiteSecondsRemaining } : legacy));
    const lying = matchFromStored('L2', lobby({ ...seats('a', 'b'), pgn: '1. e4 e5', fen: MATE_FEN, updatedAt: recent }));
    check('a record whose position does not follow from its moves is not used', lying.kind === 'unusable');
    const illegal = matchFromStored('L3', lobby({ ...seats('a', 'b'), moves: ['e4', 'Ke7', 'Qh5', 'Kxe9'], updatedAt: recent }));
    check('a record with illegal moves is not used', illegal.kind === 'unusable');
    const stale = matchFromStored('L4', lobby({ ...seats('a', 'b'), pgn: '1. e4 e5', fen: after, updatedAt: new Date(Date.now() - 7 * 3600 * 1000).toISOString() }));
    check('an old abandoned record is not used', stale.kind === 'unusable');
  }

  const store = memoryMatchStore({
    GAME01: lobby(seats('alice', 'bob')),
    FORGED: lobby({ ...seats('mal', 'vic'), fen: MATE_FEN, pgn: '1. f3 e5 2. g4 Qh4#', status: 'in_progress' }),
    BOTG01: lobby({ ...seats('hana', 'ww_rival'), vsBot: true }),
    OLDG01: { ...lobby(seats('x', 'y')), serverVersion: 3, status: 'in_progress', serverUpdatedAt: Date.now() - 7 * 3600 * 1000 },
    DONE01: { ...lobby(seats('x', 'y')), serverVersion: 9, status: 'completed', winner: 'w' },
  });
  let A = await startServer(store);

  // ---- C1: the browser's record decides nothing ----
  {
    const mal = await A.player('mal');
    const r = await join(mal, 'FORGED', { fen: MATE_FEN, status: 'in_progress', whiteId: 'mal', blackId: 'vic' });
    check('a browser-written position is refused (no game is started from it)', r?.error === 'Match room not found.', JSON.stringify(r));
    const m = await move(mal, 'FORGED', 'e2', 'e4', { fromFen: MATE_FEN });
    check('a move cannot rebuild a room from its own base position', m?.error === 'Match room not found.', JSON.stringify(m));
  }

  const alice = await A.player('alice');
  const bob = await A.player('bob');
  const eve = await A.player('eve');
  {
    const forgedSession = { fen: MATE_FEN, whiteId: 'eve', blackId: 'bob', status: 'in_progress', whiteSecondsRemaining: 9999 };
    const r = await join(alice, 'GAME01', forgedSession);
    check('joining uses the saved record, not the session sent with it',
      r?.fen === START_FEN && r?.whitePlayer?.uid === 'alice' && r?.whiteSecondsRemaining === 300, JSON.stringify(r));
    await join(bob, 'GAME01');
    const e = await join(eve, 'GAME01', { whiteId: 'eve' });
    check('a spectator does not get a seat', e?.whitePlayer?.uid === 'alice' && e?.blackPlayer?.uid === 'bob');
    const em = await move(eve, 'GAME01', 'e2', 'e4');
    check('a spectator cannot move', !!em?.error, JSON.stringify(em));
  }

  // ---- C2: every accepted move is saved with a version ----
  {
    const m1 = await move(alice, 'GAME01', 'e2', 'e4');
    await wait(50);
    const m2 = await move(bob, 'GAME01', 'e7', 'e5');
    await A.engine.flushSaves();
    const doc = store.docs.get('GAME01')!;
    check('moves are accepted', m1?.success && m2?.success, JSON.stringify([m1, m2]));
    check('the saved record has the server position, moves and turn',
      doc.fen === m2.fen && doc.turn === 'w' && JSON.stringify(doc.moves) === JSON.stringify(['e4', 'e5']) && doc.moveCount === 2, JSON.stringify(doc));
    check('every save carries a higher version', doc.serverVersion === 2
      && store.saves.filter(s => s.id === 'GAME01').map(s => s.fields.serverVersion).join(',') === '1,2');
    check('the saved clocks are the server clocks', typeof doc.whiteSecondsRemaining === 'number' && doc.whiteSecondsRemaining <= 302 && doc.blackSecondsRemaining <= 302);
    const illegal = await move(alice, 'GAME01', 'e4', 'e6');
    await A.engine.flushSaves();
    check('an illegal move is refused and not saved', !!illegal?.error && store.docs.get('GAME01')!.serverVersion === 2);
    const outOfTurn = await move(bob, 'GAME01', 'd7', 'd5');
    check('a move out of turn is refused', !!outOfTurn?.error, JSON.stringify(outOfTurn));
  }

  // ---- Forged results over the socket ----
  {
    eve.emit('resign', { matchId: 'GAME01' });
    eve.emit('accept_draw', { matchId: 'GAME01' });
    eve.emit('abort_match', { matchId: 'GAME01' });
    eve.emit('accept_rematch', { matchId: 'GAME01' });
    alice.emit('accept_draw', { matchId: 'GAME01' }); // nobody offered one
    bob.emit('accept_rematch', { matchId: 'GAME01' }); // game not over
    bob.emit('abort_match', { matchId: 'GAME01' }); // the game is under way
    await wait(200);
    await A.engine.flushSaves();
    const doc = store.docs.get('GAME01')!;
    check('a spectator\'s resign, draw, abort or rematch changes nothing, nor does an unoffered draw or a late abort',
      doc.status === 'in_progress' && doc.winner === null && A.engine.getMatch('GAME01')?.status === 'active' && doc.moveCount === 2, JSON.stringify({ s: doc.status, w: doc.winner }));
    const fate = await ask(alice, 'resolve_fate', { matchId: 'GAME01', choice: 'execute' });
    check('no fate to decide in a running game', !!fate?.error);
  }

  // ---- Restart mid-game: both players resume with the saved clocks ----
  let savedClocks: { w: number; b: number };
  {
    const m3 = await move(alice, 'GAME01', 'g1', 'f3');
    await A.engine.flushSaves();
    const doc = store.docs.get('GAME01')!;
    savedClocks = { w: doc.whiteSecondsRemaining, b: doc.blackSecondsRemaining };
    check('third move saved before the restart', m3?.success && doc.serverVersion === 3 && doc.turn === 'b');
    await A.stop();

    A = await startServer(store);
    const res = await A.engine.restoreLiveMatches();
    check('the restarted server restores the game in progress (and only it)', res.restored === 1 && !A.engine.getMatch('DONE01') && !A.engine.getMatch('OLDG01'), JSON.stringify(res));
    const m = A.engine.getMatch('GAME01');
    check('restored position and clocks are the saved ones',
      m?.chess.fen() === doc.fen && Math.abs(m.whiteSecondsRemaining - savedClocks.w) < 0.11 && Math.abs(m.blackSecondsRemaining - savedClocks.b) < 0.11);
    await wait(400);
    check('the clocks wait while the players are away', m.resumePending === true && Math.abs(m.blackSecondsRemaining - savedClocks.b) < 0.11);

    const a2 = await A.player('alice');
    const b2 = await A.player('bob');
    const syncs: any[] = []; b2.on('clock_sync', p => syncs.push(p));
    const ja = await join(a2, 'GAME01');
    check('a returning player sees the saved position', ja?.fen === doc.fen && ja?.turn === 'b');
    await join(b2, 'GAME01');
    await wait(100);
    // The clocks start again as soon as both are connected (a reconnect counts), from the saved times.
    check('once both are back the clocks run again from the saved times',
      m.resumePending === false && Math.abs(m.blackSecondsRemaining - savedClocks.b) < 0.6 && Math.abs(m.whiteSecondsRemaining - savedClocks.w) < 0.11,
      JSON.stringify({ b: m.blackSecondsRemaining, saved: savedClocks, syncs: syncs.length }));
    const after = await move(b2, 'GAME01', 'b8', 'c6');
    await A.engine.flushSaves();
    const doc2 = store.docs.get('GAME01')!;
    check('play continues after the restart and the version keeps counting',
      after?.success && doc2.moveCount === 4 && doc2.serverVersion >= 5 && Math.abs(doc2.blackSecondsRemaining - (savedClocks.b + 2)) < 1.5,
      JSON.stringify({ v: doc2.serverVersion, b: doc2.blackSecondsRemaining, saved: savedClocks.b }));

    // Draw offered and accepted by the other player only.
    a2.emit('offer_draw', { matchId: 'GAME01' });
    await wait(100);
    await A.engine.flushSaves();
    check('a draw offer is saved by the server', store.docs.get('GAME01')!.drawOfferFrom === 'alice');
    a2.emit('accept_draw', { matchId: 'GAME01' }); // the offerer cannot accept their own offer
    await wait(100);
    check('the player who offered cannot accept it', A.engine.getMatch('GAME01')?.status === 'active');
    b2.emit('accept_draw', { matchId: 'GAME01' });
    await wait(150);
    await A.engine.flushSaves();
    const d = store.docs.get('GAME01')!;
    check('an accepted draw is saved as the result', d.status === 'draw' && d.winner === 'draw' && d.reason === 'Draw agreed by both players.', JSON.stringify({ s: d.status, r: d.reason }));

    // Rematch: offered by one player, accepted by the other, seats swapped in the record.
    a2.emit('offer_rematch', { matchId: 'GAME01' });
    await wait(80);
    b2.emit('accept_rematch', { matchId: 'GAME01' });
    await wait(150);
    await A.engine.flushSaves();
    const r = store.docs.get('GAME01')!;
    check('a rematch is saved by the server with the colours swapped',
      r.status === 'in_progress' && r.fen === START_FEN && r.whitePlayer?.uid === 'bob' && r.blackPlayer?.uid === 'alice' && r.whiteId === 'bob' && r.winner === null,
      JSON.stringify({ s: r.status, w: r.whitePlayer?.uid, b: r.blackPlayer?.uid }));

    // Checkmate: the winner chooses; the loser cannot.
    await move(b2, 'GAME01', 'f2', 'f3'); await move(a2, 'GAME01', 'e7', 'e5');
    await move(b2, 'GAME01', 'g2', 'g4'); await move(a2, 'GAME01', 'd8', 'h4');
    await A.engine.flushSaves();
    const mate = store.docs.get('GAME01')!;
    check('checkmate is saved as waiting for the winner\'s choice', mate.status === 'awaiting_fate' && mate.winner === 'b' && typeof mate.fateDeadline === 'number', JSON.stringify({ s: mate.status, w: mate.winner }));
    const loser = await ask(b2, 'resolve_fate', { matchId: 'GAME01', choice: 'spare' });
    const spectator = await ask(await A.player('eve'), 'resolve_fate', { matchId: 'GAME01', choice: 'spare' });
    check('neither the loser nor a spectator can choose', !!loser?.error && !!spectator?.error);
    const ok = await ask(a2, 'resolve_fate', { matchId: 'GAME01', choice: 'spare' });
    await A.engine.flushSaves();
    const fin = store.docs.get('GAME01')!;
    check('the winner\'s choice finishes the saved game', ok?.success && fin.status === 'completed' && fin.reason === 'Spared' && fin.winner === 'b');
    // Two rated games in this room: the draw (played across the restart) and the rematch.
    const rated = A.saves.filter(s => s.matchId.startsWith('GAME01')).map(s => `${s.matchId}:${s.ending}`).join(',');
    check('each result was rated once, by the server, and the restart kept the game rated', rated === 'GAME01:draw,GAME01_g2:spare', rated);
    check('the rematch is saved as the second game of the match', (store.docs.get('GAME01') as any)?.serverMeta?.gameNumber === 2);
  }

  // ---- Server-played opponent ----
  {
    const hana = await A.player('hana');
    await join(hana, 'BOTG01');
    const r = await move(hana, 'BOTG01', 'e2', 'e4');
    await wait(400);
    await A.engine.flushSaves();
    const doc = store.docs.get('BOTG01')!;
    check('the server plays the worldwide opponent\'s reply and saves it', r?.success && doc.moveCount === 2 && doc.turn === 'w', JSON.stringify({ n: doc.moveCount, t: doc.turn }));
    const cheat = await move(hana, 'BOTG01', 'e7', 'e5');
    check('the human cannot move the opponent\'s pieces', !!cheat?.error);
    const decided: string[] = [];
    A.engine.onDecided = (id: string, uid: string) => decided.push(`${id}:${uid}`);
    hana.emit('resign', { matchId: 'BOTG01' });
    await wait(150);
    await A.engine.flushSaves();
    check('a resignation is saved by the server', store.docs.get('BOTG01')!.status === 'resigned' && store.docs.get('BOTG01')!.winner === 'b');
    await wait(50);
    check('the decided game is reported once, after its save (tournament brackets)', decided.join() === 'BOTG01:ww_rival', decided.join());
  }

  await A.stop();

  // ---- A room between friends: the app saves it under its code, black host, guest joins later ----
  {
    const mem = memoryMatchStore({ FRND42: lobby({ status: 'waiting', visibility: 'private', hostId: 'hana', blackId: 'hana', whitePlayer: null, blackPlayer: { uid: 'hana', displayName: 'Hana', elo: 1200 } }) });
    const R = await startServer(mem);
    check('a room the app saved is recognised by its code', R.engine.savedRoomCode('frnd42') === 'FRND42');
    check('other ids are not taken for room codes', R.engine.savedRoomCode('0b1c-long-id') === null && R.engine.savedRoomCode(undefined) === null);
    const hana = await R.player('hana');
    const alan = await R.player('alan');
    await join(hana, 'FRND42');
    let refused = '';
    try { R.engine.joinCustomRoom('FRND42', { uid: 'alan' }); } catch (e: any) { refused = e.message; }
    check('the old join does not touch a saved room', /saved game/.test(refused), refused);
    mem.docs.set('FRND42', { ...mem.docs.get('FRND42')!, status: 'in_progress', guestId: 'alan', whiteId: 'alan', whitePlayer: { uid: 'alan', displayName: 'Alan', elo: 1200 } });
    await join(alan, 'FRND42');
    await join(hana, 'FRND42');
    await move(alan, 'FRND42', 'e2', 'e4');
    await move(hana, 'FRND42', 'e7', 'e5');
    await R.engine.flushSaves();
    const rec: any = mem.docs.get('FRND42');
    check('moves between friends are saved to their room', rec?.moves?.join() === 'e4,e5' && rec?.serverVersion === 2, JSON.stringify([rec?.moves, rec?.serverVersion]));
    check('only that one record exists', mem.docs.size === 1, [...mem.docs.keys()].join());
    check('the room stays private', rec?.visibility === 'private');
    await R.stop();
  }

  // ---- Saving down: production refuses new games instead of keeping them in memory only ----
  {
    const mem = memoryMatchStore();
    const P = await startServer(mem, { requireDurable: true, saveRetryMs: [5, 5] });
    const z = await P.player('zed');
    const qErr = new Promise<any>(r => z.once('queue_error', r));
    z.emit('join_queue', { rating: 1500 });
    const qe = await Promise.race([qErr, wait(500).then(() => null)]);
    check('without a durable store, joining the queue is refused with a message', !!qe?.message && /paused/i.test(qe.message), JSON.stringify(qe));
    const cg = await new Promise<any>(r => z.emit('createGame', { timeControl: { initialSeconds: 300, incrementSeconds: 0 } }, r));
    check('without a durable store, a private game cannot be created', !!cg?.error && /paused/i.test(cg.error), JSON.stringify(cg));
    check('the status says new games are refused', P.engine.storeStatus().acceptingNewGames === false && P.engine.storeStatus().durable === false);
    await P.stop();

    const inner = memoryMatchStore({ FLAKY1: lobby(seats('ana', 'ben')) });
    let failNext = 0;
    let failAll = false;
    const flaky = {
      load: inner.load, listLive: inner.listLive, probe: async () => {},
      async save(id: string, f: any) { if (failAll || failNext > 0) { failNext--; throw new Error('quota'); } return inner.save(id, f); },
    };
    const F = await startServer(flaky as any, { requireDurable: true, saveRetryMs: [5, 5] });
    check('a durable store accepts new games', F.engine.newGameBlocker() === null);
    const ana = await F.player('ana');
    const ben = await F.player('ben');
    await join(ana, 'FLAKY1');
    await join(ben, 'FLAKY1');
    failNext = 1;
    const m1 = await move(ana, 'FLAKY1', 'e2', 'e4');
    await F.engine.flushSaves();
    check('a save that fails once is retried and lands', m1?.success && inner.docs.get('FLAKY1')?.moveCount === 1 && F.engine.storeStatus().totalFailures === 0,
      JSON.stringify({ n: inner.docs.get('FLAKY1')?.moveCount, s: F.engine.storeStatus() }));
    failAll = true;
    await move(ben, 'FLAKY1', 'e7', 'e5');
    await move(ana, 'FLAKY1', 'g1', 'f3');
    const m4 = await move(ben, 'FLAKY1', 'b8', 'c6');
    await F.engine.flushSaves();
    check('the running game carries on while saves fail', m4?.success === true, JSON.stringify(m4));
    check('after three failed saves new games are refused', F.engine.newGameBlocker() !== null && F.engine.storeStatus().consecutiveFailures === 3,
      JSON.stringify(F.engine.storeStatus()));
    const q2 = new Promise<any>(r => ana.once('queue_error', r));
    ana.emit('join_queue', { rating: 1500 });
    check('the queue explains why', /paused/i.test((await Promise.race([q2, wait(500).then(() => ({}))]))?.message ?? ''));
    failAll = false;
    await move(ana, 'FLAKY1', 'f1', 'c4');
    await F.engine.flushSaves();
    check('once saving works again, new games are allowed and the latest state is saved',
      F.engine.newGameBlocker() === null && inner.docs.get('FLAKY1')?.moveCount === 5, JSON.stringify({ n: inner.docs.get('FLAKY1')?.moveCount }));
    await F.stop();
  }

  // Guests: a guest plays only as the guest its token proves.
  {
    const store = memoryMatchStore();
    await store.save('GUEST1', lobby(seats('guest_a', 'guest_b')));
    await store.save('PRIV9', lobby({ ...seats('guest_a', 'guest_c'), visibility: 'private' }));
    const G = await startServer(store);
    const url = `http://127.0.0.1:${(G.io as any).httpServer.address().port}`;
    const refused = await new Promise<string>((r) => {
      const s = connect(url, { transports: ['websocket'], reconnection: false, auth: { uid: 'guest_a' } });
      s.on('connect', () => { s.disconnect(); r('connected'); });
      s.on('connect_error', (e) => r(e.message));
    });
    check('a claimed guest id without a token is refused', /reload the page/i.test(refused), refused);
    const imposter = connect(url, { transports: ['websocket'], reconnection: false, auth: { uid: 'guest_a', guestVerified: 'guest_b' } });
    await new Promise<void>((r) => imposter.on('connect', () => r()));
    await join(imposter, 'GUEST1');
    const forged = await move(imposter, 'GUEST1', 'e2', 'e4');
    check("a guest cannot move for another guest by claiming their id", !forged?.success, JSON.stringify(forged));
    const real = connect(url, { transports: ['websocket'], reconnection: false, auth: { guestVerified: 'guest_a' } });
    await new Promise<void>((r) => real.on('connect', () => r()));
    await join(real, 'GUEST1');
    const ok = await move(real, 'GUEST1', 'e2', 'e4');
    check('the guest with the token plays its own seat', ok?.success === true, JSON.stringify(ok));
    // Private rooms stay out of the live list, and the saved record stays private.
    await join(real, 'PRIV9');
    await move(real, 'PRIV9', 'd2', 'd4');
    await G.engine.flushSaves();
    const live = G.engine.getLiveMatches().map((m: any) => m.gameCode || m.id);
    check('a private game is not in the live list', !live.includes('PRIV9') && live.includes('GUEST1'), JSON.stringify(live));
    check('the saved private game stays private', (store as any).docs.get('PRIV9')?.visibility === 'private');
    imposter.disconnect(); real.disconnect();
    await G.stop();
  }

  // ---- Only the players of a waiting room may cancel it ----
  {
    const C = await startServer(memoryMatchStore());
    const host = await C.player('chost');
    const stranger = await C.player('cstranger');
    const made = await ask(host, 'createGame', {});
    for (const event of ['cancelGame', 'cancel_game', 'cancelWaiting']) stranger.emit(event, { gameCode: made.gameCode });
    await wait(150);
    check('a stranger cannot cancel a waiting room', C.engine.getMatch(made.gameCode)?.status === 'waiting');
    const done = await ask(host, 'cancelGame', { gameCode: made.gameCode });
    check('the host can cancel it', done?.success === true && !C.engine.getMatch(made.gameCode), JSON.stringify(done));
    await C.stop();
  }

  // ---- A saved room's host, as the record says ----
  {
    const store = memoryMatchStore();
    await store.create('HSTAB2', lobby({ ...seats('h1', 'h2'), status: 'waiting' }));
    const C = await startServer(store);
    check('the saved room names its host', (await C.engine.savedRoomHost('HSTAB2')) === 'h1');
    check('an unknown room has none', (await C.engine.savedRoomHost('ZZZZZ9')) === null);
    await C.stop();
  }

  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
