import type { Pool } from 'pg';
import { AccessDenied, InvalidInput, type Caller, blockedFrom, isAdminOrAbove, isAnyStaff, isSuperAdmin } from './access';
import { getLiveDoc, seatIds } from './liveDocs';

// ---------- Feature switches ----------

/** firestore.rules `switchOn(name)`: on unless system_configs 'platform' sets switches[name] to false. */
export async function switchOn(pool: Pool, name: string): Promise<boolean> {
  const { rows } = await pool.query("SELECT value -> 'switches' -> $1 AS v FROM system_configs WHERE key = 'platform'", [name]);
  return rows.length === 0 || rows[0].v !== false;
}

/** firestore.rules `featureOpen(name)`: the switch is on, or the caller is staff. */
export async function featureOpen(pool: Pool, caller: Caller, name: string): Promise<boolean> {
  return isAnyStaff(caller) || (await switchOn(pool, name));
}

async function requireFeature(pool: Pool, caller: Caller, name: string, scope = name) {
  if (blockedFrom(caller, scope)) throw new AccessDenied(`blocked from ${scope}`);
  if (!(await featureOpen(pool, caller, name))) throw new AccessDenied(`${name} is switched off`);
}

// ---------- Match chat (public read; signed-in senders) ----------

/** Players of a match: the Postgres match row, or the live online match's seats. Staff are not seated. */
async function isMatchPlayer(pool: Pool, uid: string, matchId: string): Promise<boolean> {
  const { rowCount } = await pool.query(
    'SELECT 1 FROM matches WHERE id = $1 AND $2 IN (host_uid, guest_uid, white_uid, black_uid)',
    [matchId, uid],
  );
  if ((rowCount ?? 0) > 0) return true;
  const live = await getLiveDoc(pool, `online_matches/${matchId}`);
  return !!live && seatIds(live.data).includes(uid);
}

/** Sender name comes from the stored profile, never from the request. */
async function verifiedDisplayName(pool: Pool, uid: string): Promise<string | null> {
  const { rows } = await pool.query('SELECT display_name FROM users WHERE uid = $1', [uid]);
  const name = String(rows[0]?.display_name ?? '').trim().slice(0, 60);
  return name || null;
}

export async function postMatchChat(
  pool: Pool, caller: Caller, matchId: string, m: { text: string; kind?: 'text' | 'canned' | 'emote' },
): Promise<void> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(matchId)) throw new InvalidInput('invalid match id');
  await requireFeature(pool, caller, 'chat');
  if (m.text.length < 1 || m.text.length > 500) throw new InvalidInput('message must be 1 to 500 characters');
  if (!(await isMatchPlayer(pool, caller.uid, matchId))) throw new AccessDenied('only players in this match can chat');
  const senderName = await verifiedDisplayName(pool, caller.uid);
  await pool.query('INSERT INTO match_chat (match_id, sender_uid, sender_name, text, kind) VALUES ($1,$2,$3,$4,$5)', [
    matchId, caller.uid, senderName, m.text, m.kind ?? 'text',
  ]);
}

/** Newest 200, returned oldest first for display. */
export async function listMatchChat(pool: Pool, matchId: string) {
  const { rows } = await pool.query(
    'SELECT * FROM (SELECT * FROM match_chat WHERE match_id = $1 ORDER BY created_at DESC, id DESC LIMIT 200) t ORDER BY created_at, id',
    [matchId],
  );
  return rows;
}

export async function deleteMatchChat(pool: Pool, caller: Caller, id: number): Promise<void> {
  if (!isAdminOrAbove(caller)) throw new AccessDenied();
  await pool.query('DELETE FROM match_chat WHERE id = $1', [id]);
}

// ---------- Direct messages (friends only, both ways) ----------

export function directChatId(a: string, b: string): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

async function areFriends(pool: Pool, a: string, b: string): Promise<boolean> {
  const { rows } = await pool.query(
    'SELECT count(*)::int AS n FROM friendships WHERE (user_id = $1 AND friend_id = $2) OR (user_id = $2 AND friend_id = $1)',
    [a, b],
  );
  return rows[0].n === 2;
}

export interface DirectMessageInput {
  text: string;
  senderName?: string;
  kind?: 'text' | 'quick' | 'voice' | 'challenge';
  audio?: string;
  audioMs?: number;
  challengeData?: Record<string, unknown>;
  senderAvatar?: string | null;
  senderBadge?: string | null;
}

export async function sendDirectMessage(pool: Pool, caller: Caller, toUid: string, m: DirectMessageInput): Promise<string> {
  await requireFeature(pool, caller, 'chat');
  if (toUid === caller.uid) throw new InvalidInput('cannot message yourself');
  if (!(await areFriends(pool, caller.uid, toUid))) throw new AccessDenied('only friends can message each other');
  if (m.text.length > 2000) throw new InvalidInput('message too long');
  if (m.audio != null && m.audio.length > 400_000) throw new InvalidInput('voice message too long');
  const chatId = directChatId(caller.uid, toUid);
  const [a, b] = caller.uid < toUid ? [caller.uid, toUid] : [toUid, caller.uid];
  await pool.query(
    'INSERT INTO direct_chats (id, user_a, user_b) VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET updated_at = now()',
    [chatId, a, b],
  );
  await pool.query(
    `INSERT INTO dm_messages (chat_id, sender_id, sender_name, text, kind, audio, audio_ms, challenge_data, sender_avatar, sender_badge)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [chatId, caller.uid, m.senderName ?? null, m.text, m.kind ?? 'text', m.audio ?? null, m.audioMs ?? null,
     m.challengeData ?? null, m.senderAvatar ?? null, m.senderBadge ?? null],
  );
  return chatId;
}

/** Your direct chats, newest first, with the last message and whether it is unread for you. */
export async function listDirectChats(pool: Pool, caller: Caller) {
  const { rows } = await pool.query(
    `SELECT c.id, c.user_a, c.user_b, c.updated_at, lm.text AS last_text, lm.created_at AS last_at,
            lm.sender_id AS last_sender, r.read_at,
            (lm.sender_id IS NOT NULL AND lm.sender_id <> $1
             AND lm.created_at > COALESCE(r.read_at, 'epoch'::timestamptz)) AS unread
       FROM direct_chats c
       LEFT JOIN LATERAL (SELECT text, created_at, sender_id FROM dm_messages m
                           WHERE m.chat_id = c.id ORDER BY created_at DESC, id DESC LIMIT 1) lm ON true
       LEFT JOIN direct_chat_reads r ON r.chat_id = c.id AND r.uid = $1
      WHERE c.user_a = $1 OR c.user_b = $1
      ORDER BY c.updated_at DESC
      LIMIT 200`,
    [caller.uid],
  );
  return rows;
}

/** Marks a chat read for the caller (members only). */
export async function markDirectChatRead(pool: Pool, caller: Caller, chatId: string): Promise<void> {
  if (!isMember(caller, chatId)) throw new AccessDenied();
  await pool.query(
    `INSERT INTO direct_chat_reads (chat_id, uid, read_at) VALUES ($1, $2, now())
     ON CONFLICT (chat_id, uid) DO UPDATE SET read_at = now()`,
    [chatId, caller.uid],
  );
}

/** Throws unless the caller is one of the two players in the chat (admins do not count here). */
export function assertChatMember(caller: Caller, chatId: string): void {
  if (!isMember(caller, chatId)) throw new AccessDenied();
}

function isMember(caller: Caller, chatId: string): boolean {
  const parts = chatId.split('_');
  return parts.length === 2 && parts.includes(caller.uid);
}

/** Members, or an admin or super admin. */
export async function listDirectMessages(pool: Pool, caller: Caller, chatId: string, limit = 100) {
  if (!isMember(caller, chatId) && !isAdminOrAbove(caller)) throw new AccessDenied();
  const { rows } = await pool.query(
    'SELECT * FROM (SELECT * FROM dm_messages WHERE chat_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2) t ORDER BY created_at, id',
    [chatId, Math.min(Math.max(limit, 1), 500)],
  );
  return rows;
}

/** Answering a game challenge: a member may change only its challenge data. */
export async function answerChallenge(pool: Pool, caller: Caller, chatId: string, messageId: number, challengeData: Record<string, unknown>) {
  if (!isMember(caller, chatId)) throw new AccessDenied();
  await pool.query('UPDATE dm_messages SET challenge_data = $1 WHERE id = $2 AND chat_id = $3', [challengeData, messageId, chatId]);
}

// ---------- Tournaments ----------

const BRACKET_SIZES = [2, 4, 8, 16, 32, 64];

export async function createTournament(
  pool: Pool, caller: Caller, t: { id: string; name: string; maxPlayers: number; timeControl?: Record<string, unknown> },
): Promise<void> {
  await requireFeature(pool, caller, 'tournaments');
  if (!BRACKET_SIZES.includes(t.maxPlayers)) throw new InvalidInput('bracket size must be 2, 4, 8, 16, 32 or 64');
  if (t.name.length < 1 || t.name.length > 100) throw new InvalidInput('name must be 1 to 100 characters');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO tournaments (id, creator_uid, name, max_players, time_control) VALUES ($1,$2,$3,$4,$5)', [
      t.id, caller.uid, t.name, t.maxPlayers, t.timeControl ?? null,
    ]);
    await client.query('INSERT INTO tournament_players (tournament_id, uid, seat) VALUES ($1,$2,0)', [t.id, caller.uid]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** The caller joins while registration is open and seats remain. Locked so two joins cannot overfill. */
export async function joinTournament(pool: Pool, caller: Caller, tournamentId: string): Promise<{ full: boolean }> {
  await requireFeature(pool, caller, 'tournaments');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT status, max_players FROM tournaments WHERE id = $1 FOR UPDATE', [tournamentId]);
    const t = rows[0];
    if (!t) throw new InvalidInput('tournament not found');
    if (t.status !== 'registration') throw new InvalidInput('registration is closed');
    const { rows: c } = await client.query('SELECT count(*)::int AS n FROM tournament_players WHERE tournament_id = $1', [tournamentId]);
    if (c[0].n >= t.max_players) throw new InvalidInput('tournament is full');
    await client.query('INSERT INTO tournament_players (tournament_id, uid, seat) VALUES ($1,$2,$3)', [tournamentId, caller.uid, c[0].n]);
    await client.query('COMMIT');
    return { full: c[0].n + 1 === t.max_players };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** The creator (or an admin, via isOwnerOf) or any admin may delete. */
export async function deleteTournament(pool: Pool, caller: Caller, tournamentId: string): Promise<void> {
  const { rows } = await pool.query('SELECT creator_uid FROM tournaments WHERE id = $1', [tournamentId]);
  if (!rows[0]) return;
  if (rows[0].creator_uid !== caller.uid && !isAdminOrAbove(caller)) throw new AccessDenied();
  await pool.query('DELETE FROM tournaments WHERE id = $1', [tournamentId]);
}

// ---------- Authored puzzles ----------

export interface PuzzleInput {
  id: string;
  title: string;
  fen: string;
  solutionMoves: string[];
  description?: string;
  theme?: string;
  difficulty?: 'Easy' | 'Medium' | 'Hard' | 'Master';
  rating?: number;
  playerColor?: 'w' | 'b';
  hints?: string[];
  authorName?: string;
  isPublished?: boolean;
}

function checkPuzzle(p: PuzzleInput) {
  if (p.title.length < 1 || p.title.length > 120) throw new InvalidInput('title must be 1 to 120 characters');
  if ((p.description ?? '').length > 1000) throw new InvalidInput('description too long');
  if (p.fen.length > 100) throw new InvalidInput('FEN too long');
  if (!Array.isArray(p.solutionMoves) || p.solutionMoves.length > 60) throw new InvalidInput('at most 60 solution moves');
  if ((p.hints ?? []).length > 10) throw new InvalidInput('at most 10 hints');
}

/** Counts always start at zero; nobody can create a puzzle with likes already on it. */
export async function createPuzzle(pool: Pool, caller: Caller, p: PuzzleInput): Promise<void> {
  if (caller.isRestricted && !isAdminOrAbove(caller)) throw new AccessDenied('account restricted');
  checkPuzzle(p);
  await pool.query(
    `INSERT INTO authored_puzzles (id, author_uid, author_name, title, description, theme, difficulty, rating, fen,
       player_color, solution_moves, hints, is_published)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [p.id, caller.uid, p.authorName ?? null, p.title, p.description ?? null, p.theme ?? null, p.difficulty ?? 'Easy',
      p.rating ?? null, p.fen, p.playerColor ?? 'w', JSON.stringify(p.solutionMoves), JSON.stringify(p.hints ?? []),
      p.isPublished ?? true],
  );
}

/** The author (not restricted) or an admin edits; counts are never set by an edit. */
export async function updatePuzzle(pool: Pool, caller: Caller, p: PuzzleInput): Promise<void> {
  const { rows } = await pool.query('SELECT author_uid FROM authored_puzzles WHERE id = $1', [p.id]);
  if (!rows[0]) throw new InvalidInput('puzzle not found');
  const isAuthor = rows[0].author_uid === caller.uid && !caller.isRestricted;
  if (!isAuthor && !isAdminOrAbove(caller)) throw new AccessDenied();
  checkPuzzle(p);
  await pool.query(
    `UPDATE authored_puzzles SET title=$2, description=$3, theme=$4, difficulty=$5, rating=$6, fen=$7, player_color=$8,
       solution_moves=$9, hints=$10, is_published=$11 WHERE id=$1`,
    [p.id, p.title, p.description ?? null, p.theme ?? null, p.difficulty ?? 'Easy', p.rating ?? null, p.fen,
      p.playerColor ?? 'w', JSON.stringify(p.solutionMoves), JSON.stringify(p.hints ?? []), p.isPublished ?? true],
  );
}

/** One like per player; the count moves with the likes table in one transaction. Returns false if already liked. */
export async function likePuzzle(pool: Pool, caller: Caller, puzzleId: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query('INSERT INTO puzzle_likes (puzzle_id, uid) VALUES ($1,$2) ON CONFLICT DO NOTHING', [puzzleId, caller.uid]);
    const added = (r.rowCount ?? 0) > 0;
    if (added) await client.query('UPDATE authored_puzzles SET likes_count = likes_count + 1 WHERE id = $1', [puzzleId]);
    await client.query('COMMIT');
    return added;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** firestore.rules countsUpByOne('solvesCount'): any signed-in player adds exactly one. */
export async function recordPuzzleSolve(pool: Pool, _caller: Caller, puzzleId: string): Promise<void> {
  await pool.query('UPDATE authored_puzzles SET solves_count = solves_count + 1 WHERE id = $1', [puzzleId]);
}

export async function deletePuzzle(pool: Pool, caller: Caller, puzzleId: string): Promise<void> {
  const { rows } = await pool.query('SELECT author_uid FROM authored_puzzles WHERE id = $1', [puzzleId]);
  if (!rows[0]) return;
  if (rows[0].author_uid !== caller.uid && !isAdminOrAbove(caller)) throw new AccessDenied();
  await pool.query('DELETE FROM authored_puzzles WHERE id = $1', [puzzleId]);
}

// ---------- Feedback ----------

export interface FeedbackInput {
  category: 'feature' | 'bug' | 'chess_engine' | 'theme_lore' | 'general';
  rating: number;
  title: string;
  message: string;
  userName: string;
  userEmail?: string;
  appealFor?: string;
  technical?: string;
  page?: string;
  userAgent?: string;
}

const GUEST_ID = /^guest(_[A-Za-z0-9_-]{1,80})?$/;

/** Anyone may send feedback. Signed in: filed under the caller. Signed out: under a guest id only. */
export async function submitFeedback(
  pool: Pool, sender: Caller | { guestId: string }, f: FeedbackInput,
): Promise<number> {
  const userId = 'uid' in sender ? sender.uid : sender.guestId;
  if (!('uid' in sender) && !GUEST_ID.test(sender.guestId)) throw new InvalidInput('invalid guest id');
  const { rows } = await pool.query(
    `INSERT INTO feedbacks (user_id, user_name, user_email, category, rating, title, message, appeal_for, technical, page, user_agent)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [userId, f.userName, f.userEmail ?? null, f.category, f.rating, f.title, f.message, f.appealFor ?? null,
      f.technical ?? null, f.page ?? null, f.userAgent ?? null],
  );
  return Number(rows[0].id);
}

/** Staff read all; a player reads only their own. */
export async function listFeedback(pool: Pool, caller: Caller, limit = 100) {
  const n = Math.min(Math.max(limit, 1), 500);
  const { rows } = isAnyStaff(caller)
    ? await pool.query('SELECT * FROM feedbacks ORDER BY created_at DESC LIMIT $1', [n])
    : await pool.query('SELECT * FROM feedbacks WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2', [caller.uid, n]);
  return rows;
}

export async function setFeedbackStatus(pool: Pool, caller: Caller, id: number, status: string): Promise<void> {
  if (!isAnyStaff(caller)) throw new AccessDenied();
  await pool.query('UPDATE feedbacks SET status = $1 WHERE id = $2', [status, id]);
}

export async function deleteFeedback(pool: Pool, caller: Caller, id: number): Promise<void> {
  if (!isSuperAdmin(caller)) throw new AccessDenied();
  await pool.query('DELETE FROM feedbacks WHERE id = $1', [id]);
}

// ---------- Announcements (public read, admins write) ----------

export async function listAnnouncements(pool: Pool, limit = 20) {
  const { rows } = await pool.query('SELECT * FROM announcements ORDER BY created_at DESC LIMIT $1', [Math.min(Math.max(limit, 1), 100)]);
  return rows;
}

export async function postAnnouncement(pool: Pool, caller: Caller, a: { title: string; body: string }): Promise<number> {
  if (!isAdminOrAbove(caller)) throw new AccessDenied();
  const { rows } = await pool.query('INSERT INTO announcements (title, body, created_by) VALUES ($1,$2,$3) RETURNING id', [
    a.title, a.body, caller.uid,
  ]);
  return Number(rows[0].id);
}
