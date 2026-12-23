/**
 * Deleting a player's account: everything stored about them goes, except what other players
 * or the law need, which is kept without their name.
 *
 * Deleted:  profile (users/{uid} and its sub-collections: private contact, friends, ...),
 *           uploaded profile picture (avatar_images/{uid}),
 *           username claim, Academy progress and KÛRO wallet with its ledger, friend requests,
 *           friendships on the other side, direct-message conversations, game logs, feedback,
 *           puzzles they wrote, waiting matchmaking tickets, private rooms, their sign-in.
 * Kept, without name or picture:
 *           finished online games and tournament brackets (the opponent's history),
 *           payment records (academy_topups: amounts and Stripe references only, kept for
 *           accounting and refunds; they carry no name or email).
 *
 * Runs with the Admin SDK on the server; the browser never deletes other collections itself.
 */
import type { Firestore, DocumentReference, Query } from 'firebase-admin/firestore';

export const DELETED_NAME = 'Deleted player';

export interface DeleteSummary {
  deleted: Record<string, number>;
  anonymized: Record<string, number>;
}

const BATCH = 300;

/**
 * Deletes a document and everything under it, by listing each level. Firestore's own
 * recursiveDelete uses a query over all descendants that fails on this project's database
 * ("Failed to fetch children documents", reported as code 14), so it is not used.
 */
export async function deleteTree(db: Firestore, ref: DocumentReference): Promise<void> {
  for (const sub of await ref.listCollections()) {
    for (;;) {
      const snap = await sub.limit(BATCH).get();
      // Documents that exist only as parents of deeper data are not returned by get().
      const refs = snap.empty ? await sub.listDocuments() : snap.docs.map(d => d.ref);
      if (!refs.length) break;
      for (const r of refs) await deleteTree(db, r);
      if (snap.empty) break;
    }
  }
  await ref.delete();
}

async function deleteQuery(db: Firestore, q: Query, recursive = false): Promise<number> {
  let n = 0;
  for (;;) {
    const snap = await q.limit(BATCH).get();
    if (snap.empty) return n;
    if (recursive) {
      for (const d of snap.docs) await deleteTree(db, d.ref);
    } else {
      const b = db.batch();
      snap.docs.forEach(d => b.delete(d.ref));
      await b.commit();
    }
    n += snap.size;
    if (snap.size < BATCH) return n;
  }
}

async function exists(ref: DocumentReference): Promise<boolean> {
  return (await ref.get()).exists;
}

function scrub(player: any, uid: string): any {
  if (!player || typeof player !== 'object' || player.uid !== uid) return player;
  const { photoURL: _p, avatar: _a, flag: _f, country: _c, email: _e, username: _u, ...rest } = player;
  return { ...rest, displayName: DELETED_NAME };
}

export async function deleteAccountData(db: Firestore, uid: string): Promise<DeleteSummary> {
  if (typeof uid !== 'string' || !uid || uid.includes('/')) throw new Error('bad uid');
  const deleted: Record<string, number> = {};
  const anonymized: Record<string, number> = {};
  const userRef = db.doc(`users/${uid}`);

  // Friends: remove this player from each friend's list, and the conversations with them.
  const friends = await userRef.collection('friends').get();
  let friendSides = 0, chats = 0;
  for (const f of friends.docs) {
    const other = f.id;
    if (!other || other.includes('/')) continue;
    const back = db.doc(`users/${other}/friends/${uid}`);
    if (await exists(back)) { await back.delete(); friendSides++; }
    for (const id of [`${uid}_${other}`, `${other}_${uid}`]) {
      const chat = db.doc(`direct_messages/${id}`);
      const sub = await chat.listCollections();
      if ((await exists(chat)) || sub.length) { await deleteTree(db, chat); chats++; }
    }
  }
  deleted.friendLinks = friendSides;
  deleted.directMessageChats = chats;

  // Profile (with private contact, friends, settings ...), Academy wallet and ledger,
  // and the profile picture uploaded in the app.
  for (const [name, ref] of [['profile', userRef], ['academy', db.doc(`academy/${uid}`)], ['guest', db.doc(`guests/${uid}`)], ['avatar', db.doc(`avatar_images/${uid}`)]] as const) {
    const had = (await exists(ref)) || (await ref.listCollections()).length > 0;
    if (had) await deleteTree(db, ref);
    deleted[name] = had ? 1 : 0;
  }

  deleted.usernames = await deleteQuery(db, db.collection('usernames').where('uid', '==', uid));
  deleted.friendRequestsSent = await deleteQuery(db, db.collection('friend_requests').where('fromUserId', '==', uid));
  deleted.friendRequestsReceived = await deleteQuery(db, db.collection('friend_requests').where('toUserId', '==', uid));
  deleted.gameLogs = await deleteQuery(db, db.collection('game_logs').where('userId', '==', uid));
  deleted.feedback = await deleteQuery(db, db.collection('feedbacks').where('userId', '==', uid));
  deleted.puzzles = await deleteQuery(db, db.collection('authored_puzzles').where('authorUid', '==', uid), true);
  deleted.queueTickets = await deleteQuery(db, db.collection('matchmaking_queue').where('player.uid', '==', uid));
  deleted.rooms = (await deleteQuery(db, db.collection('rooms').where('creatorId', '==', uid), true))
    + (await deleteQuery(db, db.collection('rooms').where('opponentId', '==', uid), true));

  // Online games: kept for the opponent, without this player's name or picture.
  let games = 0;
  for (const field of ['whiteId', 'blackId']) {
    const snap = await db.collection('online_matches').where(field, '==', uid).get();
    for (const d of snap.docs) {
      const data = d.data();
      const patch: Record<string, unknown> = {};
      if (data.whitePlayer?.uid === uid) patch.whitePlayer = scrub(data.whitePlayer, uid);
      if (data.blackPlayer?.uid === uid) patch.blackPlayer = scrub(data.blackPlayer, uid);
      if (Object.keys(patch).length) { await d.ref.update(patch); games++; }
    }
  }
  anonymized.onlineGames = games;

  // Tournament brackets: the seat stays, the name goes.
  let tournaments = 0;
  const ts = await db.collection('tournaments').limit(1000).get();
  for (const d of ts.docs) {
    const t = d.data();
    const players = Array.isArray(t.players) ? t.players : [];
    if (!players.some((p: any) => p?.uid === uid)) continue;
    const patch: Record<string, unknown> = { players: players.map((p: any) => scrub(p, uid)) };
    if (Array.isArray(t.matches)) {
      patch.matches = t.matches.map((m: any) => {
        if (!m || typeof m !== 'object') return m;
        const out = { ...m };
        for (const k of Object.keys(out)) out[k] = scrub(out[k], uid);
        return out;
      });
    }
    await d.ref.update(patch);
    tournaments++;
  }
  anonymized.tournaments = tournaments;

  return { deleted, anonymized };
}

/** The same for the optional PostgreSQL copy: the player's rows go; games keep their record. */
export interface PgClient { query: (sql: string, args?: unknown[]) => Promise<{ rowCount?: number | null }>; release: () => void }
export async function deleteAccountRows(pool: { connect: () => Promise<PgClient> }, uid: string): Promise<number> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('DELETE FROM feedbacks WHERE user_id = $1', [uid]);
    await c.query('DELETE FROM fair_play_games WHERE uid = $1', [uid]);
    // Live games kept in Postgres (MATCH_STORE=postgres), as deleteAccountData does in Firestore:
    // queue tickets and the player's rooms (with their chat and invites) go; games stay for the
    // opponent without this player's name or picture.
    await c.query(`DELETE FROM live_docs WHERE parent = 'matchmaking_queue' AND data->'player'->>'uid' = $1`, [uid]);
    await c.query(
      `DELETE FROM live_docs l USING live_docs r
        WHERE r.parent = 'rooms' AND (r.data->>'creatorId' = $1 OR r.data->>'opponentId' = $1)
          AND (l.path = r.path OR starts_with(l.path, r.path || '/'))`,
      [uid],
    );
    for (const seat of ['whitePlayer', 'blackPlayer']) {
      await c.query(
        `UPDATE live_docs SET data = jsonb_set(data, '{${seat}}',
            ((data->'${seat}') - 'photoURL' - 'avatar' - 'flag' - 'country' - 'email' - 'username') || jsonb_build_object('displayName', $2::text)),
          version = version + 1, updated_at = now()
        WHERE parent = 'online_matches' AND data->'${seat}'->>'uid' = $1`,
        [uid, DELETED_NAME],
      );
    }
    const r = await c.query('DELETE FROM users WHERE uid = $1', [uid]); // the rest cascades; games keep a null seat
    await c.query('COMMIT');
    return r.rowCount ?? 0;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}
