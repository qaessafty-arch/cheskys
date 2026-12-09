import assert from 'node:assert/strict';
import path from 'node:path';
import { Pool } from 'pg';
import { loadMigrations, migrate } from '../migrate';
import { runCopy, isQuotaError, type CopySource, type SourceDoc, type Stage } from './firestoreCopy';

// A fake Firestore: documents per stage, paged in path order, with an optional quota failure.
function fakeSource(docs: Record<Stage, SourceDoc[]>, failAfterPages = Infinity): CopySource & { pages: number } {
  const src = {
    pages: 0,
    async page(stage: Stage, after: string | null, size: number) {
      if (src.pages >= failAfterPages) throw Object.assign(new Error('8 RESOURCE_EXHAUSTED: Quota exceeded.'), { code: 8 });
      src.pages++;
      const sorted = [...docs[stage]].sort((a, b) => (a.path < b.path ? -1 : 1));
      return sorted.filter((d) => after == null || d.path > after).slice(0, size);
    },
  };
  return src;
}

const firestoreTs = (iso: string) => ({ toDate: () => new Date(iso) });

const DATA: Record<Stage, SourceDoc[]> = {
  users: [
    { path: 'users/alice', data: { displayName: 'Alice', username: 'alice', elo: 1500, honorRank: 'Knight', rankBadge: '⚔️', presence: { status: 'online', lastSeen: '2026-12-09T10:00:00Z' }, email: 'secret@example.com', createdAt: firestoreTs('2026-01-01T00:00:00Z') } },
    { path: 'users/bob', data: { displayName: 'Bob', username: 'alice', elo: '1210', isPublic: false } }, // username taken by alice
    { path: 'users/carol', data: { displayName: 'Carol', username: 'Bad Name!' } },
    { path: 'users/gm_magnus', data: { displayName: 'Sample GM', elo: 2800 } },
    { path: 'users/sample1', data: { displayName: 'Sample', isSample: true } },
  ],
  friends: [
    { path: 'users/alice/friends/bob', data: { friendUid: 'bob', addedAt: '2026-02-01T00:00:00Z' } },
    { path: 'users/bob/friends/alice', data: { friendUid: 'alice' } },
    { path: 'users/alice/friends/ghost', data: {} }, // ghost was never copied
  ],
  blocked: [{ path: 'users/carol/blocked/bob', data: { blockedAt: '2026-03-01T00:00:00Z' } }],
  friend_requests: [
    { path: 'friend_requests/carol_alice', data: { fromUserId: 'carol', toUserId: 'alice', status: 'pending', createdAt: '2026-04-01T00:00:00Z' } },
    { path: 'friend_requests/x_y', data: { fromUserId: 'carol', toUserId: 'carol', status: 'pending' } }, // to yourself
    { path: 'friend_requests/odd', data: { fromUserId: 'alice', toUserId: 'bob', status: 'weird' } },
  ],
  notifications: [
    { path: 'users/alice/notifications/n1', data: { type: 'challenge', title: 'Game?', message: 'Play', isRead: false, actionData: { challengerId: 'bob', status: 'pending' }, createdAt: '2026-05-01T00:00:00Z' } },
    { path: 'users/alice/notifications/n2', data: { type: 'system', title: 't'.repeat(500), message: 'Hi', isRead: true } },
    { path: 'matches/m1/notifications/n3', data: { type: 'system', title: 'not a user path', message: 'x' } },
  ],
  direct_chats: [
    { path: 'direct_messages/alice_bob', data: { lastMessageTime: '2026-06-01T00:00:00Z', lastRead_alice: '2026-06-01T00:00:00Z', lastRead_eve: '2026-06-01T00:00:00Z' } },
    { path: 'direct_messages/bob_alice', data: {} }, // not sorted
  ],
  dm_messages: [
    { path: 'direct_messages/alice_bob/messages/m1', data: { senderId: 'bob', senderName: 'Bob', text: 'hi', type: 'text', senderAvatar: 'https://x.test/b.png', senderBadge: '☀️', createdAt: '2026-06-01T00:00:00Z' } },
    { path: 'direct_messages/alice_bob/messages/m2', data: { senderId: 'alice', text: '', type: 'voice', audio: 'data:audio/webm;base64,AAA', audioMs: 3000 } },
    { path: 'direct_messages/alice_bob/messages/m3', data: { senderId: 'mallory', text: 'not a member' } },
    { path: 'matches/m1/messages/x', data: { senderId: 'alice', text: 'match chat, not a DM' } },
  ],
  game_logs: [
    { path: 'game_logs/log-1', data: { userId: 'alice', date: '2026-06-02T00:00:00Z', mode: 'online', opponentName: 'Bob', opponentElo: 1210, playerColor: 'w', result: 'win', eloChange: 12, accuracy: 87.5 } },
    { path: 'game_logs/log-2', data: { userId: 'mallory', date: '2026-06-02T00:00:00Z' } },
    { path: 'game_logs/log-3', data: { userId: 'bob' } },
  ],
  staff: [
    { path: 'staff/alice', data: { uid: 'alice', role: 'admin', grantedBy: 'root' } },
    { path: 'staff/bob', data: { uid: 'bob', role: 'owner' } },
    { path: 'staff/mallory', data: { uid: 'mallory', role: 'moderator' } },
  ],
};

async function run(pool: Pool) {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, loadMigrations(path.join(import.meta.dirname, '..', 'migrations')));
  const quiet = () => {};

  assert.equal(isQuotaError({ code: 8 }), true);
  assert.equal(isQuotaError(new Error('boom')), false);

  // A quota stop partway keeps the finished pages, and the next run resumes.
  const stopping = fakeSource(DATA, 3);
  const first = await runCopy(pool, stopping, { label: '1', pageSize: 2, log: quiet });
  assert.equal(first.status, 'stopped-quota');
  const usersSoFar = Number((await pool.query('SELECT count(*) FROM users')).rows[0].count);
  assert.ok(usersSoFar > 0 && usersSoFar <= 3);

  const resumed = fakeSource(DATA);
  const second = await runCopy(pool, resumed, { label: '1', pageSize: 2, log: quiet });
  assert.equal(second.status, 'finished');

  // Players: samples and gm_ accounts left out, email not copied, username kept only once.
  const users = (await pool.query('SELECT uid, display_name, username, elo_rapid, is_public, profile, presence FROM users ORDER BY uid')).rows;
  assert.deepEqual(users.map((u) => u.uid), ['alice', 'bob', 'carol']);
  const [alice, bob, carol] = users;
  assert.equal(alice.username, 'alice');
  assert.equal(bob.username, null);
  assert.equal(carol.username, null);
  assert.equal(alice.elo_rapid, 1500);
  assert.equal(bob.elo_rapid, 1210);
  assert.equal(bob.is_public, false);
  assert.equal(alice.profile.honorRank, 'Knight');
  assert.equal(alice.presence.status, 'online');
  assert.equal(JSON.stringify(users).includes('secret@example.com'), false);
  assert.equal(Number((await pool.query('SELECT count(*) FROM user_private')).rows[0].count), 0);

  // Social rows: missing players and bad rows skipped.
  assert.equal(Number((await pool.query('SELECT count(*) FROM friendships')).rows[0].count), 2);
  assert.equal(Number((await pool.query('SELECT count(*) FROM blocks')).rows[0].count), 1);
  assert.deepEqual((await pool.query('SELECT id, status FROM friend_requests')).rows, [{ id: 'carol_alice', status: 'pending' }]);
  const notes = (await pool.query('SELECT sender_id, title, is_read, legacy_id FROM notifications ORDER BY legacy_id')).rows;
  assert.equal(notes.length, 2);
  assert.equal(notes[0].sender_id, 'bob');
  assert.equal(notes[1].title.length, 200);

  // Chats: only sorted ids, read markers only for members, messages only from members.
  assert.deepEqual((await pool.query('SELECT id FROM direct_chats')).rows, [{ id: 'alice_bob' }]);
  assert.deepEqual((await pool.query('SELECT uid FROM direct_chat_reads')).rows, [{ uid: 'alice' }]);
  const msgs = (await pool.query('SELECT sender_id, kind, audio_ms, sender_badge FROM dm_messages ORDER BY legacy_id')).rows;
  assert.deepEqual(msgs.map((m) => [m.sender_id, m.kind]), [['bob', 'text'], ['alice', 'voice']]);
  assert.equal(msgs[0].sender_badge, '☀️');
  assert.equal(msgs[1].audio_ms, 3000);

  // Game history: only players that were copied, and only logs with a date.
  const logs = (await pool.query('SELECT id, user_id, player_color, elo_change, accuracy FROM game_logs')).rows;
  assert.deepEqual(logs.map((l) => [l.id, l.user_id, l.player_color, l.elo_change, Number(l.accuracy)]), [['log-1', 'alice', 'w', 12, 87.5]]);

  // Staff: known roles for copied players only.
  assert.deepEqual((await pool.query('SELECT uid, role FROM staff')).rows, [{ uid: 'alice', role: 'admin' }]);

  // Running again changes nothing ("1" with everything done), and a new label re-copies without duplicates.
  assert.equal((await runCopy(pool, fakeSource(DATA), { label: '1', pageSize: 2, log: quiet })).status, 'nothing-to-do');
  DATA.notifications[0].data.isRead = true;
  // Stats a player earned on Postgres are kept; stats of players who have not played there are refreshed.
  await pool.query("UPDATE users SET elo_rapid = 1600, stats_updated_at = now() WHERE uid = 'alice'");
  DATA.users[0].data.elo = 1400;
  DATA.users[1].data.elo = 1250;
  const again = await runCopy(pool, fakeSource(DATA), { label: 'catchup1', pageSize: 2, log: quiet });
  assert.equal(again.status, 'finished');
  assert.equal(Number((await pool.query('SELECT count(*) FROM notifications')).rows[0].count), 2);
  assert.equal(Number((await pool.query('SELECT count(*) FROM dm_messages')).rows[0].count), 2);
  assert.equal((await pool.query("SELECT is_read FROM notifications WHERE legacy_id = 'alice/n1'")).rows[0].is_read, true);
  const elos = (await pool.query("SELECT uid, elo_rapid FROM users WHERE uid IN ('alice','bob') ORDER BY uid")).rows;
  assert.deepEqual(elos.map((u) => u.elo_rapid), [1600, 1250]);
  // A role set to "none" in Firestore removes it.
  DATA.staff[0].data.role = 'none';
  assert.equal((await runCopy(pool, fakeSource(DATA), { label: 'catchup1b', pageSize: 2, log: quiet })).status, 'finished');
  assert.equal(Number((await pool.query('SELECT count(*) FROM staff')).rows[0].count), 0);
  // The same label does not start over a second time.
  assert.equal((await runCopy(pool, fakeSource(DATA), { label: 'catchup1', pageSize: 2, log: quiet })).status, 'nothing-to-do');

  // Only one copy at a time.
  const holder = await pool.connect();
  await holder.query('SELECT pg_advisory_lock($1)', [0x63686b73]);
  assert.equal((await runCopy(pool, fakeSource(DATA), { label: 'catchup2', log: quiet })).status, 'busy');
  await holder.query('SELECT pg_advisory_unlock($1)', [0x63686b73]);
  holder.release();
}

async function main() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) { console.log('firestore copy tests: skipped (set TEST_DATABASE_URL)'); return; }
  const pool = new Pool({ connectionString: url });
  try {
    await run(pool);
    console.log('firestore copy tests passed');
  } finally {
    await pool.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
