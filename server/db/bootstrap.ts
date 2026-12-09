import path from 'node:path';
import type { Pool } from 'pg';
import { loadMigrations, migrate } from './migrate';
import { runRetention } from './repo/ops';
import { cleanupLiveDocs } from './repo/liveDocs';

/** Where the .sql files live. Render starts the server from the repo root (npm start). */
export const MIGRATIONS_DIR = path.join(process.cwd(), 'server', 'db', 'migrations');

/**
 * Applies pending migrations at startup. Resolves true when the database is ready, false when
 * migration failed. A failure is logged and never stops the game server: the API answers 503.
 * migrate() takes an advisory lock, so two instances starting together run it once.
 */
export function migrateOnStart(pool: Pool, dir = MIGRATIONS_DIR): Promise<boolean> {
  return migrate(pool, loadMigrations(dir))
    .then(({ applied }) => {
      console.log(`[db] migrations up to date${applied.length ? `; applied ${applied.join(', ')}` : ''}`);
      return true;
    })
    .catch((err) => {
      console.error('[db] migration failed; the API stays unavailable until this is fixed:', err?.message ?? err);
      return false;
    });
}

/**
 * Runs the retention cleanup (old security events, stale matchmaking rows and tickets, old rooms) inside the server,
 * once shortly after start and then every `everyMs`, so no separate paid cron job is needed.
 * Deletes are idempotent, so several instances running it is harmless.
 */
export function startRetention(pool: Pool, ready: Promise<boolean>, everyMs = 15 * 60_000): () => void {
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;
  const tick = () => Promise.all([runRetention(pool), cleanupLiveDocs(pool)])
    .then(([r, live]) => {
      if (r.securityEvents || r.matchmaking || live) {
        console.log(`[retention] removed ${r.securityEvents} security events, ${r.matchmaking} matchmaking rows, ${live} old tickets/rooms`);
      }
    })
    .catch((err) => console.error('[retention] failed:', err?.code || err?.message || err));
  ready.then((ok) => {
    if (!ok || stopped) return;
    void tick();
    timer = setInterval(tick, everyMs);
    timer.unref?.();
  });
  return () => { stopped = true; if (timer) clearInterval(timer); };
}
