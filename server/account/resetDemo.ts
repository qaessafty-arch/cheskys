/**
 * One-time clean start after the demo: every account except the kept ones (the developer and
 * Sky accounts) is deleted with its data, and all games, queues, rooms and tournaments go.
 * The kept accounts' profiles, ratings, wallets and logs are not touched.
 *
 * Runs once per label (recorded in copy_runs as `reset-demo-<label>`), only when asked with
 * RESET_DEMO_DATA=<label>, and refuses to run when:
 *   - no kept account is found among the sign-ins (a wrong email list would wipe everyone),
 *   - any real-money payment exists (academy_topups), since those must be kept.
 * Admin audit logs, shop and system settings stay.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { deleteAccountData, deleteAccountRows, deleteTree, type PgClient } from './deleteAccount';

export interface AuthLike {
  listUsers(max: number, pageToken?: string): Promise<{ users: { uid: string; email?: string | null }[]; pageToken?: string }>;
  deleteUser(uid: string): Promise<void>;
}
export interface PoolLike {
  query: (sql: string, args?: unknown[]) => Promise<{ rows: any[]; rowCount?: number | null }>;
  connect: () => Promise<PgClient>;
}

export type ResetStatus = 'done' | 'already-done' | 'no-kept-account' | 'payments-found';
export interface ResetResult {
  status: ResetStatus;
  kept: number;
  accountsDeleted: number;
  profilesDeleted: number;
  gameDocsDeleted: number;
  pgRowsDeleted: number;
}

/** Collections that hold games and brackets: emptied completely. */
export const GAME_COLLECTIONS = ['online_matches', 'matchmaking_queue', 'rooms', 'tournaments'] as const;
const MATCHES_COPY_LABEL = 'live-matches-1';

async function emptyCollection(db: Firestore, name: string): Promise<number> {
  let n = 0;
  for (;;) {
    const snap = await db.collection(name).limit(200).get();
    // Documents kept only as parents of deeper data (e.g. a room's chat) are not returned by get().
    const refs = snap.empty ? await db.collection(name).listDocuments() : snap.docs.map(d => d.ref);
    if (!refs.length) return n;
    for (const r of refs) await deleteTree(db, r);
    n += refs.length;
    if (snap.empty) return n;
  }
}

async function ids(db: Firestore, name: string): Promise<string[]> {
  const refs = await db.collection(name).listDocuments();
  return refs.map(r => r.id);
}

export async function resetDemoData(
  deps: { db: Firestore; auth: AuthLike; pool: PoolLike; keepEmails: string[]; log?: (m: string) => void },
  label: string,
): Promise<ResetResult> {
  const { db, auth, pool } = deps;
  const log = deps.log ?? (() => undefined);
  const result: ResetResult = { status: 'done', kept: 0, accountsDeleted: 0, profilesDeleted: 0, gameDocsDeleted: 0, pgRowsDeleted: 0 };
  if (!/^[a-z0-9-]{1,40}$/i.test(label)) throw new Error('bad label');
  const marker = `reset-demo-${label}`;

  const done = await pool.query('SELECT 1 FROM copy_runs WHERE label = $1 AND finished_at IS NOT NULL', [marker]);
  if (done.rows.length) return { ...result, status: 'already-done' };

  // Every sign-in, split into kept and the rest.
  const keep = new Set(deps.keepEmails.map(e => e.toLowerCase().trim()));
  const keptUids = new Set<string>();
  const others: string[] = [];
  let token: string | undefined;
  do {
    const page = await auth.listUsers(1000, token);
    for (const u of page.users) {
      if (u.email && keep.has(u.email.toLowerCase().trim())) keptUids.add(u.uid);
      else others.push(u.uid);
    }
    token = page.pageToken;
  } while (token);
  result.kept = keptUids.size;
  if (keptUids.size === 0) return { ...result, status: 'no-kept-account' };

  const paid = await db.collection('academy_topups').limit(1).get();
  if (!paid.empty) return { ...result, status: 'payments-found' };

  await pool.query('INSERT INTO copy_runs (label) VALUES ($1) ON CONFLICT DO NOTHING', [marker]);

  // Games first, so deleting each account has no games or brackets left to scan.
  for (const name of GAME_COLLECTIONS) result.gameDocsDeleted += await emptyCollection(db, name);
  log(`[reset] games, queues, rooms and tournaments removed (${result.gameDocsDeleted} documents)`);

  // Accounts with a sign-in, then profiles left without one (old guests and test players).
  for (const uid of others) {
    await deleteAccountData(db, uid);
    await deleteAccountRows(pool, uid);
    try { await auth.deleteUser(uid); } catch (e: any) { if (e?.code !== 'auth/user-not-found') throw e; }
    result.accountsDeleted++;
  }
  const leftover = new Set<string>();
  for (const name of ['users', 'academy', 'guests']) {
    for (const id of await ids(db, name)) if (!keptUids.has(id)) leftover.add(id);
  }
  for (const uid of leftover) {
    if (uid.includes('/')) continue;
    await deleteAccountData(db, uid);
    await deleteAccountRows(pool, uid);
    result.profilesDeleted++;
  }
  log(`[reset] ${result.accountsDeleted} sign-in(s) and ${result.profilesDeleted} other profile(s) removed`);

  // Postgres: the same, plus every game copy; the old-games copy from Firestore is marked done.
  const keepList = [...keptUids];
  const pgSteps: [string, unknown[]][] = [
    [`DELETE FROM live_docs WHERE parent = ANY($1) OR split_part(path, '/', 1) = ANY($1)`, [[...GAME_COLLECTIONS]]],
    ['DELETE FROM matchmaking', []],
    ['DELETE FROM matches', []],
    ['DELETE FROM tournaments', []],
    ['DELETE FROM users WHERE NOT (uid = ANY($1))', [keepList]],
  ];
  for (const [sql, args] of pgSteps) result.pgRowsDeleted += (await pool.query(sql, args)).rowCount ?? 0;
  await pool.query(
    `INSERT INTO copy_runs (label, finished_at) VALUES ($1, now())
       ON CONFLICT (label) DO UPDATE SET finished_at = COALESCE(copy_runs.finished_at, now())`,
    [MATCHES_COPY_LABEL],
  );
  await pool.query('UPDATE copy_runs SET finished_at = now() WHERE label = $1', [marker]);
  log(`[reset] done: kept ${result.kept} account(s); ${result.pgRowsDeleted} Postgres row(s) removed`);
  return result;
}

/**
 * The same clean start without reading Firestore, for a day when the free read quota is used
 * up: every path deleted here is known without a read (sign-ins from Firebase Auth, usernames
 * and game ids from Postgres), and Firestore deletes count against a separate quota.
 * Removes other players' sign-ins, profiles, wallets, usernames and the kept accounts' friend
 * links to them, and every game, queue and room in Postgres. What needs a read (friend requests,
 * chats, game logs, nested data) is left for the full run, so the marker is not finished.
 * The payment check needs a read too: payment records are never deleted here.
 */
export async function resetDemoWithoutReads(
  deps: { db: Firestore; auth: AuthLike; pool: PoolLike; keepEmails: string[]; log?: (m: string) => void; firestoreTimeoutMs?: number },
  label: string,
): Promise<ResetResult> {
  const { db, auth, pool } = deps;
  const log = deps.log ?? (() => undefined);
  const result: ResetResult = { status: 'done', kept: 0, accountsDeleted: 0, profilesDeleted: 0, gameDocsDeleted: 0, pgRowsDeleted: 0 };
  if (!/^[a-z0-9-]{1,40}$/i.test(label)) throw new Error('bad label');
  const marker = `reset-demo-${label}`;
  const done = await pool.query('SELECT 1 FROM copy_runs WHERE label = $1 AND finished_at IS NOT NULL', [marker]);
  if (done.rows.length) return { ...result, status: 'already-done' };

  const keep = new Set(deps.keepEmails.map(e => e.toLowerCase().trim()));
  const keptUids = new Set<string>();
  const others = new Set<string>();
  let token: string | undefined;
  do {
    const page = await auth.listUsers(1000, token);
    for (const u of page.users) {
      if (u.email && keep.has(u.email.toLowerCase().trim())) keptUids.add(u.uid);
      else others.add(u.uid);
    }
    token = page.pageToken;
  } while (token);
  result.kept = keptUids.size;
  if (keptUids.size === 0) return { ...result, status: 'no-kept-account' };
  await pool.query('INSERT INTO copy_runs (label) VALUES ($1) ON CONFLICT DO NOTHING', [marker]);

  const keepList = [...keptUids];
  const authOthers = [...others];
  for (const r of (await pool.query('SELECT uid FROM users WHERE NOT (uid = ANY($1))', [keepList])).rows) others.add(r.uid);
  const names = (await pool.query('SELECT name FROM usernames WHERE NOT (uid = ANY($1))', [keepList])).rows.map(r => r.name as string);
  const games = (await pool.query(`SELECT path FROM live_docs WHERE split_part(path, '/', 1) = ANY($1)`, [[...GAME_COLLECTIONS]])).rows.map(r => r.path as string);

  // Firestore: deletes by path only, in batches.
  const paths: string[] = [];
  for (const uid of others) {
    if (!uid || uid.includes('/')) continue;
    paths.push(`users/${uid}`, `academy/${uid}`, `guests/${uid}`);
    for (const k of keptUids) paths.push(`users/${k}/friends/${uid}`);
  }
  for (const n of names) if (n && !n.includes('/')) paths.push(`usernames/${n}`);
  for (const p of games) if (p.split('/').length % 2 === 0) paths.push(p);
  // A Firestore call that never answers must not stop the sign-in and Postgres steps:
  // each batch gets a time limit, and the full run cleans whatever is left later.
  const limitMs = deps.firestoreTimeoutMs ?? 60_000;
  log(`[reset] without reads: removing ${paths.length} Firestore document(s) by path`);
  try {
    for (let i = 0; i < paths.length; i += 400) {
      const batch = db.batch();
      for (const p of paths.slice(i, i + 400)) batch.delete(db.doc(p));
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        batch.commit(),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('firestore timed out')), limitMs); }),
      ]).finally(() => clearTimeout(timer));
    }
    log(`[reset] without reads: ${paths.length} Firestore document(s) removed by path`);
  } catch (e: any) {
    log(`[reset] without reads: Firestore step skipped (${String(e?.message ?? e).slice(0, 200)}); going on`);
  }
  result.profilesDeleted = others.size;
  result.gameDocsDeleted = games.length;

  log(`[reset] without reads: removing ${others.size} player(s) from Postgres and ${authOthers.length} sign-in(s)`);
  for (const uid of others) await deleteAccountRows(pool, uid);
  for (const uid of authOthers) {
    try { await auth.deleteUser(uid); } catch (e: any) { if (e?.code !== 'auth/user-not-found') throw e; }
    result.accountsDeleted++;
  }
  const pgSteps: [string, unknown[]][] = [
    [`DELETE FROM live_docs WHERE parent = ANY($1) OR split_part(path, '/', 1) = ANY($1)`, [[...GAME_COLLECTIONS]]],
    ['DELETE FROM matchmaking', []],
    ['DELETE FROM matches', []],
    ['DELETE FROM tournaments', []],
    ['DELETE FROM users WHERE NOT (uid = ANY($1))', [keepList]],
  ];
  for (const [sql, args] of pgSteps) result.pgRowsDeleted += (await pool.query(sql, args)).rowCount ?? 0;
  log(`[reset] without reads done: kept ${result.kept}; ${result.accountsDeleted} sign-in(s) removed; the full run finishes the rest`);
  return { ...result, status: 'done' };
}
