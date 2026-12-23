import type { Pool } from 'pg';
import type { FairPlayRecord, FairPlayStore } from '../../security/fairPlayService';

const toRecord = (r: any): FairPlayRecord => ({
  type: 'game', at: new Date(r.analysed_at).getTime(), matchId: r.match_id, uid: r.uid, color: r.color, rating: r.rating,
  stats: r.stats, verdict: r.verdict, engineScore: r.engine_score, z: r.z, reasons: r.reasons,
});

/** Fair-play results in Postgres, so they outlive a release or a restart of the game server. */
export function fairPlayStore(pool: Pool, ready: Promise<boolean> = Promise.resolve(true)): FairPlayStore {
  const query = async (sql: string, args: unknown[]) => {
    if (!(await ready)) throw new Error('database is not ready');
    return (await pool.query(sql, args)).rows;
  };
  return {
    async save(r) {
      await query(
        `INSERT INTO fair_play_games (match_id, uid, color, rating, stats, verdict, engine_score, z, reasons, analysed_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [r.matchId, r.uid, r.color, Math.round(r.rating), JSON.stringify(r.stats), r.verdict, r.engineScore, r.z,
          JSON.stringify(r.reasons), new Date(r.at)],
      );
    },
    /** A player's latest games, oldest first. */
    async recent(uid, limit) {
      const rows = await query('SELECT * FROM fair_play_games WHERE uid = $1 ORDER BY analysed_at DESC, id DESC LIMIT $2', [uid, limit]);
      return rows.map(toRecord).reverse();
    },
    /** Games marked for review, newest first. */
    async flagged(limit) {
      const rows = await query(`SELECT * FROM fair_play_games WHERE verdict = 'review' ORDER BY analysed_at DESC, id DESC LIMIT $1`, [limit]);
      return rows.map(toRecord);
    },
  };
}
