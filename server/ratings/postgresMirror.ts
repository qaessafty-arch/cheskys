/**
 * Step 1 of leaving Firestore (docs/operations/firestore-exit-plan.md): after an online result is
 * saved to Firestore, the same numbers are written to Postgres. Firestore stays the source of
 * truth; Postgres gets absolute values (not increments), so writing twice changes nothing.
 * A Postgres failure is logged and never changes the game's result.
 */
import type { RatingWriter, SaveInput, SavedResult, WrittenStats } from './firestoreRatings';

export interface MirrorPool {
  query: (sql: string, args?: unknown[]) => Promise<{ rowCount: number | null }>;
}

/** Writes one player's numbers; creates a minimal row for a player Postgres does not have yet. */
export async function writeStats(pool: MirrorPool, uid: string, s: WrittenStats): Promise<void> {
  await pool.query(
    `INSERT INTO users (uid, display_name, photo_url, elo_blitz, elo_rapid, elo_bullet, respect_points,
                        wins, losses, draws, games_played, executions, mercies_granted, profile)
     VALUES ($1, $2, $3, $4, $4, $4, $5, $6, $7, $8, $9, $10, $11,
             jsonb_build_object('honorRank', $12::text, 'rankBadge', $13::text))
     ON CONFLICT (uid) DO UPDATE SET
       elo_blitz = $4, elo_rapid = $4, elo_bullet = $4, respect_points = $5,
       wins = $6, losses = $7, draws = $8, games_played = $9, executions = $10, mercies_granted = $11,
       profile = users.profile || jsonb_build_object('honorRank', $12::text, 'rankBadge', $13::text),
       display_name = COALESCE(users.display_name, $2), photo_url = COALESCE(users.photo_url, $3),
       updated_at = now()`,
    [uid, s.displayName ?? null, s.photoURL ?? null, s.elo, s.respectPoints, s.wins, s.losses, s.draws,
      s.gamesPlayed, s.executions, s.merciesGranted, s.honorRank, s.rankBadge],
  );
}

/** Copies a fresh result's numbers to Postgres. Returns how many players were written. */
export async function mirrorResult(pool: MirrorPool, result: SavedResult | null, log: (m: string) => void = () => {}): Promise<number> {
  if (!result || result.alreadySaved || !result.written) return 0;
  let n = 0;
  for (const [side, uid] of [['white', result.white.uid], ['black', result.black.uid]] as const) {
    const s = result.written[side];
    if (!s) continue;
    try {
      await writeStats(pool, uid, s);
      n++;
    } catch (e: any) {
      log(`[ratings] Postgres copy failed for game ${result.matchId.slice(0, 32)} (${side}): ${String(e?.code ?? e?.message ?? e).slice(0, 120)}`);
    }
  }
  return n;
}

/** A rating writer that saves to Firestore first, then copies the numbers to Postgres. */
export function withPostgresMirror(writer: RatingWriter, pool: MirrorPool, log: (m: string) => void = (m) => console.warn(m)): RatingWriter {
  return {
    async save(input: SaveInput) {
      const result = await writer.save(input);
      await mirrorResult(pool, result, log);
      return result;
    },
  };
}
