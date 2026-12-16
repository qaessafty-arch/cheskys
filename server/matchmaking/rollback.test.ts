// Run with: npx tsx server/matchmaking/rollback.test.ts
// A player's board must never be replaced by a position the server did not reach itself.
// These checks run the real engine with real socket clients.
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
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const AFTER_E4_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const placement = (fen: string) => fen.split(' ').slice(0, 2).join(' ');
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

async function main() {
  const server = http.createServer();
  const io = new Server(server);
  // Stands in for server.ts: `guestVerified` is a checked guest token.
  io.use((socket, next) => { const g = socket.handshake.auth?.guestVerified; if (typeof g === 'string') (socket.data as any).verifiedGuest = g; next(); });
  const engine: any = new MatchmakingEngine(io);
  await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const client = (uid: string): Socket => connect(url, { transports: ['websocket'], reconnection: false, auth: { uid, guestVerified: uid } });
  const join = (c: Socket, id: string, uid: string, session?: any): Promise<any> =>
    new Promise(r => c.emit('join_match', { matchId: id, uid, ...(session ? { session } : {}) }, r));
  const move = (c: Socket, payload: any): Promise<any> =>
    new Promise(r => c.emit('make_move', payload, r));

  // A. A game the server is already running must not take a position from a client.
  const idA = 'ROLLA1';
  const sessionA = { id: idA, whiteId: 'guest_white1', blackId: 'guest_black1', fen: START, status: 'in_progress', moves: [] };
  const whiteA = client('guest_white1');
  await wait(300);
  await join(whiteA, idA, 'guest_white1', sessionA);
  // Bishop f1-c4 is legal only after 1.e4 e5, so from the opening position the server must refuse it.
  const ackA: any = await move(whiteA, { matchId: idA, from: 'f1', to: 'c4', uid: 'guest_white1', fen: AFTER_E4_E5, fromFen: AFTER_E4_E5 });
  check('a move the server cannot play from its own position is refused', !ackA?.san && !!ackA?.error, JSON.stringify(ackA));
  check('the server keeps its own position after refusing a client position', placement(engine.getMatch(idA)?.chess.fen() ?? '') === placement(START), engine.getMatch(idA)?.chess.fen());

  // B. A room the server does not have is rebuilt from the position the move was made FROM.
  const idB = 'ROLLB1';
  const whiteB = client('guest_white1');
  const ackB: any = await move(whiteB, { matchId: idB, from: 'e2', to: 'e4', uid: 'guest_white1', fen: AFTER_E4, fromFen: START });
  check('a missing room is rebuilt from the base position and the move is played', ackB?.san === 'e4', JSON.stringify(ackB));
  check('the rebuilt room sits after the move, not before it', placement(engine.getMatch(idB)?.chess.fen() ?? '') === placement(AFTER_E4), engine.getMatch(idB)?.chess.fen());

  // C. A move with no base position must not create a room from the move's result.
  const idC = 'ROLLC1';
  const whiteC = client('guest_white1');
  const ackC: any = await move(whiteC, { matchId: idC, from: 'e2', to: 'e4', uid: 'guest_white1', fen: AFTER_E4 });
  check('a move with no base position is refused as a missing room', /not found/i.test(ackC?.error ?? ''), JSON.stringify(ackC));
  check('no room is created from a move result', engine.getMatch(idC) === undefined);

  // D. Joining a room the server lacks, with no session, must not start it at the opening position.
  const idD = 'ROLLD1';
  const whiteD = client('guest_white1');
  const ackD: any = await join(whiteD, idD, 'guest_white1');
  check('joining an unknown room without its record is refused', !!ackD?.error, JSON.stringify(ackD));
  check('no room is started at the opening position', engine.getMatch(idD) === undefined);

  for (const s of [whiteA, whiteB, whiteC, whiteD]) s.close();
  for (const id of [idA, idB]) {
    const m = engine.getMatch(id);
    if (m?.reconnectTimeout) clearTimeout(m.reconnectTimeout);
    if (m?.gameInterval) clearInterval(m.gameInterval);
    m?.precisionClock?.destroy?.();
  }
  io.close(); server.close();
  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
