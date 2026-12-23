// Where the game server keeps its copy of each online match (online_matches/{matchId}).
//
// The game server is the only writer of a match's game state: position, move list, clocks,
// status and result (firestore.rules refuses those fields from browsers). Every accepted move
// and every result is saved here with a version number, and live matches are read back when
// the server starts, so a restart does not lose a game in progress.

import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import type { Pool } from 'pg';
import { getLiveDoc, serverMergeLiveDoc } from '../db/repo/liveDocs.js';
import { InvalidInput } from '../db/repo/access.js';

export type StoredMatch = Record<string, any>;

export interface MatchStore {
  /** The stored match, or null when there is none. */
  load(matchId: string): Promise<StoredMatch | null>;
  /** Merges these fields into the stored match. */
  save(matchId: string, fields: StoredMatch): Promise<void>;
  /** Stores a new match, or leaves the stored one alone when the id is taken. */
  create(matchId: string, record: StoredMatch): Promise<void>;
  /** Matches the server was playing when it stopped (in progress or waiting for the winner's choice). */
  listLive(): Promise<Array<{ id: string; data: StoredMatch }>>;
  /** False for a store that does not survive a restart (memory). Durable when absent. */
  durable?: boolean;
  /** One tiny write that proves saving works again after failures. */
  probe?(): Promise<void>;
}

export const MATCH_COLLECTION = 'online_matches';
/** Statuses of a game that is still being played. Finished games are never restored. */
export const LIVE_STORED_STATUSES = ['in_progress', 'awaiting_fate'];
/** A live match not saved for this long is not restored (its players are long gone). */
export const RESTORE_MAX_AGE_MS = 6 * 60 * 60 * 1000;

/** The Firestore store (Admin SDK: rules do not apply to the server). */
export function firestoreMatchStore(db: Firestore): MatchStore {
  const col = () => db.collection(MATCH_COLLECTION);
  return {
    async load(matchId) {
      if (!matchId || matchId.includes('/')) return null;
      const snap = await col().doc(matchId).get();
      return snap.exists ? (snap.data() as StoredMatch) : null;
    },
    async save(matchId, fields) {
      await col().doc(matchId).set({ ...fields, serverUpdatedAt: FieldValue.serverTimestamp() }, { merge: true });
    },
    async create(matchId, record) {
      await col().doc(matchId).create(record).catch((e: any) => {
        if (e?.code !== 6 && e?.code !== 'already-exists') throw e;
      });
    },
    async listLive() {
      const snap = await col().where('status', 'in', LIVE_STORED_STATUSES).limit(500).get();
      return snap.docs.map((d) => ({ id: d.id, data: d.data() as StoredMatch }));
    },
    async probe() {
      await db.collection('_system_health_').doc('match_store').set({ at: FieldValue.serverTimestamp() });
    },
  };
}

/** Turns stored timestamps ({"__ts": ms}) at the top of a record into milliseconds for the server. */
function fromLiveDoc(data: StoredMatch): StoredMatch {
  const out: StoredMatch = { ...data };
  for (const [k, v] of Object.entries(out)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && typeof v.__ts === 'number') out[k] = v.__ts;
  }
  return out;
}

/**
 * The Render Postgres store: the same documents, kept in live_docs under online_matches/{id}
 * (what browsers read through /api/v2/live when the matches switch is on). Every save is
 * published so watching browsers see it at once. `ready` is the migrations finishing.
 */
export function postgresMatchStore(
  pool: Pool,
  opts: { ready?: Promise<unknown>; publish?: (room: string, event: string, payload: unknown) => void } = {},
): MatchStore {
  const ready = () => opts.ready ?? Promise.resolve();
  const valid = (id: string) => !!id && !id.includes('/') && id.length <= 200;
  return {
    async load(matchId) {
      if (!valid(matchId)) return null;
      await ready();
      const d = await getLiveDoc(pool, `${MATCH_COLLECTION}/${matchId}`).catch((e) => {
        if (e instanceof InvalidInput) return null;
        throw e;
      });
      return d ? fromLiveDoc(d.data as StoredMatch) : null;
    },
    async save(matchId, fields) {
      if (!valid(matchId)) throw new Error('bad match id');
      await ready();
      // JSON only: undefined fields are dropped, as Firestore's ignoreUndefinedProperties would.
      const data = JSON.parse(JSON.stringify(fields));
      const r = await serverMergeLiveDoc(pool, `${MATCH_COLLECTION}/${matchId}`, { ...data, serverUpdatedAt: { __op: 'serverTimestamp' } });
      opts.publish?.(`livedoc:${r.path}`, 'live:doc', { path: r.path, data: r.data, version: r.version });
      opts.publish?.(`live:${r.parent}`, 'live:col', { parent: r.parent }); // no path: room codes stay private
    },
    async create(matchId, record) {
      if (!valid(matchId)) throw new Error('bad match id');
      await ready();
      const path = `${MATCH_COLLECTION}/${matchId}`;
      const data = JSON.parse(JSON.stringify(record));
      const { rows } = await pool.query(
        'INSERT INTO live_docs (path, parent, id, data) VALUES ($1, $2, $3, $4) ON CONFLICT (path) DO NOTHING RETURNING version',
        [path, MATCH_COLLECTION, matchId, data],
      );
      if (!rows.length) return;
      opts.publish?.(`livedoc:${path}`, 'live:doc', { path, data, version: Number(rows[0].version) });
      opts.publish?.(`live:${MATCH_COLLECTION}`, 'live:col', { parent: MATCH_COLLECTION });
    },
    async listLive() {
      await ready();
      const { rows } = await pool.query(
        `SELECT id, data FROM live_docs WHERE parent = $1 AND data->>'status' = ANY($2) ORDER BY updated_at DESC LIMIT 500`,
        [MATCH_COLLECTION, LIVE_STORED_STATUSES],
      );
      return rows.map((r) => ({ id: String(r.id), data: fromLiveDoc(r.data) }));
    },
    async probe() {
      await pool.query('SELECT 1');
    },
  };
}

/** A store in memory, for tests. */
export function memoryMatchStore(initial: Record<string, StoredMatch> = {}): MatchStore & {
  docs: Map<string, StoredMatch>;
  saves: Array<{ id: string; fields: StoredMatch }>;
} {
  const docs = new Map<string, StoredMatch>(Object.entries(initial).map(([k, v]) => [k, { ...v }]));
  const saves: Array<{ id: string; fields: StoredMatch }> = [];
  return {
    durable: false,
    docs,
    saves,
    async load(matchId) {
      const d = docs.get(matchId);
      return d ? JSON.parse(JSON.stringify(d)) : null;
    },
    async save(matchId, fields) {
      saves.push({ id: matchId, fields: JSON.parse(JSON.stringify(fields)) });
      docs.set(matchId, { ...(docs.get(matchId) ?? {}), ...JSON.parse(JSON.stringify(fields)), serverUpdatedAt: Date.now() });
    },
    async create(matchId, record) {
      if (!docs.has(matchId)) docs.set(matchId, JSON.parse(JSON.stringify(record)));
    },
    async listLive() {
      return [...docs.entries()]
        .filter(([, d]) => LIVE_STORED_STATUSES.includes(d.status))
        .map(([id, data]) => ({ id, data: JSON.parse(JSON.stringify(data)) }));
    },
  };
}
