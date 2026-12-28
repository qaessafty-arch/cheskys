import assert from 'node:assert/strict';
import path from 'node:path';
import { Pool } from 'pg';
import { loadMigrations, migrate } from '../migrate';
import { AccessDenied, InvalidInput, type Caller } from './access';
import { applyWrite, Conflict, getLiveDoc, NotFoundDoc, parseDocPath, queryLiveDocs, type LiveQuery, writeLiveDocs, cleanupLiveDocs, countLiveDocs } from './liveDocs';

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

function reservedNames() {
  const now = Date.now();
  const before = () => ({ a: 1 });
  for (const data of [
    { '__proto__.polluted': 'x' }, { 'constructor.prototype.polluted': 'x' }, { 'a.__proto__.polluted': 'x' },
    JSON.parse('{"__proto__": {"polluted": "x"}}'), JSON.parse('{"a": {"__proto__": {"polluted": "x"}}}'),
    { a: [{ constructor: 1 }] },
  ]) {
    for (const op of ['update', 'set'] as const) {
      assert.throws(() => applyWrite(before(), { op, path: 'p', data }, now), InvalidInput, `${op} ${JSON.stringify(data)}`);
      assert.equal(({} as Record<string, unknown>).polluted, undefined, 'no other object changed');
    }
  }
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
  // Nobody opens a room in another player's name.
  await denied(writeLiveDocs(pool, carol, set('online_matches/m6', match({ id: 'm6', hostId: 'alice', whitePlayer: { uid: 'alice' } }))));
  await writeLiveDocs(pool, carol, set('online_matches/m7', match({ id: 'm7', hostId: 'alice', guestId: 'carol', whitePlayer: { uid: 'alice' } })));
  // Guests: only as the guest their token proves (the last argument), in their own seat.
  await denied(writeLiveDocs(pool, null, set('online_matches/g0', match({ id: 'g0', hostId: 'guest_x', whitePlayer: { uid: 'guest_x' } }))));
  await writeLiveDocs(pool, null, set('online_matches/g1', match({ id: 'g1', hostId: 'guest_x', whitePlayer: { uid: 'guest_x' } })), 'guest_x');
  await denied(writeLiveDocs(pool, null, update('online_matches/g1', { fen: 'guest move' }), 'guest_x'));
  await writeLiveDocs(pool, null, update('online_matches/g1', { updatedAt: 'guest touch' }), 'guest_x');
  await denied(writeLiveDocs(pool, null, update('online_matches/g1', { updatedAt: 'no token' })));
  await denied(writeLiveDocs(pool, null, update('online_matches/g1', { updatedAt: 'other guest' }), 'guest_other'));
  await denied(writeLiveDocs(pool, null, update('online_matches/m1', { fen: 'guest hijack' }), 'guest_x'));
  // A guest joins an open room only into a seat in their own name.
  await writeLiveDocs(pool, null, set('online_matches/g3', match({ id: 'g3', hostId: 'guest_z', whitePlayer: { uid: 'guest_z' } })), 'guest_z');
  await denied(writeLiveDocs(pool, null, update('online_matches/g3', { blackPlayer: { uid: 'guest_victim' } }), 'guest_y'));
  await writeLiveDocs(pool, null, update('online_matches/g3', { blackPlayer: { uid: 'guest_y' }, guestId: 'guest_y' }), 'guest_y');
  // Switches: guests are refused while guest access is off; online play off closes new games to players.
  await pool.query(`INSERT INTO system_configs (key, value, updated_by) VALUES ('platform', '{"switches":{"guestAccess":false,"onlinePlay":false}}', 'adm')`);
  await denied(writeLiveDocs(pool, null, set('online_matches/g2', match({ id: 'g2', hostId: 'guest_y' })), 'guest_y'));
  await denied(writeLiveDocs(pool, alice, set('online_matches/m4', match({ id: 'm4' }))));
  await writeLiveDocs(pool, adm, set('online_matches/m5', match({ id: 'm5', hostId: 'adm' })));
  await pool.query("DELETE FROM system_configs WHERE key = 'platform'");

  // Match chat: as yourself, server time, bounded; never edited.
  await writeLiveDocs(pool, alice, set('online_matches/m1/chat/c1', { senderUid: 'alice', senderName: 'A', text: 'gl', type: 'text', timestamp: TS }));
  await denied(writeLiveDocs(pool, alice, set('online_matches/m1/chat/c2', { senderUid: 'bob', text: 'fake' })));
  await denied(writeLiveDocs(pool, alice, set('online_matches/m1/chat/c3', { senderUid: 'alice', text: 'old', timestamp: { __ts: 5 } })));
  await denied(writeLiveDocs(pool, alice, set('online_matches/m1/chat/c4', { senderUid: 'alice', text: 'x'.repeat(501) })));
  await denied(writeLiveDocs(pool, alice, update('online_matches/m1/chat/c1', { text: 'edited' })));
  await writeLiveDocs(pool, null, set('online_matches/g1/chat/c5', { senderUid: 'guest_x', text: 'hi' }), 'guest_x');
  await denied(writeLiveDocs(pool, null, set('online_matches/g1/chat/c6', { senderUid: 'guest_x', text: 'as someone' }), 'guest_y'));
  await denied(writeLiveDocs(pool, null, set('online_matches/g1/chat/c7', { senderUid: 'guest_x', text: 'no token' })));
  await writeLiveDocs(pool, null, set('online_matches/g1/typing/guest_x', { isTyping: true, updatedAt: TS }), 'guest_x');
  await denied(writeLiveDocs(pool, null, set('online_matches/g1/typing/guest_x', { isTyping: false, updatedAt: TS }), 'guest_y'));
  // Typing: only your own entry.
  await writeLiveDocs(pool, bob, set('online_matches/m1/typing/bob', { isTyping: true, updatedAt: TS }));
  await denied(writeLiveDocs(pool, bob, set('online_matches/m1/typing/alice', { isTyping: true })));

  // ---- Matchmaking tickets ----
  const ticket = (uid: string, elo: number) => ({ id: `t_${uid}`, status: 'waiting', player: { uid, elo }, lastPing: 1 });
  await writeLiveDocs(pool, alice, set('matchmaking_queue/t_alice', ticket('alice', 1230)));
  await denied(writeLiveDocs(pool, bob, set('matchmaking_queue/t_bob', ticket('bob', 1000)))); // rating not honest
  await denied(writeLiveDocs(pool, bob, set('matchmaking_queue/t_x', ticket('alice', 1200)))); // not their uid
  await denied(writeLiveDocs(pool, null, set('matchmaking_queue/t_g', ticket('guest_g', 900)), 'guest_h'));
  await writeLiveDocs(pool, null, set('matchmaking_queue/t_g', ticket('guest_g', 900)), 'guest_g');
  // A stranger may only hand a waiting ticket over as matched.
  await denied(writeLiveDocs(pool, bob, update('matchmaking_queue/t_alice', { lastPing: 2 })));
  await writeLiveDocs(pool, bob, update('matchmaking_queue/t_alice', { status: 'matched', matchId: 'm9', matchedOpponent: { uid: 'bob' } }));
  await denied(writeLiveDocs(pool, null, update('matchmaking_queue/t_g', { lastPing: 4 }), 'guest_h'));
  await writeLiveDocs(pool, null, update('matchmaking_queue/t_g', { lastPing: 5 }), 'guest_g'); // guest heartbeat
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

  // ---- Private rooms: listed only for their players and staff, or by their code ----
  await writeLiveDocs(pool, alice, set('online_matches/PRIV1', match({ id: 'PRIV1', code: 'PRIV1', visibility: 'private' })));
  await writeLiveDocs(pool, alice, set('online_matches/PUB1', match({ id: 'PUB1', code: 'PUB1', visibility: 'public' })));
  await writeLiveDocs(pool, null, set('online_matches/PRIVG', match({ id: 'PRIVG', code: 'PRIVG', hostId: 'guest_p', whitePlayer: { uid: 'guest_p' }, visibility: 'private' })), 'guest_p');
  const waiting = { collection: 'online_matches', where: [['status', '==', 'waiting']] as [string, '==', string][] };
  const seen = async (viewer: { caller: Caller | null; guestUid: string | null }) => ids(await queryLiveDocs(pool, waiting, viewer));
  const carolSees = await seen({ caller: carol, guestUid: null });
  assert.ok(!carolSees.includes('PRIV1') && !carolSees.includes('PRIVG'), 'a stranger does not see private rooms');
  assert.ok(carolSees.includes('PUB1'), 'a stranger sees public rooms');
  const anonSees = await seen({ caller: null, guestUid: null });
  assert.ok(!anonSees.includes('PRIV1') && anonSees.includes('PUB1'), 'signed out: no private rooms');
  assert.ok((await seen({ caller: alice, guestUid: null })).includes('PRIV1'), 'the host sees their private room');
  const guestSees = await seen({ caller: null, guestUid: 'guest_p' });
  assert.ok(guestSees.includes('PRIVG') && !guestSees.includes('PRIV1'), 'a guest sees only their own private room');
  assert.ok((await seen({ caller: null, guestUid: 'guest_q' })).every((id) => id !== 'PRIVG'), 'another guest does not');
  assert.ok((await seen({ caller: adm, guestUid: null })).includes('PRIV1'), 'staff see private rooms');
  assert.deepEqual(ids(await queryLiveDocs(pool, { collection: 'online_matches', where: [['code', '==', 'PRIV1']] }, { caller: carol, guestUid: null })),
    ['PRIV1'], 'the code finds the room (the code is the invitation)');
  assert.equal((await getLiveDoc(pool, 'online_matches/PRIV1'))?.id, 'PRIV1', 'reading by code stays open');
  assert.deepEqual(ids(await queryLiveDocs(pool, waiting)).includes('PRIV1'), true, 'server code (no viewer) sees all');
  // Private-room records (rooms/…) are private: listed for their members, or by their code.
  await writeLiveDocs(pool, alice, set('rooms/RP1', { roomCode: 'RP1', creatorId: 'alice', opponentId: null, status: 'waiting' }));
  assert.deepEqual(ids(await queryLiveDocs(pool, { collection: 'rooms', where: [['status', '==', 'waiting']] }, { caller: carol, guestUid: null })), []);
  assert.deepEqual(ids(await queryLiveDocs(pool, { collection: 'rooms', where: [['creatorId', '==', 'alice']] }, { caller: alice, guestUid: null })), ['RP1']);
  assert.deepEqual(ids(await queryLiveDocs(pool, { collection: 'rooms', where: [['roomCode', '==', 'RP1']] }, { caller: carol, guestUid: null })), ['RP1']);
  await writeLiveDocs(pool, alice, del('rooms/RP1'));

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
  // Ids are in byte order ('PRIV1' before 'g1'), like Firestore, whatever the server's locale.
  assert.equal(new Set(paged).size, paged.length, 'no game appears on two pages');
  assert.deepEqual(all, [...all].sort(), 'one query lists ids in byte order');
  assert.deepEqual(paged, all, 'pages cover every game once, in the same order as one query');
  await assert.rejects(queryLiveDocs(pool, { collection: 'online_matches', afterPath: 'online_matches/a', orderBy: [['createdAt', 'asc']] }), InvalidInput);

  // ---- The app's lists stay quick when many games are stored: they use an index ----
  await pool.query(`INSERT INTO live_docs (path, parent, id, data) SELECT 'online_matches/zz' || g, 'online_matches', 'zz' || g,
    jsonb_build_object('status', 'completed', 'code', 'ZZ' || g, 'hostId', 'h' || g) FROM generate_series(1, 5000) g`);
  await pool.query(`INSERT INTO live_docs (path, parent, id, data) SELECT 'online_matches/zzlive' || g, 'online_matches', 'zzlive' || g,
    jsonb_build_object('status', 'in_progress', 'code', 'ZL' || g) FROM generate_series(1, 200) g`);
  await pool.query('ANALYZE live_docs');
  const watchable = await queryLiveDocs(pool, { collection: 'online_matches', where: [['status', 'in', ['in_progress', 'active', 'ready']]], limit: 500 }, { caller: carol, guestUid: null });
  assert.equal(watchable.filter((d) => d.id.startsWith('zzlive')).length, 200, 'games paired by the server (no visibility) can be watched');
  for (const [where, index] of [
    [[['status', 'in', ['in_progress', 'active', 'ready']]], /live_docs_status_json_idx/],
    [[['status', '==', 'waiting'], ['visibility', '==', 'public']], /live_docs_status_json_idx/],
    [[['hostId', '==', 'h77']], /live_docs_host_idx/],
    [[['code', '==', 'ZZ77']], /live_docs_code_idx/],
  ] as [LiveQuery['where'], RegExp][]) {
    let plan = '';
    const explaining = { query: async (sql: string, params: unknown[]) => {
      plan = (await pool.query('EXPLAIN ' + sql, params)).rows.map((r) => r['QUERY PLAN']).join('\n');
      return pool.query(sql, params);
    } } as unknown as Pool;
    await queryLiveDocs(explaining, { collection: 'online_matches', where, limit: 30 }, { caller: carol, guestUid: null });
    assert.match(plan, index, `${JSON.stringify(where)} reads through an index:\n${plan}`);
  }
  await pool.query("DELETE FROM live_docs WHERE id LIKE 'zz%'");

  // ---- Joining an open game fills a free seat only; nobody is pushed out of theirs ----
  await writeLiveDocs(pool, alice, set('online_matches/open1', match({ id: 'open1' })));
  await denied(writeLiveDocs(pool, carol, update('online_matches/open1', { hostId: 'carol', whitePlayer: { uid: 'carol' } })));
  await denied(writeLiveDocs(pool, carol, update('online_matches/open1', { hostId: 'carol', blackPlayer: { uid: 'carol' } })));
  await denied(writeLiveDocs(pool, carol, update('online_matches/open1', { whitePlayer: { uid: 'carol' } })));
  await denied(writeLiveDocs(pool, null, update('online_matches/open1', { hostId: 'guest_thief', whitePlayer: { uid: 'guest_thief' } }), 'guest_thief'));
  await writeLiveDocs(pool, carol, update('online_matches/open1', { guestId: 'carol', blackPlayer: { uid: 'carol' }, status: 'in_progress' }));
  await pool.query("DELETE FROM live_docs WHERE path = 'online_matches/open1'");

  // ---- Counting hides private games from strangers, as listing does ----
  await writeLiveDocs(pool, alice, set('online_matches/secret1', match({ id: 'secret1', code: 'SECRET', visibility: 'private' })));
  const probe: LiveQuery = { collection: 'online_matches', where: [['code', '>=', 'S'], ['code', '<', 'T'], ['visibility', '==', 'private']] };
  assert.equal(await countLiveDocs(pool, probe, { caller: carol, guestUid: null }), 0, 'a stranger cannot spell out a private code by counting');
  assert.equal(await countLiveDocs(pool, probe, { caller: null, guestUid: null }), 0);
  assert.equal(await countLiveDocs(pool, probe, { caller: alice, guestUid: null }), 1, 'its player still counts it');
  await pool.query("DELETE FROM live_docs WHERE path = 'online_matches/secret1'");

  // ---- Cleanup: old tickets and rooms go; games stay ----
  await writeLiveDocs(pool, alice, set('rooms/OLD', { creatorId: 'alice' }));
  await pool.query("UPDATE live_docs SET updated_at = now() - interval '30 days'");
  assert.equal(await cleanupLiveDocs(pool), 2); // the old room and the leftover invite of a deleted room
  assert.ok(await getLiveDoc(pool, 'online_matches/m1'));
}

async function main() {
  pure();
  reservedNames();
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
