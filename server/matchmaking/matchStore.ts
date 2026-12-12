// Where the game server keeps its copy of each online match (online_matches/{matchId}).
//
// The game server is the only writer of a match's game state: position, move list, clocks,
// status and result (firestore.rules refuses those fields from browsers). Every accepted move
// and every result is saved here with a version number, and live matches are read back when
// the server starts, so a restart does not lose a game in progress.

import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';

export type StoredMatch = Record<string, any>;

export interface MatchStore {
  /** The stored match, or null when there is none. */
  load(matchId: string): Promise<StoredMatch | null>;
  /** Merges these fields into the stored match. */
  save(matchId: string, fields: StoredMatch): Promise<void>;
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
    async listLive() {
      const snap = await col().where('status', 'in', LIVE_STORED_STATUSES).limit(500).get();
      return snap.docs.map((d) => ({ id: d.id, data: d.data() as StoredMatch }));
    },
    async probe() {
      await db.collection('_system_health_').doc('match_store').set({ at: FieldValue.serverTimestamp() });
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
    async listLive() {
      return [...docs.entries()]
        .filter(([, d]) => LIVE_STORED_STATUSES.includes(d.status))
        .map(([id, data]) => ({ id, data: JSON.parse(JSON.stringify(data)) }));
    },
  };
}
