/**
 * Phase 6: copies the social data (and, since games moved, players' game history) from Firestore into Postgres.
 *
 * - Safe to run again: every write is an upsert keyed by the Firestore id.
 * - Resumable: after each page the position is saved in copy_progress, so a copy stopped by the
 *   Firestore daily quota (or a restart) continues where it stopped.
 * - Only one copy runs at a time (a Postgres advisory lock).
 * - Emails are not copied. Staff roles come from the staff collection, which only the super admin
 *   can write; role "none" removes a role.
 *
 * The Firestore side is behind the small CopySource interface, so tests use a fake source.
 */
import type { Pool, PoolClient } from 'pg';

export const STAGES = ['users', 'friends', 'blocked', 'friend_requests', 'notifications', 'direct_chats', 'dm_messages', 'game_logs', 'staff'] as const;
export type Stage = (typeof STAGES)[number];

export interface SourceDoc {
  /** Full Firestore path, e.g. "users/abc/friends/def". */
  path: string;
  data: Record<string, unknown>;
}

export interface CopySource {
  /** Up to `size` documents of the stage, in a fixed order, after the `after` cursor (a path). */
  page(stage: Stage, after: string | null, size: number): Promise<SourceDoc[]>;
}

export type CopyLog = (line: string) => void;

export interface CopySummary {
  status: 'finished' | 'stopped-quota' | 'busy' | 'nothing-to-do';
  stages: Record<string, { copied: number; skipped: number; done: boolean }>;
}

// ---------- small value helpers ----------

const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
const int = (v: unknown, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number.parseInt(String(v ?? ''), 10);
  // Postgres "integer" is 32-bit: a value outside that range would fail the whole page (SQLSTATE 22003).
  return Number.isFinite(n) && Math.abs(n) <= 2147483647 ? Math.round(n) : fallback;
};
const ts = (v: unknown): string | null => {
  if (v && typeof v === 'object' && typeof (v as { toDate?: unknown }).toDate === 'function') {
    return ((v as { toDate: () => Date }).toDate()).toISOString();
  }
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const segs = (path: string) => path.split('/');

export function isQuotaError(e: unknown): boolean {
  const err = e as { code?: unknown; message?: unknown };
  return err?.code === 8 || err?.code === 'resource-exhausted' || /RESOURCE_EXHAUSTED|quota/i.test(String(err?.message ?? ''));
}

// ---------- writers: one page of one stage, inside a transaction ----------

type Writer = (c: PoolClient, docs: SourceDoc[]) => Promise<{ copied: number; skipped: number }>;

const USERNAME = /^[a-z0-9_]{3,20}$/;

const writeUsers: Writer = async (c, docs) => {
  let copied = 0, skipped = 0;
  for (const { path, data: d } of docs) {
    const s = segs(path);
    const uid = s[1];
    if (s.length !== 2 || s[0] !== 'users' || !uid || d.isSample === true || uid.startsWith('gm_')) { skipped++; continue; }
    const elo = int(d.elo, 800);
    const presence = obj(d.presence) ?? {};
    const profile: Record<string, unknown> = {};
    for (const k of ['honorRank', 'rankBadge', 'badgeNumber', 'customBadge', 'customStatus']) if (d[k] != null) profile[k] = d[k];
    await c.query(
      `INSERT INTO users (uid, display_name, photo_url, country, flag, is_public, is_guest,
                          elo_blitz, elo_rapid, elo_bullet, respect_points, games_played, wins, losses, draws,
                          executions, mercies_granted, presence, profile, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8,$8,$9,$10,$11,$12,$13,$17,$18,$14,$15,COALESCE($16::timestamptz, now()))
       ON CONFLICT (uid) DO UPDATE SET
         display_name = EXCLUDED.display_name, photo_url = EXCLUDED.photo_url, country = EXCLUDED.country,
         flag = EXCLUDED.flag, is_public = EXCLUDED.is_public, is_guest = EXCLUDED.is_guest,
         presence = EXCLUDED.presence, profile = users.profile || EXCLUDED.profile, updated_at = now()`,
      [uid, str(d.displayName, 60), str(d.photoURL, 2048), str(d.country, 60), str(d.flag, 16),
       d.isPublic !== false, d.isGuest === true, elo, int(d.respectPoints, 100), int(d.gamesPlayed, 0),
       int(d.wins, 0), int(d.losses, 0), int(d.draws, 0), presence, profile, ts(d.createdAt),
       int(d.executions, 0), int(d.merciesGranted, 0)],
    );
    // Stats: copied until the player's first game on Postgres; after that Postgres owns them.
    await c.query(
      `UPDATE users SET elo_blitz = $2, elo_rapid = $2, elo_bullet = $2, respect_points = $3, games_played = $4,
              wins = $5, losses = $6, draws = $7, executions = $8, mercies_granted = $9
        WHERE uid = $1 AND stats_updated_at IS NULL`,
      [uid, elo, int(d.respectPoints, 100), int(d.gamesPlayed, 0), int(d.wins, 0), int(d.losses, 0),
       int(d.draws, 0), int(d.executions, 0), int(d.merciesGranted, 0)],
    );
    // A username is kept only if nobody else holds it already.
    const name = typeof d.username === 'string' ? d.username.trim().toLowerCase() : '';
    if (USERNAME.test(name)) {
      await c.query('INSERT INTO usernames (name, uid) VALUES ($1, $2) ON CONFLICT DO NOTHING', [name, uid]);
      await c.query(
        `UPDATE users SET username = $1
          WHERE uid = $2 AND EXISTS (SELECT 1 FROM usernames WHERE name = $1 AND uid = $2)
            AND NOT EXISTS (SELECT 1 FROM users WHERE username = $1 AND uid <> $2)`,
        [name, uid],
      );
    }
    copied++;
  }
  return { copied, skipped };
};

/** users/{a}/{sub}/{b} → a pair, when both players were copied. */
function pairWriter(sub: 'friends' | 'blocked', sql: string): Writer {
  return async (c, docs) => {
    let copied = 0, skipped = 0;
    for (const { path, data: d } of docs) {
      const s = segs(path);
      if (s.length !== 4 || s[0] !== 'users' || s[2] !== sub || s[1] === s[3]) { skipped++; continue; }
      const at = ts(sub === 'friends' ? d.addedAt : d.blockedAt);
      const r = await c.query(sql, [s[1], s[3], at]);
      if (r.rowCount) copied++; else skipped++;
    }
    return { copied, skipped };
  };
}

const writeFriends = pairWriter('friends',
  `INSERT INTO friendships (user_id, friend_id, added_at)
   SELECT $1, $2, COALESCE($3::timestamptz, now())
    WHERE EXISTS (SELECT 1 FROM users WHERE uid = $1) AND EXISTS (SELECT 1 FROM users WHERE uid = $2)
   ON CONFLICT DO NOTHING`);

const writeBlocked = pairWriter('blocked',
  `INSERT INTO blocks (user_id, blocked_uid, created_at)
   SELECT $1, $2, COALESCE($3::timestamptz, now())
    WHERE EXISTS (SELECT 1 FROM users WHERE uid = $1) AND EXISTS (SELECT 1 FROM users WHERE uid = $2)
   ON CONFLICT DO NOTHING`);

const writeRequests: Writer = async (c, docs) => {
  let copied = 0, skipped = 0;
  for (const { path, data: d } of docs) {
    const s = segs(path);
    const from = str(d.fromUserId, 128), to = str(d.toUserId, 128);
    const status = typeof d.status === 'string' ? d.status : '';
    if (s.length !== 2 || s[0] !== 'friend_requests' || !from || !to || from === to || !['pending', 'accepted', 'declined'].includes(status)) {
      skipped++; continue;
    }
    const r = await c.query(
      `INSERT INTO friend_requests (id, from_uid, to_uid, status, created_at, updated_at)
       SELECT $1, $2, $3, $4, COALESCE($5::timestamptz, now()), COALESCE($6::timestamptz, $5::timestamptz, now())
        WHERE EXISTS (SELECT 1 FROM users WHERE uid = $2) AND EXISTS (SELECT 1 FROM users WHERE uid = $3)
       ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, updated_at = EXCLUDED.updated_at`,
      [`${from}_${to}`, from, to, status, ts(d.createdAt), ts(d.updatedAt)],
    );
    if (r.rowCount) copied++; else skipped++;
  }
  return { copied, skipped };
};

const writeNotifications: Writer = async (c, docs) => {
  let copied = 0, skipped = 0;
  for (const { path, data: d } of docs) {
    const s = segs(path);
    const type = str(d.type, 40), title = str(d.title, 200) ?? '', message = str(d.message, 1000) ?? '';
    if (s.length !== 4 || s[0] !== 'users' || s[2] !== 'notifications' || !type) { skipped++; continue; }
    const action = obj(d.actionData);
    const sender = str(d.senderId, 128) ?? str(action?.challengerId, 128);
    const r = await c.query(
      `INSERT INTO notifications (user_id, sender_id, type, title, message, action_data, is_read, created_at, legacy_id)
       SELECT $1, (SELECT uid FROM users WHERE uid = $2), $3, $4, $5, $6, $7, COALESCE($8::timestamptz, now()), $9
        WHERE EXISTS (SELECT 1 FROM users WHERE uid = $1)
       ON CONFLICT (legacy_id) DO UPDATE SET is_read = EXCLUDED.is_read, action_data = EXCLUDED.action_data`,
      [s[1], sender, type, title, message, action, d.isRead === true, ts(d.createdAt), `${s[1]}/${s[3]}`],
    );
    if (r.rowCount) copied++; else skipped++;
  }
  return { copied, skipped };
};

/** "a_b" with a < b and both players copied → the chat row exists afterwards. */
async function ensureChat(c: PoolClient, chatId: string, at: string | null): Promise<boolean> {
  const p = chatId.split('_');
  if (p.length !== 2 || !p[0] || !p[1]) return false;
  // Byte order, the same order the table's constraint uses and the app builds chat ids with.
  await c.query(
    `INSERT INTO direct_chats (id, user_a, user_b, updated_at)
     SELECT $1, $2, $3, COALESCE($4::timestamptz, now())
      WHERE ($2::text COLLATE "C") < ($3::text COLLATE "C")
        AND EXISTS (SELECT 1 FROM users WHERE uid = $2) AND EXISTS (SELECT 1 FROM users WHERE uid = $3)
     ON CONFLICT (id) DO UPDATE SET updated_at = GREATEST(direct_chats.updated_at, EXCLUDED.updated_at)`,
    [chatId, p[0], p[1], at],
  );
  return ((await c.query('SELECT 1 FROM direct_chats WHERE id = $1', [chatId])).rowCount ?? 0) > 0;
}

const writeChats: Writer = async (c, docs) => {
  let copied = 0, skipped = 0;
  for (const { path, data: d } of docs) {
    const s = segs(path);
    if (s.length !== 2 || s[0] !== 'direct_messages' || !(await ensureChat(c, s[1], ts(d.lastMessageTime)))) { skipped++; continue; }
    // Read markers: lastRead_<uid> fields, kept only for the chat's two players.
    for (const uid of s[1].split('_')) {
      const at = ts(d[`lastRead_${uid}`]);
      if (!at) continue;
      await c.query(
        `INSERT INTO direct_chat_reads (chat_id, uid, read_at) VALUES ($1, $2, $3)
         ON CONFLICT (chat_id, uid) DO UPDATE SET read_at = GREATEST(direct_chat_reads.read_at, EXCLUDED.read_at)`,
        [s[1], uid, at],
      );
    }
    copied++;
  }
  return { copied, skipped };
};

const KINDS = new Set(['text', 'quick', 'voice', 'challenge']);

const writeMessages: Writer = async (c, docs) => {
  let copied = 0, skipped = 0;
  for (const { path, data: d } of docs) {
    const s = segs(path);
    const sender = str(d.senderId, 128);
    if (s.length !== 4 || s[0] !== 'direct_messages' || s[2] !== 'messages' || !sender || !s[1].split('_').includes(sender)) {
      skipped++; continue;
    }
    const at = ts(d.createdAt);
    if (!(await ensureChat(c, s[1], at))) { skipped++; continue; }
    const kind = typeof d.type === 'string' && KINDS.has(d.type) ? d.type : 'text';
    const audio = typeof d.audio === 'string' && d.audio.length <= 400_000 ? d.audio : null;
    await c.query(
      `INSERT INTO dm_messages (chat_id, sender_id, sender_name, text, kind, audio, audio_ms, challenge_data,
                                sender_avatar, sender_badge, created_at, legacy_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11::timestamptz, now()),$12)
       ON CONFLICT (legacy_id) DO UPDATE SET challenge_data = EXCLUDED.challenge_data`,
      [s[1], sender, str(d.senderName, 60), typeof d.text === 'string' ? d.text.slice(0, 2000) : '', kind, audio,
       d.audioMs == null ? null : int(d.audioMs, 0), obj(d.challengeData), str(d.senderAvatar, 2048), str(d.senderBadge, 20),
       at, `${s[1]}/${s[3]}`],
    );
    copied++;
  }
  return { copied, skipped };
};

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const intOrNull = (v: unknown): number | null => (num(v) === null ? null : int(v, 0));

const writeGameLogs: Writer = async (c, docs) => {
  let copied = 0, skipped = 0;
  for (const { path, data: d } of docs) {
    const s = segs(path);
    const owner = str(d.userId, 128), at = ts(d.date);
    if (s.length !== 2 || s[0] !== 'game_logs' || !owner || !at) { skipped++; continue; }
    // The app writes 'w' / 'b'.
    const color = d.playerColor === 'w' || d.playerColor === 'white' ? 'w' : d.playerColor === 'b' || d.playerColor === 'black' ? 'b' : null;
    const accuracy = num(d.accuracy);
    const r = await c.query(
      `INSERT INTO game_logs (id, user_id, date, mode, opponent_name, opponent_elo, player_color, result, reason,
          moves_count, time_control_name, pgn, final_fen, respect_change, elo_change, accuracy)
       SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16
        WHERE EXISTS (SELECT 1 FROM users WHERE uid = $2)
       ON CONFLICT (id) DO NOTHING`,
      [s[1].slice(0, 128), owner, at, str(d.mode, 40), str(d.opponentName, 100), intOrNull(d.opponentElo), color,
       str(d.result, 40), str(d.reason, 200), intOrNull(d.movesCount), str(d.timeControlName, 60),
       typeof d.pgn === 'string' ? d.pgn.slice(0, 20000) : null, str(d.finalFen, 120), intOrNull(d.respectChange),
       intOrNull(d.eloChange), accuracy !== null && accuracy >= 0 && accuracy <= 100 ? accuracy : null],
    );
    if (r.rowCount) copied++; else skipped++;
  }
  return { copied, skipped };
};

const STAFF_ROLES = new Set(['developer', 'admin', 'moderator']);

const writeStaff: Writer = async (c, docs) => {
  let copied = 0, skipped = 0;
  for (const { path, data: d } of docs) {
    const s = segs(path);
    if (s.length !== 2 || s[0] !== 'staff') { skipped++; continue; }
    if (d.role === 'none') {
      await c.query('DELETE FROM staff WHERE uid = $1', [s[1]]);
      copied++;
      continue;
    }
    if (typeof d.role !== 'string' || !STAFF_ROLES.has(d.role)) { skipped++; continue; }
    const r = await c.query(
      `INSERT INTO staff (uid, role, display_name, granted_by, granted_at)
       SELECT $1, $2, $3, $4, COALESCE($5::timestamptz, now())
        WHERE EXISTS (SELECT 1 FROM users WHERE uid = $1)
       ON CONFLICT (uid) DO UPDATE SET role = EXCLUDED.role, display_name = EXCLUDED.display_name`,
      [s[1], d.role, str(d.displayName, 60), str(d.grantedBy, 128) ?? 'firestore-copy', ts(d.grantedAt)],
    );
    if (r.rowCount) copied++; else skipped++;
  }
  return { copied, skipped };
};

const WRITERS: Record<Stage, Writer> = {
  users: writeUsers,
  friends: writeFriends,
  blocked: writeBlocked,
  friend_requests: writeRequests,
  notifications: writeNotifications,
  direct_chats: writeChats,
  dm_messages: writeMessages,
  game_logs: writeGameLogs,
  staff: writeStaff,
};

// ---------- the run ----------

const LOCK_KEY = 0x63686b73; // "chks"

/**
 * Runs (or resumes) the copy. `label` "1" resumes; any other label starts one full re-copy
 * the first time it is seen (used for the catch-up copy just before the switch).
 */
export async function runCopy(pool: Pool, source: CopySource, opts: { label: string; pageSize?: number; log?: CopyLog }): Promise<CopySummary> {
  const log = opts.log ?? ((l) => console.log(l));
  const size = Math.min(Math.max(opts.pageSize ?? 300, 1), 500);
  const lock = await pool.connect();
  const summary: CopySummary = { status: 'finished', stages: {} };
  try {
    if (!(await lock.query('SELECT pg_try_advisory_lock($1) AS ok', [LOCK_KEY])).rows[0].ok) {
      log('[copy] another copy is already running; skipping');
      return { ...summary, status: 'busy' };
    }
    try {
      if (opts.label !== '1') {
        const fresh = await pool.query('INSERT INTO copy_runs (label) VALUES ($1) ON CONFLICT DO NOTHING', [opts.label]);
        if (fresh.rowCount) {
          await pool.query('DELETE FROM copy_progress');
          log(`[copy] "${opts.label}": starting a full re-copy`);
        }
      }
      let didWork = false;
      for (const stage of STAGES) {
        const row = (await pool.query('SELECT cursor, copied, skipped, done FROM copy_progress WHERE stage = $1', [stage])).rows[0];
        let cursor: string | null = row?.cursor ?? null;
        let copied: number = row?.copied ?? 0;
        let skipped: number = row?.skipped ?? 0;
        if (row?.done) { summary.stages[stage] = { copied, skipped, done: true }; continue; }
        didWork = true;
        for (;;) {
          let docs: SourceDoc[];
          try {
            docs = await source.page(stage, cursor, size);
          } catch (e) {
            if (isQuotaError(e)) {
              summary.stages[stage] = { copied, skipped, done: false };
              log(`[copy] Firestore daily quota reached during "${stage}". Progress is saved; it resumes on the next start.`);
              return { ...summary, status: 'stopped-quota' };
            }
            throw e;
          }
          const done = docs.length < size;
          const c = await pool.connect();
          try {
            await c.query('BEGIN');
            const r = docs.length ? await WRITERS[stage](c, docs) : { copied: 0, skipped: 0 };
            copied += r.copied;
            skipped += r.skipped;
            if (docs.length) cursor = docs[docs.length - 1].path;
            await c.query(
              `INSERT INTO copy_progress (stage, cursor, copied, skipped, done, updated_at) VALUES ($1,$2,$3,$4,$5, now())
               ON CONFLICT (stage) DO UPDATE SET cursor = $2, copied = $3, skipped = $4, done = $5, updated_at = now()`,
              [stage, cursor, copied, skipped, done],
            );
            await c.query('COMMIT');
          } catch (e) {
            await c.query('ROLLBACK').catch(() => {});
            throw e;
          } finally {
            c.release();
          }
          if (done) break;
          log(`[copy] ${stage}: ${copied} copied, ${skipped} skipped so far`);
        }
        summary.stages[stage] = { copied, skipped, done: true };
        log(`[copy] ${stage}: done (${copied} copied, ${skipped} skipped)`);
      }
      if (opts.label !== '1') await pool.query('UPDATE copy_runs SET finished_at = now() WHERE label = $1', [opts.label]);
      if (!didWork) { log('[copy] everything is already copied; nothing to do'); return { ...summary, status: 'nothing-to-do' }; }
      log('[copy] finished: ' + STAGES.map((s) => `${s} ${summary.stages[s]?.copied ?? 0}`).join(', '));
      return summary;
    } finally {
      await lock.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
    }
  } finally {
    lock.release();
  }
}
