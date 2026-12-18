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

export type FriendshipRequestResult = 'sent' | 'accepted' | 'already_friends' | 'pending' | 'you_blocked';

/**
 * What the app's "Add friend" button does, in one transaction:
 * already friends or you blocked them: nothing changes; they already asked you: that request is
 * accepted; your own request is still waiting: nothing changes; an old answered request of yours
 * is replaced by a fresh one; otherwise a new request is sent.
 */
export async function requestFriendship(pool: Pool, caller: Caller, toUid: string): Promise<FriendshipRequestResult> {
  if (caller.isRestricted) throw new AccessDenied('account restricted');
  if (toUid === caller.uid) throw new InvalidInput('cannot send a request to yourself');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // The app creates the caller's own row once per page load (PUT /me). If that row was removed
    // while the page stayed open, the request below would fail on the sender's foreign key and
    // the player would be told the other person "has not joined". The caller is a verified
    // signed-in player, so their row is made here when it is missing, as PUT /me would.
    await client.query('INSERT INTO users (uid) VALUES ($1) ON CONFLICT (uid) DO NOTHING', [caller.uid]);
    if (!(await userExists(client, toUid))) throw new InvalidInput('player not found');
    if (await isBlockedBy(client, toUid, caller.uid)) throw new AccessDenied();
    const friends = await client.query('SELECT 1 FROM friendships WHERE user_id = $1 AND friend_id = $2', [caller.uid, toUid]);
    let result: FriendshipRequestResult;
    if ((friends.rowCount ?? 0) > 0) {
      result = 'already_friends';
    } else if (await isBlockedBy(client, caller.uid, toUid)) {
      result = 'you_blocked';
    } else {
      // Lock both directions so two players adding each other at once end up as friends once.
      const { rows } = await client.query(
        'SELECT id, from_uid, status FROM friend_requests WHERE (from_uid = $1 AND to_uid = $2) OR (from_uid = $2 AND to_uid = $1) FOR UPDATE',
        [caller.uid, toUid],
      );
      const theirs = rows.find((r) => r.from_uid === toUid);
      const mine = rows.find((r) => r.from_uid === caller.uid);
      if (theirs?.status === 'pending') {
        await client.query("UPDATE friend_requests SET status = 'accepted', updated_at = now() WHERE id = $1", [theirs.id]);
        await client.query(
          'INSERT INTO friendships (user_id, friend_id) VALUES ($1, $2), ($2, $1) ON CONFLICT DO NOTHING',
          [caller.uid, toUid],
        );
        result = 'accepted';
      } else if (mine?.status === 'pending') {
        result = 'pending';
      } else {
        if (mine) await client.query('DELETE FROM friend_requests WHERE id = $1', [mine.id]);
        await client.query(
          "INSERT INTO friend_requests (id, from_uid, to_uid, status) VALUES ($1, $2, $3, 'pending')",
          [`${caller.uid}_${toUid}`, caller.uid, toUid],
        );
        result = 'sent';
      }
    }
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Only the receiver answers, and only a pending request. Accepting writes both friendship rows. Returns the sender. */
export async function answerFriendRequest(pool: Pool, caller: Caller, requestId: string, accept: boolean): Promise<string> {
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
    return req.from_uid as string;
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

/** The caller's own requests, sent and received, with the names the request list shows. */
export async function listFriendRequests(pool: Pool, caller: Caller) {
  const { rows } = await pool.query(
    `SELECT r.id, r.from_uid, r.to_uid, r.status, r.created_at,
            fu.display_name AS from_name, fu.username AS from_username, fu.photo_url AS from_photo,
            fu.elo_rapid AS from_elo, fu.profile->>'honorRank' AS from_honor_rank,
            tu.display_name AS to_name, tu.username AS to_username
       FROM friend_requests r
       JOIN users fu ON fu.uid = r.from_uid
       JOIN users tu ON tu.uid = r.to_uid
      WHERE r.from_uid = $1 OR r.to_uid = $1
      ORDER BY r.created_at DESC LIMIT 200`,
    [caller.uid],
  );
  return rows;
}

// ---------- Friendships ----------

export async function listFriends(pool: Pool, caller: Caller, uid: string) {
  requireOwnerOrAdmin(caller, uid);
  // The friend's public card. elo_rapid stands in for the app's single rating until ratings are split by mode.
  const { rows } = await pool.query(
    `SELECT f.friend_id, f.added_at, u.display_name, u.username, u.photo_url, u.elo_rapid AS elo,
            u.respect_points, u.is_public, u.presence, s.role,
            u.profile->>'honorRank' AS honor_rank, u.profile->>'rankBadge' AS rank_badge,
            u.profile->>'badgeNumber' AS badge_number
       FROM friendships f
       JOIN users u ON u.uid = f.friend_id
       LEFT JOIN staff s ON s.uid = u.uid
      WHERE f.user_id = $1
      ORDER BY f.added_at DESC`,
    [uid],
  );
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
  // Blocking also ends any friendship and pending request between the two, in one step.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO blocks (user_id, blocked_uid) VALUES ($1, $2) ON CONFLICT DO NOTHING', [caller.uid, blockedUid]);
    await client.query(
      'DELETE FROM friendships WHERE (user_id = $1 AND friend_id = $2) OR (user_id = $2 AND friend_id = $1)',
      [caller.uid, blockedUid],
    );
    await client.query(
      'DELETE FROM friend_requests WHERE (from_uid = $1 AND to_uid = $2) OR (from_uid = $2 AND to_uid = $1)',
      [caller.uid, blockedUid],
    );
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function unblockPlayer(pool: Pool, caller: Caller, blockedUid: string): Promise<void> {
  await pool.query('DELETE FROM blocks WHERE user_id = $1 AND blocked_uid = $2', [caller.uid, blockedUid]);
}

export async function listBlocks(pool: Pool, caller: Caller, uid: string) {
  requireOwnerOrAdmin(caller, uid);
  const { rows } = await pool.query(
    'SELECT b.blocked_uid, b.created_at, u.display_name FROM blocks b LEFT JOIN users u ON u.uid = b.blocked_uid WHERE b.user_id = $1',
    [uid],
  );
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

/** Records a challenge or room-invite answer on a notification, and marks it read. */
export async function answerNotification(pool: Pool, caller: Caller, uid: string, id: string, status: 'accepted' | 'declined'): Promise<boolean> {
  requireOwnerOrAdmin(caller, uid);
  const { rowCount } = await pool.query(
    `UPDATE notifications
        SET action_data = jsonb_set(COALESCE(action_data, '{}'::jsonb), '{status}', to_jsonb($3::text)),
            is_read = true
      WHERE id = $1 AND user_id = $2 AND action_data IS NOT NULL`,
    [id, uid, status],
  );
  return (rowCount ?? 0) > 0;
}

export async function deleteNotification(pool: Pool, caller: Caller, uid: string, id: string): Promise<void> {
  requireOwnerOrAdmin(caller, uid);
  await pool.query('DELETE FROM notifications WHERE id = $1 AND user_id = $2', [id, uid]);
}
