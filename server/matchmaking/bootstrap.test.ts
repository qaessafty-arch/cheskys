// Run with: npx tsx server/matchmaking/bootstrap.test.ts
// Games the browser starts reach the server as a record ("session") with status
// 'in_progress'. These checks run the real engine with two real socket clients.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import { MatchmakingEngine } from '../matchmaking';
import { bootstrapStatus } from './engine';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

async function main() {
  check('opening position starts as "starting"', bootstrapStatus(START) === 'starting');
  check('a later position is "active"', bootstrapStatus('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1') === 'active');

  const server = http.createServer();
  const io = new Server(server);
  // Stands in for server.ts: `guestVerified` is a checked guest token.
  io.use((socket, next) => { const g = socket.handshake.auth?.guestVerified; if (typeof g === 'string') (socket.data as any).verifiedGuest = g; next(); });
  const engine: any = new MatchmakingEngine(io);
  await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const client = (uid: string): Socket => connect(url, { transports: ['websocket'], reconnection: false, auth: { uid, guestVerified: uid } });

  const id = 'BOOT01';
  const session = { id, whiteId: 'guest_white1', blackId: 'guest_black1', fen: START, status: 'in_progress', moves: [] };
  const white = client('guest_white1');
  const black = client('guest_black1');
  const whiteEvents: string[] = [];
  white.onAny(e => whiteEvents.push(e));
  await wait(300);
  await new Promise(r => white.emit('join_match', { matchId: id, uid: 'guest_white1', session }, r));
  await new Promise(r => black.emit('join_match', { matchId: id, uid: 'guest_black1', session }, r));
  check('a browser game is live on the server after joining', engine.getMatch(id)?.status === 'starting', engine.getMatch(id)?.status);

  const ack: any = await new Promise(r => white.emit('make_move', { matchId: id, from: 'e2', to: 'e4', uid: 'guest_white1', fen: START, clientTimestamp: Date.now() }, r));
  check('first move is accepted', ack?.san === 'e4', JSON.stringify(ack));
  check('first move makes the game active', engine.getMatch(id)?.status === 'active', engine.getMatch(id)?.status);
  await wait(1500);
  check('server clock runs and is sent to the players', whiteEvents.some(e => e === 'clock_sync' || e === 'timerUpdate'), [...new Set(whiteEvents)].join(','));

  black.disconnect();
  await wait(500);
  check('the opponent is told when a player disconnects', whiteEvents.includes('opponentDisconnected'), [...new Set(whiteEvents)].join(','));

  white.close();
  engine.getMatch(id)?.reconnectTimeout && clearTimeout(engine.getMatch(id).reconnectTimeout);
  const m = engine.getMatch(id); if (m?.gameInterval) clearInterval(m.gameInterval); m?.precisionClock?.destroy?.();
  io.close(); server.close();
  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
