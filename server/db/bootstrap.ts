import path from 'node:path';
import type { Pool } from 'pg';
import { loadMigrations, migrate } from './migrate';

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
