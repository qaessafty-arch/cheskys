// Matchmaking engine — owns transport (Socket.IO) and mutable state
// (queue, activeMatches, indexes). Pure logic lives in matchState.ts.

import { Server, Socket } from 'socket.io';
import { v4 as uuidv4 } from 'uuid';
import { Chess } from 'chess.js';
import {
  MatchSession,
  MatchStatus,
  QueuePlayer,
  TimeControl,
} from './types.js';
import {
  generateGameCode,
  validateGameCodeFormat,
} from './gameCode.js';
import {
  handleGameOver,
  handleAbort,
  startMatchTimers,
  stopMatchTimers,
  newChessFromFen,
  buildInitialTimeControl,
} from './matchState.js';
import { moveRateLimiter, chatRateLimiter, actionRateLimiter } from '../security/rateLimiter.js';
import { generateReconnectTicket, verifyReconnectTicket } from '../security/reconnectToken.js';
import { MovePayloadSchema } from '../schemas/moveSchema.js';
import { fairPlay } from '../security/fairPlayService.js';
import { ratingEligible, endingFor } from '../ratings/onlineResult.js';
import type { RatingWriter } from '../ratings/firestoreRatings.js';
import { FATE_SECONDS } from '../../src/utils/rating';
import { sanitizeQueueClaims } from './queueClaims.js';
import type { MatchStore } from './matchStore.js';
import { RESTORE_MAX_AGE_MS } from './matchStore.js';
import { snapshotOf, matchFromStored, isBotUid } from './persist.js';
import { getBotMoveForElo } from '../../src/utils/chessEngine';

/** Set of statuses that are still "live" for disconnect / reconnect
 *  handling. */
const LIVE_STATUSES: MatchStatus[] = ['active', 'starting', 'waiting'];

const START_PLACEMENT = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w';

/** Server status for a game rebuilt from a browser's record (see bootstrapMatch). */
export function bootstrapStatus(fen: string): MatchStatus {
  return fen.startsWith(START_PLACEMENT) ? 'starting' : 'active';
}

/** The FEN when it describes a legal position, else null. */
function positionOrNull(fen: unknown): string | null {
  if (typeof fen !== 'string' || !fen.trim()) return null;
  try {
    new Chess(fen);
    return fen;
  } catch {
    return null;
  }
}

export class MatchmakingEngine {
  private io: Server;
  /** The identity a connection acts as (see the handshake middleware). */
  private boundUid!: (socket: Socket, claimed: unknown) => string;
  private queue = new Map<string, QueuePlayer>();
  private activeMatches = new Map<string, MatchSession>();
  private codeToMatchId = new Map<string, string>();
  private userToMatch = new Map<string, string>();
  private dodgePenalties = new Map<string, number>();
  private moveLocks = new Map<string, Promise<void>>();

  /** Saves online results to the database; null when the server has no database access. */
  private ratings: RatingWriter | null;
  /**
   * The saved copy of every match (online_matches). With a store the server is the only source
   * of a game's position, clocks and result: a match it does not hold is read from the store,
   * never rebuilt from what a browser sends. Null only where the server has no database access
   * (local development without the emulator).
   */
  private store: MatchStore | null;
  private onDecided: ((matchId: string, winnerUid: string) => void) | null;
  private loading = new Map<string, Promise<MatchSession | undefined>>();
  private saveChains = new Map<string, Promise<void>>();
  /** Production: refuse new games when they could not be saved (see acceptingNewGames). */
  private requireDurable: boolean;
  private saveRetryMs: number[];
  private storeHealth = { consecutiveFailures: 0, lastFailureAt: 0, lastSuccessAt: 0, totalFailures: 0 };
  private probeTimer: ReturnType<typeof setTimeout> | null = null;
  /** How long a restored game waits for its players before the clocks run anyway. */
  private resumeGraceMs: number;
  private botDelay: () => number;

  constructor(io: Server, opts: {
    ratings?: RatingWriter | null;
    store?: MatchStore | null;
    resumeGraceMs?: number;
    botDelayMs?: () => number;
    /** Told once when the first game of a match is won (a tournament bracket moves on). */
    onDecided?: (matchId: string, winnerUid: string) => void;
    /** Refuse new games while they cannot be saved durably (production). */
    requireDurable?: boolean;
    /** Waits before each retry of a failed save. */
    saveRetryMs?: number[];
  } = {}) {
    this.requireDurable = opts.requireDurable ?? false;
    this.saveRetryMs = opts.saveRetryMs ?? [500, 2000];
    this.onDecided = opts.onDecided ?? null;
    this.io = io;
    this.ratings = opts.ratings ?? null;
    this.store = opts.store ?? null;
    this.resumeGraceMs = opts.resumeGraceMs ?? 60_000;
    this.botDelay = opts.botDelayMs ?? (() => 300 + Math.random() * 400);

    // Process the queue every 2 seconds.
    setInterval(() => this.processQueue(), 2000);

    // Middleware to extract and validate auth token from handshake
    this.io.use((socket, next) => {
      // A verified sign-in (signed session cookie, read in server.ts) decides the identity.
      // Without one, a guest plays as the guest id its signed guest token proves (server.ts).
      // A claimed id is never enough: an account uid is refused, and a claimed guest id without
      // a matching token too, so nobody can act as another player or guest.
      const verified = (socket.data as any).verifiedUid as string | null | undefined;
      const verifiedGuest = (socket.data as any).verifiedGuest as string | null | undefined;
      const claimed = socket.handshake.auth?.uid || socket.handshake.auth?.username;
      let uid: string;
      if (verified) {
        uid = verified;
      } else if (verifiedGuest) {
        uid = verifiedGuest;
      } else if (typeof claimed === 'string' && claimed) {
        if (!/^guest_[A-Za-z0-9_-]{1,80}$/.test(claimed)) {
          return next(new Error('Sign in again to play online.'));
        }
        return next(new Error('Reload the page to play as a guest.'));
      } else {
        uid = `guest_${socket.id || Math.random().toString(36).substring(2, 9)}`;
      }
      socket.data = { ...socket.data, uid };
      next();
    });

    // The uid a handler acts for: the one bound to this connection, never the message body.
    this.boundUid = (socket: Socket, claimed: unknown): string =>
      (socket.data as any)?.uid || (typeof claimed === 'string' ? claimed : '');

    this.io.on('connection', (socket) => this.onConnect(socket));
  }

  // ---- Socket.IO wiring ----

  private onConnect(socket: Socket): void {
    console.log(`[Socket] Connection: ${socket.id}`);

    const authUid = socket.data.uid || socket.handshake.auth?.uid;
    if (authUid) {
      socket.join(authUid); // Join personal room for invites
      this.handleIdentify(socket, authUid);
    }

    // Direct Invite Routing
    socket.on('send_invite', (data) => {
      if (!authUid) return;
      const { friendUid, roomCode, inviterName, inviterPhoto } = data;
      if (friendUid) {
        this.io.to(friendUid).emit('receive_invite', {
          inviteId: `inv_${Date.now()}`,
          roomCode,
          inviterName,
          inviterPhoto,
          friendUid
        });
      }
    });

    socket.on('ping', (cb) => {
      if (typeof cb === 'function') cb(Date.now());
    });

    socket.on('createGame', (data, cb) =>
      this.handleCreateGame(socket, data, cb),
    );
    socket.on('cancelGame', (data, cb) =>
      this.handleCancelWaiting(socket, data, cb),
    );
    socket.on('cancel_game', (data, cb) =>
      this.handleCancelWaiting(socket, data, cb),
    );
    socket.on('cancelWaiting', (data, cb) =>
      this.handleCancelWaiting(socket, data, cb),
    );

    socket.on('joinGame', (data, cb) =>
      this.handleJoinGame(socket, data, cb),
    );

    socket.on('join_match', (data, cb) => this.joinMatchRoom(socket, data, cb));
    socket.on('join_room', (data, cb) => this.joinMatchRoom(socket, data, cb));
    socket.on('joinRoom', (data, cb) => this.joinMatchRoom(socket, data, cb));

    socket.on('makeMove', async (data, cb) => {
      try {
        await moveRateLimiter.consume(socket.id);
        this.handleMakeMove(socket, data, cb);
      } catch {
        socket.emit('error_notice', { message: 'Move rate limit exceeded (max 5/sec).' });
        if (typeof cb === 'function') cb({ error: 'Move rate limit exceeded' });
      }
    });
    socket.on('make_move', async (data, cb) => {
      try {
        await moveRateLimiter.consume(socket.id);
        this.handleMakeMove(socket, data, cb);
      } catch {
        socket.emit('error_notice', { message: 'Move rate limit exceeded (max 5/sec).' });
        if (typeof cb === 'function') cb({ error: 'Move rate limit exceeded' });
      }
    });

    socket.on('resume_match', (data, cb) => this.handleResumeMatch(socket, data, cb));
    socket.on('resumeMatch', (data, cb) => this.handleResumeMatch(socket, data, cb));

    socket.on('resign', (data) => this.handleResign(socket, data));
    socket.on('resolve_fate', (data, cb) => this.handleResolveFate(socket, data, cb));
    socket.on('claim_draw', (data) => this.handleClaimDraw(socket, data));
    socket.on('offerDraw', (data) => this.handleOfferDraw(socket, data));
    socket.on('offer_draw', (data) => this.handleOfferDraw(socket, data));
    socket.on('acceptDraw', (data) => this.handleAcceptDraw(socket, data));
    socket.on('accept_draw', (data) => this.handleAcceptDraw(socket, data));
    socket.on('declineDraw', (data) => this.handleDeclineDraw(socket, data));
    socket.on('decline_draw', (data) => this.handleDeclineDraw(socket, data));

    socket.on('offerRematch', (data) => this.handleOfferRematch(socket, data));
    socket.on('offer_rematch', (data) => this.handleOfferRematch(socket, data));
    socket.on('acceptRematch', (data) => this.handleAcceptRematch(socket, data));
    socket.on('accept_rematch', (data) => this.handleAcceptRematch(socket, data));
    socket.on('declineRematch', (data) => this.handleDeclineRematch(socket, data));
    socket.on('decline_rematch', (data) => this.handleDeclineRematch(socket, data));

    socket.on('getBoardState', (data, cb) =>
      this.handleGetBoardState(socket, data, cb),
    );

    socket.on('join_queue', (data) => this.handleJoinQueue(socket, data));
    socket.on('leave_queue', (data) => this.handleLeaveQueue(socket, data));
    socket.on('tab_blur', (data) => this.handleTabBlur(socket, data));
    socket.on('abort_match', (data) => this.handleAbortMatch(socket, data));

    socket.on('disconnect', () => this.handleDisconnect(socket));
  }

  // ---- Identify / reconnect ----

  private handleIdentify(socket: Socket, uid: string): void {
    const matchId = this.userToMatch.get(uid);
    if (!matchId) return;

    const match = this.activeMatches.get(matchId);
    if (
      !match ||
      !LIVE_STATUSES.includes(match.status)
    )
      return;

    console.log(`[Reconnection] User ${uid} rejoining match ${matchId}`);
    socket.join(matchId);
    if (match.gameCode) socket.join(match.gameCode);

    if (match.reconnectTimeout) {
      clearTimeout(match.reconnectTimeout);
      match.reconnectTimeout = undefined;
    }

    if (uid === match.whiteUid) match.whiteSocketId = socket.id;
    if (uid === match.blackUid) match.blackSocketId = socket.id;
    this.resumeIfPlayersBack(match);

    socket.to(matchId).emit('playerReconnected', {
      uid,
      socketId: socket.id,
    });
    socket.to(matchId).emit('opponentReconnected');

    socket.emit('reconnect_success', {
      matchId,
      gameId: matchId,
      gameCode: match.gameCode,
      fen: match.chess.fen(),
      pgn: match.chess.pgn(),
      turn: match.chess.turn(),
      whiteSecondsRemaining: Math.round(match.whiteSecondsRemaining),
      blackSecondsRemaining: Math.round(match.blackSecondsRemaining),
      white: match.whiteUid,
      black: match.blackUid,
      status: match.status,
      ticket: generateReconnectTicket(
        matchId,
        uid,
        uid === match.whiteUid ? 'w' : 'b',
        match.movesCount
      ),
    });
  }

  private handleResumeMatch(socket: Socket, data: any, cb?: (res: any) => void): void {
    const { ticket, lastKnownSeq } = data ?? {};
    if (!ticket) {
      const err = { success: false, reason: 'Missing reconnect ticket' };
      socket.emit('reconnect_failed', err);
      if (typeof cb === 'function') cb(err);
      return;
    }

    const payload = verifyReconnectTicket(ticket);
    if (!payload) {
      const err = { success: false, reason: 'Ticket expired or invalid signature' };
      socket.emit('reconnect_failed', err);
      if (typeof cb === 'function') cb(err);
      return;
    }

    // A ticket only resumes the seat of the player it was issued to, and only for a player
    // who is in that match. A copied ticket is no use to anyone else's connection.
    if (payload.uid !== this.boundUid(socket, undefined)) {
      const err = { success: false, reason: 'This reconnect ticket belongs to another player' };
      socket.emit('reconnect_failed', err);
      if (typeof cb === 'function') cb(err);
      return;
    }

    const match = this.activeMatches.get(payload.matchId);
    const seatUid = match ? (payload.color === 'w' ? match.whiteUid : match.blackUid) : undefined;
    if (!match || !LIVE_STATUSES.includes(match.status) || seatUid !== payload.uid) {
      const err = { success: false, reason: 'Match terminated or not found' };
      socket.emit('reconnect_failed', err);
      if (typeof cb === 'function') cb(err);
      return;
    }

    // Reattach socket to match
    socket.join(match.matchId);
    if (match.gameCode) socket.join(match.gameCode);

    if (payload.color === 'w') match.whiteSocketId = socket.id;
    else match.blackSocketId = socket.id;

    if (match.reconnectTimeout) {
      clearTimeout(match.reconnectTimeout);
      match.reconnectTimeout = undefined;
    }

    const missedMoves = (match.movesList || []).slice(lastKnownSeq || 0);

    const newTicket = generateReconnectTicket(
      match.matchId,
      payload.uid,
      payload.color,
      match.movesCount
    );

    const res = {
      success: true,
      matchId: match.matchId,
      fen: match.chess.fen(),
      pgn: match.chess.pgn(),
      turn: match.chess.turn(),
      missedMoves,
      whiteSecondsRemaining: Math.round(match.whiteSecondsRemaining),
      blackSecondsRemaining: Math.round(match.blackSecondsRemaining),
      status: match.status,
      ticket: newTicket,
    };

    socket.emit('reconnect_success', res);
    socket.to(match.matchId).emit('playerReconnected', { uid: this.boundUid(socket, payload.uid), color: payload.color });
    if (typeof cb === 'function') cb(res);
  }

  // ---- Create / join / cancel ----

  private handleCreateGame(
    socket: Socket,
    data: any,
    cb?: (res: any) => void,
  ): void {
    try {
      const {
        timeControl,
        side,
        playerInfo,
        customCode,
      } = data ?? {};
      const uid = this.boundUid(socket, undefined) || socket.id;
      const res = this.createCustomRoom({
        hostUid: uid,
        hostName:
          playerInfo?.displayName ??
          playerInfo?.name ??
          'Player 1',
        hostRating:
          playerInfo?.elo ?? playerInfo?.rating ?? 1200,
        socketId: socket.id,
        timeControl,
        side,
        customCode,
      });

      socket.join(res.gameId);
      if (res.gameCode) socket.join(res.gameCode);

      socket.emit('gameCreated', {
        gameCode: res.gameCode,
        gameId: res.gameId,
      });
      socket.emit('waitingForOpponent', {
        gameCode: res.gameCode,
        gameId: res.gameId,
        message: `Waiting for opponent... Share code: ${res.gameCode}`,
        expiresInSeconds: 300,
      });

      if (typeof cb === 'function')
        cb({ gameCode: res.gameCode, gameId: res.gameId });
    } catch (err: any) {
      if (typeof cb === 'function') cb({ error: err.message });
      else socket.emit('createError', { error: err.message });
    }
  }

  private handleCancelWaiting(
    socket: Socket,
    data: any,
    cb?: any,
  ): void {
    const { gameCode, matchId, gameId } = data ?? {};
    const target = gameCode ?? matchId ?? gameId;
    const match = this.getMatch(target);
    if (!match || match.status !== 'waiting') return;

    if (match.waitingTimer) {
      clearTimeout(match.waitingTimer);
      match.waitingTimer = undefined;
    }
    match.status = 'cancelled';
    this.io.to(match.matchId).emit('gameCancelled', {
      gameId: match.matchId,
      gameCode: match.gameCode,
      reason: 'Game was cancelled by the host.',
    });
    this.cleanupMatch(match.matchId);
    if (typeof cb === 'function') cb({ success: true });
  }

  private handleJoinGame(
    socket: Socket,
    data: any,
    cb?: (res: any) => void,
  ): void {
    try {
      const { gameCode, matchId, playerInfo } = data ?? {};
      const code = (gameCode ?? matchId ?? '').toString();
      const uid = this.boundUid(socket, undefined) || socket.id;

      const res = this.joinCustomRoom(code, {
        uid,
        name:
          playerInfo?.displayName ??
          playerInfo?.name ??
          'Player 2',
        rating:
          playerInfo?.elo ?? playerInfo?.rating ?? 1200,
        socketId: socket.id,
      });

      socket.join(res.match.matchId);
      if (res.match.gameCode) socket.join(res.match.gameCode);

      socket.emit('gameJoined', {
        color: res.playerColor,
        gameId: res.match.matchId,
        gameCode: res.match.gameCode,
      });

      if (typeof cb === 'function')
        cb({
          color: res.playerColor,
          gameId: res.match.matchId,
          gameCode: res.match.gameCode,
        });
    } catch (err: any) {
      if (typeof cb === 'function') cb({ error: err.message });
      else socket.emit('joinError', { error: err.message });
    }
  }

  private joinMatchRoom(socket: Socket, data: any, cb?: any): void {
    this.handleJoinMatchRoom(socket, data, cb).catch((e) => {
      console.error('[Socket] join_match failed:', e?.message ?? e);
      if (typeof cb === 'function') cb({ error: 'Could not open this game. Try again.' });
    });
  }

  private async handleJoinMatchRoom(
    socket: Socket,
    data: any,
    cb?: any,
  ): Promise<void> {
    const { matchId, gameId, gameCode, uid: claimedUid, session } = data ?? {};
    const uid = this.boundUid(socket, claimedUid);
    const id = matchId ?? gameId ?? gameCode;
    if (!id || typeof id !== 'string') {
      if (typeof cb === 'function')
        cb({ error: 'Missing room ID or code' });
      return;
    }

    let match = this.getMatch(id);
    if (this.store) {
      // The saved record is the only source of the game; what the browser sends is ignored.
      if (!match) match = await this.loadMatch(id);
      else if (match.movesCount === 0 && LIVE_STATUSES.includes(match.status)) await this.refreshSeats(match);
      if (!match) {
        if (typeof cb === 'function') cb({ error: 'Match room not found.' });
        return;
      }
    } else {
      // No database access (local development only): the room is rebuilt from the browser's record.
      if (!match) {
        // Without the room's record the game would start at the opening position, so refuse.
        if (!positionOrNull(session?.fen)) {
          if (typeof cb === 'function') cb({ error: 'Match room not found.' });
          return;
        }
        console.log(`[Socket] Bootstrapping match room for ${id}`);
        match = this.bootstrapMatch(id, { session, uid });
      }
      if (session) {
        const sWhiteUid = session.whiteId || session.whitePlayer?.uid;
        const sBlackUid = session.blackId || session.blackPlayer?.uid;
        // A browser's record may fill seats, never move a player who has already played here.
        const played = match.movedVerified ?? new Set<string>();
        if (sWhiteUid && sWhiteUid !== 'guest_white' && !played.has(match.whiteUid)) {
          match.whiteUid = sWhiteUid;
          if (session.whitePlayer?.displayName) match.whiteName = session.whitePlayer.displayName;
        }
        if (sBlackUid && sBlackUid !== 'guest_black' && !played.has(match.blackUid)) {
          match.blackUid = sBlackUid;
          if (session.blackPlayer?.displayName) match.blackName = session.blackPlayer.displayName;
        }
      }
    }

    socket.join(match.matchId);
    if (match.gameCode) socket.join(match.gameCode);

    if (uid) {
      if (uid === match.whiteUid) {
        match.whiteSocketId = socket.id;
      } else if (uid === match.blackUid) {
        match.blackSocketId = socket.id;
      } else if (this.store) {
        // Seats come only from the saved record (a player joins a room there); anyone else watches.
      } else if (!match.whiteUid || match.whiteUid === 'guest_white') {
        match.whiteUid = uid;
        match.whiteSocketId = socket.id;
      } else if (!match.blackUid || match.blackUid === 'guest_black') {
        match.blackUid = uid;
        match.blackSocketId = socket.id;
      } else if (session) {
        const sWhiteUid = session.whiteId || session.whitePlayer?.uid;
        const sBlackUid = session.blackId || session.blackPlayer?.uid;
        const played = match.movedVerified ?? new Set<string>();
        if (sWhiteUid === uid && !played.has(match.whiteUid)) {
          match.whiteUid = uid;
          match.whiteSocketId = socket.id;
        } else if (sBlackUid === uid && !played.has(match.blackUid)) {
          match.blackUid = uid;
          match.blackSocketId = socket.id;
        }
      }
      if (uid === match.whiteUid || uid === match.blackUid) this.userToMatch.set(uid, match.matchId);
    }

    this.resumeIfPlayersBack(match);
    this.maybeBotMove(match);

    const roomState = {
      success: true,
      matchId: match.matchId,
      gameCode: match.gameCode,
      fen: match.chess.fen(),
      pgn: match.chess.pgn(),
      turn: match.chess.turn(),
      whiteSecondsRemaining: Math.round(match.whiteSecondsRemaining),
      blackSecondsRemaining: Math.round(match.blackSecondsRemaining),
      movesCount: match.movesCount,
      status: match.status,
      version: match.version ?? 0,
      whitePlayer: { uid: match.whiteUid, name: match.whiteName, rating: match.whiteRating },
      blackPlayer: { uid: match.blackUid, name: match.blackName, rating: match.blackRating },
    };

    socket.emit('match_joined', roomState);
    socket.emit('roomJoined', roomState);
    if (typeof cb === 'function') cb(roomState);
  }

  // ---- Saved copy (online_matches) ----

  /** A match the server does not hold, read from its saved record. */
  private loadMatch(id: string): Promise<MatchSession | undefined> {
    const key = id.trim();
    const inFlight = this.loading.get(key);
    if (inFlight) return inFlight;
    const p = (async () => {
      if (!this.store || !key || key.includes('/') || key.length > 200) return undefined;
      let docId = key;
      let data = await this.store.load(docId);
      if (!data && key.toUpperCase() !== key) {
        docId = key.toUpperCase();
        data = await this.store.load(docId);
      }
      if (!data) return undefined;
      const existing = this.getMatch(docId);
      if (existing) return existing;
      return this.adopt(docId, data);
    })().finally(() => this.loading.delete(key));
    this.loading.set(key, p);
    return p;
  }

  /** Puts a saved match back into play. Finished or unusable records are left alone. */
  private adopt(id: string, data: Record<string, any>): MatchSession | undefined {
    const restored = matchFromStored(id, data);
    if (restored.kind !== 'live') {
      if (restored.kind === 'unusable') console.warn(`[Matches] Not loading ${id}: ${restored.why}.`);
      return undefined;
    }
    const match = restored.match;
    if (data?.visibility === 'private') match.isPrivate = true;
    this.activeMatches.set(match.matchId, match);
    if (match.gameCode && match.gameCode !== match.matchId && !this.activeMatches.has(match.gameCode)) {
      this.activeMatches.set(match.gameCode, match);
      this.codeToMatchId.set(match.gameCode, match.matchId);
    }
    if (match.whiteUid) this.userToMatch.set(match.whiteUid, match.matchId);
    if (match.blackUid) this.userToMatch.set(match.blackUid, match.matchId);

    if (restored.fate) {
      // The winner was choosing Execute or Spare: they get what was left of their time.
      const wait = Math.max(1000, restored.fate.deadline - Date.now() + 5000);
      const timer = setTimeout(() => this.settleFate(match, 'execute'), wait);
      match.pendingFate = { winner: restored.fate.winner, deadline: restored.fate.deadline, timer, rated: restored.fate.rated };
    } else if (match.status === 'active') {
      // The clocks stay as they were at the last move until the players are back (or the grace runs out).
      match.resumePending = true;
      match.resumeTimer = setTimeout(() => this.resumeClocks(match), this.resumeGraceMs);
    }
    return match;
  }

  /** Before the first move, a player may still join the room: seats are read again from the record. */
  private async refreshSeats(match: MatchSession): Promise<void> {
    if (!this.store) return;
    const data = await this.store.load(match.matchId);
    if (!data || match.movesCount > 0) return;
    const white = String(data.whitePlayer?.uid || data.whiteId || '');
    const black = String(data.blackPlayer?.uid || data.blackId || '');
    if (white) { match.whiteUid = white; match.whiteName = data.whitePlayer?.displayName ?? match.whiteName; match.whiteRating = Number(data.whitePlayer?.elo) || match.whiteRating; }
    if (black) { match.blackUid = black; match.blackName = data.blackPlayer?.displayName ?? match.blackName; match.blackRating = Number(data.blackPlayer?.elo) || match.blackRating; }
    match.docPlayers = { white: data.whitePlayer ?? null, black: data.blackPlayer ?? null };
    const real = (u: string) => !!u && u !== 'guest_white' && u !== 'guest_black';
    if (match.status === 'waiting' && real(match.whiteUid) && real(match.blackUid)) match.status = 'starting';
    if (match.whiteUid) this.userToMatch.set(match.whiteUid, match.matchId);
    if (match.blackUid) this.userToMatch.set(match.blackUid, match.matchId);
  }

  /** Saves the match (in order, one write at a time per match). */
  private persist(match: MatchSession, extra: Record<string, unknown> = {}): Promise<void> {
    if (!this.store) return Promise.resolve();
    match.version = (match.version ?? 0) + 1;
    const fields = { ...snapshotOf(match), ...extra };
    const store = this.store;
    const prev = this.saveChains.get(match.matchId) ?? Promise.resolve();
    const attempt = async () => {
      let lastErr: any;
      for (let i = 0; i <= this.saveRetryMs.length; i++) {
        if (i > 0) await new Promise((r) => setTimeout(r, this.saveRetryMs[i - 1]));
        try {
          await store.save(match.matchId, fields);
          this.noteSave(true);
          return;
        } catch (e) {
          lastErr = e;
        }
      }
      this.noteSave(false);
      throw lastErr;
    };
    const next = prev
      .then(attempt)
      .catch((e) => console.error(`[Matches] Could not save ${match.matchId} (version ${fields.serverVersion}) after retries:`, e?.message ?? e));
    this.saveChains.set(match.matchId, next);
    return next;
  }

  private noteSave(ok: boolean): void {
    const h = this.storeHealth;
    if (ok) {
      if (h.consecutiveFailures >= MatchmakingEngine.DEGRADED_AFTER) console.log('[Matches] Saving works again; new games are allowed.');
      h.consecutiveFailures = 0;
      h.lastSuccessAt = Date.now();
      return;
    }
    h.consecutiveFailures++;
    h.totalFailures++;
    h.lastFailureAt = Date.now();
    if (h.consecutiveFailures === MatchmakingEngine.DEGRADED_AFTER) {
      console.error('[Matches] DEGRADED: games cannot be saved; new games are refused until saving works again.');
      this.scheduleProbe();
    }
  }

  /** While degraded, one tiny write every 30 s checks whether saving works again. */
  private scheduleProbe(): void {
    if (this.probeTimer || !this.store?.probe) return;
    this.probeTimer = setTimeout(async () => {
      this.probeTimer = null;
      if (this.storeHealth.consecutiveFailures < MatchmakingEngine.DEGRADED_AFTER) return;
      try {
        await this.store!.probe!();
        this.noteSave(true);
      } catch {
        this.scheduleProbe();
      }
    }, 30_000);
    (this.probeTimer as any).unref?.();
  }

  static readonly DEGRADED_AFTER = 3;

  /** Why new games are refused right now, or null when they may start. */
  public newGameBlocker(): string | null {
    if (!this.requireDurable) return null;
    if (!this.store || this.store.durable === false) return 'Online games are paused: the game server cannot save games right now. Please try again later.';
    if (this.storeHealth.consecutiveFailures >= MatchmakingEngine.DEGRADED_AFTER) return 'Online games are paused for a moment: the game server cannot save games right now. Please try again in a minute.';
    return null;
  }

  /** For the health check: no player data, only counts and times. */
  public storeStatus() {
    return {
      durable: !!this.store && this.store.durable !== false,
      acceptingNewGames: this.newGameBlocker() === null,
      activeMatches: this.activeMatches.size,
      queued: this.queue.size,
      ...this.storeHealth,
    };
  }

  /** Waits for every save in flight (tests and shutdown). */
  public async flushSaves(): Promise<void> {
    await Promise.all([...this.saveChains.values()]);
  }

  /** A restored game: once both players are back (or the human, against a server opponent), the clocks run again. */
  private resumeIfPlayersBack(match: MatchSession): void {
    if (!match.resumePending) return;
    const connected = (sid?: string) => !!sid && !!this.io.sockets?.sockets?.get?.(sid);
    const whiteHere = isBotUid(match.whiteUid) || connected(match.whiteSocketId);
    const blackHere = isBotUid(match.blackUid) || connected(match.blackSocketId);
    if (whiteHere && blackHere) this.resumeClocks(match);
  }

  private resumeClocks(match: MatchSession): void {
    if (!match.resumePending) return;
    match.resumePending = false;
    if (match.resumeTimer) { clearTimeout(match.resumeTimer); match.resumeTimer = undefined; }
    if (match.status !== 'active') return;
    match.lastMoveAt = Date.now();
    startMatchTimers(
      match,
      (payload) => this.io.to(match.matchId).emit('timerUpdate', payload),
      (payload) => this.io.to(match.matchId).emit('clock_sync', payload),
      (flagged) => this.onFlag(match, flagged),
    );
    // Saved with the time the clock started again, so browsers count from it.
    void this.persist(match);
    this.io.to(match.matchId).emit('clock_sync', {
      white: Math.round(match.whiteSecondsRemaining),
      black: Math.round(match.blackSecondsRemaining),
      whiteMs: Math.round(match.whiteSecondsRemaining * 1000),
      blackMs: Math.round(match.blackSecondsRemaining * 1000),
      activeColor: match.chess.turn(),
    });
    this.maybeBotMove(match);
  }

  /**
   * Restores the games that were being played when the server stopped. Finished games and games
   * not saved for RESTORE_MAX_AGE_MS are left alone.
   */
  public async restoreLiveMatches(): Promise<{ restored: number; skipped: number }> {
    if (!this.store) return { restored: 0, skipped: 0 };
    const live = await this.store.listLive();
    let restored = 0;
    let skipped = 0;
    const now = Date.now();
    for (const { id, data } of live) {
      const at = data?.serverUpdatedAt;
      const savedAt = typeof at === 'number' ? at : typeof at?.toMillis === 'function' ? at.toMillis() : 0;
      if (typeof data?.serverVersion !== 'number' || !savedAt || now - savedAt > RESTORE_MAX_AGE_MS || this.getMatch(id)) {
        skipped++;
        continue;
      }
      if (this.adopt(id, data)) restored++;
      else skipped++;
    }
    return { restored, skipped };
  }

  // ---- Server-played opponents (worldwide ww_ challengers) ----

  private maybeBotMove(match: MatchSession): void {
    if (match.botTimer || match.resumePending) return;
    if (match.status !== 'active' && match.status !== 'starting') return;
    const turn = match.chess.turn();
    const botUid = turn === 'w' ? match.whiteUid : match.blackUid;
    if (!isBotUid(botUid)) return;
    // The human must have taken their seat first.
    const humanSocket = turn === 'w' ? match.blackSocketId : match.whiteSocketId;
    if (!humanSocket) return;
    const elo = (turn === 'w' ? match.whiteRating : match.blackRating) ?? 1500;
    match.botTimer = setTimeout(() => {
      match.botTimer = undefined;
      if (match.chess.turn() !== turn || (match.status !== 'active' && match.status !== 'starting')) return;
      let move: ReturnType<typeof getBotMoveForElo> = null;
      try {
        move = getBotMoveForElo(new Chess(match.chess.fen()), elo);
      } catch (e: any) {
        console.error(`[Bot] No move in ${match.matchId}:`, e?.message ?? e);
      }
      if (!move) return;
      let result: ReturnType<Chess['move']> | null = null;
      try { result = match.chess.move({ from: move.from, to: move.to, promotion: move.promotion ?? 'q' }); } catch { result = null; }
      if (!result) return;
      this.commitMove(match, result, turn, 0);
    }, this.botDelay());
  }

  // ---- Move handling ----

  private handleMakeMove(socket: Socket, data: any, cb?: any): void {
    this.makeMove(socket, data, cb).catch((e) => {
      const err = 'Move execution error';
      console.error('[Socket] make_move failed:', e?.message ?? e);
      socket.emit('move_rejected', { error: err });
      if (typeof cb === 'function') cb({ error: err });
    });
  }

  private async makeMove(
    socket: Socket,
    data: any,
    cb?: any,
  ): Promise<void> {
    const {
      gameId,
      matchId,
      from,
      to,
      promotionPiece,
      promotion,
      uid: claimedUid,
    } = data ?? {};
    const uid = this.boundUid(socket, claimedUid);
    const id = gameId ?? matchId;
    if (!id) {
      const err = 'Match room not found.';
      socket.emit('move_rejected', { error: err });
      socket.emit('moveRejected', { error: err });
      if (typeof cb === 'function') cb({ error: err });
      return;
    }

    let match = this.getMatch(id);
    if (!match && this.store) {
      // A game the server does not hold is read from its saved record, never from the move.
      match = await this.loadMatch(String(id));
      if (!match) {
        const err = 'Match room not found.';
        socket.emit('move_rejected', { error: err });
        socket.emit('moveRejected', { error: err });
        if (typeof cb === 'function') cb({ error: err });
        return;
      }
    }
    if (!match) {
      // No database access (local development only).
      // A room the server lost is rebuilt from the position the move was made FROM (fromFen).
      // The move's own fen is the position after it, so it cannot start the room; without a
      // base the client rejoins with its record instead.
      const base = positionOrNull(data?.fromFen);
      if (!base) {
        const err = 'Match room not found.';
        socket.emit('move_rejected', { error: err });
        socket.emit('moveRejected', { error: err });
        if (typeof cb === 'function') cb({ error: err });
        return;
      }
      match = this.bootstrapMatch(id, { ...data, fen: base }, uid);
    }

    const room = match;
    // Concurrency lock: queue behind any in-flight move for this match.
    const previousLock =
      this.moveLocks.get(room.matchId) ?? Promise.resolve();
    const currentOperation = previousLock
      .then(() => {
        // Validate with Zod schema for SEC-01 server-authoritative move ingestion
        const parsed = MovePayloadSchema.safeParse(data);
        if (!parsed.success) {
          const err = 'Invalid move format coordinates.';
          socket.emit('move_rejected', { error: err });
          if (typeof cb === 'function') cb({ error: err });
          return;
        }
        return this.processMove(
          socket,
          room,
          {
            from: parsed.data.from,
            to: parsed.data.to,
            promotionPiece: parsed.data.promotionPiece ?? parsed.data.promotion,
            promotion: parsed.data.promotion ?? parsed.data.promotionPiece,
            uid,
            fen: parsed.data.fen,
            clientTimestamp: parsed.data.clientTimestamp,
          },
          cb,
        );
      })
      .catch((err) => {
        socket.emit('move_rejected', {
          error: err.message ?? 'Move execution error',
        });
        if (typeof cb === 'function')
          cb({ error: err.message });
      });

    this.moveLocks.set(room.matchId, currentOperation);
  }

  // ---- Resign / draw ----

  private handleResign(socket: Socket, data: any): void {
    const { gameId, matchId, uid: claimedUid } = data ?? {};
    const uid = this.boundUid(socket, claimedUid);
    const match = this.getMatch(gameId ?? matchId);
    if (!match) return;
    if (match.status !== 'active' && match.status !== 'starting')
      return;
    // Only a player in this game may resign it
    const isPlayer = socket.id === match.whiteSocketId || socket.id === match.blackSocketId
      || (!!uid && (uid === match.whiteUid || uid === match.blackUid));
    if (!isPlayer) return;

    const isWhite =
      (uid && uid === match.whiteUid) ||
      socket.id === match.whiteSocketId;
    const winner = isWhite ? 'b' : 'w';
    this.finishGameOver(match, 'resignation', winner);
  }

  private handleOfferDraw(socket: Socket, data: any): void {
    const { gameId, matchId, uid: claimedUid, playerName } = data ?? {};
    const uid = this.boundUid(socket, claimedUid);
    const match = this.getMatch(gameId ?? matchId);
    if (!match || match.status !== 'active') return;
    const seat = this.seatOf(socket, match);
    if (!seat) return;

    // A server-played opponent declines.
    if (isBotUid(seat === 'w' ? match.blackUid : match.whiteUid)) {
      socket.emit('drawDeclined');
      socket.emit('draw_declined');
      return;
    }

    match.drawOfferedBy = uid;
    void this.persist(match);
    socket.to(match.matchId).emit('drawOffered', {
      playerName: playerName ?? 'Opponent',
      uid,
    });
    socket.to(match.matchId).emit('draw_offered', {
      playerName: playerName ?? 'Opponent',
      uid,
    });
  }

  private handleAcceptDraw(socket: Socket, data: any): void {
    const { gameId, matchId } = data ?? {};
    const match = this.getMatch(gameId ?? matchId);
    if (!match || match.status !== 'active') return;
    // Only the other player accepts a draw that was offered.
    const seat = this.seatOf(socket, match);
    const offeredBy = match.drawOfferedBy;
    if (!seat || !offeredBy || offeredBy === (seat === 'w' ? match.whiteUid : match.blackUid)) return;

    this.io.to(match.matchId).emit('drawAccepted');
    this.io.to(match.matchId).emit('draw_accepted');
    this.finishGameOver(match, 'agreement', 'draw');
  }

  private handleDeclineDraw(socket: Socket, data: any): void {
    const { gameId, matchId } = data ?? {};
    const match = this.getMatch(gameId ?? matchId);
    if (!match || !match.drawOfferedBy || !this.seatOf(socket, match)) return;

    match.drawOfferedBy = null;
    void this.persist(match);
    socket.to(match.matchId).emit('drawDeclined');
    socket.to(match.matchId).emit('draw_declined');
  }

  // ---- Rematch Handling ----

  private handleOfferRematch(socket: Socket, data: any): void {
    const { gameId, matchId, uid: claimedUid } = data ?? {};
    const uid = this.boundUid(socket, claimedUid);
    const match = this.getMatch(gameId ?? matchId);
    if (!match) return;
    // Only a player, and only once the game is over (and the winner has chosen).
    const seat = this.seatOf(socket, match);
    if (!seat || match.status !== 'completed' || match.pendingFate) return;

    match.rematchOfferedBy = uid;
    // A server-played opponent always accepts.
    if (isBotUid(seat === 'w' ? match.blackUid : match.whiteUid)) {
      this.startRematch(match);
      return;
    }
    void this.persist(match);
    socket.to(match.matchId).emit('rematch_offered', {
      uid: match.rematchOfferedBy,
      offeredBy: match.rematchOfferedBy
    });
    socket.to(match.matchId).emit('rematchOffered', {
      uid: match.rematchOfferedBy,
      offeredBy: match.rematchOfferedBy
    });
  }

  private handleAcceptRematch(socket: Socket, data: any): void {
    const { gameId, matchId } = data ?? {};
    const match = this.getMatch(gameId ?? matchId);
    if (!match || match.status !== 'completed' || match.pendingFate) return;
    // Only the other player accepts a rematch that was offered.
    const seat = this.seatOf(socket, match);
    const offeredBy = match.rematchOfferedBy;
    if (!seat || !offeredBy || offeredBy === (seat === 'w' ? match.whiteUid : match.blackUid)) return;
    this.startRematch(match);
  }

  private startRematch(match: MatchSession): void {
    // Swap colors for both players
    const prevWhiteUid = match.whiteUid;
    const prevBlackUid = match.blackUid;
    const prevWhiteName = match.whiteName;
    const prevBlackName = match.blackName;
    const prevWhiteRating = match.whiteRating;
    const prevBlackRating = match.blackRating;
    const prevWhiteSocket = match.whiteSocketId;
    const prevBlackSocket = match.blackSocketId;

    match.whiteUid = prevBlackUid;
    match.blackUid = prevWhiteUid;
    match.whiteName = prevBlackName;
    match.blackName = prevWhiteName;
    match.whiteRating = prevBlackRating;
    match.blackRating = prevWhiteRating;
    match.whiteSocketId = prevBlackSocket;
    match.blackSocketId = prevWhiteSocket;

    // Reset chess board & clocks; the new game is rated on its own.
    match.gameNumber = (match.gameNumber ?? 1) + 1;
    match.chess = new Chess();
    match.fromOpening = true;
    match.movedVerified = new Set();
    match.resultRecorded = false;
    if (match.pendingFate) { clearTimeout(match.pendingFate.timer); match.pendingFate = undefined; }
    match.status = 'active';
    match.movesCount = 0;
    match.movesList = [];
    match.capturedByWhite = [];
    match.capturedByBlack = [];
    match.whiteSecondsRemaining = match.timeControl.initialSeconds;
    match.blackSecondsRemaining = match.timeControl.initialSeconds;
    match.lastMoveAt = Date.now();
    match.rematchOfferedBy = null;
    match.drawOfferedBy = null;
    match.endReason = undefined;
    match.endWinner = undefined;
    match.fateChoice = undefined;
    const prevDocWhite = match.docPlayers?.white ?? null;
    const prevDocBlack = match.docPlayers?.black ?? null;
    match.docPlayers = { white: prevDocBlack, black: prevDocWhite };

    stopMatchTimers(match);
    startMatchTimers(
      match,
      (payload) => this.io.to(match.matchId).emit('timerUpdate', payload),
      (payload) => this.io.to(match.matchId).emit('clock_sync', payload),
      (flagged) => this.onFlag(match, flagged),
    );

    const rematchPayload = {
      matchId: match.matchId,
      gameCode: match.gameCode,
      whitePlayer: {
        uid: match.whiteUid,
        name: match.whiteName,
        displayName: match.whiteName,
        rating: match.whiteRating,
        elo: match.whiteRating,
      },
      blackPlayer: {
        uid: match.blackUid,
        name: match.blackName,
        displayName: match.blackName,
        rating: match.blackRating,
        elo: match.blackRating,
      },
      fen: match.chess.fen(),
      turn: 'w',
      whiteSecondsRemaining: match.whiteSecondsRemaining,
      blackSecondsRemaining: match.blackSecondsRemaining,
      status: 'active',
      movesCount: 0
    };

    void this.persist(match, {
      ...(prevDocBlack ? { whitePlayer: prevDocBlack } : {}),
      ...(prevDocWhite ? { blackPlayer: prevDocWhite } : {}),
      whiteId: match.whiteUid || null,
      blackId: match.blackUid || null,
    });
    this.maybeBotMove(match);

    this.io.to(match.matchId).emit('rematch_started', rematchPayload);
    this.io.to(match.matchId).emit('rematchStarted', rematchPayload);
    this.io.to(match.matchId).emit('game_reset', rematchPayload);
  }

  private handleDeclineRematch(socket: Socket, data: any): void {
    const { gameId, matchId } = data ?? {};
    const match = this.getMatch(gameId ?? matchId);
    if (!match || !match.rematchOfferedBy || !this.seatOf(socket, match)) return;

    match.rematchOfferedBy = null;
    void this.persist(match);
    socket.to(match.matchId).emit('rematch_declined');
    socket.to(match.matchId).emit('rematchDeclined');
  }

  // ---- Board state query ----

  private handleGetBoardState(
    socket: Socket,
    data: any,
    cb?: (res: any) => void,
  ): void {
    const { gameId, matchId } = data ?? {};
    const match = this.getMatch(gameId ?? matchId);
    if (match) {
      const state = this.getGameState(match.matchId);
      if (typeof cb === 'function') cb(state);
      else socket.emit('boardState', state);
    } else {
      if (typeof cb === 'function')
        cb({ error: 'Game not found' });
    }
  }

  // ---- Queue ----

  private handleJoinQueue(socket: Socket, data: any): void {
    // Everything else the client claims is clamped; a malformed message must not break pairing.
    const { rating, rd, ping, pool, rated, recentColors } = sanitizeQueueClaims(data);
    const uid = this.boundUid(socket, data?.uid);

    const blocker = this.newGameBlocker();
    if (blocker) {
      socket.emit('queue_error', { message: blocker });
      return;
    }

    const unbanTime = this.dodgePenalties.get(uid);
    if (unbanTime && Date.now() < unbanTime) {
      socket.emit('queue_error', {
        message: `You are in a queue timeout. Try again in ${Math.ceil(
          (unbanTime - Date.now()) / 1000,
        )} seconds.`,
      });
      return;
    }

    this.queue.set(uid, {
      socketId: socket.id,
      uid,
      rating,
      rd,
      ping,
      pool,
      rated,
      recentColors,
      joinedAt: Date.now(),
    });

    socket.emit('queue_joined', { pool, status: 'searching' });
  }

  private handleLeaveQueue(socket: Socket, data: any): void {
    const leaver = this.boundUid(socket, data?.uid);
    if (leaver) this.queue.delete(leaver);
  }

  private handleTabBlur(socket: Socket, data: any): void {
    const { matchId, uid: claimedUid } = data;
    const uid = this.boundUid(socket, claimedUid);
    const match = this.getMatch(matchId);
    if (!match || !match.rated) return;

    if (uid === match.whiteUid) {
      match.blurCountWhite++;
    } else if (uid === match.blackUid) {
      match.blurCountBlack++;
    }
  }

  private handleAbortMatch(socket: Socket, data: any): void {
    const { matchId, uid: claimedUid } = data;
    const uid = this.boundUid(socket, claimedUid);
    const match = this.getMatch(matchId);
    if (match && this.seatOf(socket, match) && match.movesCount < 2) this.doAbort(match, uid);
  }

  // ---- Disconnect ----

  private handleDisconnect(socket: Socket): void {
    // Remove from queue if waiting.
    for (const [uid, player] of this.queue.entries()) {
      if (player.socketId === socket.id) {
        this.queue.delete(uid);
      }
    }

    // Check active matches for disconnected player.
    for (const match of this.activeMatches.values()) {
      if (!LIVE_STATUSES.includes(match.status)) continue;

      const isWhite = match.whiteSocketId === socket.id;
      const isBlack = match.blackSocketId === socket.id;
      if (!isWhite && !isBlack) continue;

      const disconnectedUid = isWhite ? match.whiteUid : match.blackUid;
      const color = isWhite ? 'white' : 'black';

      socket.to(match.matchId).emit('opponentDisconnected', {
        color,
        gracePeriodSeconds: 30,
      });
      socket.to(match.matchId).emit('playerDisconnected', {
        uid: disconnectedUid,
        color,
        gracePeriodSeconds: 30,
      });

      if (match.reconnectTimeout)
        clearTimeout(match.reconnectTimeout);
      match.reconnectTimeout = setTimeout(() => {
        if (LIVE_STATUSES.includes(match.status)) {
          if (match.movesCount === 0) {
            this.doAbort(match, 'system');
          } else {
            const winner = isWhite ? 'b' : 'w';
            this.io.to(match.matchId).emit('playerAbandoned', {
              uid: disconnectedUid,
              winner,
            });
            this.finishGameOver(match, 'abandoned', winner);
          }
        }
      }, 30000);
    }
  }

  // ---- Internal move execution ----

  private async processMove(
    socket: Socket,
    match: MatchSession,
    data: {
      from: string;
      to: string;
      promotionPiece?: string;
      promotion?: string;
      uid?: string;
      fen?: string;
      clientTimestamp?: number;
    },
    cb?: any,
  ): Promise<void> {
    const { from, to, promotionPiece, promotion, uid: claimedUid, clientTimestamp } = data;
    const uid = this.boundUid(socket, claimedUid);

    socket.join(match.matchId);
    if (match.gameCode) socket.join(match.gameCode);

    if (uid) {
      if (uid === match.whiteUid) match.whiteSocketId = socket.id;
      else if (uid === match.blackUid) match.blackSocketId = socket.id;
      else if (this.store) {
        // Seats come only from the saved record.
      } else if (!match.whiteUid || match.whiteUid === 'guest_white') {
        match.whiteUid = uid;
        match.whiteSocketId = socket.id;
      } else if (!match.blackUid || match.blackUid === 'guest_black') {
        match.blackUid = uid;
        match.blackSocketId = socket.id;
      }
      if (uid === match.whiteUid || uid === match.blackUid) this.userToMatch.set(uid, match.matchId);
    }

    if (
      match.status === 'completed' ||
      match.status === 'aborted' ||
      match.status === 'expired'
    ) {
      const err = 'Game has already ended.';
      socket.emit('move_rejected', { error: err });
      if (typeof cb === 'function') cb({ error: err });
      return;
    }

    const activeTurn = match.chess.turn();
    const isWhite =
      (uid && uid === match.whiteUid) ||
      socket.id === match.whiteSocketId;
    const isBlack =
      (uid && uid === match.blackUid) ||
      socket.id === match.blackSocketId;
    const playerColor = isWhite
      ? 'w'
      : isBlack
        ? 'b'
        : null;

    // Once both seats are taken, only those two players may move; a spectator or a stranger may not.
    // With a saved record, only a seated player ever moves.
    const seatsTaken = !!match.whiteUid && !!match.blackUid
      && match.blackUid !== 'guest_black' && match.blackUid !== match.whiteUid;
    if (!playerColor && (seatsTaken || this.store)) {
      const err = 'You are not a player in this game.';
      socket.emit('move_rejected', { error: err });
      socket.emit('moveRejected', { error: err });
      if (typeof cb === 'function') cb({ error: err });
      return;
    }

    if (playerColor && playerColor !== activeTurn) {
      const isSolo =
        !match.blackUid ||
        match.blackUid === 'guest_black' ||
        match.blackUid === '' ||
        match.blackUid === match.whiteUid;

      if (!isSolo) {
        const piece = match.chess.get(from as any);
        if (piece && piece.color !== playerColor) {
          const err = 'Not your turn.';
          socket.emit('move_rejected', { error: err });
          socket.emit('moveRejected', { error: err });
          if (typeof cb === 'function') cb({ error: err });
          return;
        }
      }
    }

    // A move is legal only from the server's own position. The server never adopts a position
    // sent by a client: a board that is behind would replace the match's real position.
    // chess.js throws on an illegal move; that is reported below as an illegal move.
    if (match.resumePending && playerColor) this.resumeClocks(match);

    // A move that arrives after the mover's clock has run out loses on time; it is never played.
    // Without this the move was applied and broadcast first, and the game then ended on time with
    // that extra move in its record. The same lag allowance as the clock's (at most 400 ms) applies.
    if (match.precisionClock && match.status === 'active' && playerColor) {
      const nowMs = Date.now();
      const rtt = clientTimestamp && clientTimestamp <= nowMs ? Math.max(0, (nowMs - clientTimestamp) * 2) : 0;
      if (match.precisionClock.isOutOfTime(rtt)) {
        this.onFlag(match, activeTurn);
        const err = 'Time is up.';
        socket.emit('move_rejected', { error: err });
        socket.emit('moveRejected', { error: err });
        if (typeof cb === 'function') cb({ error: err });
        return;
      }
    }

    const promo = promotionPiece ?? promotion ?? 'q';
    let moveResult: ReturnType<Chess['move']> | null = null;
    try {
      moveResult = match.chess.move({
        from: from as any,
        to: to as any,
        promotion: promo,
      });
    } catch {
      moveResult = null;
    }

    if (!moveResult) {
      const err = 'Illegal move sequence detected.';
      socket.emit('move_rejected', { error: err });
      socket.emit('moveRejected', { error: err });
      if (typeof cb === 'function') cb({ error: err });
      return;
    }

    // A move made from a verified sign-in, by the account sitting on that side, is what makes a
    // player count as having played this game (see ratingEligible).
    {
      const verified = (socket.data as any)?.verifiedUid as string | null | undefined;
      const seatUid = moveResult.color === 'w' ? match.whiteUid : match.blackUid;
      if (verified && uid === verified && seatUid === verified) (match.movedVerified ??= new Set()).add(verified);
    }

    // Lag compensation from the client's timestamp.
    const nowMs = Date.now();
    const rttMs = clientTimestamp && clientTimestamp <= nowMs ? Math.max(0, (nowMs - clientTimestamp) * 2) : 0;
    this.commitMove(match, moveResult, activeTurn, rttMs, cb);
  }

  /**
   * An accepted move: clocks, move list, broadcast, end of game, the saved copy and a
   * server-played reply. Used for players' moves and for server-played opponents.
   */
  private commitMove(
    match: MatchSession,
    moveResult: NonNullable<ReturnType<Chess['move']>>,
    activeTurn: 'w' | 'b',
    rttMs: number,
    cb?: any,
  ): void {
    const from = moveResult.from;
    const to = moveResult.to;
    const now = Date.now();
    const elapsed = Math.max(0, (now - match.lastMoveAt) / 1000);

    if (moveResult.captured) {
      if (moveResult.color === 'w') {
        match.capturedByWhite.push(moveResult.captured);
      } else {
        match.capturedByBlack.push(moveResult.captured);
      }
    }

    match.movesList.push({
      from,
      to,
      san: moveResult.san,
      piece: moveResult.piece,
      captured: moveResult.captured,
      timestamp: now,
    });

    // Update clocks with precision engine & NTP lag compensation

    if (match.precisionClock) {
      const snap = match.precisionClock.switchTurn(rttMs);
      match.whiteSecondsRemaining = snap.whiteSecondsRemaining;
      match.blackSecondsRemaining = snap.blackSecondsRemaining;
    } else if (match.movesCount > 0) {
      const inc = match.timeControl?.incrementSeconds ?? 0;
      if (activeTurn === 'w') {
        match.whiteSecondsRemaining = Math.max(
          0,
          match.whiteSecondsRemaining - elapsed + inc,
        );
      } else {
        match.blackSecondsRemaining = Math.max(
          0,
          match.blackSecondsRemaining - elapsed + inc,
        );
      }
    }

    match.lastMoveAt = now;
    match.movesCount++;

    if (match.status === 'starting' || match.status === 'waiting') {
      if (match.abortTimer) clearTimeout(match.abortTimer);
      if (match.waitingTimer) clearTimeout(match.waitingTimer);
      match.status = 'active';
      startMatchTimers(
        match,
        (payload) =>
          this.io.to(match.matchId).emit('timerUpdate', payload),
        (payload) =>
          this.io.to(match.matchId).emit('clock_sync', payload),
        (flagged) => this.onFlag(match, flagged),
      );
    }

    const legalMoves = match.chess
      .moves({ verbose: true })
      .map((m) => ({ from: m.from, to: m.to, san: m.san }));

    const movePayload = {
      gameId: match.matchId,
      matchId: match.matchId,
      from,
      to,
      san: moveResult.san,
      fen: match.chess.fen(),
      pgn: match.chess.pgn(),
      turn: match.chess.turn(),
      captured: {
        white: match.capturedByWhite,
        black: match.capturedByBlack,
      },
      lastMove: { from, to },
      check: match.chess.inCheck(),
      checkmate: match.chess.isCheckmate(),
      stalemate: match.chess.isStalemate(),
      legalMoves,
      whiteSecondsRemaining: Math.round(match.whiteSecondsRemaining),
      blackSecondsRemaining: Math.round(match.blackSecondsRemaining),
      moveIndex: match.movesCount,
    };

    this.io.to(match.matchId).emit('moveMade', movePayload);
    this.io.to(match.matchId).emit('move_made', movePayload);
    this.io.to(match.matchId).emit('opponent_move', movePayload);
    this.io.to(match.matchId).emit('opponentMove', movePayload);
    if (
      match.gameCode &&
      match.gameCode !== match.matchId
    ) {
      this.io.to(match.gameCode).emit('moveMade', movePayload);
      this.io.to(match.gameCode).emit('move_made', movePayload);
      this.io.to(match.gameCode).emit('opponent_move', movePayload);
      this.io.to(match.gameCode).emit('opponentMove', movePayload);
    }
    if (typeof cb === 'function')
      cb({ success: true, ...movePayload });

    // A move cancels a pending draw offer.
    match.drawOfferedBy = null;

    // Check termination conditions (the result is saved by finishGameOver).
    if (match.chess.isCheckmate()) {
      this.finishGameOver(match, 'checkmate', activeTurn);
    } else if (match.chess.isStalemate()) {
      this.finishGameOver(match, 'stalemate', 'draw');
    } else if (match.chess.isDraw()) {
      this.finishGameOver(match, 'draw', 'draw');
    } else {
      void this.persist(match);
      this.maybeBotMove(match);
    }
  }

  private finishGameOver(
    match: MatchSession,
    reason: string,
    winner: 'w' | 'b' | 'draw' | null,
  ): void {
    // One result per game.
    if (match.endReason) return;
    match.endReason = reason;
    match.endWinner = winner;
    match.drawOfferedBy = null;
    if (match.botTimer) { clearTimeout(match.botTimer); match.botTimer = undefined; }
    if (match.resumeTimer) { clearTimeout(match.resumeTimer); match.resumeTimer = undefined; }
    match.resumePending = false;
    const payload = handleGameOver(match, reason, winner);

    this.io.to(match.matchId).emit('gameOver', payload);
    this.io.to(match.matchId).emit('game_over', payload);

    // Score the finished game against the engine, off the main thread.
    fairPlay.submit(match);

    this.recordResult(match, reason, winner);
    void this.persist(match);
    if ((winner === 'w' || winner === 'b') && (match.gameNumber ?? 1) === 1 && this.onDecided) {
      const winnerUid = winner === 'w' ? match.whiteUid : match.blackUid;
      // After the save, so the record shows the result before the bracket does.
      const decided = this.onDecided;
      void Promise.resolve(this.saveChains.get(match.matchId)).catch(() => undefined).then(() => decided(match.matchId, winnerUid));
    }

    // Defer cleanup so clients have time to review, chat, and rematch
    setTimeout(() => {
      const current = this.activeMatches.get(match.matchId);
      if (current && current.status !== 'active') {
        this.cleanupMatch(match.matchId);
      }
    }, 10 * 60 * 1000);
  }

  /** A clock ran out: the other side wins on time. */
  private onFlag(match: MatchSession, flagged: 'w' | 'b'): void {
    if (match.resultRecorded || match.status === 'completed') return;
    this.finishGameOver(match, 'timeout', flagged === 'w' ? 'b' : 'w');
  }

  /**
   * Hands a finished game to the rating writer when it counts (ratingEligible). After checkmate
   * the winner first chooses Execute or Spare; with no choice by the deadline it is Execute.
   */
  private recordResult(match: MatchSession, reason: string, winner: 'w' | 'b' | 'draw' | null): void {
    if (match.resultRecorded || winner === null) return;
    const eligible = !!this.ratings && ratingEligible({
      whiteUid: match.whiteUid, blackUid: match.blackUid, verifiedJoined: match.movedVerified,
      fromOpening: match.fromOpening, pliesPlayed: match.chess.history().length,
    });
    if (eligible) match.resultRecorded = true;
    // After checkmate by a player (not a server-played opponent) the winner chooses Execute or Spare.
    if (reason === 'checkmate' && winner !== 'draw' && !isBotUid(winner === 'w' ? match.whiteUid : match.blackUid)) {
      const timer = setTimeout(() => this.settleFate(match, 'execute'), (FATE_SECONDS + 5) * 1000);
      match.pendingFate = { winner, deadline: Date.now() + FATE_SECONDS * 1000, timer, rated: eligible };
      return;
    }
    if (eligible) this.saveResult(match, winner, endingFor(reason, winner));
  }

  private settleFate(match: MatchSession, choice: 'execute' | 'spare'): void {
    const fate = match.pendingFate;
    if (!fate) return;
    clearTimeout(fate.timer);
    match.pendingFate = undefined;
    match.fateChoice = choice;
    if (fate.rated) this.saveResult(match, fate.winner, choice);
    void this.persist(match);
  }

  /**
   * The winner's Execute or Spare after checkmate. Only the winner's own connection decides:
   * an account seat is bound to a verified sign-in, a guest seat to its guest connection.
   */
  private handleResolveFate(socket: Socket, data: any, cb?: any): void {
    const reply = (r: object) => { if (typeof cb === 'function') cb(r); };
    const match = this.getMatch(data?.matchId ?? data?.gameId);
    const choice = data?.choice === 'spare' ? 'spare' : data?.choice === 'execute' ? 'execute' : null;
    if (!match || !choice || !match.pendingFate) return reply({ error: 'Nothing to decide.' });
    const acting = this.boundUid(socket, undefined);
    const verified = (socket.data as any)?.verifiedUid as string | null | undefined;
    const winnerUid = match.pendingFate.winner === 'w' ? match.whiteUid : match.blackUid;
    if (!acting || acting !== winnerUid) return reply({ error: 'Only the winner decides.' });
    // A rated result is only ever decided from a verified sign-in.
    if (match.pendingFate.rated && verified !== winnerUid) return reply({ error: 'Only the winner decides.' });
    this.settleFate(match, choice);
    reply({ success: true });
  }

  /** Which side this connection plays in the match, if any. */
  private seatOf(socket: Socket, match: MatchSession): 'w' | 'b' | null {
    const uid = this.boundUid(socket, undefined);
    if (uid && uid === match.whiteUid) return 'w';
    if (uid && uid === match.blackUid) return 'b';
    return null;
  }

  /** A draw by rule (threefold repetition, fifty moves, insufficient material), claimed by a player. */
  private handleClaimDraw(socket: Socket, data: any): void {
    const match = this.getMatch(data?.matchId ?? data?.gameId);
    if (!match || match.status !== 'active' || !this.seatOf(socket, match)) return;
    if (match.chess.isThreefoldRepetition() || match.chess.isDraw()) this.finishGameOver(match, 'draw', 'draw');
  }

  private saveResult(match: MatchSession, winner: 'w' | 'b' | 'draw', ending: import('../../src/utils/rating').GameEnding): void {
    const writer = this.ratings;
    if (!writer) return;
    // Each game of a match (a rematch is the next game) is rated once, under its own key.
    const game = match.gameNumber ?? 1;
    const ratingKey = game > 1 ? `${match.matchId}_g${game}` : match.matchId;
    writer.save({ matchId: ratingKey, whiteUid: match.whiteUid, blackUid: match.blackUid, winner, ending })
      .then((saved) => {
        if (!saved) return;
        const payload = { matchId: match.matchId, white: saved.white, black: saved.black, ending };
        this.io.to(match.matchId).emit('rating_saved', payload);
        // Each player also hears it in their own room, in case they already left the game.
        this.io.to(match.whiteUid).emit('rating_saved', payload);
        this.io.to(match.blackUid).emit('rating_saved', payload);
      })
      .catch((e) => console.error(`[Ratings] Could not save ${match.matchId}:`, e?.message ?? e));
  }

  private doAbort(match: MatchSession, triggeredByUid: string): void {
    if (!LIVE_STATUSES.includes(match.status)) return;
    const { reason, winner } = handleAbort(
      match,
      triggeredByUid,
      (uid, unbanMs) => this.dodgePenalties.set(uid, Date.now() + unbanMs),
    );

    const abortPayload = {
      reason,
      winner,
    };
    match.endReason = 'aborted';
    void this.persist(match);
    this.io.to(match.matchId).emit('match_aborted', abortPayload);
    this.io.to(match.matchId).emit('gameOver', {
      result: 'aborted',
      winner: null,
      ...abortPayload,
    });

    this.cleanupMatch(match.matchId);
  }

  // ---- Queue matching ----

  private processQueue(): void {
    // Players stay in the queue while saving is down; they are paired once it works again.
    if (this.newGameBlocker()) return;
    const pools = new Map<string, QueuePlayer[]>();
    for (const player of this.queue.values()) {
      const key = `${player.pool}_${player.rated}`;
      if (!pools.has(key)) pools.set(key, []);
      pools.get(key)!.push(player);
    }

    for (const [, players] of pools.entries()) {
      players.sort((a, b) => a.joinedAt - b.joinedAt);
      const matched = new Set<string>();

      for (let i = 0; i < players.length; i++) {
        const p1 = players[i];
        if (matched.has(p1.uid)) continue;

        const waitTime1 = (Date.now() - p1.joinedAt) / 1000;
        const boundary50 = 50 + Math.floor(waitTime1 / 5) * 100;
        const searchRadius1 = Math.min(300, boundary50);

        for (let j = i + 1; j < players.length; j++) {
          const p2 = players[j];
          if (matched.has(p2.uid)) continue;

          const waitTime2 = (Date.now() - p2.joinedAt) / 1000;
          const searchRadius2 = Math.min(
            300,
            50 + Math.floor(waitTime2 / 5) * 100,
          );

          const eloDiff = Math.abs(p1.rating - p2.rating);
          const pingDiff = Math.abs(p1.ping - p2.ping);

          if (
            eloDiff <= searchRadius1 &&
            eloDiff <= searchRadius2 &&
            pingDiff <= 150
          ) {
            matched.add(p1.uid);
            matched.add(p2.uid);
            this.queue.delete(p1.uid);
            this.queue.delete(p2.uid);

            this.createMatch(p1, p2);
            break;
          }
        }
      }
    }
  }

  // ---- Match CRUD (public) ----

  public getMatch(idOrCode?: string): MatchSession | undefined {
    if (!idOrCode) return undefined;
    const clean = idOrCode.trim();
    if (this.activeMatches.has(clean))
      return this.activeMatches.get(clean);

    const cleanUpper = clean.toUpperCase();
    if (this.activeMatches.has(cleanUpper))
      return this.activeMatches.get(cleanUpper);

    const mappedId = this.codeToMatchId.get(cleanUpper);
    if (mappedId && this.activeMatches.has(mappedId))
      return this.activeMatches.get(mappedId);

    for (const match of this.activeMatches.values()) {
      if (
        match.gameCode &&
        match.gameCode.toUpperCase() === cleanUpper
      )
        return match;
      if (
        match.matchId === clean ||
        match.matchId.toUpperCase() === cleanUpper
      )
        return match;
    }
    return undefined;
  }

  public bootstrapMatch(
    id: string,
    data?: any,
    boundUid = '',
  ): MatchSession {
    const sessionData = data?.session;
    const fen =
      data?.fen ??
      sessionData?.fen ??
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const chessInstance = newChessFromFen(fen);

    const tc =
      sessionData?.timeControl ??
      { name: 'Rapid 10 min', initialSeconds: 600, incrementSeconds: 0 };

    const cleanId = id.trim();
    const code =
      sessionData?.code ??
      (cleanId.length <= 8
        ? cleanId.toUpperCase()
        : cleanId.slice(-6).toUpperCase());

    const whiteUid =
      sessionData?.whiteId ??
      sessionData?.whitePlayer?.uid ??
      (boundUid || '');
    const blackUid =
      sessionData?.blackId ??
      sessionData?.blackPlayer?.uid ??
      '';

    const newMatch: MatchSession = {
      matchId: cleanId,
      gameCode: code,
      whiteUid,
      blackUid,
      whiteName:
        sessionData?.whitePlayer?.displayName ?? 'White',
      blackName:
        sessionData?.blackPlayer?.displayName ?? 'Black',
      whiteRating:
        sessionData?.whitePlayer?.elo ?? 1200,
      blackRating:
        sessionData?.blackPlayer?.elo ?? 1200,
      pool: 'custom',
      rated: false,
      timeControl: tc,
      // The browser's record says 'in_progress', which is not a server status: copying it
      // left every such game outside LIVE_STATUSES, so disconnects, abandonment and the
      // server clock never ran. At the opening position the game is 'starting' (the first
      // move makes it 'active' and starts the clock); from a later position it is 'active'.
      status: bootstrapStatus(chessInstance.fen()),
      createdAt: Date.now(),
      lastMoveAt: Date.now(),
      whiteSecondsRemaining:
        sessionData?.whiteSecondsRemaining ?? tc.initialSeconds,
      blackSecondsRemaining:
        sessionData?.blackSecondsRemaining ?? tc.initialSeconds,
      movesCount: chessInstance.history().length,
      movesList: [],
      capturedByWhite: [],
      capturedByBlack: [],
      chess: chessInstance,
      blurCountWhite: 0,
      blurCountBlack: 0,
      fromOpening: bootstrapStatus(chessInstance.fen()) === 'starting',
      movedVerified: new Set(),
    };

    this.activeMatches.set(cleanId, newMatch);
    this.activeMatches.set(code, newMatch);
    this.codeToMatchId.set(code, cleanId);

    if (whiteUid) this.userToMatch.set(whiteUid, cleanId);
    if (blackUid) this.userToMatch.set(blackUid, cleanId);

    return newMatch;
  }

  public createCustomRoom(params: {
    hostUid: string;
    hostName?: string;
    hostRating?: number;
    socketId?: string;
    timeControl?: TimeControl;
    side?: 'w' | 'b' | 'random';
    customCode?: string;
    isPrivate?: boolean;
  }): { gameId: string; gameCode: string; session: MatchSession } {
    const blocker = this.newGameBlocker();
    if (blocker) throw new Error(blocker);
    let gameCode = '';
    let isUnique = false;

    if (params.customCode) {
      const val = validateGameCodeFormat(params.customCode);
      if (!val.valid) throw new Error(val.error);
      if (this.codeToMatchId.has(val.cleanCode))
        throw new Error(
          'This game code is already active. Please choose another code.',
        );
      gameCode = val.cleanCode;
    } else {
      for (let i = 0; i < 20; i++) {
        const candidate = generateGameCode();
        if (
          !this.codeToMatchId.has(candidate) &&
          !this.activeMatches.has(candidate)
        ) {
          gameCode = candidate;
          isUnique = true;
          break;
        }
      }
      if (!isUnique || !gameCode) {
        gameCode = generateGameCode();
      }
    }

    const matchId = uuidv4();
    const tc = buildInitialTimeControl(
      params.timeControl?.name ?? 'Rapid 10 min',
      false,
      params.timeControl,
    );

    let hostColor: 'w' | 'b';
    if (params.side === 'b') hostColor = 'b';
    else if (params.side === 'w') hostColor = 'w';
    else hostColor = Math.random() > 0.5 ? 'w' : 'b';

    const session: MatchSession = {
      matchId,
      gameCode,
      ...(params.isPrivate ? { isPrivate: true } : {}),
      whiteUid: hostColor === 'w' ? params.hostUid : '',
      blackUid: hostColor === 'b' ? params.hostUid : '',
      whiteName:
        hostColor === 'w'
          ? params.hostName ?? 'Player 1'
          : undefined,
      blackName:
        hostColor === 'b'
          ? params.hostName ?? 'Player 1'
          : undefined,
      whiteRating:
        hostColor === 'w'
          ? params.hostRating ?? 1200
          : undefined,
      blackRating:
        hostColor === 'b'
          ? params.hostRating ?? 1200
          : undefined,
      whiteSocketId:
        hostColor === 'w' ? params.socketId : undefined,
      blackSocketId:
        hostColor === 'b' ? params.socketId : undefined,
      pool: 'custom',
      rated: false,
      timeControl: tc,
      status: 'waiting',
      createdAt: Date.now(),
      lastMoveAt: Date.now(),
      whiteSecondsRemaining: tc.initialSeconds,
      blackSecondsRemaining: tc.initialSeconds,
      movesCount: 0,
      movesList: [],
      capturedByWhite: [],
      capturedByBlack: [],
      chess: new Chess(),
      blurCountWhite: 0,
      blurCountBlack: 0,
      fromOpening: true,
      movedVerified: new Set(),
    };

    // 5-minute expiration timer.
    session.waitingTimer = setTimeout(() => {
      if (session.status === 'waiting') {
        session.status = 'expired';
        this.io.to(matchId).emit('gameExpired', {
          gameId: matchId,
          gameCode,
          reason:
            'Opponent did not join within 5 minutes. The game code has expired.',
        });
        this.cleanupMatch(matchId);
      }
    }, 5 * 60 * 1000);

    this.activeMatches.set(matchId, session);
    this.activeMatches.set(gameCode, session);
    this.codeToMatchId.set(gameCode, matchId);
    this.userToMatch.set(params.hostUid, matchId);

    return { gameId: matchId, gameCode, session };
  }

  public joinCustomRoom(
    codeOrId: string,
    player: {
      uid: string;
      name?: string;
      rating?: number;
      socketId?: string;
    },
  ): { success: boolean; playerColor: 'w' | 'b'; match: MatchSession } {
    if (!codeOrId)
      throw new Error('Please enter a valid 6-character game code.');

    const cleanInput = codeOrId.trim().toUpperCase();

    if (cleanInput.length === 6) {
      const val = validateGameCodeFormat(cleanInput);
      if (!val.valid) throw new Error(val.error);
    }

    const match = this.getMatch(cleanInput);
    if (!match)
      throw new Error(
        `Match room "${cleanInput}" not found or code has expired.`,
      );

    if (match.status === 'expired')
      throw new Error(
        'This game code has expired (5 minute timeout exceeded).',
      );

    if (match.status !== 'waiting') {
      if (match.whiteUid === player.uid) {
        if (player.socketId) match.whiteSocketId = player.socketId;
        return { success: true, playerColor: 'w', match };
      }
      if (match.blackUid === player.uid) {
        if (player.socketId) match.blackSocketId = player.socketId;
        return { success: true, playerColor: 'b', match };
      }
      throw new Error('This room is already full or in progress.');
    }

    if (
      match.whiteUid === player.uid ||
      match.blackUid === player.uid
    )
      throw new Error(
        'You are the host of this room. Waiting for an opponent to join.',
      );

    if (match.waitingTimer) {
      clearTimeout(match.waitingTimer);
      match.waitingTimer = undefined;
    }

    let playerColor: 'w' | 'b';
    if (!match.whiteUid) {
      match.whiteUid = player.uid;
      match.whiteName = player.name ?? 'Player 2';
      match.whiteRating = player.rating ?? 1200;
      match.whiteSocketId = player.socketId;
      playerColor = 'w';
    } else {
      match.blackUid = player.uid;
      match.blackName = player.name ?? 'Player 2';
      match.blackRating = player.rating ?? 1200;
      match.blackSocketId = player.socketId;
      playerColor = 'b';
    }

    match.status = 'starting';
    match.lastMoveAt = Date.now();
    this.userToMatch.set(player.uid, match.matchId);

    match.abortTimer = setTimeout(() => {
      this.doAbort(match, 'system');
    }, 45000);

    const startPayload = {
      gameId: match.matchId,
      matchId: match.matchId,
      gameCode: match.gameCode,
      players: {
        white: {
          uid: match.whiteUid,
          name: match.whiteName,
          rating: match.whiteRating,
        },
        black: {
          uid: match.blackUid,
          name: match.blackName,
          rating: match.blackRating,
        },
      },
      timeControl: match.timeControl,
      fen: match.chess.fen(),
      pgn: match.chess.pgn(),
    };

    this.io.to(match.matchId).emit('gameStarted', startPayload);
    this.io.to(match.matchId).emit('match_found', {
      matchId: match.matchId,
      white: { uid: match.whiteUid, rating: match.whiteRating },
      black: { uid: match.blackUid, rating: match.blackRating },
      pool: match.pool,
      rated: match.rated,
    });

    return { success: true, playerColor, match };
  }

  public getGameState(idOrCode: string): {
    gameId: string;
    gameCode: string;
    fen: string;
    pgn: string;
    turn: 'w' | 'b';
    status: MatchStatus;
    timeControl: TimeControl;
    whitePlayer: { uid: string; displayName: string; rating: number };
    blackPlayer: { uid: string; displayName: string; rating: number };
    whiteSecondsRemaining: number;
    blackSecondsRemaining: number;
    moves: Array<{ from: string; to: string; san: string; piece?: string; captured?: string; timestamp: number }>;
    captured: { white: string[]; black: string[] };
    check: boolean;
    checkmate: boolean;
    stalemate: boolean;
    isDraw: boolean;
  } | null {
    const match = this.getMatch(idOrCode);
    if (!match) return null;
    return {
      gameId: match.matchId,
      gameCode: match.gameCode,
      fen: match.chess.fen(),
      pgn: match.chess.pgn(),
      turn: match.chess.turn(),
      status: match.status,
      timeControl: match.timeControl,
      whitePlayer: {
        uid: match.whiteUid,
        displayName: match.whiteName ?? 'White',
        rating: match.whiteRating ?? 1200,
      },
      blackPlayer: {
        uid: match.blackUid,
        displayName: match.blackName ?? 'Black',
        rating: match.blackRating ?? 1200,
      },
      whiteSecondsRemaining: Math.round(match.whiteSecondsRemaining),
      blackSecondsRemaining: Math.round(match.blackSecondsRemaining),
      moves: match.movesList,
      captured: {
        white: match.capturedByWhite,
        black: match.capturedByBlack,
      },
      check: match.chess.inCheck(),
      checkmate: match.chess.isCheckmate(),
      stalemate: match.chess.isStalemate(),
      isDraw: match.chess.isDraw(),
    };
  }

  public getGamePgn(idOrCode: string): string | null {
    const match = this.getMatch(idOrCode);
    return match ? match.chess.pgn() : null;
  }

  public getGameFen(idOrCode: string): string | null {
    const match = this.getMatch(idOrCode);
    return match ? match.chess.fen() : null;
  }

  public getGameMoves(idOrCode: string): Array<{ from: string; to: string; san: string; piece?: string; captured?: string; timestamp: number }> | null {
    const match = this.getMatch(idOrCode);
    return match ? match.movesList : null;
  }

  public getAvailableMatches(): any[] {
    const list: any[] = [];
    const seen = new Set<string>();
    for (const match of this.activeMatches.values()) {
      if (match.status === 'waiting' && !seen.has(match.matchId)) {
        seen.add(match.matchId);
        list.push({
          id: match.matchId,
          gameId: match.matchId,
          gameCode: match.gameCode,
          white: { id: match.whiteUid, username: match.whiteName, elo_rating: match.whiteRating },
          black: { id: match.blackUid, username: match.blackName, elo_rating: match.blackRating },
          time_control: typeof match.timeControl === 'string' ? match.timeControl : `${Math.round(match.whiteSecondsRemaining / 60)}+0`,
          status: 'Waiting',
          created_at: new Date(match.createdAt).toISOString(),
        });
      }
    }
    return list;
  }

  public getLiveMatches(): any[] {
    const list: any[] = [];
    const seen = new Set<string>();
    for (const match of this.activeMatches.values()) {
      if ((match.status === 'active' || match.status === 'starting') && !match.isPrivate && !seen.has(match.matchId)) {
        seen.add(match.matchId);
        list.push({
          id: match.matchId,
          gameId: match.matchId,
          gameCode: match.gameCode,
          white: { id: match.whiteUid, username: match.whiteName, elo_rating: match.whiteRating },
          black: { id: match.blackUid, username: match.blackName, elo_rating: match.blackRating },
          fen: match.chess ? match.chess.fen() : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          moveCount: match.movesList ? match.movesList.length : 0,
          turn: match.chess ? match.chess.turn() : 'w',
          whiteSecondsRemaining: match.whiteSecondsRemaining,
          blackSecondsRemaining: match.blackSecondsRemaining,
          time_control: typeof match.timeControl === 'string' ? match.timeControl : `${Math.round(match.whiteSecondsRemaining / 60)}+0`,
          status: 'in_progress',
          created_at: new Date(match.createdAt).toISOString(),
          updated_at: new Date().toISOString()
        });
      }
    }
    return list;
  }

  // ---- Queue match creation (private) ----

  private createMatch(p1: QueuePlayer, p2: QueuePlayer): void {
    let p1WhiteScore = p1.recentColors.filter((c) => c === 'w').length;
    let p2WhiteScore = p2.recentColors.filter((c) => c === 'w').length;

    let whitePlayer: QueuePlayer;
    let blackPlayer: QueuePlayer;

    if (p1WhiteScore < p2WhiteScore) {
      whitePlayer = p1;
      blackPlayer = p2;
    } else if (p2WhiteScore < p1WhiteScore) {
      whitePlayer = p2;
      blackPlayer = p1;
    } else {
      const p1LastWhite = p1.recentColors.lastIndexOf('w');
      const p2LastWhite = p2.recentColors.lastIndexOf('w');
      if (p1LastWhite < p2LastWhite) {
        whitePlayer = p1;
        blackPlayer = p2;
      } else {
        whitePlayer =
          Math.random() > 0.5 ? p1 : p2;
        blackPlayer = whitePlayer === p1 ? p2 : p1;
      }
    }

    const matchId = uuidv4();
    const gameCode = generateGameCode();
    const initialSeconds =
      whitePlayer.pool === 'blitz'
        ? 180
        : whitePlayer.pool === 'bullet'
          ? 60
          : 600;

    const initialTc = buildInitialTimeControl(
      whitePlayer.pool,
      whitePlayer.rated,
    );

    const session: MatchSession = {
      matchId,
      gameCode,
      whiteUid: whitePlayer.uid,
      blackUid: blackPlayer.uid,
      whiteName: 'Player White',
      blackName: 'Player Black',
      whiteRating: whitePlayer.rating,
      blackRating: blackPlayer.rating,
      whiteSocketId: whitePlayer.socketId,
      blackSocketId: blackPlayer.socketId,
      pool: whitePlayer.pool,
      rated: whitePlayer.rated,
      timeControl: initialTc,
      status: 'starting',
      createdAt: Date.now(),
      lastMoveAt: Date.now(),
      whiteSecondsRemaining: initialSeconds,
      blackSecondsRemaining: initialSeconds,
      movesCount: 0,
      movesList: [],
      capturedByWhite: [],
      capturedByBlack: [],
      chess: new Chess(),
      blurCountWhite: 0,
      blurCountBlack: 0,
      fromOpening: true,
      movedVerified: new Set(),
    };

    this.userToMatch.set(whitePlayer.uid, matchId);
    this.userToMatch.set(blackPlayer.uid, matchId);
    this.codeToMatchId.set(gameCode, matchId);

    session.abortTimer = setTimeout(() => {
      this.doAbort(session, 'system');
    }, 30000);

    this.activeMatches.set(matchId, session);

    const sWhite = this.io.sockets.sockets.get(whitePlayer.socketId);
    const sBlack = this.io.sockets.sockets.get(blackPlayer.socketId);
    if (sWhite) sWhite.join(matchId);
    if (sBlack) sBlack.join(matchId);

    const payload = {
      matchId,
      gameId: matchId,
      gameCode,
      white: { uid: whitePlayer.uid, rating: whitePlayer.rating },
      black: { uid: blackPlayer.uid, rating: blackPlayer.rating },
      pool: session.pool,
      rated: session.rated,
    };
    this.io.to(matchId).emit('match_found', payload);
    this.io.to(matchId).emit('gameStarted', {
      ...payload,
      players: {
        white: { uid: whitePlayer.uid, rating: whitePlayer.rating },
        black: { uid: blackPlayer.uid, rating: blackPlayer.rating },
      },
      timeControl: session.timeControl,
      fen: session.chess.fen(),
      pgn: session.chess.pgn(),
    });
  }

  // ---- Cleanup ----

  private cleanupMatch(matchId: string): void {
    const match = this.activeMatches.get(matchId);
    if (!match) return;

    stopMatchTimers(match);
    if (match.botTimer) { clearTimeout(match.botTimer); match.botTimer = undefined; }
    if (match.resumeTimer) { clearTimeout(match.resumeTimer); match.resumeTimer = undefined; }
    if (match.pendingFate) { clearTimeout(match.pendingFate.timer); }

    if (match.whiteUid) this.userToMatch.delete(match.whiteUid);
    if (match.blackUid) this.userToMatch.delete(match.blackUid);
    if (match.gameCode) {
      this.codeToMatchId.delete(match.gameCode);
      this.activeMatches.delete(match.gameCode);
    }
    this.activeMatches.delete(matchId);
    this.moveLocks.delete(matchId);
  }
}
