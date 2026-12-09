import type { Pool, PoolClient } from 'pg';
import { AccessDenied, InvalidInput, type Caller, isAdminOrAbove, requireOwnerOrAdmin } from './access';

async function isBlockedBy(db: Pool | PoolClient, owner: string, other: string): Promise<boolean> {
  const { rowCount } = await db.query('SELECT 1 FROM blocks WHERE user_id = $1 AND blocked_uid = $2', [owner, other]);
  return (rowCount ?? 0) > 0;
}

async function userExists(db: Pool | PoolClient, uid: string): Promise<boolean> {
  const { rowCount } = await db.query('SELECT 1 FROM users WHERE uid = $1', [uid]);
  return (rowCount ?? 0) > 0;
}

// ---------- Friend requests ----------

/** Sends a request to a real player who has not blocked the sender. Returns false if one already exists. */
export async function sendFriendRequest(pool: Pool, caller: Caller, toUid: string): Promise<boolean> {
  if (caller.isRestricted) throw new AccessDenied('account restricted');
  if (toUid === caller.uid) throw new InvalidInput('cannot send a request to yourself');
  if (!(await userExists(pool, toUid))) throw new InvalidInput('player not found');
  if (await isBlockedBy(pool, toUid, caller.uid)) throw new AccessDenied();
  const r = await pool.query(
    "INSERT INTO friend_requests (id, from_uid, to_uid, status) VALUES ($1, $2, $3, 'pending') ON CONFLICT DO NOTHING",
    [`${caller.uid}_${toUid}`, caller.uid, toUid],
  );
  return (r.rowCount ?? 0) > 0;
}

/** Only the receiver answers, and only a pending request. Accepting writes both friendship rows. */
export async function answerFriendRequest(pool: Pool, caller: Caller, requestId: string, accept: boolean): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT from_uid, to_uid, status FROM friend_requests WHERE id = $1 FOR UPDATE', [requestId]);
    const req = rows[0];
    if (!req || req.to_uid !== caller.uid) throw new AccessDenied();
    if (req.status !== 'pending') throw new InvalidInput('request already answered');
    await client.query('UPDATE friend_requests SET status = $1, updated_at = now() WHERE id = $2', [accept ? 'accepted' : 'declined', requestId]);
    if (accept) {
      await client.query(
        'INSERT INTO friendships (user_id, friend_id) VALUES ($1, $2), ($2, $1) ON CONFLICT DO NOTHING',
        [req.from_uid, req.to_uid],
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Either player, or an admin or super admin (firestore.rules isDeveloper), may delete a request. */
export async function deleteFriendRequest(pool: Pool, caller: Caller, requestId: string): Promise<boolean> {
  const { rows } = await pool.query('SELECT from_uid, to_uid FROM friend_requests WHERE id = $1', [requestId]);
  const req = rows[0];
  if (!req) return false;
  if (!isAdminOrAbove(caller) && caller.uid !== req.from_uid && caller.uid !== req.to_uid) throw new AccessDenied();
  const r = await pool.query('DELETE FROM friend_requests WHERE id = $1', [requestId]);
  return (r.rowCount ?? 0) > 0;
}

/** The caller's own requests, sent and received. */
export async function listFriendRequests(pool: Pool, caller: Caller) {
  const { rows } = await pool.query(
    'SELECT id, from_uid, to_uid, status, created_at FROM friend_requests WHERE from_uid = $1 OR to_uid = $1 ORDER BY created_at DESC LIMIT 200',
    [caller.uid],
  );
  return rows;
}

// ---------- Friendships ----------

export async function listFriends(pool: Pool, caller: Caller, uid: string) {
  requireOwnerOrAdmin(caller, uid);
  const { rows } = await pool.query('SELECT friend_id, added_at FROM friendships WHERE user_id = $1 ORDER BY added_at DESC', [uid]);
  return rows;
}

/** Either friend may end the friendship; both directions go. */
export async function removeFriend(pool: Pool, caller: Caller, friendUid: string): Promise<void> {
  await pool.query(
    'DELETE FROM friendships WHERE (user_id = $1 AND friend_id = $2) OR (user_id = $2 AND friend_id = $1)',
    [caller.uid, friendUid],
  );
}

// ---------- Blocks ----------

export async function blockPlayer(pool: Pool, caller: Caller, blockedUid: string): Promise<void> {
  if (blockedUid === caller.uid) throw new InvalidInput('cannot block yourself');
  await pool.query('INSERT INTO blocks (user_id, blocked_uid) VALUES ($1, $2) ON CONFLICT DO NOTHING', [caller.uid, blockedUid]);
}

export async function unblockPlayer(pool: Pool, caller: Caller, blockedUid: string): Promise<void> {
  await pool.query('DELETE FROM blocks WHERE user_id = $1 AND blocked_uid = $2', [caller.uid, blockedUid]);
}

export async function listBlocks(pool: Pool, caller: Caller, uid: string) {
  requireOwnerOrAdmin(caller, uid);
  const { rows } = await pool.query('SELECT blocked_uid, created_at FROM blocks WHERE user_id = $1', [uid]);
  return rows;
}

// ---------- Notifications ----------

export interface NotificationInput {
  type: string;
  title: string;
  message: string;
  actionData?: Record<string, unknown> | null;
}

/** A short unread message to a player who has not blocked the sender. */
export async function sendNotification(pool: Pool, caller: Caller, toUid: string, n: NotificationInput): Promise<string> {
  if (caller.isRestricted) throw new AccessDenied('account restricted');
  if (await isBlockedBy(pool, toUid, caller.uid)) throw new AccessDenied();
  if (n.type.length > 40 || n.title.length > 200 || n.message.length > 1000) throw new InvalidInput('notification too long');
  if (n.actionData != null && (typeof n.actionData !== 'object' || Array.isArray(n.actionData))) throw new InvalidInput('actionData must be an object');
  const { rows } = await pool.query(
    'INSERT INTO notifications (user_id, sender_id, type, title, message, action_data) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
    [toUid, caller.uid, n.type, n.title, n.message, n.actionData ?? null],
  );
  return rows[0].id;
}

export async function listNotifications(pool: Pool, caller: Caller, uid: string, limit = 50) {
  requireOwnerOrAdmin(caller, uid);
  const { rows } = await pool.query(
    'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2',
    [uid, Math.min(Math.max(limit, 1), 200)],
  );
  return rows;
}

export async function markNotificationRead(pool: Pool, caller: Caller, uid: string, id: string): Promise<void> {
  requireOwnerOrAdmin(caller, uid);
  await pool.query('UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2', [id, uid]);
}

export async function deleteNotification(pool: Pool, caller: Caller, uid: string, id: string): Promise<void> {
  requireOwnerOrAdmin(caller, uid);
  await pool.query('DELETE FROM notifications WHERE id = $1 AND user_id = $2', [id, uid]);
}
