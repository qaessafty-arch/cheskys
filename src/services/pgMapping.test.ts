import assert from 'node:assert/strict';
import { friendshipMessage, presenceOnline, rowToFriendRequest, rowToFriendUser, rowToNotification, splitPendingRequests } from './pgMapping';

const now = Date.parse('2026-12-09T12:00:00Z');

// Friends: defaults fill missing profile fields; online follows the presence window.
const f = rowToFriendUser({
  friend_id: 'bob', display_name: 'Bob', username: 'bob', photo_url: null, elo: 1432,
  respect_points: 120, is_public: true, presence: { status: 'online', lastSeen: '2026-12-09T11:58:00Z' },
  role: null, honor_rank: null, rank_badge: null, badge_number: '7',
}, now);
assert.equal(f.uid, 'bob');
assert.equal(f.elo, 1432);
assert.equal(f.photoURL, undefined);
assert.equal(f.honorRank, 'Peshmerga Tactician');
assert.equal(f.rankBadge, '🌿');
assert.equal(f.badgeNumber, 7);
assert.equal(f.isOnline, true);
assert.equal(rowToFriendUser({ friend_id: 'x', elo: null }, now).elo, 800);
assert.equal(rowToFriendUser({ friend_id: 'x', display_name: '' }, now).displayName, 'Player');

assert.equal(presenceOnline({ status: 'online', lastSeen: '2026-12-09T11:50:00Z' }, now).isOnline, false);
assert.equal(presenceOnline({ status: 'offline', lastSeen: '2026-12-09T11:59:59Z' }, now).isOnline, false);
assert.equal(presenceOnline(null, now).isOnline, false);
assert.equal(presenceOnline({ lastSeen: 'garbage' }, now).isOnline, false);

// Requests: only pending ones, split by direction.
const rows = [
  { id: 'a_me', from_uid: 'a', to_uid: 'me', status: 'pending', created_at: '2026-12-01T00:00:00Z', from_name: 'A', from_elo: 1200 },
  { id: 'me_b', from_uid: 'me', to_uid: 'b', status: 'pending', created_at: '2026-12-02T00:00:00Z' },
  { id: 'c_me', from_uid: 'c', to_uid: 'me', status: 'declined', created_at: '2026-12-03T00:00:00Z' },
];
const { incoming, outgoing } = splitPendingRequests(rows, 'me');
assert.deepEqual(incoming.map((r) => r.id), ['a_me']);
assert.deepEqual(outgoing.map((r) => r.id), ['me_b']);
assert.equal(incoming[0].fromUserElo, 1200);
assert.equal(incoming[0].createdAt, '2026-12-01T00:00:00.000Z');
assert.equal(rowToFriendRequest({ id: 'x', from_uid: 'a', to_uid: 'b' }).fromUserName, 'Player');

// Messages match the Firestore path word for word.
assert.deepEqual(friendshipMessage('sent', 'Bob'), { success: true, message: 'Friend request sent to Bob.' });
assert.deepEqual(friendshipMessage('accepted', 'Bob'), { success: true, message: 'You and Bob are now friends!' });
assert.equal(friendshipMessage('already_friends', 'Bob').success, false);
assert.equal(friendshipMessage('pending', 'Bob').message, 'Your request is already waiting for an answer.');
assert.equal(friendshipMessage('you_blocked', 'Bob').message, 'You have blocked this player. Unblock them first.');

// Notifications: read flags and challenge answers carry through.
const n = rowToNotification({ id: 'u1', user_id: 'me', type: 'challenge', title: 'Game', message: 'Play', is_read: false,
  created_at: '2026-12-09T10:00:00Z', action_data: { matchId: 'm1', status: 'pending' } });
assert.equal(n.userId, 'me');
assert.equal(n.isRead, false);
assert.equal(n.actionData?.matchId, 'm1');
assert.equal(n.createdAt, '2026-12-09T10:00:00.000Z');
assert.equal(rowToNotification({ id: 'u2', user_id: 'me', type: 'info', title: 't', message: 'm', is_read: true, created_at: 'x' }).actionData, undefined);

console.log('pg mapping tests passed');

// Direct messages and chat summaries.
import { chatMetaFromRow, rowToDirectMessage, unreadPartners } from './pgMapping';
const dm = rowToDirectMessage({ id: '42', sender_id: 'bob', sender_name: 'Bob', text: 'play?', kind: 'challenge',
  challenge_data: { status: 'pending', matchId: 'm9' }, created_at: '2026-12-09T10:05:00Z' }, 'alice_bob');
assert.equal(dm.id, '42');
assert.equal(dm.chatId, 'alice_bob');
assert.equal(dm.challengeData?.status, 'pending');
assert.equal(dm.createdAt, '2026-12-09T10:05:00.000Z');
assert.equal(rowToDirectMessage({ id: 1, sender_id: 'x', text: 'hi', created_at: 'x' }, 'a_x').challengeData, undefined);

const meta = chatMetaFromRow({ last_text: 'hi', last_at: '2026-12-09T10:05:00Z', last_sender: 'bob', read_at: null }, 'alice');
assert.equal(meta.lastMessage, 'hi');
assert.equal(meta.senderId, 'bob');
assert.equal(meta['lastRead_alice'], undefined);

assert.deepEqual([...unreadPartners([
  { user_a: 'alice', user_b: 'bob', unread: true },
  { user_a: 'carol', user_b: 'alice', unread: false },
  { user_a: 'alice', user_b: 'dan', unread: true },
], 'alice')].sort(), ['bob', 'dan']);
console.log('pg chat mapping tests passed');

// Voice clips and sender details come through; directory rows (uid, not friend_id) map too.
const voice = rowToDirectMessage({ id: 9, sender_id: 'bob', sender_name: 'Bob', text: '', kind: 'voice',
  audio: 'data:audio/webm;base64,AAA', audio_ms: 4200, sender_avatar: 'https://x.test/b.png', sender_badge: '☀️',
  created_at: '2026-12-09T10:06:00Z' }, 'alice_bob');
assert.equal(voice.type, 'voice');
assert.equal(voice.audioMs, 4200);
assert.equal(voice.senderAvatar, 'https://x.test/b.png');
assert.equal(voice.senderBadge, '☀️');
assert.equal(rowToDirectMessage({ id: 1, sender_id: 'x', text: 'hi', created_at: 'x' }, 'a_x').type, 'text');
assert.equal(rowToFriendUser({ uid: 'dan', display_name: 'Dan', elo: 900 }).uid, 'dan');
console.log('pg voice and directory mapping tests passed');
