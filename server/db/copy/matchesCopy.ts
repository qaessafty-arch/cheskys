/**
 * The one-time move of online games from Firestore to Postgres, for the switch to
 * MATCH_STORE=postgres. Every online_matches document is copied into live_docs under the same
 * path, unless Postgres already has that game (a game the server saved there is newer, and is
 * never overwritten). Runs once: the finished copy is recorded in copy_runs, so later starts
 * read nothing from Firestore. Sub-collections (in-game chat, typing) are not copied.
 */
import type { Pool } from 'pg';

export const MATCHES_COPY_LABEL = 'live-matches-1';
const COLLECTION = 'online_matches';
const ID = /^[A-Za-z0-9_-]{1,200}$/;

/** Firestore values as live_docs JSON: Timestamps become {"__ts": ms}; other objects are walked. */
export function toLiveJson(v: unknown): unknown {
  if (v === null || v === undefined) return v ?? null;
  if (typeof v !== 'object') return typeof v === 'number' && !Number.isFinite(v) ? null : v;
  const t = v as { toMillis?: () => number };
  if (typeof t.toMillis === 'function') return { __ts: t.toMillis() };
  if (v instanceof Date) return { __ts: v.getTime() };
  if (Array.isArray(v)) return v.map(toLiveJson);
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = toLiveJson(x);
  return out;
}

export interface MatchesSource {
  /** Every game, one page at a time (after the last id of the previous page). */
  page(afterId: string | null, size: number): Promise<Array<{ id: string; data: Record<string, unknown> }>>;
}

export interface MatchesCopyResult { status: 'done' | 'already-done'; copied: number; kept: number; skipped: number }

export async function copyMatchesToPostgres(
  pool: Pool, source: MatchesSource, opts: { pageSize?: number; log?: (m: string) => void } = {},
): Promise<MatchesCopyResult> {
  const log = opts.log ?? ((m: string) => console.log(m));
  const done = await pool.query('SELECT 1 FROM copy_runs WHERE label = $1 AND finished_at IS NOT NULL', [MATCHES_COPY_LABEL]);
  if (done.rowCount) return { status: 'already-done', copied: 0, kept: 0, skipped: 0 };
  await pool.query('INSERT INTO copy_runs (label) VALUES ($1) ON CONFLICT DO NOTHING', [MATCHES_COPY_LABEL]);

  const size = opts.pageSize ?? 200;
  let after: string | null = null;
  let copied = 0, kept = 0, skipped = 0;
  for (;;) {
    const page = await source.page(after, size);
    for (const { id, data } of page) {
      if (!ID.test(id)) { skipped++; continue; }
      const json = toLiveJson(data);
      if (!json || typeof json !== 'object' || JSON.stringify(json).length > 60_000) { skipped++; continue; }
      const r = await pool.query(
        `INSERT INTO live_docs (path, parent, id, data) VALUES ($1, $2, $3, $4) ON CONFLICT (path) DO NOTHING`,
        [`${COLLECTION}/${id}`, COLLECTION, id, json],
      );
      if (r.rowCount) copied++; else kept++;
    }
    if (page.length < size) break;
    after = page[page.length - 1].id;
  }
  await pool.query('UPDATE copy_runs SET finished_at = now() WHERE label = $1', [MATCHES_COPY_LABEL]);
  log(`[copy] online games copied to Postgres: ${copied} copied, ${kept} already there, ${skipped} skipped`);
  return { status: 'done', copied, kept, skipped };
}

/** Firestore as the source (Admin SDK), in document-id order. */
export function firestoreMatchesSource(db: import('firebase-admin/firestore').Firestore): MatchesSource {
  return {
    async page(afterId, size) {
      const { FieldPath } = await import('firebase-admin/firestore');
      let q = db.collection(COLLECTION).orderBy(FieldPath.documentId()).limit(size);
      if (afterId) q = q.startAfter(afterId);
      const snap = await q.get();
      return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
    },
  };
}
