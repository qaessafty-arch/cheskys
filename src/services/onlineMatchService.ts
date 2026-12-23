import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  limit,
  onSnapshot,
  serverTimestamp, deleteField, runTransaction
} from './liveDb';
import { isSamePosition } from '../utils/matchPosition';
import {
  db,
  handleFirestoreError,
  OperationType,
  isFirestoreQuotaExhaustedError,
  isFirestoreQuotaExhausted
} from '../utils/firebase';
import { setDoc, safeSetDoc, safeUpdateDoc, safeDeleteDoc, deleteDocOnLeave, isLivePath } from './liveDb';
import { isCloudQuotaError } from '../system/errors';
import { ensureGuestSession, guestHeaders } from './guestSession';
import { auth as firebaseAuth } from '../utils/firebase';
import { OnlineMatchSession, OnlineMatchPlayer, TimeControl } from '../types/chess';
import { Chess } from 'chess.js';
import { logCompletedGame } from './loggingService';
import { getOnlineMatchSessionLocal } from './matchService';
import { BOT_DEFINITIONS } from '../engine/bots';
import { FATE_SECONDS, RESPECT_FOR } from '../utils/rating';
import { pickOpponentTicket } from './matchRules';

export interface MatchmakingTicket {
  id: string;
  player: OnlineMatchPlayer;
  timeControl: TimeControl;
  status: 'waiting' | 'matched' | 'cancelled';
  matchId?: string;
  createdAt: number;
  colorPreference?: 'white' | 'black' | 'random';
}

type WaitingTicket = MatchmakingTicket & { docId: string };

// Engine opponents for the bot fallback in matchmaking. They are the app's own
// bots, named and labelled as engines; the 'ww_' uid prefix tells the match view
// to play their moves with the engine.
export const WORLDWIDE_CHALLENGERS: OnlineMatchPlayer[] = BOT_DEFINITIONS
  .filter(bot => bot.elo >= 1000)
  .map(bot => ({
    uid: `ww_${bot.id}`,
    displayName: `${bot.name} (engine)`,
    elo: bot.elo,
    avatar: bot.avatar,
    honorRank: bot.title,
    rankBadge: bot.avatar,
    country: 'Engine',
    flag: '🤖',
    isBot: true,
    botId: bot.id
  }));

export type MatchmakingMode = 'human_first' | 'human_strict' | 'instant_bot';

/**
 * A player who is not signed in takes part under the guest id the server signed; any other id is
 * refused. On a first visit that id can arrive after the page was drawn, so it is awaited here.
 */
const withSignedGuestId = async (player: OnlineMatchPlayer): Promise<OnlineMatchPlayer> => {
  if (firebaseAuth.currentUser) return player;
  const guest = await ensureGuestSession();
  return guest ? { ...player, uid: guest.uid } : player;
};

export const joinWorldwideMatchmaking = async (
  requestedPlayer: OnlineMatchPlayer,
  timeControl: TimeControl,
  onMatched: (matchId: string, opponent: OnlineMatchPlayer, isBot: boolean) => void,
  // The key and values let the screen say it in the player's language.
  onStatusUpdate?: (statusText: string, key?: 'lookingReal' | 'opponentFound', values?: { name: string }) => void,
  matchmakingMode: MatchmakingMode = 'human_strict',
  fallbackTimeoutSeconds: number = 20,
  colorPreference: 'white' | 'black' | 'random' = 'random'
): Promise<{ ticketId: string; cancel: () => void; pairWithBotNow: () => void }> => {
  const player = await withSignedGuestId(requestedPlayer);
  let isCancelled = false;
  let hasMatched = false;
  const ticketId = `ticket_${player.uid}_${Date.now()}`;
  const ticketDocRef = doc(db, 'matchmaking_queue', ticketId);

  let unsubMyTicket: (() => void) | null = null;
  let unsubQueue: (() => void) | null = null;
  let fallbackTimer: NodeJS.Timeout | null = null;
  let heartbeatTimer: NodeJS.Timeout | null = null;
  // Closing or reloading the page withdraws the ticket. Left behind, it would pair the next
  // player with nobody for as long as it still counts as live.
  const onPageHide = () => deleteDocOnLeave(ticketDocRef);
  // The browser may bring the same page back (Back button) with the search still running.
  let putTicketBack = () => {};
  const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) putTicketBack(); };
  const stopWaiting = () => {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (unsubMyTicket) unsubMyTicket();
    if (unsubQueue) unsubQueue();
    if (fallbackTimer) clearTimeout(fallbackTimer);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
  };

  const isTicketActive = (d: any): boolean => {
    if (!d) return false;
    const lastActive = d.lastPing || d.createdAt || 0;
    return Date.now() - lastActive < 45000; // active within last 45 seconds
  };

  const triggerBotFallback = async (reason = 'No player found — starting a game against a bot...') => {
    // If strict real human mode, strictly forbid bots
    if (matchmakingMode === 'human_strict') return;

    if (isCancelled || hasMatched) return;
    hasMatched = true;

    stopWaiting();

    onStatusUpdate?.(reason);

    // Pick a random worldwide challenger
    const randomChallenger = WORLDWIDE_CHALLENGERS[Math.floor(Math.random() * WORLDWIDE_CHALLENGERS.length)];
    const matchId = `match_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const matchDocRef = doc(db, 'online_matches', matchId);

    const isHostWhite = colorPreference === 'white' ? true : colorPreference === 'black' ? false : Math.random() < 0.5;
    const whitePlayer = isHostWhite ? player : randomChallenger;
    const blackPlayer = isHostWhite ? randomChallenger : player;

    const initialSession: OnlineMatchSession = {
      id: matchId,
      hostId: player.uid,
      guestId: randomChallenger.uid,
      whitePlayer,
      blackPlayer,
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      pgn: '',
      turn: 'w',
      status: 'in_progress',
      winner: null,
      timeControl,
      whiteSecondsRemaining: timeControl.initialSeconds,
      blackSecondsRemaining: timeControl.initialSeconds,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    try {
      await safeSetDoc(matchDocRef, initialSession);
      await safeDeleteDoc(ticketDocRef);
    } catch (e: any) {
      console.warn('Error creating bot session:', e?.message);
    }

    onMatched(matchId, randomChallenger, true);
  };

  try {
    // If instant bot requested explicitly, execute
    if (matchmakingMode === 'instant_bot') {
      onStatusUpdate?.('Starting a game against a bot...');
      setTimeout(() => {
        triggerBotFallback('Connecting to the bot...');
      }, 600);
      return {
        ticketId,
        cancel: () => {
          isCancelled = true;
        },
        pairWithBotNow: () => {}
      };
    }

    onStatusUpdate?.('Looking for a real player...');

    // Taking an opponent's ticket is one step that either happens whole or not at all: the ticket
    // must still be waiting, and so must ours once we have one. Two players who find each other at
    // the same moment both try; one succeeds and the other is told through their own ticket.
    // Without this each of them started a game of their own.
    let hasOwnTicket = false;
    const claim = async (other: WaitingTicket): Promise<boolean> => {
      const matchId = `match_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const matchDocRef = doc(db, 'online_matches', matchId);
      const otherRef = doc(db, 'matchmaking_queue', other.docId);

      const isHostWhite = colorPreference === 'white' ? false : colorPreference === 'black' ? true : Math.random() < 0.5;
      const initialSession: OnlineMatchSession = {
        id: matchId,
        hostId: other.player.uid,
        guestId: player.uid,
        whitePlayer: isHostWhite ? other.player : player,
        blackPlayer: isHostWhite ? player : other.player,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        pgn: '',
        turn: 'w',
        status: 'in_progress',
        winner: null,
        timeControl,
        whiteSecondsRemaining: timeControl.initialSeconds,
        blackSecondsRemaining: timeControl.initialSeconds,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      // The game is created in the same step when it is kept in the same place as the tickets.
      const together = isLivePath(`online_matches/${matchId}`) === isLivePath(`matchmaking_queue/${ticketId}`);

      let taken = false;
      try {
        taken = await runTransaction(db, async tx => {
          const theirs = await tx.get(otherRef);
          const mine = hasOwnTicket ? await tx.get(ticketDocRef) : null;
          if (!theirs.exists() || theirs.data().status !== 'waiting') return false;
          if (mine && (!mine.exists() || mine.data().status !== 'waiting')) return false;
          if (together) tx.set(matchDocRef, initialSession);
          tx.update(otherRef, { status: 'matched', matchId, matchedOpponent: player });
          if (mine) tx.delete(ticketDocRef);
          return true;
        });
      } catch (e: any) {
        if (e?.code !== 'aborted') throw e; // 'aborted': others kept taking the same ticket
      }
      if (!taken) return false;

      hasMatched = true;
      stopWaiting();
      onStatusUpdate?.(`Opponent found: ${other.player.displayName}! Starting game...`, 'opponentFound', { name: other.player.displayName });
      if (!together) await setDoc(matchDocRef, initialSession);
      onMatched(matchId, other.player, false);
      return true;
    };

    // Live tickets from other players; only ratings within the window qualify,
    // the same time control first, then the closest rating.
    const waitingTickets = (snap: any): WaitingTicket[] => {
      const list: WaitingTicket[] = [];
      snap.forEach((docSnap: any) => {
        const data = docSnap.data() as MatchmakingTicket;
        if (docSnap.id !== ticketId && data?.player?.uid !== player?.uid && data?.status === 'waiting' && isTicketActive(data)) {
          list.push({ ...data, docId: docSnap.id });
        }
      });
      return list;
    };
    let candidates: WaitingTicket[] = [];
    let isPairing = false;
    const pairWithBest = async () => {
      if (isPairing) return; // the running search picks up the newest list itself
      isPairing = true;
      try {
        while (!isCancelled && !hasMatched) {
          const best = pickOpponentTicket({ elo: player.elo, timeControlId: timeControl.id }, candidates);
          if (!best) return;
          candidates = candidates.filter(c => c !== best);
          if (await claim(best)) return;
        }
      } finally {
        isPairing = false;
      }
    };

    // 1. Check existing waiting tickets from other humans
    const q = query(
      collection(db, 'matchmaking_queue'),
      where('status', '==', 'waiting'),
      limit(10)
    );
    candidates = waitingTickets(await getDocs(q));
    await pairWithBest();
    if (hasMatched) {
      return {
        ticketId,
        cancel: () => {
          isCancelled = true;
        },
        pairWithBotNow: () => {}
      };
    }

    // 2. No waiting human currently; register our ticket in Firestore with active ping
    const nowTime = Date.now();
    const ticketData: MatchmakingTicket & { lastPing: number } = {
      id: ticketId,
      player,
      timeControl,
      status: 'waiting',
      createdAt: nowTime,
      lastPing: nowTime,
      colorPreference
    };

    // Not the "safe" version: a refused ticket would leave the player waiting for nobody.
    await setDoc(ticketDocRef, ticketData);
    hasOwnTicket = true;
    putTicketBack = () => { void safeSetDoc(ticketDocRef, { ...ticketData, lastPing: Date.now() }); };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    onStatusUpdate?.('Looking for a real player…', 'lookingReal');

    // Heartbeat every 15 s so others know this ticket is live (a ticket counts as live
    // for 45 s, so two missed pings are tolerated). Each ping is a write and a read for
    // every player watching the queue, so it is not sent more often than needed.
    heartbeatTimer = setInterval(() => {
      if (isCancelled || hasMatched) {
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        return;
      }
      safeUpdateDoc(ticketDocRef, { lastPing: Date.now() }).catch(() => {});
    }, 15000);

    // 3. Listen to our own ticket doc to see if another real player pairs with us
    unsubMyTicket = onSnapshot(ticketDocRef, snap => {
      if (isCancelled || hasMatched) return;
      if (snap.exists()) {
        const data = snap.data() as MatchmakingTicket & { matchedOpponent?: OnlineMatchPlayer };
        if (data.status === 'matched' && data.matchId) {
          hasMatched = true;
          stopWaiting();

          const realOpponent = data.matchedOpponent || {
            uid: `human_${Date.now()}`,
            displayName: 'Opponent',
            country: 'Worldwide',
            flag: '🌍',
            elo: 800
          };

          onStatusUpdate?.(`Opponent found: ${realOpponent.displayName}! Starting game...`, 'opponentFound', { name: realOpponent.displayName });
          // The ticket has done its job; remove it so the queue does not fill up with finished tickets.
          safeDeleteDoc(ticketDocRef).catch(() => {});
          onMatched(data.matchId, realOpponent, false);
        }
      }
    }, err => {
      console.warn('Matchmaking ticket stream:', err.message);
    });

    // 4. Also listen in real-time to the queue collection for incoming new players
    unsubQueue = onSnapshot(q, snap => {
      if (isCancelled || hasMatched) return;
      candidates = waitingTickets(snap);
      pairWithBest().catch(e => console.warn('Matchmaking pairing:', e?.message));
    }, err => {
      console.warn('Matchmaking queue stream:', err.message);
    });

    // 5. If Human-First mode (non-strict only), start fallback timer
    if (matchmakingMode === 'human_first') {
      fallbackTimer = setTimeout(() => {
        if (!isCancelled && !hasMatched) {
          triggerBotFallback('No player joined in 20s. Starting a game against a bot...');
        }
      }, fallbackTimeoutSeconds * 1000);
    }

    const cancel = async () => {
      isCancelled = true;
      stopWaiting();
      await safeDeleteDoc(ticketDocRef);
    };

    const pairWithBotNow = () => {
      if (matchmakingMode === 'human_strict') return; // Strict mode prohibits bots
      if (!isCancelled && !hasMatched) {
        triggerBotFallback('Connecting to the bot...');
      }
    };

    return { ticketId, cancel, pairWithBotNow };
  } catch (e) {
    console.error('Error in worldwide matchmaking:', e);
    if (matchmakingMode === 'human_strict') {
      stopWaiting();
      throw isCloudQuotaError(e) ? e : new Error('Could not start the search. Check your connection and try again.');
    }
    const randomChallenger = WORLDWIDE_CHALLENGERS[0];
    const matchId = `match_${Date.now()}_local`;
    onMatched(matchId, randomChallenger, true);
    return {
      ticketId,
      cancel: () => {
        isCancelled = true;
        if (heartbeatTimer) clearInterval(heartbeatTimer);
      },
      pairWithBotNow: () => {}
    };
  }
};

/** Listen in real-time to how many real human players are waiting in the worldwide queue */
export const listenToWorldwideQueueCount = (
  callback: (activeInQueue: number) => void
): (() => void) => {
  try {
    const q = query(
      collection(db, 'matchmaking_queue'),
      where('status', '==', 'waiting'),
      // Tickets left by closed tabs stay 'waiting'; cap the read so they cannot pile up the cost.
      limit(100)
    );
    return onSnapshot(
      q,
      snap => {
        const now = Date.now();
        let liveCount = 0;
        snap.forEach(docSnap => {
          const d = docSnap.data();
          const lastActive = d.lastPing || d.createdAt || 0;
          if (now - lastActive < 45000) {
            liveCount++;
          }
        });
        callback(liveCount);
      },
      err => {
        console.warn('Queue count listener notice:', err.message);
        callback(0);
      }
    );
  } catch {
    callback(0);
    return () => {};
  }
};

export const createOnlineMatchChallenge = async (
  hostPlayer: OnlineMatchPlayer,
  guestPlayer: OnlineMatchPlayer,
  timeControl: TimeControl,
  hostColorChoice: 'w' | 'b' | 'random' = 'random'
): Promise<string | null> => {
  const matchId = `match_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  try {
    const matchDocRef = doc(db, 'online_matches', matchId);

    // Determine colors
    let isHostWhite = true;
    if (hostColorChoice === 'w') {
      isHostWhite = true;
    } else if (hostColorChoice === 'b') {
      isHostWhite = false;
    } else {
      isHostWhite = Math.random() < 0.5;
    }

    const whitePlayer = isHostWhite ? hostPlayer : guestPlayer;
    const blackPlayer = isHostWhite ? guestPlayer : hostPlayer;

    const initialSession: OnlineMatchSession = {
      id: matchId,
      hostId: hostPlayer.uid,
      guestId: guestPlayer.uid,
      whitePlayer,
      blackPlayer,
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      pgn: '',
      moves: [],
      turn: 'w',
      status: 'waiting',
      winner: null,
      timeControl,
      whiteSecondsRemaining: timeControl.initialSeconds,
      blackSecondsRemaining: timeControl.initialSeconds,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await safeSetDoc(matchDocRef, initialSession);

    // Record locally for immediate retrieval in My Rooms
    recordLocalUserCreatedRoom({
      code: matchId,
      hostId: hostPlayer.uid,
      timeControl,
      side: isHostWhite ? 'w' : 'b',
      status: 'waiting',
      createdAt: initialSession.createdAt
    });

    return matchId;
  } catch (e: any) {
    console.warn('Error creating online match challenge:', e?.message);
    return matchId;
  }
};

export const acceptOnlineMatchChallenge = async (matchId: string): Promise<boolean> => {
  const matchDocRef = doc(db, 'online_matches', matchId);
  await safeUpdateDoc(matchDocRef, {
    status: 'in_progress',
    updatedAt: new Date().toISOString()
  });
  return true;
};

/** What became of a move sent to the match document. */
export type MoveWriteResult =
  | { written: true }
  | { written: false; fen?: string; pgn?: string; turn?: 'w' | 'b' };

/*
 * Moves, resignations, draws, the winner's Execute/Spare choice and rematches go to the game
 * server over the socket (make_move, resign, offer_draw, accept_draw, claim_draw, resolve_fate,
 * offer_rematch, accept_rematch). The server is the only writer of a match's game state in
 * online_matches; firestore.rules refuses those fields from browsers.
 */

/**
 * After the winner chooses Execute or Spare (on the server), the winner's own game history
 * records it. Only the history is written here; the match record is the server's.
 */
export const recordFateInHistory = async (
  matchId: string,
  choice: 'execute' | 'spare',
  actingUid: string,
  opts: { eloChange?: number } = {},
) => {
  const snap = await getDoc(doc(db, 'online_matches', matchId));
  if (!snap.exists()) return false;
  const session = snap.data() as OnlineMatchSession;
  const winnerColor = session.winner;
  if (winnerColor !== 'w' && winnerColor !== 'b') return false;
  const winnerUid = winnerColor === 'w' ? session.whitePlayer?.uid : session.blackPlayer?.uid;
  if (!winnerUid || winnerUid !== actingUid) return false;
  await logCompletedGame({
    mode: 'online_match',
    opponentName: winnerColor === 'w' ? session.blackPlayer?.displayName || 'Opponent' : session.whitePlayer?.displayName || 'Opponent',
    opponentAvatar: winnerColor === 'w' ? session.blackPlayer?.avatar : session.whitePlayer?.avatar,
    opponentElo: winnerColor === 'w' ? session.blackPlayer?.elo : session.whitePlayer?.elo,
    playerColor: winnerColor,
    result: choice === 'execute' ? 'executed' : 'mercied',
    reason: choice === 'execute' ? 'Executed' : 'Spared',
    movesCount: session.moves?.length || 0,
    timeControlName: session.timeControl?.name || 'Rapid',
    pgn: session.pgn || '',
    finalFen: session.fen,
    respectChange: choice === 'execute' ? RESPECT_FOR.execute : RESPECT_FOR.spare,
    eloChange: typeof opts.eloChange === 'number' ? opts.eloChange : 0,
    userId: winnerUid,
  });
  return true;
};

export const listenToOnlineMatchSession = (
  matchId: string,
  callback: (session: OnlineMatchSession | null) => void
) => {
  if (!matchId) return () => {};

  try {
    const docRef = doc(db, 'online_matches', matchId);
    const unsub = onSnapshot(docRef, snap => {
      if (snap.exists()) {
        callback(snap.data() as OnlineMatchSession);
      } else {
        // Fallback: check local storage or in-memory session
        const local = getOnlineMatchSessionLocal(matchId);
        callback(local || null);
      }
    }, err => {
      console.warn('Online match session listener error:', err);
      const local = getOnlineMatchSessionLocal(matchId);
      if (local) callback(local);
      else callback(null);
    });

    return unsub;
  } catch (e) {
    console.error('Failed to listen to online match session:', e);
    const local = getOnlineMatchSessionLocal(matchId);
    if (local) callback(local);
    else callback(null);
    return () => {};
  }
};

/**
 * Generates a memorable, unique 6-character game room code
 * (Uppercase alphanumeric, excluding ambiguous characters 0, O, 1, I)
 */
export const generateGameRoomCode = (): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
};

/**
 * Creates an open multiplayer match room in Firestore with a 6-character code
 */
/** Headers for the game REST API: JSON, plus the guest token when not signed in. */
const gameServerHeaders = async (): Promise<Record<string, string>> => {
  if (!firebaseAuth.currentUser) await ensureGuestSession();
  return { 'Content-Type': 'application/json', ...(firebaseAuth.currentUser ? {} : guestHeaders()) };
};

export const createOnlineMatch = async (
  requestedHost: OnlineMatchPlayer,
  timeControl: TimeControl,
  side: 'w' | 'b' | 'random' = 'random',
  customCode?: string,
  // Private rooms are joined by code only; public ones are also listed in Open Games.
  visibility: 'public' | 'private' = 'private'
): Promise<string> => {
  const hostPlayer = await withSignedGuestId(requestedHost);
  const cleanCode = (customCode?.trim().toUpperCase() || generateGameRoomCode());
  const matchId = cleanCode;
  const matchDocRef = doc(db, 'online_matches', matchId);

  // If match already exists and is in_progress, don't overwrite it
  try {
    const checkPromise = getDoc(matchDocRef);
    const timeoutPromise = new Promise<'timeout'>((res) => setTimeout(() => res('timeout'), 1500));
    const raceResult = await Promise.race([checkPromise, timeoutPromise]);
    if (raceResult !== 'timeout' && raceResult.exists()) {
      const existing = raceResult.data() as OnlineMatchSession;
      if (existing.status === 'in_progress') {
        return matchId;
      }
    }
  } catch (e) {
    // ignore read error
  }

  const resolvedSide = side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : side;
  const isHostWhite = resolvedSide === 'w';

  const initialSession: OnlineMatchSession = {
    id: matchId,
    code: matchId,
    visibility,
    hostId: hostPlayer.uid,
    // Only the host's own seat id: Firestore refuses a field set to undefined, and
    // safeSetDoc hides that error, so the room was silently never saved.
    ...(isHostWhite ? { whiteId: hostPlayer.uid } : { blackId: hostPlayer.uid }),
    whitePlayer: isHostWhite ? hostPlayer : null,
    blackPlayer: isHostWhite ? null : hostPlayer,
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    pgn: '',
    moves: [],
    turn: 'w',
    status: 'waiting',
    winner: null,
    timeControl,
    clocks: {
      white: timeControl.initialSeconds,
      black: timeControl.initialSeconds,
      lastMoveTimestamp: Date.now(),
    },
    whiteSecondsRemaining: timeControl.initialSeconds,
    blackSecondsRemaining: timeControl.initialSeconds,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  await safeSetDoc(matchDocRef, initialSession);

  // Record locally for instantaneous retrieval in My Rooms
  recordLocalUserCreatedRoom({
    code: matchId,
    hostId: hostPlayer.uid,
    timeControl,
    side: resolvedSide,
    status: 'waiting',
    createdAt: initialSession.createdAt
  });

  // Also register with server REST endpoint in background
  try {
    gameServerHeaders().then(headers => fetch('/api/games', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        customCode: matchId,
        timeControl,
        side,
        visibility,
        playerInfo: hostPlayer
      })
    })).catch(() => {});
  } catch {}

  return matchId;
};

/**
 * Joins an existing multiplayer match room as the challenger/guest
 */
export const joinOnlineMatch = async (
  codeOrId: string,
  requestedGuest: OnlineMatchPlayer
): Promise<OnlineMatchSession> => {
  const guestPlayer = await withSignedGuestId(requestedGuest);
  const cleanCode = codeOrId.trim().toUpperCase();
  let matchDocRef = doc(db, 'online_matches', cleanCode);
  let snap = await getDoc(matchDocRef);

  // If not found by direct ID, search by code field or lowercase ID
  if (!snap.exists()) {
    const q = query(
      collection(db, 'online_matches'),
      where('code', '==', cleanCode),
      limit(1)
    );
    const querySnap = await getDocs(q);
    if (!querySnap.empty) {
      matchDocRef = querySnap.docs[0].ref;
      snap = querySnap.docs[0];
    } else {
      // Fallback: search by id case-insensitively if legacy match_ id
      const legacyRef = doc(db, 'online_matches', codeOrId.trim());
      snap = await getDoc(legacyRef);
      if (snap.exists()) {
        matchDocRef = legacyRef;
      }
    }
  }

  // If still not found in online_matches, search the rooms collection (Private Rooms)
  if (!snap.exists()) {
    const roomDocRef = doc(db, 'rooms', cleanCode);
    const roomSnap = await getDoc(roomDocRef);
    if (roomSnap.exists()) {
      const roomData = roomSnap.data() as any;
      if (roomData.status !== 'waiting' && roomData.opponentId && roomData.opponentId !== guestPlayer.uid) {
        throw new Error('Match room is already full or in progress.');
      }

      const hostPlayer: OnlineMatchPlayer = {
        uid: roomData.creatorId,
        displayName: roomData.creatorName || 'Host',
        avatar: roomData.creatorPhotoURL || null,
        elo: Number(roomData.creatorElo) || 800,
      };

      const preferredSide = roomData.settings?.color || roomData.creatorColor || 'random';
      const isHostWhite = preferredSide === 'white' ? true : preferredSide === 'black' ? false : Math.random() < 0.5;

      const tc: TimeControl = {
        id: roomData.settings?.timeControlId || 'rapid',
        name: roomData.settings?.timeControlName || 'Rapid 10+0',
        initialSeconds: Number(roomData.settings?.initialSeconds) || 600,
        incrementSeconds: Number(roomData.settings?.incrementSeconds) || 0,
        category: (Number(roomData.settings?.initialSeconds) || 600) < 180 ? 'bullet' : (Number(roomData.settings?.initialSeconds) || 600) < 600 ? 'blitz' : 'rapid',
      };

      const whitePlayer = isHostWhite ? hostPlayer : guestPlayer;
      const blackPlayer = isHostWhite ? guestPlayer : hostPlayer;

      const newSession: OnlineMatchSession = {
        id: cleanCode,
        code: cleanCode,
        visibility: 'private', // started from a private room
        hostId: roomData.creatorId,
        guestId: guestPlayer.uid,
        whitePlayer,
        blackPlayer,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        pgn: '',
        moves: [],
        turn: 'w',
        status: 'in_progress',
        winner: null,
        timeControl: tc,
        whiteSecondsRemaining: tc.initialSeconds,
        blackSecondsRemaining: tc.initialSeconds,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      // Create the live match in online_matches
      await safeSetDoc(matchDocRef, newSession);

      // Also update the private room to let the host know someone joined
      await safeUpdateDoc(roomDocRef, {
        opponentId: guestPlayer.uid,
        opponentName: guestPlayer.displayName || 'Challenger',
        opponentPhotoURL: guestPlayer.avatar || guestPlayer.photoURL || null,
        opponentElo: guestPlayer.elo || 800,
        status: 'in_progress',
        gameId: cleanCode,
        updatedAt: serverTimestamp(),
      });

      // Also notify server REST endpoint
      try {
        fetch(`/api/games/${encodeURIComponent(cleanCode)}/join`, {
          method: 'POST',
          headers: await gameServerHeaders(),
          body: JSON.stringify({ playerInfo: guestPlayer })
        }).catch(() => {});
      } catch {}

      return newSession;
    }

    // Also check query on rooms where roomCode == cleanCode
    const roomQuery = query(
      collection(db, 'rooms'),
      where('roomCode', '==', cleanCode),
      limit(1)
    );
    const roomQuerySnap = await getDocs(roomQuery);
    if (!roomQuerySnap.empty) {
      const roomDoc = roomQuerySnap.docs[0];
      const roomData = roomDoc.data() as any;
      if (roomData.status !== 'waiting' && roomData.opponentId && roomData.opponentId !== guestPlayer.uid) {
        throw new Error('Match room is already full or in progress.');
      }

      const hostPlayer: OnlineMatchPlayer = {
        uid: roomData.creatorId,
        displayName: roomData.creatorName || 'Host',
        avatar: roomData.creatorPhotoURL || null,
        elo: Number(roomData.creatorElo) || 800,
      };

      const preferredSide = roomData.settings?.color || roomData.creatorColor || 'random';
      const isHostWhite = preferredSide === 'white' ? true : preferredSide === 'black' ? false : Math.random() < 0.5;

      const tc: TimeControl = {
        id: roomData.settings?.timeControlId || 'rapid',
        name: roomData.settings?.timeControlName || 'Rapid 10+0',
        initialSeconds: Number(roomData.settings?.initialSeconds) || 600,
        incrementSeconds: Number(roomData.settings?.incrementSeconds) || 0,
        category: (Number(roomData.settings?.initialSeconds) || 600) < 180 ? 'bullet' : (Number(roomData.settings?.initialSeconds) || 600) < 600 ? 'blitz' : 'rapid',
      };

      const whitePlayer = isHostWhite ? hostPlayer : guestPlayer;
      const blackPlayer = isHostWhite ? guestPlayer : hostPlayer;

      const newSession: OnlineMatchSession = {
        id: cleanCode,
        code: cleanCode,
        visibility: 'private', // started from a private room
        hostId: roomData.creatorId,
        guestId: guestPlayer.uid,
        whitePlayer,
        blackPlayer,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        pgn: '',
        moves: [],
        turn: 'w',
        status: 'in_progress',
        winner: null,
        timeControl: tc,
        whiteSecondsRemaining: tc.initialSeconds,
        blackSecondsRemaining: tc.initialSeconds,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      await safeSetDoc(matchDocRef, newSession);

      await safeUpdateDoc(roomDoc.ref, {
        opponentId: guestPlayer.uid,
        opponentName: guestPlayer.displayName || 'Challenger',
        opponentPhotoURL: guestPlayer.avatar || guestPlayer.photoURL || null,
        opponentElo: guestPlayer.elo || 800,
        status: 'in_progress',
        gameId: cleanCode,
        updatedAt: serverTimestamp(),
      });

      return newSession;
    }

    // Check if room exists in server in-memory matchmaking API
    try {
      const serverRes = await fetch(`/api/games/${encodeURIComponent(cleanCode)}/join`, {
        method: 'POST',
        headers: await gameServerHeaders(),
        body: JSON.stringify({ playerInfo: guestPlayer })
      });
      if (serverRes.ok) {
        const data = await serverRes.json();
        if (data && data.success) {
          const tc: TimeControl = {
            id: 'rapid',
            name: 'Rapid 10+0',
            initialSeconds: 600,
            incrementSeconds: 0,
            category: 'rapid'
          };
          const serverSession: OnlineMatchSession = {
            id: data.gameId || cleanCode,
            code: data.gameCode || cleanCode,
            hostId: 'host_server',
            guestId: guestPlayer.uid,
            whitePlayer: data.playerColor === 'white' ? guestPlayer : { uid: 'host_server', displayName: 'Host', elo: 800 },
            blackPlayer: data.playerColor === 'black' ? guestPlayer : { uid: 'host_server', displayName: 'Host', elo: 800 },
            fen: data.game?.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            pgn: data.game?.pgn || '',
            moves: data.game?.moves || [],
            turn: 'w',
            status: 'in_progress',
            winner: null,
            timeControl: tc,
            whiteSecondsRemaining: tc.initialSeconds,
            blackSecondsRemaining: tc.initialSeconds,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
          await safeSetDoc(doc(db, 'online_matches', cleanCode), serverSession);
          return serverSession;
        }
      }
    } catch {
      // Ignore server fallback error and throw user-friendly error below
    }

    throw new Error(`Match room "${cleanCode}" not found. Please check the code.`);
  }

  const session = snap.data() as OnlineMatchSession;
  if (['completed', 'aborted', 'resigned', 'checkmate', 'draw', 'timeout'].includes(session.status)) {
    throw new Error('This match has already ended.');
  }
  // The host opening their own room again (another tab, the same account) must not
  // take the guest's seat as well: that sat one person on both sides.
  if (session.hostId && session.hostId === guestPlayer.uid) {
    return session;
  }
  if (session.status !== 'waiting' && session.guestId && session.guestId !== guestPlayer.uid) {
    throw new Error('Match room is already full or in progress.');
  }

  const whitePlayer = session.whitePlayer || guestPlayer;
  const blackPlayer = session.blackPlayer || guestPlayer;

  const updateData: Partial<OnlineMatchSession> = {
    guestId: guestPlayer.uid,
    whitePlayer,
    blackPlayer,
    status: 'in_progress',
    winner: null,
    updatedAt: new Date().toISOString()
  };

  await safeUpdateDoc(matchDocRef, updateData);

  // If this match is also in rooms, update the room as well
  try {
    const rRef = doc(db, 'rooms', cleanCode);
    const rSnap = await getDoc(rRef);
    if (rSnap.exists()) {
      await safeUpdateDoc(rRef, {
        opponentId: guestPlayer.uid,
        opponentName: guestPlayer.displayName || 'Challenger',
        opponentPhotoURL: guestPlayer.avatar || guestPlayer.photoURL || null,
        opponentElo: guestPlayer.elo || 800,
        status: 'in_progress',
        gameId: cleanCode,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    // Non-fatal
  }

  // Also notify server REST endpoint
  try {
    fetch(`/api/games/${encodeURIComponent(cleanCode)}/join`, {
      method: 'POST',
      headers: await gameServerHeaders(),
      body: JSON.stringify({ playerInfo: guestPlayer })
    }).catch(() => {});
  } catch {}

  return { ...session, ...updateData } as OnlineMatchSession;
};

/**
 * Listens to active open challenges waiting for a player
 */
export const listenToPublicOpenMatches = (
  callback: (matches: OnlineMatchSession[]) => void
) => {
  try {
    // Only rooms their host chose to list: private rooms are joined by code.
    const q = query(
      collection(db, 'online_matches'),
      where('status', '==', 'waiting'),
      where('visibility', '==', 'public'),
      limit(20)
    );

    const unsub = onSnapshot(q, snap => {
      const matches: OnlineMatchSession[] = [];
      snap.forEach(docSnap => {
        matches.push(docSnap.data() as OnlineMatchSession);
      });
      callback(matches);
    }, err => {
      console.warn('Open matches listener error:', err);
      callback([]);
    });

    return unsub;
  } catch (e) {
    console.error('Failed to listen to open matches:', e);
    return () => {};
  }
};

/**
 * Listens in real-time to active ongoing matches across Firestore and Socket.IO for live spectating
 */
export const listenToActiveLiveMatches = (
  callback: (matches: OnlineMatchSession[]) => void
): (() => void) => {
  let isSubscribed = true;
  let lastFirestoreMatches: OnlineMatchSession[] = [];
  let lastServerMatches: OnlineMatchSession[] = [];

  const mergeAndEmit = () => {
    if (!isSubscribed) return;
    const combined: OnlineMatchSession[] = [...lastFirestoreMatches];

    // Merge server matches
    for (const sm of lastServerMatches) {
      if (!combined.some(m => m.id === sm.id || m.code === sm.code)) {
        combined.push(sm);
      }
    }

    // Most recently updated first
    combined.sort((a, b) => {
      const tA = new Date(a.updatedAt || a.createdAt || 0).getTime();
      const tB = new Date(b.updatedAt || b.createdAt || 0).getTime();
      return tB - tA;
    });

    callback(combined);
  };

  try {
    const q = query(
      collection(db, 'online_matches'),
      where('status', 'in', ['in_progress', 'active', 'ready']),
      limit(30)
    );

    const unsubFirestore = onSnapshot(
      q,
      async snap => {
        if (!isSubscribed) return;
        const firestoreMatches: OnlineMatchSession[] = [];
        snap.forEach(docSnap => {
          const data = docSnap.data() as OnlineMatchSession;
          firestoreMatches.push({
            ...data,
            id: data.id || docSnap.id,
            code: data.code || (data as any).gameCode || docSnap.id
          });
        });
        lastFirestoreMatches = firestoreMatches;

        // Also fetch active matches from server if available to merge
        try {
          const res = await fetch('/api/games/live');
          if (res.ok) {
            const serverMatches = await res.json();
            if (Array.isArray(serverMatches)) {
              const parsedServerMatches: OnlineMatchSession[] = [];
              for (const sm of serverMatches) {
                parsedServerMatches.push({
                  id: sm.id || sm.gameId,
                  code: sm.gameCode,
                  hostId: sm.white?.id || 'host',
                  guestId: sm.black?.id || 'guest',
                  whitePlayer: {
                    uid: sm.white?.id || 'p1',
                    displayName: sm.white?.username || 'White',
                    elo: sm.white?.elo_rating || 800,
                    country: 'Worldwide',
                    flag: '🏳️'
                  },
                  blackPlayer: {
                    uid: sm.black?.id || 'p2',
                    displayName: sm.black?.username || 'Black',
                    elo: sm.black?.elo_rating || 800,
                    country: 'Worldwide',
                    flag: '🏴'
                  },
                  fen: sm.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
                  pgn: '',
                  turn: sm.turn || 'w',
                  status: 'in_progress',
                  winner: null,
                  timeControl: {
                    id: 'live_tc',
                    name: sm.time_control || 'Rapid',
                    initialSeconds: 600,
                    incrementSeconds: 0,
                    category: 'rapid'
                  },
                  whiteSecondsRemaining: sm.whiteSecondsRemaining || 600,
                  blackSecondsRemaining: sm.blackSecondsRemaining || 600,
                  createdAt: sm.created_at || new Date().toISOString(),
                  updatedAt: sm.updated_at || new Date().toISOString()
                });
              }
              lastServerMatches = parsedServerMatches;
            }
          }
        } catch {}

        mergeAndEmit();
      },
      err => {
        console.warn('Active live matches listener notice:', err);
        mergeAndEmit();
      }
    );

    // Initial immediate emission
    mergeAndEmit();

    return () => {
      isSubscribed = false;
      unsubFirestore();
    };
  } catch (e) {
    console.error('Failed to listen to active matches:', e);
    mergeAndEmit();
    return () => {};
  }
};

export interface UserCreatedRoomItem {
  id: string;
  code: string;
  timeControl: TimeControl;
  status: string;
  createdAt: string;
  opponent?: {
    uid?: string;
    displayName?: string;
    avatar?: string;
    elo?: number;
  } | null;
  side?: 'w' | 'b' | 'random';
  isHost: boolean;
}

const LOCAL_CREATED_ROOMS_KEY = 'chessky_my_created_rooms';

export const recordLocalUserCreatedRoom = (room: {
  code: string;
  hostId: string;
  timeControl: TimeControl;
  side?: 'w' | 'b' | 'random';
  status?: string;
  createdAt?: string;
}) => {
  try {
    const raw = localStorage.getItem(LOCAL_CREATED_ROOMS_KEY);
    const existing: any[] = raw ? JSON.parse(raw) : [];
    const cleanCode = room.code.trim().toUpperCase();
    const filtered = existing.filter((r: any) => r.code !== cleanCode);
    filtered.unshift({
      id: cleanCode,
      code: cleanCode,
      hostId: room.hostId,
      timeControl: room.timeControl,
      side: room.side || 'random',
      status: room.status || 'waiting',
      createdAt: room.createdAt || new Date().toISOString(),
      isHost: true
    });
    localStorage.setItem(LOCAL_CREATED_ROOMS_KEY, JSON.stringify(filtered.slice(0, 50)));
  } catch (e) {
    // ignore storage limits
  }
};

export const getLocalUserCreatedRooms = (userUid?: string): UserCreatedRoomItem[] => {
  try {
    const raw = localStorage.getItem(LOCAL_CREATED_ROOMS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list
      .filter((item: any) => !userUid || item.hostId === userUid)
      .map((item: any) => ({
        id: item.code || item.id,
        code: (item.code || item.id).toUpperCase(),
        timeControl: item.timeControl || {
          id: 'rapid',
          name: 'Rapid 10m',
          initialSeconds: 600,
          incrementSeconds: 0,
          category: 'rapid'
        },
        status: item.status || 'waiting',
        createdAt: item.createdAt || new Date().toISOString(),
        side: item.side || 'random',
        isHost: true,
        opponent: item.opponent || null
      }));
  } catch {
    return [];
  }
};

/**
 * Listens to all rooms created by the specified user across online_matches,
 * rooms collections, and local storage fallback.
 */
export const listenToUserCreatedRooms = (
  userUid: string,
  callback: (rooms: UserCreatedRoomItem[]) => void
): (() => void) => {
  if (!userUid) {
    callback([]);
    return () => {};
  }

  let firestoreMatchRooms: Record<string, UserCreatedRoomItem> = {};
  let firestorePrivateRooms: Record<string, UserCreatedRoomItem> = {};

  const emitMerged = () => {
    const map = new Map<string, UserCreatedRoomItem>();

    // 1. Local baseline (fetch fresh to prevent stale overwrites during optimistic updates)
    const freshLocalBaseline = getLocalUserCreatedRooms(userUid);
    for (const r of freshLocalBaseline) {
      map.set(r.code, r);
    }

    // 2. Private rooms from /rooms collection
    for (const [code, r] of Object.entries(firestorePrivateRooms)) {
      map.set(code, r);
    }

    // 3. Online match sessions (highest priority)
    for (const [code, r] of Object.entries(firestoreMatchRooms)) {
      map.set(code, r);
    }

    const merged = Array.from(map.values()).sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime() || 0;
      const timeB = new Date(b.createdAt).getTime() || 0;
      return timeB - timeA;
    });

    callback(merged);
  };

  // Immediate initial emission
  emitMerged();

  // Listen to /online_matches where hostId == userUid
  let unsubMatches = () => {};
  try {
    const qMatches = query(
      collection(db, 'online_matches'),
      where('hostId', '==', userUid),
      limit(50)
    );
    unsubMatches = onSnapshot(
      qMatches,
      snap => {
        firestoreMatchRooms = {};
        snap.forEach(docSnap => {
          const data = docSnap.data() as OnlineMatchSession;
          const code = (data.code || data.id || docSnap.id).toUpperCase();
          const isHostWhite = data.whitePlayer?.uid === userUid;
          const opponent = isHostWhite ? data.blackPlayer : data.whitePlayer;

          firestoreMatchRooms[code] = {
            id: data.id || docSnap.id,
            code,
            timeControl: data.timeControl || {
              id: 'rapid',
              name: 'Rapid 10m',
              initialSeconds: 600,
              incrementSeconds: 0,
              category: 'rapid'
            },
            status: data.status || 'waiting',
            createdAt: data.createdAt || new Date().toISOString(),
            opponent: opponent ? {
              uid: opponent.uid,
              displayName: opponent.displayName,
              avatar: opponent.avatar || opponent.photoURL,
              elo: opponent.elo
            } : null,
            side: isHostWhite ? 'w' : 'b',
            isHost: true
          };
        });
        emitMerged();
      },
      err => {
        console.warn('User matches stream notice:', err?.message);
      }
    );
  } catch (e) {
    console.warn('Could not subscribe to online_matches by hostId:', e);
  }

  // Listen to /rooms where creatorId == userUid
  let unsubRooms = () => {};
  try {
    const qRooms = query(
      collection(db, 'rooms'),
      where('creatorId', '==', userUid),
      limit(50)
    );
    unsubRooms = onSnapshot(
      qRooms,
      snap => {
        firestorePrivateRooms = {};
        snap.forEach(docSnap => {
          const data = docSnap.data() as any;
          const code = (data.roomCode || docSnap.id).toUpperCase();
          const tc: TimeControl = {
            id: data.settings?.timeControlId || 'rapid',
            name: data.settings?.timeControlName || 'Rapid 10m',
            initialSeconds: Number(data.settings?.initialSeconds) || 600,
            incrementSeconds: Number(data.settings?.incrementSeconds) || 0,
            category: (Number(data.settings?.initialSeconds) || 600) < 180 ? 'bullet' : (Number(data.settings?.initialSeconds) || 600) < 600 ? 'blitz' : 'rapid'
          };

          firestorePrivateRooms[code] = {
            id: docSnap.id,
            code,
            timeControl: tc,
            status: data.status || 'waiting',
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : (data.createdAt || new Date().toISOString()),
            opponent: data.opponentId ? {
              uid: data.opponentId,
              displayName: data.opponentName || 'Challenger',
              avatar: data.opponentPhotoURL,
              elo: data.opponentElo
            } : null,
            side: data.creatorColor === 'white' ? 'w' : data.creatorColor === 'black' ? 'b' : 'random',
            isHost: true
          };
        });
        emitMerged();
      },
      err => {
        console.warn('User private rooms stream notice:', err?.message);
      }
    );
  } catch (e) {
    console.warn('Could not subscribe to rooms by creatorId:', e);
  }

  return () => {
    unsubMatches();
    unsubRooms();
  };
};

/**
 * Cancels a waiting room created by the current user
 */
export const cancelUserCreatedRoom = async (roomCode: string, userUid: string): Promise<void> => {
  const cleanCode = roomCode.trim().toUpperCase();

  // 1. Update local storage
  try {
    const raw = localStorage.getItem(LOCAL_CREATED_ROOMS_KEY);
    if (raw) {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        const updated = list.map((item: any) => {
          if (item.code === cleanCode) {
            return { ...item, status: 'aborted' };
          }
          return item;
        });
        localStorage.setItem(LOCAL_CREATED_ROOMS_KEY, JSON.stringify(updated));
      }
    }
  } catch {}

  // 2. Update online_matches
  try {
    const mRef = doc(db, 'online_matches', cleanCode);
    const mSnap = await getDoc(mRef);
    if (mSnap.exists()) {
      const data = mSnap.data();
      if (data.hostId === userUid || data.status === 'waiting') {
        await safeUpdateDoc(mRef, {
          status: 'aborted',
          reason: 'Cancelled by host',
          updatedAt: new Date().toISOString()
        });
      }
    }
  } catch (e) {
    console.warn('Error updating match on cancel:', e);
  }

  // 3. Update rooms
  try {
    const rRef = doc(db, 'rooms', cleanCode);
    const rSnap = await getDoc(rRef);
    if (rSnap.exists()) {
      const data = rSnap.data();
      if (data.creatorId === userUid && data.status === 'waiting') {
        await safeDeleteDoc(rRef);
      }
    }
  } catch (e) {
    console.warn('Error deleting room on cancel:', e);
  }
};



