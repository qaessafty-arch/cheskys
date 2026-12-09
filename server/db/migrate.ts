import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

export interface MigrationFile {
  version: number;
  name: string;
  sql: string;
  checksum: string;
}

const LOCK_KEY = 74_201_001; // arbitrary constant: serialises concurrent migrators

/** Reads `NNNN_name.sql` files in order. Rejects gaps, duplicates and bad names. */
export function loadMigrations(dir: string): MigrationFile[] {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const out: MigrationFile[] = [];
  const seen = new Set<number>();
  files.forEach((file, index) => {
    const match = /^(\d{4})_([a-z0-9_]+)\.sql$/.exec(file);
    if (!match) throw new Error(`Migration file name must look like 0001_name.sql: ${file}`);
    const version = Number(match[1]);
    if (seen.has(version)) throw new Error(`Duplicate migration version ${version}`);
    if (version !== index + 1) throw new Error(`Migration versions must be contiguous; expected ${index + 1}, found ${version} (${file})`);
    seen.add(version);
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    out.push({ version, name: match[2], sql, checksum: crypto.createHash('sha256').update(sql).digest('hex') });
  });
  return out;
}

async function ensureTable(client: PoolClient) {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version integer PRIMARY KEY,
    name text NOT NULL,
    checksum text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);
}

/**
 * Applies pending migrations, each in its own transaction, under an advisory lock.
 * An already-applied migration whose file has changed is an error, never a silent re-run.
 */
export async function migrate(pool: Pool, migrations: MigrationFile[]): Promise<{ applied: number[] }> {
  const client = await pool.connect();
  const applied: number[] = [];
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await ensureTable(client);
    const { rows } = await client.query<{ version: number; checksum: string }>('SELECT version, checksum FROM schema_migrations');
    const done = new Map(rows.map((r) => [r.version, r.checksum]));
    for (const m of migrations) {
      const existing = done.get(m.version);
      if (existing !== undefined) {
        if (existing !== m.checksum) throw new Error(`Migration ${m.version}_${m.name} changed after it was applied`);
        continue;
      }
      await client.query('BEGIN');
      try {
        await client.query(m.sql);
        await client.query('INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)', [m.version, m.name, m.checksum]);
        await client.query('COMMIT');
        applied.push(m.version);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => undefined);
    client.release();
  }
  return { applied };
}
