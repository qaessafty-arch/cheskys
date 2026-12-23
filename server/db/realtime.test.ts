import assert from 'node:assert/strict';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { Pool } from 'pg';
import { loadMigrations, migrate } from './migrate';
import { RealtimeHub, parseRoom, type SocketLike } from './realtime';
import { createApiRouter } from './api/router';

// parseRoom: only the three room kinds, with a bounded id
assert.deepEqual(parseRoom('user:alice'), { kind: 'user', id: 'alice' });
assert.deepEqual(parseRoom('dm:alice_bob'), { kind: 'dm', id: 'alice_bob' });
assert.equal(parseRoom('admin:everything'), null);
assert.equal(parseRoom('user:'), null);
assert.equal(parseRoom('user'), null);
assert.equal(parseRoom(42), null);
assert.equal(parseRoom('user:' + 'x'.repeat(300)), null);

type Handler = (...args: any[]) => any;
function fakeSocket(uid: string | null) {
  const handlers: Record<string, Handler> = {};
  const joined = new Set<string>();
  const socket: SocketLike & { handlers: Record<string, Handler>; joined: Set<string> } = {
    data: { verifiedUid: uid },
    join: async (room) => { joined.add(room); },
    leave: async (room) => { joined.delete(room); },
    on: (event, handler) => { handlers[event] = handler; return undefined; },
    handlers,
    joined,
  };
  return socket;
}

function fakeIo() {
  const emitted: Array<{ room: string; event: string; payload: unknown }> = [];
  let onConnection: ((s: SocketLike) => void) | undefined;
  return {
    emitted,
    connect: (s: SocketLike) => onConnection?.(s),
    io: {
      to: (room: string) => ({ emit: (event: string, payload: unknown) => { emitted.push({ room, event, payload }); } }),
      on: (_e: 'connection', h: (s: SocketLike) => void) => { onConnection = h; },
    },
  };
}

async function subscribe(socket: ReturnType<typeof fakeSocket>, room: string) {
  return new Promise<{ ok: boolean; error?: string }>((resolve) => {
    void socket.handlers['db:subscribe'](room, resolve);
  });
}

async function run(pool: Pool) {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, loadMigrations(path.join(import.meta.dirname, 'migrations')));
  await pool.query("INSERT INTO users (uid) VALUES ('alice'),('bob'),('carol')");
  await pool.query("INSERT INTO direct_chats (id, user_a, user_b) VALUES ('alice_bob','alice','bob')");
  await pool.query("INSERT INTO matches (id, status, fen, white_uid, black_uid) VALUES ('m1','active','startpos','alice','bob')");

  // Subscriptions: the verified player only, and only for rooms they are in.
  const hub = new RealtimeHub();
  hub.setPool(pool);
  const fio = fakeIo();
  hub.attach(fio.io as any);
  const alice = fakeSocket('alice');
  fio.connect(alice);
  assert.deepEqual(await subscribe(alice, 'user:alice'), { ok: true });
  assert.deepEqual(await subscribe(alice, 'user:bob'), { ok: false, error: 'not allowed' }, 'not someone else\'s inbox');
  assert.deepEqual(await subscribe(alice, 'dm:alice_bob'), { ok: true });
  assert.deepEqual(await subscribe(alice, 'dm:missing_chat'), { ok: false, error: 'not allowed' });
  assert.deepEqual(await subscribe(alice, 'match:m1'), { ok: true });
  assert.equal(alice.joined.has('dm:alice_bob'), true);

  const carol = fakeSocket('carol');
  fio.connect(carol);
  assert.deepEqual(await subscribe(carol, 'dm:alice_bob'), { ok: false, error: 'not allowed' }, 'outsider cannot read a DM room');
  assert.deepEqual(await subscribe(carol, 'match:m1'), { ok: false, error: 'not allowed' }, 'not seated in the match');
  assert.equal(carol.joined.size, 0);

  const anon = fakeSocket(null);
  fio.connect(anon);
  assert.deepEqual(await subscribe(anon, 'user:alice'), { ok: false, error: 'not allowed' }, 'signed-out sockets subscribe to nothing');

  // Publishing reaches room members as an id-only event.
  hub.publish('dm:alice_bob', 'dm:message', { chatId: 'alice_bob' });
  assert.deepEqual(fio.emitted.at(-1), { room: 'dm:alice_bob', event: 'dm:message', payload: { chatId: 'alice_bob' } });
  const before = new RealtimeHub();
  before.publish('dm:alice_bob', 'dm:message', {});
  assert.equal(fio.emitted.filter((e) => e.room === 'dm:alice_bob').length, 1, 'publishing before attach does nothing');

  // The router publishes after a real write: a DM notifies both the chat and the recipient's inbox.
  const published: Array<{ room: string; event: string }> = [];
  const app = express();
  app.use('/api/v2', createApiRouter({
    pool,
    resolveSession: (req) => (req.header('x-test-uid') ? { uid: req.header('x-test-uid') as string, authTimeMs: Date.now() } : null),
    publish: (room, event) => published.push({ room, event }),
  }));
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v2`;
  try {
    await pool.query("INSERT INTO friendships (user_id, friend_id) VALUES ('alice','bob'),('bob','alice')");
    const res = await fetch(base + '/direct-messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-test-uid': 'alice' },
      body: JSON.stringify({ toUid: 'bob', text: 'hi' }),
    });
    assert.equal(res.status, 201);
    assert.deepEqual(published, [
      { room: 'dm:alice_bob', event: 'dm:message' },
      { room: 'user:bob', event: 'dm:message' },
    ]);
    published.length = 0;
    // A refused write publishes nothing.
    const refused = await fetch(base + '/direct-messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-test-uid': 'carol' },
      body: JSON.stringify({ toUid: 'bob', text: 'hi' }),
    });
    assert.equal(refused.status, 403);
    assert.equal(published.length, 0);

    // A friend request tells the receiver, and refreshes the sender's own lists.
    const sent = await fetch(base + '/friend-requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-test-uid': 'alice' },
      body: JSON.stringify({ toUid: 'carol' }),
    });
    assert.equal(sent.status, 201);
    assert.deepEqual(published, [
      { room: 'user:carol', event: 'friend:request' },
      { room: 'user:alice', event: 'friends:changed' },
    ]);
    published.length = 0;
    const cancelled = await fetch(base + '/friend-requests/alice_carol', { method: 'DELETE', headers: { 'x-test-uid': 'alice' } });
    assert.equal(cancelled.status, 200);
    assert.deepEqual(published, [
      { room: 'user:alice', event: 'friend:request' },
      { room: 'user:carol', event: 'friend:request' },
    ]);
  } finally {
    server.close();
  }
}

/** However many moves are played, a list watcher hears of the games collection at a steady pace. */
async function noticesAreMerged() {
  const hub = new RealtimeHub(40);
  const fio = fakeIo();
  hub.attach(fio.io as any);
  const sent = (room: string) => fio.emitted.filter((e) => e.room === room).length;
  for (let i = 0; i < 500; i++) hub.publish('live:online_matches', 'live:col', { parent: 'online_matches' });
  assert.equal(sent('live:online_matches'), 1, 'the first change goes out at once');
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(sent('live:online_matches'), 2, 'the other 499 become one more, so the last change is never lost');
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(sent('live:online_matches'), 2, 'nothing more is sent without a change');
  hub.publish('live:online_matches', 'live:col', {});
  assert.equal(sent('live:online_matches'), 3, 'after a quiet time a change goes out at once again');
  for (let i = 0; i < 3; i++) hub.publish('livedoc:online_matches/ABCD', 'live:doc', { version: i });
  assert.equal(sent('livedoc:online_matches/ABCD'), 3, 'a game being watched gets every change');
  for (let i = 0; i < 3; i++) hub.publish('live:online_matches/ABCD/chat', 'live:col', {});
  assert.equal(sent('live:online_matches/ABCD/chat'), 3, 'chat is never held back');

  const s = fakeSocket(null);
  hub.setPool({} as any);
  fio.connect(s);
  for (let i = 0; i < 100; i++) assert.equal((await subscribe(s, `livedoc:rooms/R${i}`)).ok, true);
  assert.equal((await subscribe(s, 'livedoc:rooms/R100')).ok, false, 'one page cannot subscribe without end');
  s.handlers['db:unsubscribe']('livedoc:rooms/R0');
  assert.equal((await subscribe(s, 'livedoc:rooms/R100')).ok, true);
}

async function main() {
  await noticesAreMerged();
  const url = process.env.TEST_DATABASE_URL;
  if (!url) { console.log('realtime unit checks passed; set TEST_DATABASE_URL for database checks'); return; }
  const pool = new Pool({ connectionString: url, ssl: false, max: 5 });
  try {
    await run(pool);
    console.log('realtime tests passed');
  } finally {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;').catch(() => undefined);
    await pool.end();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
