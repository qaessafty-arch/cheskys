import type { Pool } from 'pg';
import { type Caller, InvalidInput, requireOwner, requireOwnerOrStaff } from './access';

export interface PublicProfile {
  uid: string;
  displayName: string | null;
  username: string | null;
  photoURL: string | null;
  country: string | null;
  flag: string | null;
  eloBlitz: number;
  eloRapid: number;
  eloBullet: number;
  respectPoints: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  isPublic: boolean;
}

// Profile fields a player may change about themselves. Anything else (role, restriction, elo)
// is server-owned and never accepted from the client.
// Keyed by the client's camelCase name, value is the column.
const OWN_EDITABLE: Record<string, string> = {
  displayName: 'display_name',
  photoURL: 'photo_url',
  country: 'country',
  flag: 'flag',
  isPublic: 'is_public',
};

const RESERVED = /^(admin|moderator|support|null|cheskys|staff|system)$/i;

export function usernameIsValid(name: string): boolean {
  return /^[a-z0-9_]{3,20}$/.test(name) && !RESERVED.test(name);
}

/** Any signed-in account may read a public profile. Email is never in this row. */
export async function getPublicProfile(pool: Pool, uid: string): Promise<PublicProfile | null> {
  const { rows } = await pool.query(
    `SELECT uid, display_name, username, photo_url, country, flag, elo_blitz, elo_rapid, elo_bullet,
            respect_points, games_played, wins, losses, draws, is_public
       FROM users WHERE uid = $1`,
    [uid],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    uid: r.uid,
    displayName: r.display_name,
    username: r.username,
    photoURL: r.photo_url,
    country: r.country,
    flag: r.flag,
    eloBlitz: r.elo_blitz,
    eloRapid: r.elo_rapid,
    eloBullet: r.elo_bullet,
    respectPoints: r.respect_points,
    gamesPlayed: r.games_played,
    wins: r.wins,
    losses: r.losses,
    draws: r.draws,
    isPublic: r.is_public,
  };
}

/** A player updates their own display fields. Rejects unknown or server-owned keys. */
export async function updateOwnProfile(
  pool: Pool,
  caller: Caller,
  uid: string,
  patch: Record<string, unknown>,
): Promise<void> {
  requireOwner(caller, uid);
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'email') throw new InvalidInput('email is not a profile field');
    const column = OWN_EDITABLE[key];
    if (!column) throw new InvalidInput(`field not editable by the player: ${key}`);
    values.push(value);
    sets.push(`${column} = $${values.length}`);
  }
  if (sets.length === 0) return;
  values.push(uid);
  await pool.query(`UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE uid = $${values.length}`, values);
}

/** Claims a username and sets it on the profile in one transaction. */
export async function claimUsername(pool: Pool, caller: Caller, uid: string, name: string): Promise<void> {
  requireOwner(caller, uid);
  if (!usernameIsValid(name)) throw new InvalidInput('invalid username');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO usernames (name, uid) VALUES ($1, $2)', [name, uid]);
    await client.query('UPDATE users SET username = $1, updated_at = now() WHERE uid = $2', [name, uid]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Private email: the player and staff only. */
export async function getPrivateEmail(pool: Pool, caller: Caller, uid: string): Promise<string | null> {
  requireOwnerOrStaff(caller, uid);
  const { rows } = await pool.query('SELECT email FROM user_private WHERE uid = $1', [uid]);
  return rows[0]?.email ?? null;
}

/**
 * Player cards for search and suggestions: by name or @username when `q` is given, otherwise
 * the strongest players. Guest and internal accounts are left out.
 */
export async function searchDirectory(pool: Pool, q: string, limit = 60) {
  const term = q.trim().replace(/^@/, '').slice(0, 40);
  const cap = Math.min(Math.max(limit, 1), 100);
  const { rows } = await pool.query(
    `SELECT u.uid AS friend_id, u.display_name, u.username, u.photo_url, u.elo_rapid AS elo,
            u.respect_points, u.is_public, CASE WHEN u.is_public IS FALSE THEN NULL ELSE u.presence END AS presence, u.role,
            u.profile->>'honorRank' AS honor_rank, u.profile->>'rankBadge' AS rank_badge,
            u.profile->>'badgeNumber' AS badge_number
       FROM users u
      WHERE NOT u.is_guest AND u.uid NOT LIKE 'gm\_%'
        AND ($1 = '' OR u.username ILIKE $1 || '%' OR u.display_name ILIKE '%' || $1 || '%')
      ORDER BY (u.presence->>'status' = 'online') DESC, u.elo_rapid DESC
      LIMIT $2`,
    [term, cap],
  );
  return rows;
}

/**
 * Makes sure the signed-in player has a row, and keeps their display name and photo current.
 * Creates the row with server defaults (rating, respect, role) when it is missing; never changes
 * server-owned fields. Values come from the player's own Firebase profile.
 */
export async function ensureOwnUser(
  pool: Pool,
  caller: Caller,
  p: { displayName?: unknown; photoURL?: unknown },
): Promise<void> {
  const name = typeof p.displayName === 'string' ? p.displayName.trim() : '';
  const photo = typeof p.photoURL === 'string' ? p.photoURL.trim() : '';
  if (name.length > 60) throw new InvalidInput('display name must be at most 60 characters');
  if (photo.length > 2048) throw new InvalidInput('photo URL too long');
  if (photo && !/^https:\/\//.test(photo)) throw new InvalidInput('photo URL must use https');
  await pool.query(
    `INSERT INTO users (uid, display_name, photo_url) VALUES ($1, NULLIF($2, ''), NULLIF($3, ''))
     ON CONFLICT (uid) DO UPDATE SET
       display_name = COALESCE(NULLIF($2, ''), users.display_name),
       photo_url    = COALESCE(NULLIF($3, ''), users.photo_url),
       updated_at   = now()`,
    [caller.uid, name, photo],
  );
}

/**
 * The player's own "online" check-in (every few minutes while the app is open). The time is the
 * server's, so a client cannot pretend to be online later than it checked in.
 */
export async function setOwnPresence(pool: Pool, caller: Caller, status: unknown): Promise<void> {
  if (status !== 'online' && status !== 'offline' && status !== 'in-game') throw new InvalidInput('status must be online, offline or in-game');
  await pool.query(
    `UPDATE users SET presence = jsonb_build_object('status', $2::text, 'lastSeen', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'currentMatchId', NULL)
      WHERE uid = $1`,
    [caller.uid, status],
  );
}
