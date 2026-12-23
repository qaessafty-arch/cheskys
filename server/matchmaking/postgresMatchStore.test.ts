// Run with: TEST_DATABASE_URL=postgres://... npx tsx server/matchmaking/postgresMatchStore.test.ts
// The Postgres match store (MATCH_STORE=postgres): the game server saves online games in
// live_docs, browsers still cannot write game state there, watchers are told of each save, and
// a restarted server picks live games up again. Real engine and socket clients.
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { Pool } from 'pg';
import { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import { loadMigrations, migrate } from '../db/migrate';
import { AccessDenied } from '../db/repo/access';
import { getLiveDoc, writeLiveDocs } from '../db/repo/liveDocs';
import { MatchmakingEngine } from './engine';
import { postgresMatchStore, type MatchStore } from './matchStore';
import { START_FEN } from './persist';
import { deleteAccountRows, DELETED_NAME } from '../account/deleteAccount';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const lobby = (w: string, b: string, extra: Record<string, unknown> = {}) => ({
  id: 'x', hostId: w, status: 'in_progress', fen: START_FEN, pgn: '', moves: [], turn: 'w', winner: null,
  timeControl: { name: 'Rapid', initialSeconds: 300, incrementSeconds: 2 },
  whiteSecondsRemaining: 300, blackSecondsRemaining: 300,
  whitePlayer: { uid: w, displayName: `P-${w}`, elo: 1500 }, blackPlayer: { uid: b, displayName: `P-${b}`, elo: 1500 },
  whiteId: w, blackId: b, guestId: b,
  ...extra,
});

async function startServer(store: MatchStore) {
  const writer = {
    async save(input: any) {
      return { matchId: input.matchId, alreadySaved: false,
        white: { uid: input.whiteUid, ratingDelta: 5, newRating: 805, respectDelta: 0, saved: true },
        black: { uid: input.blackUid, ratingDelta: -5, newRating: 795, respectDelta: 0, saved: true } };
    },
  };
  const server = http.createServer();
  const io = new Server(server);
  io.use((socket, next) => { const v = socket.handshake.auth?.verified; if (typeof v === 'string') (socket.data as any).verifiedUid = v; next(); });
  const engine: any = new MatchmakingEngine(io, { ratings: writer as any, store, requireDurable: true, botDelayMs: () => 20, resumeGraceMs: 2000 });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const sockets: Socket[] = [];
  const player = async (uid: string): Promise<Socket> => {
    const s = connect(url, { transports: ['websocket'], reconnection: false, auth: { verified: uid } });
    sockets.push(s);
    await new Promise<void>((r) => s.on('connect', () => r()));
    return s;
  };
  const stop = async () => {
    sockets.forEach((s) => s.disconnect());
    await engine.flushSaves();
    io.close();
    server.close();
  };
  return { engine, player, stop };
}

const join = (s: Socket, matchId: string) => new Promise<any>((r) => s.emit('join_match', { matchId }, r));
const move = (s: Socket, matchId: string, from: string, to: string) =>
  new Promise<any>((r) => s.emit('make_move', { matchId, from, to, clientTimestamp: Date.now() }, r));

async function run(pool: Pool) {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, loadMigrations(path.join(import.meta.dirname, '..', 'db', 'migrations')));
  await pool.query("INSERT INTO users (uid) VALUES ('alice'),('bob')");

  const published: Array<{ room: string; event: string; payload: any }> = [];
  const store = postgresMatchStore(pool, { ready: Promise.resolve(), publish: (room, event, payload) => published.push({ room, event, payload }) });

  // ---- The store on its own ----
  assert.equal(await store.load('NOPE01'), null, 'a missing match loads as null');
  assert.equal(await store.load('a/b'), null, 'a path is not a match id');
  await assert.rejects(store.save('a/b', { x: 1 }), 'a path cannot be saved');

  await store.save('S1', { status: 'in_progress', serverVersion: 1, nested: { a: 1, b: 2 }, gone: undefined });
  await store.save('S1', { serverVersion: 2, nested: { b: 3 } });
  const s1 = await store.load('S1');
  assert.equal(s1?.serverVersion, 2);
  assert.deepEqual(s1?.nested, { a: 1, b: 3 }, 'saves merge, maps included, like set(merge)');
  assert.ok(!('gone' in (s1 ?? {})), 'undefined fields are not stored');
  assert.equal(typeof s1?.serverUpdatedAt, 'number', 'the save time comes back as milliseconds');
  assert.ok(Math.abs(s1!.serverUpdatedAt - Date.now()) < 60_000);
  assert.equal((await getLiveDoc(pool, 'online_matches/S1'))?.version, 2, 'every save bumps the version browsers see');
  const raw = (await getLiveDoc(pool, 'online_matches/S1'))!.data as any;
  assert.equal(typeof raw.serverUpdatedAt?.__ts, 'number', 'stored as a timestamp browsers decode');

  assert.ok(published.some((p) => p.room === 'livedoc:online_matches/S1' && p.event === 'live:doc' && p.payload.version === 2), 'watchers of the game are told');
  assert.ok(published.some((p) => p.room === 'live:online_matches' && p.event === 'live:col'), 'watchers of the list are told');

  await store.create('N1', { status: 'in_progress', fen: 'start' });
  await store.save('N1', { fen: 'after e4', status: 'completed' });
  await store.create('N1', { status: 'in_progress', fen: 'start' });
  assert.equal((await store.load('N1'))?.fen, 'after e4', 'creating a match again leaves the stored one alone');

  await store.save('S2', { status: 'completed', serverVersion: 1 });
  await store.save('S3', { status: 'awaiting_fate', serverVersion: 1 });
  const live = (await store.listLive()).map((m) => m.id).sort();
  assert.deepEqual(live, ['S1', 'S3'], 'only games still being played are listed');
  await store.probe!();

  // ---- Browsers still cannot write game state ----
  await writeLiveDocs(pool, { uid: 'alice' }, { ops: [{ op: 'set', path: 'online_matches/G2', data: lobby('alice', 'bob', { id: 'G2', status: 'waiting', blackPlayer: null, blackId: null, guestId: null, whiteSecondsRemaining: undefined }) }] }).catch(() => null);
  await assert.rejects(
    writeLiveDocs(pool, { uid: 'alice' }, { ops: [{ op: 'update', path: 'online_matches/S1', data: { serverVersion: 99, fen: '8/8/8/8/8/8/8/K6k w - - 0 1' } }] }),
    (e: unknown) => e instanceof AccessDenied,
    'a browser cannot write the position or the version',
  );
  assert.equal((await store.load('S1'))?.serverVersion, 2);

  // ---- A real game through the engine ----
  await pool.query(
    "INSERT INTO live_docs (path, parent, id, data) VALUES ('online_matches/GAME01', 'online_matches', 'GAME01', $1)",
    [lobby('alice', 'bob', { id: 'GAME01' })],
  );
  let A = await startServer(store);
  const alice = await A.player('alice');
  const bob = await A.player('bob');
  const r = await join(alice, 'GAME01');
  assert.equal(r?.fen, START_FEN, `the game is read from Postgres: ${JSON.stringify(r)}`);
  await join(bob, 'GAME01');
  const m1 = await move(alice, 'GAME01', 'e2', 'e4');
  await wait(50);
  const m2 = await move(bob, 'GAME01', 'e7', 'e5');
  await wait(50);
  const m3 = await move(alice, 'GAME01', 'g1', 'f3');
  assert.ok(m1?.success && m2?.success && m3?.success, JSON.stringify([m1, m2, m3]));
  await A.engine.flushSaves();
  const saved = (await store.load('GAME01'))!;
  assert.deepEqual(saved.moves, ['e4', 'e5', 'Nf3'], 'every accepted move is saved in Postgres');
  assert.equal(saved.turn, 'b');
  assert.equal(saved.serverVersion, 3);
  assert.equal(saved.whitePlayer?.uid, 'alice', 'the lobby fields written by browsers are kept');
  assert.equal(A.engine.storeStatus?.().ok ?? true, true);

  // ---- Restart: the game comes back from Postgres ----
  await A.stop();
  A = await startServer(store);
  const res = await A.engine.restoreLiveMatches();
  assert.ok(res.restored >= 1, `restored ${JSON.stringify(res)}`);
  const back = A.engine.getMatch('GAME01');
  assert.equal(back?.chess.fen(), saved.fen, 'the restored position is the saved one');
  const b2 = await A.player('bob');
  const a2 = await A.player('alice');
  await join(a2, 'GAME01');
  await join(b2, 'GAME01');
  const m4 = await move(b2, 'GAME01', 'b8', 'c6');
  assert.ok(m4?.success, `play carries on after the restart: ${JSON.stringify(m4)}`);
  await A.engine.flushSaves();
  const after = (await store.load('GAME01'))!;
  assert.deepEqual(after.moves, ['e4', 'e5', 'Nf3', 'Nc6'], 'the move after the restart is saved too');
  assert.ok(after.serverVersion > 3, 'with a higher version');
  await A.stop();

  // ---- Account deletion: the player's queue tickets and rooms go; games stay, without their name ----
  const put = (p: string, data: object) => pool.query(
    'INSERT INTO live_docs (path, parent, id, data) VALUES ($1, $2, $3, $4)',
    [p, p.split('/').slice(0, -1).join('/'), p.split('/').pop(), data],
  );
  await put('matchmaking_queue/T1', { player: { uid: 'alice' }, status: 'waiting' });
  await put('matchmaking_queue/T2', { player: { uid: 'bob' }, status: 'waiting' });
  await put('rooms/R_1', { creatorId: 'alice' });
  await put('rooms/R_1/chat/c1', { text: 'hi' });
  await put('rooms/RX1', { creatorId: 'bob' });
  await put('rooms/RX1/chat/c1', { text: 'kept' });
  await pool.query(`UPDATE live_docs SET data = jsonb_set(data, '{whitePlayer,photoURL}', '"https://x/p.png"') WHERE path = 'online_matches/GAME01'`);
  await deleteAccountRows(pool, 'alice');
  const paths = (await pool.query("SELECT path FROM live_docs WHERE parent <> 'online_matches' ORDER BY path")).rows.map((r) => r.path);
  assert.deepEqual(paths, ['matchmaking_queue/T2', 'rooms/RX1', 'rooms/RX1/chat/c1'], 'only the deleted player\'s tickets and rooms (with their chat) are gone');
  const game = (await store.load('GAME01'))!;
  assert.equal(game.whitePlayer.uid, 'alice', 'the game keeps its seat');
  assert.equal(game.whitePlayer.displayName, DELETED_NAME, 'but not the name');
  assert.ok(!('photoURL' in game.whitePlayer), 'nor the picture');
  assert.equal(game.blackPlayer.displayName, 'P-bob', 'the opponent is untouched');
  assert.deepEqual(game.moves, ['e4', 'e5', 'Nf3', 'Nc6'], 'the moves are kept');
}

async function main() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) { console.log('postgres match store tests: skipped (set TEST_DATABASE_URL)'); return; }
  const pool = new Pool({ connectionString: url, ssl: false });
  try {
    await run(pool);
    console.log('postgres match store tests passed');
  } finally {
    await pool.end();
  }
}

main().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
