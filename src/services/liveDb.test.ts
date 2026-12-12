import assert from 'node:assert/strict';
import { Timestamp } from 'firebase/firestore';
import { encode, decode, serverTimestamp, deleteField, increment, doc, collection, query, where, limit, LiveDocRef, LiveCollectionRef, LiveQuery, isLivePath } from './liveDb';

// Timestamps travel as {__ts}, transforms as {__op}, undefined fields are dropped.
const t = Timestamp.fromMillis(1_700_000_000_123);
const wire = encode({ a: 1, at: t, when: new Date(5), skip: undefined, list: [t, undefined], m: { s: serverTimestamp(), d: deleteField(), n: increment(2) } });
assert.deepEqual(wire, {
  a: 1, at: { __ts: 1_700_000_000_123 }, when: { __ts: 5 }, list: [{ __ts: 1_700_000_000_123 }, null],
  m: { s: { __op: 'serverTimestamp' }, d: { __op: 'delete' }, n: { __op: 'increment', by: 2 } },
});
const back = decode({ at: { __ts: 42 }, nested: { x: [{ __ts: 7 }] }, notTs: { __ts: 1, other: 2 } });
assert.ok(back.at instanceof Timestamp && back.at.toMillis() === 42);
assert.equal(back.nested.x[0].toMillis(), 7);
assert.deepEqual(back.notTs, { __ts: 1, other: 2 });

// With the switch on, live roots become live references; other paths stay Firestore.
const store = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) };
const fakeDb = {} as any;
store.set('cheskys.pg.matches', '1');
const m = doc(fakeDb, 'rooms', 'abc');
assert.ok(m instanceof LiveDocRef && m.path === 'rooms/abc' && m.id === 'abc');
assert.equal(m.parent.path, 'rooms');
const chat = collection(fakeDb, `rooms/abc/chat`);
assert.ok(chat instanceof LiveCollectionRef && chat.path === 'rooms/abc/chat');
const auto = doc(chat);
assert.ok(auto instanceof LiveDocRef && auto.id.length === 20 && auto.path.startsWith('rooms/abc/chat/'));
assert.ok(collection(m, 'typing') instanceof LiveCollectionRef);
// The match record and its chat are the game server's, in Firestore, whatever the switch says.
assert.equal(isLivePath('online_matches/abc'), false);
assert.equal(isLivePath('online_matches/abc/chat/x'), false);
assert.equal(isLivePath('matchmaking_queue/u1'), true);
const q = query(collection(fakeDb, 'rooms'), where('status', '==', 'waiting'), limit(5));
assert.ok(q instanceof LiveQuery && q.constraints.length === 2);

console.log('liveDb tests passed');
