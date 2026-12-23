/**
 * Tournament brackets, moved on by the game server.
 *
 * A player asks the server to start their bracket game; the server creates the match record and
 * marks the bracket node. When the game server decides the game, it records the winner here and
 * moves them into the next round. Browsers no longer write a started bracket (firestore.rules).
 *
 * The pure functions below hold the rules; tournamentStore() applies them in a transaction.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { generateBracket } from '../../src/utils/tournamentBracket';
import type { MatchStore, StoredMatch } from '../matchmaking/matchStore';

export interface BracketPlayer { uid: string; displayName?: string; elo?: number; [k: string]: unknown }
export interface BracketNode {
  id: string;
  round?: number;
  player1: BracketPlayer | null;
  player2: BracketPlayer | null;
  winnerId: string | null;
  matchSessionId: string | null;
  nextMatchId: string | null;
  status: 'pending' | 'ready' | 'in_progress' | 'completed';
}
export interface BracketDoc {
  status: 'registration' | 'in_progress' | 'completed';
  players: BracketPlayer[];
  matches: BracketNode[];
  timeControl?: Record<string, unknown> | null;
  winnerId?: string | null;
}

export class TournamentError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ID = /^[A-Za-z0-9_-]{1,128}$/;

/** The time control a bracket game is played at: the tournament's, within sane limits. */
export function bracketTimeControl(tc: unknown): Record<string, unknown> {
  const t = (tc && typeof tc === 'object' ? tc : {}) as Record<string, unknown>;
  const init = Number(t.initialSeconds);
  const inc = Number(t.incrementSeconds);
  return {
    id: typeof t.id === 'string' ? t.id : 'tournament',
    name: typeof t.name === 'string' ? t.name : 'Tournament',
    initialSeconds: Number.isFinite(init) ? Math.min(10800, Math.max(15, Math.round(init))) : 300,
    incrementSeconds: Number.isFinite(inc) ? Math.min(180, Math.max(0, Math.round(inc))) : 0,
    category: typeof t.category === 'string' ? t.category : 'blitz',
  };
}

/**
 * Starting a bracket game: only one of its two players may, and only once both are known.
 * Returns the existing game when it was already started (asking twice opens the same game).
 */
export function planStart(t: BracketDoc | undefined, nodeId: string, uid: string):
  | { kind: 'existing'; matchId: string }
  | { kind: 'new'; node: BracketNode; index: number } {
  if (!t) throw new TournamentError(404, 'Tournament not found.');
  if (t.status !== 'in_progress') throw new TournamentError(409, 'This tournament is not under way.');
  const index = (t.matches ?? []).findIndex((m) => m.id === nodeId);
  if (index === -1) throw new TournamentError(404, 'Match not found.');
  const node = t.matches[index];
  if (!node.player1 || !node.player2) throw new TournamentError(409, 'Players not ready.');
  if (node.player1.uid !== uid && node.player2.uid !== uid) throw new TournamentError(403, 'Only the two players can start this game.');
  if (node.status === 'completed') throw new TournamentError(409, 'This game has already been played.');
  if (node.status === 'in_progress' && node.matchSessionId) return { kind: 'existing', matchId: node.matchSessionId };
  return { kind: 'new', node, index };
}

/** The lobby record of a bracket game, as the browsers used to write it, with the bracket's ids. */
export function bracketMatchRecord(matchId: string, tournamentId: string, node: BracketNode, timeControl: Record<string, unknown>, whiteFirst: boolean, nowIso: string) {
  const seat = (p: BracketPlayer) => ({ uid: p.uid, displayName: String(p.displayName ?? 'Player'), elo: Number(p.elo) || 1200 });
  const host = seat(node.player1!);
  const guest = seat(node.player2!);
  const white = whiteFirst ? host : guest;
  const black = whiteFirst ? guest : host;
  return {
    id: matchId,
    code: matchId,
    hostId: host.uid,
    guestId: guest.uid,
    whiteId: white.uid,
    blackId: black.uid,
    whitePlayer: white,
    blackPlayer: black,
    fen: START_FEN,
    startFen: START_FEN,
    pgn: '',
    moves: [],
    moveCount: 0,
    turn: 'w',
    // Both players are known: the game is open to play as soon as they arrive.
    status: 'in_progress',
    winner: null,
    timeControl,
    whiteSecondsRemaining: timeControl.initialSeconds,
    blackSecondsRemaining: timeControl.initialSeconds,
    tournamentId,
    tournamentMatchId: node.id,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * The bracket after a decided game, or null when the game does not belong to it (another
 * match, an unknown winner, or a node already decided). The winner moves into the next round;
 * winning the final ends the tournament.
 */
export function applyResult(t: BracketDoc | undefined, nodeId: string, matchId: string, winnerUid: string):
  { matches: BracketNode[]; status?: 'completed'; winnerId?: string } | null {
  if (!t || t.status !== 'in_progress' || !Array.isArray(t.matches)) return null;
  const index = t.matches.findIndex((m) => m.id === nodeId);
  if (index === -1) return null;
  const node = t.matches[index];
  if (node.status === 'completed' || node.matchSessionId !== matchId) return null;
  const winner = [node.player1, node.player2].find((p) => p?.uid === winnerUid) ?? null;
  if (!winner) return null;
  const matches = t.matches.map((m) => ({ ...m }));
  matches[index] = { ...node, winnerId: winnerUid, status: 'completed' };
  if (!node.nextMatchId) return { matches, status: 'completed', winnerId: winnerUid };
  const next = matches.findIndex((m) => m.id === node.nextMatchId);
  if (next !== -1) {
    const nm = { ...matches[next] };
    const seat = (t.players ?? []).find((p) => p.uid === winnerUid) ?? winner;
    // Each winner takes the seat their half of the bracket feeds (the earlier node fills player 1).
    const feeders = matches.filter((m) => m.nextMatchId === nm.id).map((m) => m.id);
    const first = feeders.length === 2 ? feeders[0] === node.id : !nm.player1;
    if (first) nm.player1 = seat; else nm.player2 = seat;
    if (nm.player1 && nm.player2 && nm.status === 'pending') nm.status = 'ready';
    matches[next] = nm;
  }
  return { matches };
}

/** Whether a profile's restriction keeps its player out of tournaments (as firestore.rules decides). */
export function blockedFromTournaments(r: any, now = Date.now()): boolean {
  if (!r || typeof r !== 'object') return false;
  const live = (r.expiresAtMs == null || now < Number(r.expiresAtMs)) && r.appeal?.status !== 'accepted';
  if (!live) return false;
  if (r.type === 'suspension' || r.type === 'ban') return true;
  return r.type === 'limit' && Array.isArray(r.scopes) && r.scopes.includes('tournaments');
}

/**
 * Joining: the caller takes the next seat (their uid and rating from their own profile, never
 * from the request); the last seat starts the tournament with the bracket built here.
 */
export function planJoin(t: (BracketDoc & { maxPlayers?: number }) | undefined, player: BracketPlayer) {
  if (!t) throw new TournamentError(404, 'Tournament not found');
  if (t.status !== 'registration') throw new TournamentError(409, 'Tournament already started');
  const players = Array.isArray(t.players) ? t.players : [];
  const max = Number(t.maxPlayers) || 0;
  if (players.length >= max) throw new TournamentError(409, 'Tournament is full');
  if (players.some((p) => p.uid === player.uid)) throw new TournamentError(409, 'Already joined');
  const after = [...players, player];
  if (after.length < max) return { players: after } as Record<string, unknown>;
  return { players: after, status: 'in_progress', matches: generateBracket(after as any, max) } as Record<string, unknown>;
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** How a stored bracket game stands. A draw or a cancelled game has no winner: it is played again. */
export function gameStanding(m: StoredMatch | null): 'missing' | 'playing' | 'no winner' | { winner: string } {
  if (!m) return 'missing';
  if (['waiting', 'ready', 'active', 'in_progress', 'awaiting_fate'].includes(m.status)) return 'playing';
  const winner = m.status === 'aborted' ? null : m.winner === 'w' ? m.whiteId : m.winner === 'b' ? m.blackId : null;
  return typeof winner === 'string' ? { winner } : 'no winner';
}

/** `games` is where the game server keeps its matches: players and the engine read them there. */
export function tournamentStore(db: Firestore, games: () => Pick<MatchStore, 'load' | 'create'>, newMatchId: () => string = () => `match_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`) {
  return {
    async join(tournamentId: string, uid: string, shown: { displayName?: unknown; avatar?: unknown; rankBadge?: unknown }): Promise<{ started: boolean }> {
      if (!ID.test(tournamentId)) throw new TournamentError(400, 'Invalid tournament.');
      const me = await db.doc(`users/${uid}`).get();
      if (blockedFromTournaments(me.get('restriction'))) throw new TournamentError(403, 'Your account cannot play in tournaments right now.');
      const player: BracketPlayer = {
        uid,
        displayName: text(me.get('displayName'), 40) || text(me.get('username'), 40) || text(shown.displayName, 40) || 'Player',
        elo: Number(me.get('elo')) || 1200,
      };
      const avatar = text(me.get('photoURL'), 500) || text(shown.avatar, 500);
      if (avatar) player.avatar = avatar;
      const badge = text(shown.rankBadge, 40);
      if (badge) player.rankBadge = badge;
      const tRef = db.doc(`tournaments/${tournamentId}`);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(tRef);
        const patch = planJoin(snap.exists ? (snap.data() as any) : undefined, player);
        tx.update(tRef, { ...patch, updatedAt: FieldValue.serverTimestamp() });
        return { started: patch.status === 'in_progress' };
      });
    },

    /** Starts (or reopens) the caller's bracket game; returns the match id to open. */
    async startMatch(tournamentId: string, nodeId: string, uid: string): Promise<string> {
      if (!ID.test(tournamentId) || !ID.test(nodeId)) throw new TournamentError(400, 'Invalid tournament or match.');
      const tRef = db.doc(`tournaments/${tournamentId}`);
      const me = await db.doc(`users/${uid}`).get();
      if (blockedFromTournaments(me.get('restriction'))) throw new TournamentError(403, 'Your account cannot play in tournaments right now.');
      /** The game of this node, after replacing `ended` (a game that ended with no winner) if given. */
      const claim = (ended?: string) => db.runTransaction(async (tx) => {
        const snap = await tx.get(tRef);
        const t = snap.exists ? (snap.data() as BracketDoc) : undefined;
        const plan = planStart(t, nodeId, uid);
        const index = t!.matches.findIndex((m) => m.id === nodeId);
        const node = t!.matches[index];
        let matchId = plan.kind === 'existing' ? plan.matchId : null;
        if (!matchId || matchId === ended) {
          matchId = newMatchId();
          const matches = t!.matches.map((m) => ({ ...m }));
          matches[index] = { ...node, matchSessionId: matchId, status: 'in_progress' };
          tx.update(tRef, { matches, updatedAt: FieldValue.serverTimestamp() });
        }
        return { matchId, node, timeControl: bracketTimeControl(t!.timeControl) };
      });
      const open = async (c: Awaited<ReturnType<typeof claim>>) => {
        // The bracket and the games may be in different databases, so the game is stored after the
        // bracket names it. If that fails, opening the game again stores it. Both players may do
        // this at once: the colours come from the id, and only the first one is kept.
        const whiteFirst = [...c.matchId].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 2 === 0;
        await games().create(c.matchId, bracketMatchRecord(c.matchId, tournamentId, c.node, c.timeControl, whiteFirst, new Date().toISOString()));
        return c.matchId;
      };
      const first = await claim();
      const record = await games().load(first.matchId);
      const standing = gameStanding(record);
      if (standing === 'playing') return first.matchId;
      if (standing === 'missing') return open(first);
      if (standing === 'no winner') return open(await claim(first.matchId));
      // Decided, but the bracket was not moved on (the server stopped in between): do it now.
      await this.recordResult(first.matchId, standing.winner);
      throw new TournamentError(409, 'This game has already been played.');
    },

    /**
     * Records a game the server decided, if it is a bracket game. The match record names its
     * tournament; the bracket node must point back at this match, so a record cannot claim a
     * bracket game it is not. Returns whether the bracket moved.
     */
    async recordResult(matchId: string, winnerUid: string): Promise<boolean> {
      if (!ID.test(matchId)) return false;
      const m = await games().load(matchId);
      const tournamentId = m?.tournamentId;
      const nodeId = m?.tournamentMatchId;
      if (typeof tournamentId !== 'string' || typeof nodeId !== 'string' || !ID.test(tournamentId)) return false;
      const tRef = db.doc(`tournaments/${tournamentId}`);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(tRef);
        const patch = applyResult(snap.exists ? (snap.data() as BracketDoc) : undefined, nodeId, matchId, winnerUid);
        if (!patch) return false;
        tx.update(tRef, { ...patch, updatedAt: FieldValue.serverTimestamp() });
        return true;
      });
    },
  };
}
export type TournamentStore = ReturnType<typeof tournamentStore>;
