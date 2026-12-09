import { createPool } from './pool';
import { runRetention } from './repo/ops';

// Usage: DATABASE_URL=... npm run db:retention   (meant for a Render cron job, e.g. every 15 minutes)
(async () => {
  const pool = createPool();
  try {
    const r = await runRetention(pool);
    console.log(`retention: removed ${r.securityEvents} security events, ${r.matchmaking} matchmaking rows`);
  } finally {
    await pool.end();
  }
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
