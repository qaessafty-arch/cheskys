// Run with: npx tsx server/ratings/engineRatings.test.ts
// The game server decides which finished games change ratings, and how. Real engine, real socket
// clients; the rating writer is a stand-in that records what it was asked to save.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import { MatchmakingEngine } from '../matchmaking';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Polls until `get` returns something (a save landed), instead of guessing how long a slow CI
 * machine takes. Gives up after `ms` and returns the last value so the check reports it. */
async function until<T>(get: () => T | undefined, ms = 10000): Promise<T | undefined> {
  const end = Date.now() + ms;
  for (let v = get(); ; v = get()) { if (v) return v; if (Date.now() > end) return v; await wait(50); }
}

async function main() {
  const saves: any[] = [];
  const writer = {
    async save(input: any) {
      saves.push(input);
      return { matchId: input.matchId, alreadySaved: false,
        white: { uid: input.whiteUid, ratingDelta: 7, newRating: 807, respectDelta: 0, saved: true },
        black: { uid: input.blackUid, ratingDelta: -7, newRating: 793, respectDelta: 0, saved: true } };
    },
  };
  const server = http.createServer();
  const io = new Server(server);
  // Stands in for server.ts: a verified sign-in sets verifiedUid, a checked guest token verifiedGuest.
  io.use((socket, next) => {
    const v = socket.handshake.auth?.verified;
    if (typeof v === 'string') (socket.data as any).verifiedUid = v;
    const g = socket.handshake.auth?.guestVerified;
    if (typeof g === 'string') (socket.data as any).verifiedGuest = g;
    next();
  });
  const engine: any = new MatchmakingEngine(io, { ratings: writer as any });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const sockets: Socket[] = [];
  const player = (uid: string, verified = true): Socket => {
    const s = connect(url, { transports: ['websocket'], reconnection: false, auth: verified ? { verified: uid } : { uid, guestVerified: uid } });
    sockets.push(s); return s;
  };
  const join = (s: Socket, matchId: string, session: object) => new Promise(r => s.emit('join_match', { matchId, session }, r));
  const move = (s: Socket, matchId: string, from: string, to: string) =>
    new Promise<any>(r => s.emit('make_move', { matchId, from, to, clientTimestamp: Date.now() }, r));
  const game = async (id: string, w: string, b: string, opts: { verified?: boolean; tc?: object } = {}) => {
    const session = { id, whiteId: w, blackId: b, fen: START, status: 'in_progress', moves: [], ...(opts.tc ? { timeControl: opts.tc } : {}) };
    const sw = player(w, opts.verified !== false), sb = player(b, opts.verified !== false);
    await wait(200);
    await join(sw, id, session); await join(sb, id, session);
    return { sw, sb };
  };

  // 1. Checkmate: the winner chooses, on the server.
  {
    const { sw, sb } = await game('RATE01', 'alice', 'bob');
    const seen: any[] = []; sw.on('rating_saved', p => seen.push(p));
    await move(sw, 'RATE01', 'f2', 'f3'); await move(sb, 'RATE01', 'e7', 'e5');
    await move(sw, 'RATE01', 'g2', 'g4'); await move(sb, 'RATE01', 'd8', 'h4');
    await wait(200);
    check('checkmate waits for the winner\'s choice', saves.length === 0 && !!engine.getMatch('RATE01')?.pendingFate);
    const loserTry: any = await new Promise(r => sw.emit('resolve_fate', { matchId: 'RATE01', choice: 'spare' }, r));
    check('the loser cannot choose', !!loserTry?.error && saves.length === 0, JSON.stringify(loserTry));
    const ok: any = await new Promise(r => sb.emit('resolve_fate', { matchId: 'RATE01', choice: 'spare' }, r));
    await until(() => saves[0] && seen[0]);
    check('the winner\'s Spare is saved', ok?.success && saves.length === 1 && saves[0].ending === 'spare' && saves[0].winner === 'b', JSON.stringify(saves[0]));
    check('both players hear the saved change', seen.length >= 1 && seen[0].white.uid === 'alice', JSON.stringify(seen[0] ?? null));
    const again: any = await new Promise(r => sb.emit('resolve_fate', { matchId: 'RATE01', choice: 'execute' }, r));
    check('the choice cannot be made twice', !!again?.error && saves.length === 1);
  }

  // 2. Resignation after a move each: saved at once.
  {
    const { sw, sb } = await game('RATE02', 'carol', 'dan');
    await move(sw, 'RATE02', 'e2', 'e4'); await move(sb, 'RATE02', 'e7', 'e5');
    sb.emit('resign', { matchId: 'RATE02' });
    const s = await until(() => saves.find(x => x.matchId === 'RATE02'));
    check('a resignation is saved for the other player', s?.winner === 'w' && s?.ending === 'resign', JSON.stringify(s ?? null));
  }

  // 3. Fewer than one move each: aborted, nothing saved.
  {
    const { sw } = await game('RATE03', 'erin', 'finn');
    await move(sw, 'RATE03', 'e2', 'e4');
    sw.emit('resign', { matchId: 'RATE03' }); await wait(300);
    check('a game without a move from each side changes no rating', !saves.some(x => x.matchId === 'RATE03'));
  }

  // 4. Guests are never rated.
  {
    const { sw, sb } = await game('RATE04', 'guest_g1', 'guest_g2', { verified: false });
    await move(sw, 'RATE04', 'e2', 'e4'); await move(sb, 'RATE04', 'e7', 'e5');
    sb.emit('resign', { matchId: 'RATE04' }); await wait(300);
    check('guest games change no rating', !saves.some(x => x.matchId === 'RATE04'));
  }

  // 5. A stranger names a real player as their opponent: that player never joined or moved.
  {
    const id = 'RATE05';
    const session = { id, whiteId: 'mallory', blackId: 'victim', fen: START, status: 'in_progress', moves: [] };
    const sm = player('mallory'); await wait(200); await join(sm, id, session);
    await move(sm, id, 'e2', 'e4');
    const blackTry = await move(sm, id, 'e7', 'e5');
    check('the stranger cannot move the absent player\'s pieces', !!blackTry?.error, JSON.stringify(blackTry));
    sm.emit('resign', { matchId: id }); await wait(300);
    check('nothing is saved against a player who never played', !saves.some(x => x.matchId === id));
  }

  // 6. A browser cannot move a player who has already played out of their seat.
  {
    const { sw, sb } = await game('RATE06', 'gina', 'hal');
    await move(sw, 'RATE06', 'e2', 'e4'); await move(sb, 'RATE06', 'e7', 'e5');
    const intruder = player('ivan'); await wait(200);
    await join(intruder, 'RATE06', { id: 'RATE06', whiteId: 'ivan', blackId: 'hal', fen: START });
    check('seats stay with the players who played', engine.getMatch('RATE06')?.whiteUid === 'gina', engine.getMatch('RATE06')?.whiteUid);
  }

  // 7. A game rebuilt mid-way from a browser's position is not rated.
  {
    const id = 'RATE07';
    const later = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const session = { id, whiteId: 'jo', blackId: 'kim', fen: later, status: 'in_progress', moves: [] };
    const sw = player('jo'), sb = player('kim'); await wait(200);
    await join(sw, id, session); await join(sb, id, session);
    await move(sw, id, 'g1', 'f3'); await move(sb, id, 'b8', 'c6');
    sb.emit('resign', { matchId: id }); await wait(300);
    check('a rebuilt game changes no rating', !saves.some(x => x.matchId === id));
  }

  // 8. Out of time: the server's clock decides, and the result is saved.
  {
    const { sw, sb } = await game('RATE08', 'lea', 'max', { tc: { name: 'Test', initialSeconds: 1, incrementSeconds: 0 } });
    await move(sw, 'RATE08', 'e2', 'e4'); await move(sb, 'RATE08', 'e7', 'e5');
    // 1s on the clock: the flag falls after about a second; wait for the save, not a guess.
    const s = await until(() => saves.find(x => x.matchId === 'RATE08'), 15000);
    check('a flag on the server clock is saved as a win on time', s?.ending === 'timeout' && s?.winner === 'b', JSON.stringify(s ?? null));
  }

  for (const s of sockets) s.close();
  for (const id of ['RATE01', 'RATE02', 'RATE03', 'RATE04', 'RATE05', 'RATE06', 'RATE07', 'RATE08']) {
    const m = engine.getMatch(id);
    if (m?.gameInterval) clearInterval(m.gameInterval); m?.precisionClock?.destroy?.();
    if (m?.pendingFate) clearTimeout(m.pendingFate.timer);
  }
  io.close(); server.close();
  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
