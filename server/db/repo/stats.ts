/**
 * Ratings, respect and game counters, and the leaderboards built from them.
 *
 * A player changes only their own stats, by a small step per finished game, with the same limits
 * firestore.rules enforced (isValidStatUpdate): at most one write every 5 seconds, rating and
 * respect by at most 50, each counter by at most 1, and a rating change only together with exactly
 * one more game that is a win, loss or draw (never down for a win, never up for a loss).
 * The app has one rating; all three rating columns move together so every reader agrees.
 */
import type { Pool } from 'pg';
import { type Caller, InvalidInput } from './access';
import { getHonorRank } from '../../../src/utils/respectSystem';

export class TooSoon extends Error {
  constructor() { super('stats were updated less than 5 seconds ago'); this.name = 'TooSoon'; }
}
export class NotFound extends Error {
  constructor(what: string) { super(`${what} not found`); this.name = 'NotFound'; }
}

export interface StatDelta {
  elo?: number; respectPoints?: number; wins?: number; losses?: number; draws?: number;
  gamesPlayed?: number; executions?: number; merciesGranted?: number;
}

const LIMITS: Record<keyof StatDelta, [number, number]> = {
  elo: [-50, 50], respectPoints: [-50, 50], wins: [0, 1], losses: [0, 1], draws: [0, 1],
  gamesPlayed: [0, 1], executions: [0, 1], merciesGranted: [0, 1],
};

/** Reads a delta from untrusted input; every field must be a whole number within its limit. */
export function parseStatDelta(input: unknown): Required<StatDelta> {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out = {} as Required<StatDelta>;
  for (const key of Object.keys(LIMITS) as (keyof StatDelta)[]) {
    const v = src[key] ?? 0;
    const [lo, hi] = LIMITS[key];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi) {
      throw new InvalidInput(`${key} must be a whole number from ${lo} to ${hi}`);
    }
    out[key] = v;
  }
  const { elo, wins: w, losses: l, draws: d, gamesPlayed: g } = out;
  const noGame = g === 0 && w === 0 && l === 0 && d === 0 && elo === 0;
  const oneGame = g === 1 && w + l + d === 1 && (w === 0 || elo >= 0) && (l === 0 || elo <= 0);
  if (!noGame && !oneGame) throw new InvalidInput('a rating change must come with exactly one finished game');
  // The rating and the win/loss record are saved only by the game server (server/ratings);
  // a player's own step may carry Respect and the Execute/Spare counters, nothing else.
  if (!noGame) throw new InvalidInput('the rating and record are saved by the game server');
  return out;
}

export interface OwnStats {
  elo: number; respectPoints: number; wins: number; losses: number; draws: number;
  gamesPlayed: number; executions: number; merciesGranted: number; honorRank: string; rankBadge: string;
}

const STAT_COLUMNS = `elo_rapid AS elo, respect_points, wins, losses, draws, games_played, executions, mercies_granted`;

function toOwnStats(r: Record<string, number>): OwnStats {
  const rank = getHonorRank(r.respect_points);
  return {
    elo: r.elo, respectPoints: r.respect_points, wins: r.wins, losses: r.losses, draws: r.draws,
    gamesPlayed: r.games_played, executions: r.executions, merciesGranted: r.mercies_granted,
    honorRank: rank.title, rankBadge: rank.badge,
  };
}

export async function getOwnStats(pool: Pool, caller: Caller): Promise<OwnStats> {
  const { rows } = await pool.query(`SELECT ${STAT_COLUMNS} FROM users WHERE uid = $1`, [caller.uid]);
  if (!rows[0]) throw new NotFound('player');
  return toOwnStats(rows[0]);
}

/** Applies one step to the caller's own stats and returns the new values. */
export async function applyOwnStats(pool: Pool, caller: Caller, input: unknown): Promise<OwnStats> {
  const d = parseStatDelta(input);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const { rows } = await c.query(
      `SELECT ${STAT_COLUMNS}, stats_updated_at > now() - interval '5 seconds' AS too_soon
         FROM users WHERE uid = $1 FOR UPDATE`,
      [caller.uid],
    );
    const cur = rows[0];
    if (!cur) throw new NotFound('player');
    const changes = Object.values(d).some((v) => v !== 0);
    if (!changes) { await c.query('ROLLBACK'); return toOwnStats(cur); }
    if (cur.too_soon) throw new TooSoon();
    const elo = Math.max(100, cur.elo + d.elo);
    const respect = Math.max(0, cur.respect_points + d.respectPoints);
    const rank = getHonorRank(respect);
    const updated = await c.query(
      `UPDATE users SET
         elo_blitz = $2, elo_rapid = $2, elo_bullet = $2, respect_points = $3,
         wins = wins + $4, losses = losses + $5, draws = draws + $6, games_played = games_played + $7,
         executions = executions + $8, mercies_granted = mercies_granted + $9,
         profile = profile || jsonb_build_object('honorRank', $10::text, 'rankBadge', $11::text),
         stats_updated_at = now(), updated_at = now()
       WHERE uid = $1
       RETURNING ${STAT_COLUMNS}`,
      [caller.uid, elo, respect, d.wins, d.losses, d.draws, d.gamesPlayed, d.executions, d.merciesGranted,
        rank.title, rank.badge],
    );
    await c.query('COMMIT');
    return toOwnStats(updated.rows[0]);
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export type BoardSort = 'elo' | 'respect';

/**
 * Top public players, in the same field names as a Firestore user document so the app's row
 * builder reads them unchanged. Rating boards list only players with at least one game.
 */
export async function listLeaderboard(pool: Pool, sort: BoardSort, limit: number) {
  const cap = Math.min(Math.max(Math.trunc(limit) || 0, 1), 220);
  const order = sort === 'elo' ? 'elo_rapid' : 'respect_points';
  const { rows } = await pool.query(
    `SELECT uid, display_name AS "displayName", username, photo_url AS "photoURL", country, flag,
            elo_rapid AS elo, respect_points AS "respectPoints", wins, losses, draws,
            games_played AS "gamesPlayed", executions, mercies_granted AS "merciesGranted",
            profile->>'honorRank' AS "honorRank", is_public AS "isPublic"
       FROM users
      WHERE NOT is_guest AND is_public AND uid NOT LIKE 'gm\\_%'
        ${sort === 'elo' ? 'AND games_played > 0' : ''}
      ORDER BY ${order} DESC, (uid COLLATE "C")  -- ties in byte order, like Firestore
      LIMIT $1`,
    [cap],
  );
  return rows;
}

/** 1-based place of a score on a board; ties share the better place. */
export async function rankForScore(pool: Pool, sort: BoardSort, score: number): Promise<number> {
  if (!Number.isFinite(score)) throw new InvalidInput('score must be a number');
  const col = sort === 'elo' ? 'elo_rapid' : 'respect_points';
  const { rows } = await pool.query(
    `SELECT count(*)::int AS ahead FROM users
      WHERE NOT is_guest AND is_public AND uid NOT LIKE 'gm\\_%' AND ${col} > $1
        ${sort === 'elo' ? 'AND games_played > 0' : ''}`,
    [score],
  );
  return rows[0].ahead + 1;
}
