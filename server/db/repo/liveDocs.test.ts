import assert from 'node:assert/strict';
import path from 'node:path';
import { Pool } from 'pg';
import { loadMigrations, migrate } from '../migrate';
import { AccessDenied, InvalidInput, type Caller } from './access';
import { applyWrite, Conflict, getLiveDoc, NotFoundDoc, parseDocPath, queryLiveDocs, writeLiveDocs, cleanupLiveDocs, countLiveDocs } from './liveDocs';

const alice: Caller = { uid: 'alice' };
const bob: Caller = { uid: 'bob' };
const carol: Caller = { uid: 'carol' };
const adm: Caller = { uid: 'adm', role: 'admin' };
const banned: Caller = { uid: 'dave', isRestricted: true };
const TS = { __op: 'serverTimestamp' };
const DEL = { __op: 'delete' };

const denied = (p: Promise<unknown>) => assert.rejects(p, (e: unknown) => e instanceof AccessDenied);
const set = (path: string, data: Record<string, unknown>, merge = false) => ({ ops: [{ op: 'set', path, data, merge }] });
const update = (path: string, data: Record<string, unknown>) => ({ ops: [{ op: 'update', path, data }] });
const del = (path: string) => ({ ops: [{ op: 'delete', path }] });

const match = (over: Record<string, unknown> = {}) => ({
  id: 'm1', hostId: 'alice', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', pgn: '', turn: 'w', status: 'waiting',
  whitePlayer: { uid: 'alice' }, blackPlayer: null, ...over,
});

function pure() {
  // Paths: allowed roots and sub-collections only.
  assert.equal(parseDocPath('online_matches/m1').parent, 'online_matches');
  assert.equal(parseDocPath('rooms/ABC/chat/x').parent, 'rooms/ABC/chat');
  for (const bad of ['users/alice', 'online_matches', 'online_matches/m1/moves/1', 'rooms/a b', 'rooms//x']) {
    assert.throws(() => parseDocPath(bad), InvalidInput, bad);
  }

  // Writes: set, merge, update with field paths, transforms.
  const now = 1_000;
  assert.deepEqual(applyWrite(null, { op: 'set', path: 'p', data: { a: 1, t: TS } }, now), { a: 1, t: { __ts: now } });
  assert.deepEqual(applyWrite({ a: { x: 1, y: 2 }, b: 1 }, { op: 'set', path: 'p', data: { a: { y: 3 } }, merge: true }, now),
    { a: { x: 1, y: 3 }, b: 1 });
  assert.deepEqual(applyWrite({ a: { x: 1 }, b: 1 }, { op: 'set', path: 'p', data: { c: 1 } }, now), { c: 1 });
  assert.deepEqual(applyWrite({ a: { x: 1 }, b: 1, n: 2 }, { op: 'update', path: 'p', data: { 'a.y': 2, b: DEL, n: { __op: 'increment', by: 3 } } }, now),
    { a: { x: 1, y: 2 }, n: 5 });
  assert.throws(() => applyWrite(null, { op: 'update', path: 'p', data: { a: 1 } }, now), NotFoundDoc);
  assert.throws(() => applyWrite(null, { op: 'set', path: 'p', data: { a: { __op: 'nope' } } }, now), InvalidInput);
}

async function run(pool: Pool) {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, loadMigrations(path.join(import.meta.dirname, '..', 'migrations')));
  await pool.query("INSERT INTO users (uid, elo_rapid) VALUES ('alice', 1200), ('bob', 1500), ('carol', 800), ('adm', 800), ('dave', 800)");

  // ---- Matches ----
  await writeLiveDocs(pool, alice, set('online_matches/m1', match()));
  await assert.rejects(writeLiveDocs(pool, alice, set('online_matches/m2', { id: 'm2', fen: 'x', status: 'bogus', turn: 'w' })), AccessDenied);
  await denied(writeLiveDocs(pool, banned, set('online_matches/m3', match({ id: 'm3' }))));
  // A player joins the open seat; the game starts.
  await writeLiveDocs(pool, bob, update('online_matches/m1', { guestId: 'bob', blackPlayer: { uid: 'bob' }, status: 'in_progress' }));
  // Moves, clocks and results are the game server's: a seated player cannot write them either.
  await denied(writeLiveDocs(pool, alice, update('online_matches/m1', { fen: 'after e4', turn: 'b' })));
  await denied(writeLiveDocs(pool, alice, update('online_matches/m1', { status: 'resigned', winner: 'b' })));
  await denied(writeLiveDocs(pool, alice, update('online_matches/m1', { whiteSecondsRemaining: 9999 })));
  await writeLiveDocs(pool, alice, update('online_matches/m1', { updatedAt: 'now' }));
  // A new room starts at the opening position with nothing played.
  await denied(writeLiveDocs(pool, alice, set('online_matches/m4', match({ id: 'm4', fen: '8/8/8/8/8/8/8/K6k w - - 0 1' }))));
  await denied(writeLiveDocs(pool, alice, set('online_matches/m5', match({ id: 'm5', serverVersion: 1 }))));
  await denied(writeLiveDocs(pool, carol, update('online_matches/m1', { fen: 'hijack' })));
  await denied(writeLiveDocs(pool, alice, update('online_matches/m1', { blackPlayer: { uid: 'carol' } })));
  await writeLiveDocs(pool, adm, update('online_matches/m1', { reason: 'admin note' }));
  // Delete: the host, only while waiting or aborted.
  await denied(writeLiveDocs(pool, alice, del('online_matches/m1')));
  // Guests: a match with a guest seat may be written signed out; others not.
  await writeLiveDocs(pool, null, set('online_matches/g1', match({ id: 'g1', hostId: 'guest_x', whitePlayer: { uid: 'guest_x' } })));
  await denied(writeLiveDocs(pool, null, update('online_matches/g1', { fen: 'guest move' })));
  await writeLiveDocs(pool, null, update('online_matches/g1', { updatedAt: 'guest touch' }));
  await denied(writeLiveDocs(pool, null, update('online_matches/m1', { fen: 'guest hijack' })));
  // Switches: guests are refused while guest access is off; online play off closes new games to players.
  await pool.query(`INSERT INTO system_configs (key, value, updated_by) VALUES ('platform', '{"switches":{"guestAccess":false,"onlinePlay":false}}', 'adm')`);
  await denied(writeLiveDocs(pool, null, set('online_matches/g2', match({ id: 'g2', hostId: 'guest_y' }))));
  await denied(writeLiveDocs(pool, alice, set('online_matches/m4', match({ id: 'm4' }))));
  await writeLiveDocs(pool, adm, set('online_matches/m5', match({ id: 'm5', hostId: 'adm' })));
  await pool.query("DELETE FROM system_configs WHERE key = 'platform'");

  // Match chat: as yourself, server time, bounded; never edited.
  await writeLiveDocs(pool, alice, set('online_matches/m1/chat/c1', { senderUid: 'alice', senderName: 'A', text: 'gl', type: 'text', timestamp: TS }));
  await denied(writeLiveDocs(pool, alice, set('online_matches/m1/chat/c2', { senderUid: 'bob', text: 'fake' })));
  await denied(writeLiveDocs(pool, alice, set('online_matches/m1/chat/c3', { senderUid: 'alice', text: 'old', timestamp: { __ts: 5 } })));
  await denied(writeLiveDocs(pool, alice, set('online_matches/m1/chat/c4', { senderUid: 'alice', text: 'x'.repeat(501) })));
  await denied(writeLiveDocs(pool, alice, update('online_matches/m1/chat/c1', { text: 'edited' })));
  await writeLiveDocs(pool, null, set('online_matches/g1/chat/c5', { senderUid: 'guest_x', text: 'hi' }));
  // Typing: only your own entry.
  await writeLiveDocs(pool, bob, set('online_matches/m1/typing/bob', { isTyping: true, updatedAt: TS }));
  await denied(writeLiveDocs(pool, bob, set('online_matches/m1/typing/alice', { isTyping: true })));

  // ---- Matchmaking tickets ----
  const ticket = (uid: string, elo: number) => ({ id: `t_${uid}`, status: 'waiting', player: { uid, elo }, lastPing: 1 });
  await writeLiveDocs(pool, alice, set('matchmaking_queue/t_alice', ticket('alice', 1230)));
  await denied(writeLiveDocs(pool, bob, set('matchmaking_queue/t_bob', ticket('bob', 1000)))); // rating not honest
  await denied(writeLiveDocs(pool, bob, set('matchmaking_queue/t_x', ticket('alice', 1200)))); // not their uid
  await writeLiveDocs(pool, null, set('matchmaking_queue/t_g', ticket('guest_g', 900)));
  // A stranger may only hand a waiting ticket over as matched.
  await denied(writeLiveDocs(pool, bob, update('matchmaking_queue/t_alice', { lastPing: 2 })));
  await writeLiveDocs(pool, bob, update('matchmaking_queue/t_alice', { status: 'matched', matchId: 'm9', matchedOpponent: { uid: 'bob' } }));
  await writeLiveDocs(pool, null, update('matchmaking_queue/t_g', { lastPing: 5 })); // guest heartbeat
  // Deletes: matched or stale tickets by anyone; a gone ticket again.
  await writeLiveDocs(pool, carol, del('matchmaking_queue/t_alice'));
  await writeLiveDocs(pool, carol, del('matchmaking_queue/t_alice'));
  await writeLiveDocs(pool, carol, del('matchmaking_queue/t_g')); // lastPing 5 ms: stale

  // ---- Rooms ----
  await writeLiveDocs(pool, alice, set('rooms/ROOM1', { roomCode: 'ROOM1', creatorId: 'alice', opponentId: null }));
  await denied(writeLiveDocs(pool, alice, set('rooms/ROOM2', { creatorId: 'bob' })));
  await writeLiveDocs(pool, bob, update('rooms/ROOM1', { opponentId: 'bob' })); // takes the free seat
  await denied(writeLiveDocs(pool, carol, update('rooms/ROOM1', { opponentId: 'carol' })));
  await denied(writeLiveDocs(pool, bob, update('rooms/ROOM1', { creatorId: 'bob' })));
  await writeLiveDocs(pool, alice, set('rooms/ROOM1/invites/i1', { to: 'carol' }));
  await denied(writeLiveDocs(pool, bob, set('rooms/ROOM1/invites/i2', { to: 'carol' })));
  await denied(writeLiveDocs(pool, alice, set('rooms/ROOM1/chat/x', { text: 'only staff' })));
  await denied(writeLiveDocs(pool, bob, del('rooms/ROOM1')));
  await writeLiveDocs(pool, alice, del('rooms/ROOM1'));

  // ---- Transactions: a stale read is refused, the whole batch or nothing ----
  const before = (await getLiveDoc(pool, 'online_matches/m1'))!;
  await writeLiveDocs(pool, bob, { ops: [{ op: 'update', path: 'online_matches/m1', data: { updatedAt: 'e5' } }], expect: { 'online_matches/m1': before.version } });
  await assert.rejects(
    writeLiveDocs(pool, alice, { ops: [{ op: 'update', path: 'online_matches/m1', data: { updatedAt: 'late' } }], expect: { 'online_matches/m1': before.version } }),
    Conflict,
  );
  await assert.rejects(writeLiveDocs(pool, alice, { ops: [{ op: 'set', path: 'online_matches/m1', data: match() }], expect: { 'online_matches/m1': 0 } }), Conflict);
  await assert.rejects(writeLiveDocs(pool, alice, {
    ops: [{ op: 'set', path: 'online_matches/okA', data: match({ id: 'okA' }) }, { op: 'update', path: 'online_matches/m1', data: { blackPlayer: null } }],
  }), AccessDenied);
  assert.equal(await getLiveDoc(pool, 'online_matches/okA'), null);
  assert.equal((await getLiveDoc(pool, 'online_matches/m1'))!.data.updatedAt, 'e5');

  // ---- Queries ----
  await writeLiveDocs(pool, alice, set('online_matches/q1', match({ id: 'q1', code: 'ABC', createdAt: '2026-01-02', tags: ['x'] })));
  await writeLiveDocs(pool, alice, set('online_matches/q2', match({ id: 'q2', status: 'in_progress', createdAt: '2026-01-03' })));
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
  assert.deepEqual(ids(await queryLiveDocs(pool, { collection: 'online_matches', where: [['code', '==', 'ABC']] })), ['q1']);
  assert.deepEqual(ids(await queryLiveDocs(pool, { collection: 'online_matches', where: [['status', 'in', ['in_progress']]], orderBy: [['createdAt', 'desc']] })), ['q2']);
  assert.deepEqual(ids(await queryLiveDocs(pool, { collection: 'online_matches', orderBy: [['createdAt', 'desc']], limit: 1 })), ['q2']);
  assert.deepEqual(ids(await queryLiveDocs(pool, { collection: 'online_matches', where: [['whitePlayer.uid', '==', 'guest_x']] })), ['g1']);
  assert.deepEqual(ids(await queryLiveDocs(pool, { collection: 'online_matches', where: [['tags', 'array-contains', 'x']] })), ['q1']);
  assert.deepEqual(ids(await queryLiveDocs(pool, { collection: 'online_matches/m1/chat' })), ['c1']);
  await assert.rejects(queryLiveDocs(pool, { collection: 'users' }), InvalidInput);

  // ---- Counts and id-order pages (admin Command Center) ----
  const all = ids(await queryLiveDocs(pool, { collection: 'online_matches' }));
  assert.equal(await countLiveDocs(pool, { collection: 'online_matches' }), all.length);
  assert.equal(await countLiveDocs(pool, { collection: 'online_matches', where: [['whitePlayer.uid', '==', 'guest_x']] }), 1);
  assert.equal(await countLiveDocs(pool, { collection: 'online_matches', where: [['status', 'in', ['nope']]] }), 0);
  await assert.rejects(countLiveDocs(pool, { collection: 'users' }), InvalidInput);
  const paged: string[] = [];
  for (let after: string | undefined; ;) {
    const page = await queryLiveDocs(pool, { collection: 'online_matches', limit: 2, ...(after ? { afterPath: after } : {}) });
    paged.push(...ids(page));
    if (page.length < 2) break;
    after = page[page.length - 1].path;
  }
  assert.deepEqual(paged, [...all].sort(), 'pages cover every game once, in id order');
  await assert.rejects(queryLiveDocs(pool, { collection: 'online_matches', afterPath: 'online_matches/a', orderBy: [['createdAt', 'asc']] }), InvalidInput);

  // ---- Cleanup: old tickets and rooms go; games stay ----
  await writeLiveDocs(pool, alice, set('rooms/OLD', { creatorId: 'alice' }));
  await pool.query("UPDATE live_docs SET updated_at = now() - interval '30 days'");
  assert.equal(await cleanupLiveDocs(pool), 2); // the old room and the leftover invite of a deleted room
  assert.ok(await getLiveDoc(pool, 'online_matches/m1'));
}

async function main() {
  pure();
  const url = process.env.TEST_DATABASE_URL;
  if (!url) { console.log('live docs tests: database part skipped (set TEST_DATABASE_URL)'); return; }
  const pool = new Pool({ connectionString: url, ssl: false });
  try {
    await run(pool);
    console.log('live docs tests passed');
  } finally {
    await pool.end();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
