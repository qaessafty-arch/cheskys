/**
 * Saves an online result to Firestore through the Admin SDK, for both players at once.
 *
 * One transaction reads both profiles and rated_games/{matchId}; a game already saved is never
 * counted twice. rated_games is server-only (firestore.rules denies every client read and
 * write), and players can no longer change their own rating fields (see firestore.rules).
 */
import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import type { GameEnding } from '../../src/utils/rating';
import { onlineResult, isAccountUid, type PlayerUpdate, type Winner } from './onlineResult';
import { readAcademy, playCredit, postEntry, writeAcademy, type AcademyDoc } from '../academy/ledger';

export interface SavedSide { uid: string; ratingDelta: number; newRating: number; respectDelta: number; saved: boolean; kuro?: number }
export interface SavedResult {
  matchId: string; white: SavedSide; black: SavedSide; alreadySaved: boolean;
  /** The full numbers written for each saved side (not stored in rated_games), for copies elsewhere. */
  written?: { white?: WrittenStats; black?: WrittenStats };
}
/** What a saved side's profile now holds, plus the profile fields a new copy needs. */
export type WrittenStats = PlayerUpdate['fields'] & { displayName?: string; photoURL?: string };

export interface SaveInput {
  matchId: string;
  whiteUid: string;
  blackUid: string;
  winner: Winner;
  ending: GameEnding;
}

const MATCH_ID = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * `keepsOwnStats(uid)`: accounts whose numbers are fixed (the founders' accounts show infinite
 * stats and are never written); their opponent's result is still saved.
 */
export function firestoreRatings(db: Firestore, keepsOwnStats: (uid: string) => Promise<boolean> = async () => false, now: () => Date = () => new Date()) {
  return {
    async save(input: SaveInput): Promise<SavedResult | null> {
      const { matchId, whiteUid, blackUid, winner, ending } = input;
      if (!MATCH_ID.test(matchId) || !isAccountUid(whiteUid) || !isAccountUid(blackUid) || whiteUid === blackUid) return null;
      const [fixedW, fixedB] = await Promise.all([keepsOwnStats(whiteUid), keepsOwnStats(blackUid)]);
      const gameRef = db.doc(`rated_games/${matchId}`);
      const wRef = db.doc(`users/${whiteUid}`);
      const bRef = db.doc(`users/${blackUid}`);
      const wAcad = db.doc(`academy/${whiteUid}`);
      const bAcad = db.doc(`academy/${blackUid}`);
      return db.runTransaction(async (tx) => {
        const [game, w, b, wa, ba] = await tx.getAll(gameRef, wRef, bRef, wAcad, bAcad);
        if (game.exists) {
          const g = game.data() as { white: SavedSide; black: SavedSide };
          return { matchId, white: g.white, black: g.black, alreadySaved: true };
        }
        if (!w.exists || !b.exists) return null;
        const r = onlineResult({ white: w.data() ?? {}, black: b.data() ?? {}, winner, ending });
        const side = (uid: string, u: PlayerUpdate, fixed: boolean, stored: unknown): SavedSide => ({
          uid,
          ratingDelta: fixed ? 0 : u.ratingDelta,
          newRating: fixed ? (typeof stored === 'number' ? stored : u.fields.elo - u.ratingDelta) : u.fields.elo,
          respectDelta: fixed ? 0 : u.respectDelta,
          saved: !fixed,
        });
        const white = side(whiteUid, r.white, fixedW, w.get('elo'));
        const black = side(blackUid, r.black, fixedB, b.get('elo'));
        // KÛRO for playing: a win, a draw (within each player's daily cap), paid with the game.
        const at = now();
        const pay = (snap: typeof wa, ref: typeof wAcad, score: 0 | 0.5 | 1, s: SavedSide) => {
          const doc: AcademyDoc = readAcademy(snap.data() as Partial<AcademyDoc> | undefined);
          const amount = playCredit(doc, score, at);
          s.kuro = amount;
          if (amount > 0) {
            postEntry(tx, ref, doc, { kind: 'earn', amount, reason: 'game', ref: matchId.slice(0, 96) }, at.getTime());
            writeAcademy(tx, ref, doc, snap.exists);
          }
        };
        const scoreOf = (c: 'w' | 'b'): 0 | 0.5 | 1 => (winner === 'draw' ? 0.5 : winner === c ? 1 : 0);
        pay(wa, wAcad, scoreOf('w'), white);
        pay(ba, bAcad, scoreOf('b'), black);
        if (!fixedW) tx.update(wRef, { ...r.white.fields, updatedAt: FieldValue.serverTimestamp() });
        if (!fixedB) tx.update(bRef, { ...r.black.fields, updatedAt: FieldValue.serverTimestamp() });
        tx.create(gameRef, { white, black, winner, ending, savedAt: FieldValue.serverTimestamp() });
        const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
        const written: NonNullable<SavedResult['written']> = {};
        if (!fixedW) written.white = { ...r.white.fields, displayName: str(w.get('displayName')), photoURL: str(w.get('photoURL')) };
        if (!fixedB) written.black = { ...r.black.fields, displayName: str(b.get('displayName')), photoURL: str(b.get('photoURL')) };
        return { matchId, white, black, alreadySaved: false, written };
      });
    },
  };
}

export type RatingWriter = ReturnType<typeof firestoreRatings>;
