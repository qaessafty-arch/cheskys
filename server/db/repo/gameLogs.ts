import type { Pool } from 'pg';
import { type Caller, requireOwnerOrAdmin } from './access';

export interface GameLogInput {
  id: string;
  userId: string;
  date: Date;
  mode?: string;
  opponentName?: string;
  opponentElo?: number;
  playerColor?: 'white' | 'black';
  result?: string;
  reason?: string;
  movesCount?: number;
  timeControlName?: string;
  pgn?: string;
  finalFen?: string;
  respectChange?: number;
  eloChange?: number;
  accuracy?: number;
}

/** firestore.rules: create if isOwnerOf(userId). Players write only their own history. */
export async function saveGameLog(pool: Pool, caller: Caller, log: GameLogInput): Promise<void> {
  requireOwnerOrAdmin(caller, log.userId);
  await pool.query(
    `INSERT INTO game_logs (id, user_id, date, mode, opponent_name, opponent_elo, player_color, result, reason,
        moves_count, time_control_name, pgn, final_fen, respect_change, elo_change, accuracy)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
     ON CONFLICT (id) DO NOTHING`,
    [log.id, log.userId, log.date, log.mode ?? null, log.opponentName ?? null, log.opponentElo ?? null,
      log.playerColor ?? null, log.result ?? null, log.reason ?? null, log.movesCount ?? null,
      log.timeControlName ?? null, log.pgn ?? null, log.finalFen ?? null, log.respectChange ?? null,
      log.eloChange ?? null, log.accuracy ?? null],
  );
}

/** firestore.rules: read if isOwnerOf(userId). Newest first, bounded page. */
export async function listGameLogs(pool: Pool, caller: Caller, uid: string, limit = 100) {
  requireOwnerOrAdmin(caller, uid);
  const { rows } = await pool.query(
    'SELECT * FROM game_logs WHERE user_id = $1 ORDER BY date DESC LIMIT $2',
    [uid, Math.min(Math.max(limit, 1), 500)],
  );
  return rows;
}

/** firestore.rules: delete if isOwnerOf(userId); update never allowed. */
export async function deleteGameLog(pool: Pool, caller: Caller, uid: string, logId: string): Promise<boolean> {
  requireOwnerOrAdmin(caller, uid);
  const r = await pool.query('DELETE FROM game_logs WHERE id = $1 AND user_id = $2', [logId, uid]);
  return (r.rowCount ?? 0) > 0;
}
