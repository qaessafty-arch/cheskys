import assert from 'node:assert/strict';
import path from 'node:path';
import { Pool } from 'pg';
import { loadMigrations, migrate } from '../migrate';
import { AccessDenied, type Caller } from './access';
import {
  sendFriendRequest, answerFriendRequest, deleteFriendRequest, listFriendRequests,
  listFriends, removeFriend, blockPlayer, unblockPlayer, listBlocks,
  sendNotification, listNotifications, markNotificationRead, deleteNotification,
  requestFriendship, answerNotification,
} from './social';
import { ensureOwnUser } from './users';

const alice: Caller = { uid: 'alice' };
const bob: Caller = { uid: 'bob' };
const carol: Caller = { uid: 'carol' };
const moderator: Caller = { uid: 'mod1', role: 'moderator' };
const admin: Caller = { uid: 'mod1', role: 'admin' };
const denied = (p: Promise<unknown>) => assert.rejects(p, (e: unknown) => e instanceof AccessDenied);

async function run(pool: Pool) {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, loadMigrations(path.join(import.meta.dirname, '..', 'migrations')));
  await pool.query("INSERT INTO users (uid) VALUES ('alice'), ('bob'), ('carol'), ('mod1')");

  // Requests: to real players only, never to yourself, one per pair.
  assert.equal(await sendFriendRequest(pool, alice, 'bob'), true);
  assert.equal(await sendFriendRequest(pool, alice, 'bob'), false);
  await assert.rejects(sendFriendRequest(pool, alice, 'alice'), /yourself/);
  await assert.rejects(sendFriendRequest(pool, alice, 'ghost'), /not found/);
  await denied(sendFriendRequest(pool, { ...carol, isRestricted: true }, 'bob'));

  // Only the receiver answers; the sender cannot accept their own request.
  await denied(answerFriendRequest(pool, alice, 'alice_bob', true));
  await denied(answerFriendRequest(pool, carol, 'alice_bob', true));
  await answerFriendRequest(pool, bob, 'alice_bob', true);
  await assert.rejects(answerFriendRequest(pool, bob, 'alice_bob', false), /already answered/);

  // Accepting writes both directions; each side sees only their own list.
  assert.deepEqual((await listFriends(pool, alice, 'alice')).map((r) => r.friend_id), ['bob']);
  assert.deepEqual((await listFriends(pool, bob, 'bob')).map((r) => r.friend_id), ['alice']);
  await denied(listFriends(pool, carol, 'alice'));
  await denied(listFriends(pool, moderator, 'alice'));
  assert.equal((await listFriends(pool, admin, 'alice')).length, 1);

  // Request visibility: the two players only.
  assert.equal((await listFriendRequests(pool, alice)).length, 1);
  assert.equal((await listFriendRequests(pool, carol)).length, 0);
  await denied(deleteFriendRequest(pool, carol, 'alice_bob'));
  await denied(deleteFriendRequest(pool, moderator, 'alice_bob'));
  assert.equal(await deleteFriendRequest(pool, admin, 'alice_bob'), true);

  // Removing a friend clears both directions.
  await removeFriend(pool, bob, 'alice');
  assert.equal((await listFriends(pool, alice, 'alice')).length, 0);

  // Blocks: a blocked player cannot send a request or a notification.
  await blockPlayer(pool, bob, 'carol');
  await denied(sendFriendRequest(pool, carol, 'bob'));
  await denied(sendNotification(pool, carol, 'bob', { type: 'challenge', title: 'Hi', message: 'Play?' }));
  await denied(listBlocks(pool, carol, 'bob'));
  assert.equal((await listBlocks(pool, bob, 'bob')).length, 1);
  await unblockPlayer(pool, bob, 'carol');
  assert.equal(await sendFriendRequest(pool, carol, 'bob'), true);

  // Notifications: arrive unread, owner reads, marks and deletes; limits enforced.
  const id = await sendNotification(pool, alice, 'bob', { type: 'challenge', title: 'Game?', message: 'Blitz 5+0', actionData: { roomCode: 'ABC' } });
  const inbox = await listNotifications(pool, bob, 'bob');
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].is_read, false);
  await denied(listNotifications(pool, alice, 'bob'));
  await denied(markNotificationRead(pool, alice, 'bob', id));
  await markNotificationRead(pool, bob, 'bob', id);
  assert.equal((await listNotifications(pool, bob, 'bob'))[0].is_read, true);
  await assert.rejects(sendNotification(pool, alice, 'bob', { type: 'x', title: 't'.repeat(201), message: 'm' }), /too long/);
  await assert.rejects(sendNotification(pool, alice, 'bob', { type: 'x', title: 't', message: 'm', actionData: [] as never }), /object/);
  await denied(deleteNotification(pool, alice, 'bob', id));
  await deleteNotification(pool, bob, 'bob', id);
  assert.equal((await listNotifications(pool, bob, 'bob')).length, 0);

  // Answering a challenge notification records the answer and marks it read.
  const challenge = await sendNotification(pool, alice, 'bob', { type: 'challenge', title: 'Game?', message: 'Play', actionData: { status: 'pending' } });
  assert.equal(await answerNotification(pool, bob, 'bob', challenge, 'accepted'), true);
  const answered = (await listNotifications(pool, bob, 'bob')).find((n) => n.id === challenge);
  assert.equal(answered.action_data.status, 'accepted');
  assert.equal(answered.is_read, true);
  await denied(answerNotification(pool, alice, 'bob', challenge, 'declined'));
  const plain = await sendNotification(pool, alice, 'bob', { type: 'info', title: 'Hi', message: 'Hi' });
  assert.equal(await answerNotification(pool, bob, 'bob', plain, 'accepted'), false);

  // ensureOwnUser: creates the row once, updates name/photo, never touches rating.
  const dave: Caller = { uid: 'dave' };
  const erin: Caller = { uid: 'erin' };
  await ensureOwnUser(pool, dave, { displayName: 'Dave', photoURL: 'https://x.test/d.png' });
  await ensureOwnUser(pool, erin, { displayName: 'Erin' });
  await pool.query("UPDATE users SET elo_rapid = 1500 WHERE uid = 'dave'");
  await ensureOwnUser(pool, dave, { displayName: 'Dave 2' });
  const d = (await pool.query("SELECT display_name, photo_url, elo_rapid FROM users WHERE uid='dave'")).rows[0];
  assert.deepEqual([d.display_name, d.photo_url, d.elo_rapid], ['Dave 2', 'https://x.test/d.png', 1500]);
  await assert.rejects(ensureOwnUser(pool, dave, { photoURL: 'javascript:alert(1)' }), /https/);
  await assert.rejects(ensureOwnUser(pool, dave, { displayName: 'x'.repeat(61) }), /60/);

  // requestFriendship: sent, pending, crossing request accepts, already friends.
  assert.equal(await requestFriendship(pool, dave, 'erin'), 'sent');
  assert.equal(await requestFriendship(pool, dave, 'erin'), 'pending');
  assert.equal(await requestFriendship(pool, erin, 'dave'), 'accepted');
  assert.equal(await requestFriendship(pool, dave, 'erin'), 'already_friends');
  const daveFriends = await listFriends(pool, dave, 'dave');
  assert.equal(daveFriends[0].friend_id, 'erin');
  assert.equal(daveFriends[0].display_name, 'Erin');
  await assert.rejects(requestFriendship(pool, dave, 'dave'), /yourself/);
  await assert.rejects(requestFriendship(pool, dave, 'ghost'), /not found/);
  // A signed-in caller whose own row is gone (removed while their page was open) can still add:
  // the row is made again instead of failing on the sender's foreign key.
  await pool.query("DELETE FROM users WHERE uid = 'nora'");
  assert.equal(await requestFriendship(pool, { uid: 'nora' } as Caller, 'erin'), 'sent');

  // A declined request can be sent again; your own block stops you.
  await removeFriend(pool, dave, 'erin');
  assert.equal(await requestFriendship(pool, dave, 'erin'), 'sent');
  await answerFriendRequest(pool, erin, 'dave_erin', false);
  assert.equal(await requestFriendship(pool, dave, 'erin'), 'sent');
  await answerFriendRequest(pool, erin, 'dave_erin', true);
  await blockPlayer(pool, dave, 'erin');
  assert.equal((await listFriends(pool, erin, 'erin')).length, 0);
  assert.equal((await pool.query("SELECT 1 FROM friend_requests WHERE from_uid='dave' AND to_uid='erin'")).rowCount, 0);
  assert.equal(await requestFriendship(pool, dave, 'erin'), 'you_blocked');
  await denied(requestFriendship(pool, erin, 'dave'));
}

async function main() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) { console.log('social tests: skipped, set TEST_DATABASE_URL to run database checks'); return; }
  const pool = new Pool({ connectionString: url, ssl: false });
  try {
    await run(pool);
    console.log('social tests passed');
  } finally {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;').catch(() => undefined);
    await pool.end();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
