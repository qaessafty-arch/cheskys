import path from 'node:path';
import { createPool } from './pool';
import { loadMigrations, migrate } from './migrate';

// Usage: DATABASE_URL=... npm run db:migrate
(async () => {
  const pool = createPool();
  try {
    const { applied } = await migrate(pool, loadMigrations(path.join(import.meta.dirname, 'migrations')));
    console.log(applied.length ? `applied migrations: ${applied.join(', ')}` : 'database already up to date');
  } finally {
    await pool.end();
  }
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
