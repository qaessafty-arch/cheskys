import { Pool, type PoolConfig } from 'pg';

/**
 * TLS choice for the pool.
 * - PGSSL=disable: never (local development).
 * - PGSSL=require: always, with certificate checks.
 * - Otherwise: Render's internal hostnames (no dot in the host, e.g. dpg-xxxx-a) are served without
 *   TLS, so they connect plain. External hostnames use TLS with certificate checks.
 */
export function sslFor(url: string, env: NodeJS.ProcessEnv = process.env): PoolConfig['ssl'] {
  // Parse first, so a value that is not a URL fails the same way in every environment.
  const host = new URL(url).hostname;
  if (env.PGSSL === 'disable') return false;
  if (env.PGSSL === 'require') return { rejectUnauthorized: true };
  return host.includes('.') ? { rejectUnauthorized: true } : false;
}

/** Pool from DATABASE_URL (Render Postgres). */
export function createPool(url = process.env.DATABASE_URL): Pool {
  if (!url) throw new Error('DATABASE_URL is not set');
  return new Pool({ connectionString: url, ssl: sslFor(url), max: Number(process.env.PG_POOL_MAX || 10) });
}
