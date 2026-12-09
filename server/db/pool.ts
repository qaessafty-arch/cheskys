import { Pool } from 'pg';

/**
 * Pool from DATABASE_URL (Render Postgres internal URL in production).
 * TLS is on unless PGSSL=disable, which is only for local development.
 */
export function createPool(url = process.env.DATABASE_URL): Pool {
  if (!url) throw new Error('DATABASE_URL is not set');
  const ssl = process.env.PGSSL === 'disable' ? false : { rejectUnauthorized: true };
  return new Pool({ connectionString: url, ssl, max: Number(process.env.PG_POOL_MAX || 10) });
}
