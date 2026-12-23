import assert from 'node:assert/strict';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { Pool } from 'pg';
import { loadMigrations, migrate } from '../migrate';
import { createApiRouter, apiErrorStatus } from './router';
import { AccessDenied, InvalidInput } from '../repo/access';

// Test sessions: the x-test-uid header stands in for the verified signed cookie.
const resolveSession = (req: express.Request) => {
  const uid = req.header('x-test-uid');
  return uid ? { uid, authTimeMs: Date.now(), superAdminFromToken: req.header('x-test-super') === '1' } : null;
};

// Test guest tokens: the x-test-guest header stands in for a valid signed guest token.
const resolveGuest = (req: express.Request) => req.header('x-test-guest') || null;
const published: { room: string; event: string; payload: any }[] = [];

async function call(base: string, method: string, url: string, uid?: string, json?: unknown, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { ...extra };
  if (uid) headers['x-test-uid'] = uid;
  if (json !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(base + url, { method, headers, body: json === undefined ? undefined : JSON.stringify(json) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function run(pool: Pool, base: string) {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, loadMigrations(path.join(import.meta.dirname, '..', 'migrations')));
  await pool.query("INSERT INTO users (uid) VALUES ('alice'),('bob'),('carol'),('mod'),('adm')");
  await pool.query("INSERT INTO staff (uid, role, granted_by) VALUES ('mod','moderator','adm'),('adm','admin','adm')");

  // Signed-out visitors get 401 on protected routes.
  assert.equal((await call(base, 'GET', '/users/alice/friends')).status, 401);
  assert.equal((await call(base, 'POST', '/notifications', undefined, { toUid: 'bob' })).status, 401);

  // PUT /me creates the caller's own row.
  assert.equal((await call(base, 'PUT', '/me', 'zed', { displayName: 'Zed' })).status, 200);
  assert.equal((await pool.query("SELECT display_name FROM users WHERE uid='zed'")).rows[0].display_name, 'Zed');
  assert.equal((await call(base, 'PUT', '/me', 'zed', { photoURL: 'http://insecure' })).status, 400);

  // Friend requests: sent, then accepted by the receiver only.
  const first = await call(base, 'POST', '/friend-requests', 'alice', { toUid: 'bob' });
  assert.equal(first.status, 201);
  assert.equal(first.body.result, 'sent');
  const reqs = await call(base, 'GET', '/friend-requests', 'bob');
  assert.equal(reqs.status, 200);
  const id = reqs.body[0].id;
  assert.equal((await call(base, 'POST', `/friend-requests/${id}/answer`, 'carol', { accept: true })).status, 403);
  assert.equal((await call(base, 'POST', `/friend-requests/${id}/answer`, 'bob', { accept: true })).status, 200);
  assert.equal((await call(base, 'GET', '/users/alice/friends', 'alice')).body.length, 1);
  // Another player cannot read alice's friend list.
  assert.equal((await call(base, 'GET', '/users/alice/friends', 'carol')).status, 403);

  // Blocking stops a notification from the blocked player.
  await call(base, 'POST', '/blocks', 'bob', { uid: 'carol' });
  assert.equal((await call(base, 'POST', '/notifications', 'carol', { toUid: 'bob', type: 'x', title: 't', message: 'm' })).status, 403);

  // Direct messages: friends only, members read, moderators are refused.
  const dm = await call(base, 'POST', '/direct-messages', 'alice', { toUid: 'bob', text: 'hi' });
  assert.equal(dm.status, 201);
  assert.equal(dm.body.chatId, 'alice_bob');
  assert.equal((await call(base, 'GET', '/direct-chats/alice_bob/messages', 'mod')).status, 403);
  assert.equal((await call(base, 'GET', '/direct-chats/alice_bob/messages', 'bob')).body.length, 1);
  assert.equal((await call(base, 'POST', '/direct-messages', 'alice', { toUid: 'carol', text: 'hi' })).status, 403);

  // Stats: a Respect step, then a second step too soon (429), bad steps (400), boards and rank.
  // The rating and record are the game server's: a player's own game step is refused.
  assert.equal((await call(base, 'POST', '/me/stats', 'alice', { elo: 10, wins: 1, gamesPlayed: 1 })).status, 400);
  const won = await call(base, 'POST', '/me/stats', 'alice', { respectPoints: 10, executions: 1 });
  assert.equal(won.status, 200);
  assert.equal(won.body.elo, 800);
  assert.equal(won.body.respectPoints, 110);
  assert.equal((await call(base, 'POST', '/me/stats', 'alice', { respectPoints: 1 })).status, 429);
  assert.equal((await call(base, 'POST', '/me/stats', 'bob', { elo: 10 })).status, 400);
  // Games reach the board through the game server; stand in for it here.
  await pool.query("UPDATE users SET games_played = 1, elo_rapid = 810 WHERE uid = 'alice'");
  assert.equal((await call(base, 'GET', '/me/stats', 'ghost')).status, 404);
  assert.equal((await call(base, 'GET', '/me/stats')).status, 401);
  const board = await call(base, 'GET', '/leaderboard?sort=elo&limit=10', 'bob');
  assert.deepEqual(board.body.map((r: { uid: string }) => r.uid), ['alice']);
  assert.equal((await call(base, 'GET', '/leaderboard?sort=nope', 'bob')).status, 400);
  assert.equal((await call(base, 'GET', '/leaderboard/rank?sort=elo&score=800', 'bob')).body.rank, 2);

  // Input problems come back as 400 with the repository's message.
  const bad = await call(base, 'POST', '/tournaments', 'adm', { id: 't0', name: 'Bad', maxPlayers: 3 });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /bracket size/);
  const badId = await call(base, 'DELETE', '/match-chat/abc', 'adm');
  assert.equal(badId.status, 400);

  // Tournaments: the join that fills the last seat says so; a join after that is refused.
  await call(base, 'POST', '/tournaments', 'adm', { id: 't1', name: 'Cup', maxPlayers: 2 });
  const filled = await call(base, 'POST', '/tournaments/t1/join', 'alice');
  assert.equal(filled.status, 200);
  assert.equal(filled.body.full, true);
  const late = await call(base, 'POST', '/tournaments/t1/join', 'bob');
  assert.equal(late.status, 400);
  assert.match(late.body.error, /full/);

  // Puzzles: a like counts once, and a moderator cannot delete someone else's puzzle.
  await call(base, 'POST', '/puzzles', 'alice', { id: 'p1', title: 'Mate', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', solutionMoves: ['a1a8'] });
  assert.deepEqual((await call(base, 'POST', '/puzzles/p1/like', 'bob')).body, { added: true });
  assert.deepEqual((await call(base, 'POST', '/puzzles/p1/like', 'bob')).body, { added: false });
  assert.equal((await call(base, 'DELETE', '/puzzles/p1', 'mod')).status, 403);

  // Feedback: a guest sends under a guest id; a player cannot read it; staff can.
  const guest = await call(base, 'POST', '/feedback', undefined, { guestId: 'guest_abc', category: 'bug', rating: 3, title: 'Clock', message: 'froze', userName: 'G' });
  assert.equal(guest.status, 201);
  assert.equal((await call(base, 'POST', '/feedback', undefined, { guestId: 'alice', category: 'bug', rating: 3, title: 'x', message: 'y', userName: 'G' })).status, 400);
  assert.equal((await call(base, 'GET', '/feedback', 'bob')).body.length, 0);
  assert.equal((await call(base, 'GET', '/feedback', 'mod')).body.length, 1);
  assert.equal((await call(base, 'DELETE', `/feedback/${guest.body.id}`, 'mod')).status, 403);

  // Announcements: anyone reads; only admins post.
  assert.equal((await call(base, 'POST', '/announcements', 'mod', { title: 'Hi', body: 'x' })).status, 403);
  assert.equal((await call(base, 'POST', '/announcements', 'adm', { title: 'Welcome', body: 'Hello' })).status, 201);
  assert.equal((await call(base, 'GET', '/announcements')).body[0].title, 'Welcome');

  // Live games: a guest writes only as the guest its token proves.
  const lobby = (id: string, host: string, visibility: string) => ({ ops: [{ op: 'set', path: `online_matches/${id}`, data: {
    id, code: id, hostId: host, whitePlayer: { uid: host }, blackPlayer: null, visibility,
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', pgn: '', turn: 'w', status: 'waiting' } }] });
  assert.equal((await call(base, 'POST', '/live/write', undefined, lobby('GST1', 'guest_a', 'private'))).status, 403, 'no token');
  assert.equal((await call(base, 'POST', '/live/write', undefined, lobby('GST1', 'guest_a', 'private'), { 'x-test-guest': 'guest_b' })).status, 403, 'another guest');
  assert.equal((await call(base, 'POST', '/live/write', undefined, lobby('GST1', 'guest_a', 'private'), { 'x-test-guest': 'guest_a' })).status, 200);
  assert.equal((await call(base, 'POST', '/live/write', 'alice', lobby('PUBA', 'alice', 'public'))).status, 200);
  // A signed-in caller's guest header is ignored: they act as themselves.
  assert.equal((await call(base, 'POST', '/live/write', 'bob', lobby('GST2', 'guest_a', 'private'), { 'x-test-guest': 'guest_a' })).status, 403);

  // Collection change events carry no room code.
  const colEvents = published.filter((p) => p.event === 'live:col');
  assert.ok(colEvents.length > 0 && colEvents.every((p) => !('path' in p.payload)), 'live:col has no path');

  // Lists: private rooms only for their players; the code still finds one.
  const open = { collection: 'online_matches', where: [['status', '==', 'waiting']] };
  const listed = async (uid?: string, extra: Record<string, string> = {}) =>
    (await call(base, 'POST', '/live/query', uid, open, extra)).body.map((d: { id: string }) => d.id);
  assert.deepEqual(await listed('carol'), ['PUBA']);
  assert.deepEqual(await listed(), ['PUBA']);
  assert.deepEqual((await listed(undefined, { 'x-test-guest': 'guest_a' })).sort(), ['GST1', 'PUBA']);
  assert.deepEqual((await listed('adm')).sort(), ['GST1', 'PUBA']);
  // Staff only in the main staff list (not the Postgres staff table) also see private rooms.
  assert.deepEqual((await listed('founder')).sort(), ['GST1', 'PUBA'], 'main staff list');
  // The public list is one shared answer; it never holds a private game, whoever asked first.
  const browse = { collection: 'online_matches', where: [['status', '==', 'waiting'], ['visibility', '==', 'public']], limit: 20 };
  const browsed = async (uid?: string, extra: Record<string, string> = {}) =>
    (await call(base, 'POST', '/live/query', uid, browse, extra)).body.map((d: { id: string }) => d.id);
  assert.deepEqual(await browsed('adm'), ['PUBA']);
  assert.deepEqual(await browsed(undefined, { 'x-test-guest': 'guest_a' }), ['PUBA']);
  await call(base, 'POST', '/live/write', 'bob', lobby('PUBB', 'bob', 'public'));
  await new Promise((r) => setTimeout(r, 1050));
  assert.deepEqual((await browsed('carol')).sort(), ['PUBA', 'PUBB'], 'a new game shows after at most a second');
  const one = await call(base, 'POST', '/live/query', 'carol', { ...browse, limit: 1 });
  assert.deepEqual(one.body.map((d: { id: string }) => d.id), ['PUBB'], 'a full list keeps the newest games, not the first ids');
  const byCode = await call(base, 'POST', '/live/query', 'carol', { collection: 'online_matches', where: [['code', '==', 'GST1']] });
  assert.deepEqual(byCode.body.map((d: { id: string }) => d.id), ['GST1']);
  assert.equal((await call(base, 'GET', '/live/doc?path=online_matches/GST1', 'carol')).body.exists, true);
}

function unitErrorMapping() {
  assert.deepEqual(apiErrorStatus(new AccessDenied()), { status: 403, error: 'permission denied' });
  assert.deepEqual(apiErrorStatus(new InvalidInput('name too long')), { status: 400, error: 'name too long' });
  assert.equal(apiErrorStatus({ code: '23505' }).status, 409);
  assert.equal(apiErrorStatus({ code: '23503' }).status, 404);
  assert.equal(apiErrorStatus({ code: '23514' }).status, 400);
  assert.equal(apiErrorStatus(new Error('relation "secret" does not exist')).status, 500);
  assert.equal(apiErrorStatus(new Error('relation "secret" does not exist')).error, 'server error');
}

async function main() {
  unitErrorMapping();
  const url = process.env.TEST_DATABASE_URL;
  if (!url) { console.log('api router tests: unit checks passed; set TEST_DATABASE_URL for HTTP checks'); return; }
  const pool = new Pool({ connectionString: url, ssl: false, max: 5 });
  const app = express();
  app.use('/api/v2', createApiRouter({ pool, resolveSession, resolveGuest, isStaff: async (uid) => uid === 'founder', publish: (room, event, payload) => published.push({ room, event, payload }) }));
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const { port } = server.address() as { port: number };
  const base = `http://127.0.0.1:${port}/api/v2`;

  // A failed startup migration answers 503 instead of crashing or reading missing tables.
  const notReady = express();
  notReady.use('/api/v2', createApiRouter({ pool, resolveSession, ready: Promise.resolve(false) }));
  const notReadyServer = http.createServer(notReady);
  await new Promise<void>((r) => notReadyServer.listen(0, '127.0.0.1', () => r()));
  const notReadyBase = `http://127.0.0.1:${(notReadyServer.address() as { port: number }).port}/api/v2`;
  try {
    assert.equal((await call(notReadyBase, 'GET', '/announcements')).status, 503);
    await run(pool, base);
    console.log('api router tests passed');
  } finally {
    server.close();
    notReadyServer.close();
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;').catch(() => undefined);
    await pool.end();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
