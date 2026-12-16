import assert from 'node:assert/strict';
import path from 'node:path';
import { Pool } from 'pg';
import { loadMigrations, migrate } from '../migrate';
import { AccessDenied, type Caller } from './access';
import { searchDirectory } from './users';
import {
  postMatchChat, listMatchChat, deleteMatchChat, directChatId, sendDirectMessage, listDirectMessages, answerChallenge, listDirectChats, markDirectChatRead, assertChatMember,
  createTournament, joinTournament, deleteTournament, createPuzzle, updatePuzzle, likePuzzle, recordPuzzleSolve,
  deletePuzzle, submitFeedback, listFeedback, setFeedbackStatus, deleteFeedback, listAnnouncements, postAnnouncement,
} from './content';

const denied = (p: Promise<unknown>) => assert.rejects(p, (e: unknown) => e instanceof AccessDenied);
const alice: Caller = { uid: 'alice' };
const bob: Caller = { uid: 'bob' };
const carol: Caller = { uid: 'carol' };
const mod: Caller = { uid: 'mod', role: 'moderator' };
const adm: Caller = { uid: 'adm', role: 'admin' };
const dev: Caller = { uid: 'dev', role: 'developer' };

async function run(pool: Pool) {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, loadMigrations(path.join(import.meta.dirname, '..', 'migrations')));
  await pool.query("INSERT INTO users (uid) VALUES ('alice'),('bob'),('carol'),('dave'),('mod'),('adm'),('dev')");
  await pool.query("UPDATE users SET display_name = 'Alice' WHERE uid = 'alice'");
  await pool.query("INSERT INTO matches (id, status, fen, host_uid, guest_uid) VALUES ('m1', 'active', 'startpos', 'alice', 'bob')");

  // Match chat: only the match's players can post; the name comes from the profile; limits and the switch apply.
  await postMatchChat(pool, alice, 'm1', { text: 'gl hf' });
  await assert.rejects(postMatchChat(pool, alice, 'm1', { text: '' }), /1 to 500/);
  await assert.rejects(postMatchChat(pool, alice, 'm1', { text: 'x'.repeat(501) }), /1 to 500/);
  await assert.rejects(postMatchChat(pool, alice, 'm/1', { text: 'hi' }), /invalid match id/);
  await denied(postMatchChat(pool, carol, 'm1', { text: 'not in this match' }));
  await denied(postMatchChat(pool, mod, 'm1', { text: 'staff are not seated' }));
  await denied(postMatchChat(pool, { ...bob, limits: ['chat'] }, 'm1', { text: 'hi' }));
  await denied(postMatchChat(pool, { ...bob, isRestricted: true }, 'm1', { text: 'hi' }));
  await pool.query(`INSERT INTO system_configs (key, value, updated_by) VALUES ('platform', '{"switches":{"chat":false}}', 'dev')`);
  await denied(postMatchChat(pool, bob, 'm1', { text: 'hi' }));
  await pool.query("UPDATE system_configs SET value = '{\"switches\":{\"chat\":true}}' WHERE key = 'platform'");
  await postMatchChat(pool, bob, 'm1', { text: 'hi from bob' });
  const chat = await listMatchChat(pool, 'm1');
  assert.deepEqual(chat.map((r) => r.text), ['gl hf', 'hi from bob']);
  assert.deepEqual(chat.map((r) => r.sender_name), ['Alice', null]);
  await denied(deleteMatchChat(pool, mod, Number(chat[0].id)));
  await deleteMatchChat(pool, adm, Number(chat[0].id));
  assert.equal((await listMatchChat(pool, 'm1')).length, 1);

  // Direct messages: friends both ways only; members and admins read; challenge answer only.
  await denied(sendDirectMessage(pool, alice, 'bob', { text: 'hi' }));
  await pool.query("INSERT INTO friendships (user_id, friend_id) VALUES ('alice','bob')");
  await denied(sendDirectMessage(pool, alice, 'bob', { text: 'one-sided' }));
  await pool.query("INSERT INTO friendships (user_id, friend_id) VALUES ('bob','alice')");
  const chatId = await sendDirectMessage(pool, alice, 'bob', { text: 'play?', kind: 'challenge', challengeData: { status: 'pending' } });
  assert.equal(chatId, directChatId('bob', 'alice'));
  assert.equal(chatId, 'alice_bob');
  await assert.rejects(sendDirectMessage(pool, alice, 'bob', { text: 'x'.repeat(2001) }), /too long/);
  await assert.rejects(sendDirectMessage(pool, alice, 'bob', { text: '', kind: 'voice', audio: 'a'.repeat(400_001) }), /voice/);
  await denied(listDirectMessages(pool, carol, chatId));
  await denied(listDirectMessages(pool, mod, chatId));
  assert.equal((await listDirectMessages(pool, adm, chatId)).length, 1);
  const [msg] = await listDirectMessages(pool, bob, chatId);
  await denied(answerChallenge(pool, carol, chatId, Number(msg.id), { status: 'accepted' }));
  await answerChallenge(pool, bob, chatId, Number(msg.id), { status: 'accepted' });
  assert.deepEqual((await listDirectMessages(pool, alice, chatId))[0].challenge_data, { status: 'accepted' });

  // Chat list: unread for the receiver until they mark it read; the sender's own message is never unread for them.
  const bobChats = await listDirectChats(pool, bob);
  assert.equal(bobChats.length, 1);
  assert.equal(bobChats[0].unread, true);
  await denied(markDirectChatRead(pool, carol, chatId));
  await markDirectChatRead(pool, bob, chatId);
  assert.equal((await listDirectChats(pool, bob))[0].unread, false);

  assert.equal((await listDirectChats(pool, alice))[0].unread, false);
  await sendDirectMessage(pool, bob, 'alice', { text: 'yes' });
  assert.equal((await listDirectChats(pool, alice))[0].unread, true);
  assert.equal((await listDirectChats(pool, bob))[0].unread, false);

  // Typing is allowed only for the two players; sender avatar and badge are kept with the message.
  assert.throws(() => assertChatMember(carol, chatId), AccessDenied);
  assertChatMember(bob, chatId);
  await sendDirectMessage(pool, bob, 'alice', { text: 'shown', senderAvatar: 'https://x.test/a.png', senderBadge: '☀️' });
  const sent = (await pool.query("SELECT sender_avatar, sender_badge FROM dm_messages WHERE text = 'shown'")).rows[0];
  assert.deepEqual([sent.sender_avatar, sent.sender_badge], ['https://x.test/a.png', '☀️']);

  // Player directory: guests and internal accounts are left out.
  await pool.query("INSERT INTO users (uid, display_name, is_guest) VALUES ('guest1', 'Guest', true)");
  const dir = await searchDirectory(pool, '', 100);
  assert.equal(dir.some((r) => r.friend_id === 'guest1'), false);
  assert.ok(dir.length >= 3);

  // Tournaments: valid bracket sizes, creator seated, no overfilling even under a race.
  await assert.rejects(createTournament(pool, alice, { id: 't0', name: 'Bad', maxPlayers: 3 }), /bracket size/);
  await denied(createTournament(pool, { ...alice, limits: ['tournaments'] }, { id: 't0', name: 'Cup', maxPlayers: 4 }));
  await createTournament(pool, alice, { id: 't1', name: 'Sunday Cup', maxPlayers: 4 });
  assert.equal((await joinTournament(pool, bob, 't1')).full, false);
  await assert.rejects(joinTournament(pool, bob, 't1'), /duplicate|unique/i);
  const race = await Promise.allSettled([joinTournament(pool, carol, 't1'), joinTournament(pool, { uid: 'dave' }, 't1'), joinTournament(pool, adm, 't1')]);
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 2, 'exactly the two remaining seats are taken');
  assert.equal(race.filter((r) => r.status === 'rejected' && /full/.test(String((r as PromiseRejectedResult).reason))).length, 1);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM tournament_players WHERE tournament_id='t1'")).rows[0].n, 4);
  await denied(deleteTournament(pool, bob, 't1'));
  await denied(deleteTournament(pool, mod, 't1'));
  await deleteTournament(pool, alice, 't1');

  // Puzzles: limits, author or admin edits, one like each, solves add one, delete rules.
  const puzzle = { id: 'p1', title: 'Mate in 1', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', solutionMoves: ['a1a8'] };
  await assert.rejects(createPuzzle(pool, alice, { ...puzzle, solutionMoves: Array(61).fill('e2e4') }), /60/);
  await denied(createPuzzle(pool, { ...alice, isRestricted: true }, puzzle));
  await createPuzzle(pool, alice, puzzle);
  await denied(updatePuzzle(pool, bob, { ...puzzle, title: 'Mine now' }));
  await denied(updatePuzzle(pool, { ...alice, isRestricted: true }, { ...puzzle, title: 'Restricted edit' }));
  await updatePuzzle(pool, adm, { ...puzzle, title: 'Mate in one' });
  assert.equal(await likePuzzle(pool, bob, 'p1'), true);
  assert.equal(await likePuzzle(pool, bob, 'p1'), false);
  await likePuzzle(pool, carol, 'p1');
  await recordPuzzleSolve(pool, bob, 'p1');
  const p = (await pool.query("SELECT title, likes_count, solves_count FROM authored_puzzles WHERE id='p1'")).rows[0];
  assert.deepEqual(p, { title: 'Mate in one', likes_count: 2, solves_count: 1 });
  await denied(deletePuzzle(pool, bob, 'p1'));
  await deletePuzzle(pool, alice, 'p1');

  // Feedback: guests allowed under a guest id; players see their own; staff triage; super admin deletes.
  const f = { category: 'bug' as const, rating: 4, title: 'Clock', message: 'Clock froze', userName: 'Alice' };
  const fid = await submitFeedback(pool, alice, f);
  await submitFeedback(pool, { guestId: 'guest_abc123' }, { ...f, userName: 'Guest' });
  await assert.rejects(submitFeedback(pool, { guestId: 'alice' }, f), /guest id/);
  await assert.rejects(submitFeedback(pool, alice, { ...f, category: 'spam' as never }), /check constraint/);
  assert.equal((await listFeedback(pool, alice)).length, 1);
  assert.equal((await listFeedback(pool, bob)).length, 0);
  assert.equal((await listFeedback(pool, mod)).length, 2);
  await denied(setFeedbackStatus(pool, alice, fid, 'resolved'));
  await setFeedbackStatus(pool, mod, fid, 'resolved');
  await denied(deleteFeedback(pool, adm, fid));
  await deleteFeedback(pool, dev, fid);

  // Announcements: anyone reads, admins write.
  await denied(postAnnouncement(pool, mod, { title: 'Hi', body: 'x' }));
  await postAnnouncement(pool, adm, { title: 'Welcome', body: 'Testing starts today' });
  assert.equal((await listAnnouncements(pool))[0].title, 'Welcome');

  // Chat ids use byte order, whatever the database's text order is. Production sorts "abe" before
  // "Zed"; JavaScript puts "Zed" first. A new chat between them must still be accepted.
  await pool.query('ALTER TABLE direct_chats ALTER COLUMN user_a TYPE text COLLATE "en-US-x-icu", ALTER COLUMN user_b TYPE text COLLATE "en-US-x-icu"');
  await pool.query("INSERT INTO users (uid) VALUES ('Zed'),('abe')");
  await pool.query("INSERT INTO friendships (user_id, friend_id) VALUES ('Zed','abe'),('abe','Zed')");
  const mixed = await sendDirectMessage(pool, { uid: 'abe' }, 'Zed', { text: 'hello' });
  assert.equal(mixed, 'Zed_abe');
  assert.equal((await listDirectMessages(pool, { uid: 'Zed' }, mixed)).length, 1);
}

async function main() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) { console.log('content tests: skipped, set TEST_DATABASE_URL to run database checks'); return; }
  const pool = new Pool({ connectionString: url, ssl: false, max: 10 });
  try {
    await run(pool);
    console.log('content tests passed');
  } finally {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;').catch(() => undefined);
    await pool.end();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
