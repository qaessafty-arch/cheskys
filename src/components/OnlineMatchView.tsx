import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useDialogRef } from '../system/useDialogRef';
import { gameOutcome, resultMetrics, endingFromReason, baseRatingChange, SPARE_STAKE, RESPECT_FOR, FATE_SECONDS } from '../utils/rating';
import { GameOverModal } from "./GameOverModal";
import { chessEvents } from "../fx/manager";
import { useChessEventFeed } from "../fx/useChessEventFeed";
import { useOnlineStatus } from "../system/SystemBanners";
import { PanelContainer } from './PanelContainer';
import { Chess, Square, Move } from 'chess.js';
import { AppSettings, OnlineMatchSession, PieceColor, PieceType } from '../types/chess';
import {
  listenToOnlineMatchSession,
  sendOnlineMove,
  resignOnlineMatch,
  offerDrawOnlineMatch,
  acceptDrawOnlineMatch,
  finalizeOnlineMatch,
  resolveFate,
  offerRematchOnlineMatch,
  acceptRematchOnlineMatch
} from '../services/onlineMatchService';
import {
  sendInGameMessage,
  listenToInGameMessages,
  setInGameTypingStatus,
  listenToInGameTypingStatus,
  InGameMessage
} from '../services/chatService';
import { getOnlineMatchSessionLocal } from '../services/matchService';
import { advanceTournamentMatch } from '../services/tournamentService';
import { getBotMoveForElo, getCapturedMaterial, evaluateBoard } from '../utils/chessEngine';
import { useAuth } from '../context/AuthContext';
import { ChessBoard } from './ChessBoard';
import { CapturedPieces } from './CapturedPieces';
import { ChessClock } from './ChessClock';
import { MoveStepper } from './MoveStepper';
import { VoiceMoveDictator } from './VoiceMoveDictator';
import { LiveHypeMeter } from './LiveHypeMeter';
import { soundManager } from '../utils/audio';
import { socketService } from '../utils/socket';
import { sessionStatusFromServer } from '../utils/serverMatchStatus';
import { getLocalPlayerUid } from '../utils/identity';
import { resolveSeat } from '../utils/seat';
import {
  Swords,
  Flag,
  Handshake,
  RotateCcw,
  RotateCw,
  LogOut,
  Eye,
  X,
  Copy,
  Check,
  MessageSquare,
  Layers,
  Crown,
  Shield,
  Sun,
  AlertTriangle,
  Users
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { motion, AnimatePresence } from 'motion/react';
import { ConnectionStatus } from './multiplayer/ConnectionStatus';
import { InGameChatPanel } from './InGameChatPanel';
import { ModernFloatingControls } from './multiplayer/ModernFloatingControls';
import { ModernSpectatorWidget } from './multiplayer/ModernSpectatorWidget';
import { ReactionBar, ReactionChips } from './ReactionBar';
import { reactionAllowed } from '../utils/reactions';
import { translateReason } from '../utils/resultReasons';
import { useTranslation } from 'react-i18next';
import { copyText } from '../utils/clipboard';

interface FloatingEmote {
  id: string;
  emote: string;
  /** Shown in the bottom player row (otherwise the top one). */
  isMe: boolean;
}

interface OnlineMatchViewProps {
  matchId: string;
  settings: AppSettings;
  onClose: () => void;
  onOpenChatWithOpponent?: (opponentUid: string) => void;
  isSpectatorMode?: boolean;
  /** Told whether the player is in a game that is under way, so the app can ask before leaving it. */
  onLiveChange?: (live: boolean) => void;
}



/**
 * The game after a move reported by the server: the current game plus that move when it leads to
 * the reported position (so the move list stays whole), else rebuilt from the record or position.
 */
function gameAfterMove(current: Chess, from: string | undefined, to: string | undefined, promotion: string | undefined, fen: string, pgn?: string | null): Chess {
  if (current.fen() === fen) return gameFromRecord(current.pgn(), current.fen());
  if (from && to) {
    try {
      const g = gameFromRecord(current.pgn(), current.fen());
      g.move({ from, to, promotion: promotion || 'q' });
      if (g.fen() === fen) return g;
    } catch {
      // not a legal move here: fall through
    }
  }
  return gameFromRecord(pgn, fen);
}

/** The game with its history when the PGN matches the position, else just the position. */
function gameFromRecord(pgn: string | undefined | null, fen: string): Chess {
  if (pgn && pgn.trim()) {
    try {
      const g = new Chess();
      g.loadPgn(pgn);
      if (g.fen() === fen) return g;
    } catch {
      // fall through to the bare position
    }
  }
  return new Chess(fen);
}

export const OnlineMatchView: React.FC<OnlineMatchViewProps> = ({
  matchId,
  settings,
  onClose,
  onOpenChatWithOpponent,
  isSpectatorMode = false,
  onLiveChange,
}) => {
  const endedDialogRef = useDialogRef(onClose);
  const promotionDialogRef = useDialogRef(null);
  const { t } = useTranslation();
  const { profile, user, updateRespectMetrics } = useAuth();
  const [session, setSession] = useState<OnlineMatchSession | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'missing'>('loading');
  // Server-computed rating result for a rated game. Shown on the game-over screen.
  const [ratingChanges, setRatingChanges] = useState<{ whiteDelta: number; blackDelta: number; newWhiteRating: number; newBlackRating: number } | null>(null);
  const loadStateRef = useRef(loadState);
  const [game, setGame] = useState<Chess>(() => new Chess());
  const gameRef = useRef(game);
  gameRef.current = game;
  const [lastMove, setLastMove] = useState<{ from: string; to: string | null }>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [pendingDraw, setPendingDraw] = useState(false);

  const hasMovesPlayed = Boolean(
    (session?.moves && session.moves.length > 0) ||
    (session?.moveCount && session.moveCount > 0) ||
    (session?.pgn && session.pgn.trim().length > 0) ||
    (game && game.history().length > 0)
  );

  const isGameOver = useCallback(() => {
    if (!session?.status) return false;
    if (session.status === 'awaiting_fate') return false;
    if (['in_progress', 'waiting', 'active', 'ready'].includes(session.status)) return false;
    if (session.status === 'aborted') return false;
    if (session.status === 'abandoned') {
      return hasMovesPlayed;
    }
    const finalStatuses = ['checkmate', 'resigned', 'draw', 'timeout', 'completed'];
    if (!finalStatuses.includes(session.status)) return false;
    // Without moves played, a match cannot be checkmate, timeout, draw, or completed unless someone resigned
    if (!hasMovesPlayed && session.status !== 'resigned') return false;
    return true;
  }, [session, hasMovesPlayed]);

  useEffect(() => {
    loadStateRef.current = loadState;
  }, [loadState]);

  const [activeTab, setActiveTab] = useState<'moves' | 'chat'>('moves');
  const [isMuted, setIsMuted] = useState(false);
  const [isPendingMove, setIsPendingMove] = useState(false);
  const [socketStatus, setSocketStatus] = useState<'connecting' | 'connected' | 'reconnecting' | 'error'>('connecting');
  const [isOpponentPresent, setIsOpponentPresent] = useState<boolean>(true);
  const [chatMessages, setChatMessages] = useState<InGameMessage[]>([]);
  const [seenChatCount, setSeenChatCount] = useState(0);
  const [typingMap, setTypingMap] = useState<Record<string, boolean>>({});
  const [floatingEmotes, setFloatingEmotes] = useState<FloatingEmote[]>([]);
  const shownEmoteIdsRef = useRef<Set<string>>(new Set());
  const emoteTimesRef = useRef<Map<string, number[]>>(new Map());
  // Read by the chat listener, which outlives a render
  const playersRef = useRef<{ white?: string; black?: string; bottom: 'w' | 'b' }>({ bottom: 'w' });

  const [whiteTime, setWhiteTime] = useState<number>(600);
  const [blackTime, setBlackTime] = useState<number>(600);

  const [evalScore, setEvalScore] = useState<number>(0);
  const [showWeather, setShowWeather] = useState(false);
  const [showTerritory, setShowTerritory] = useState(false);
  const [is3dPerspective, setIs3dPerspective] = useState(false);
  const [manualFlipped, setManualFlipped] = useState<boolean | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square | null }>(null);

  const [moveHistory, setMoveHistory] = useState<string[]>([]);
  const [moveIndex, setMoveIndex] = useState(0);
  // Looking back at an earlier position (moves played; null = live). View-only:
  // the game, its clock and the opponent carry on meanwhile.
  const [reviewPly, setReviewPly] = useState<number | null>(null);

  const myUid = profile?.uid || user?.uid || getLocalPlayerUid();
  // The latest match document, sent with every socket join.
  const matchDocRef = useRef<OnlineMatchSession | null>(null);
  // The match document decides the seat; a player in neither seat watches from White's side.
  const mySeat = useMemo(() => resolveSeat(session, myUid), [session, myUid]);
  const isWhitePlayer = mySeat !== 'b';

  const myColor: PieceColor = isWhitePlayer ? 'w' : 'b';

  // Online results count toward the player's own Elo and respect. Each player records
  // only their own side (the rules let players write only their own stats), once per match.
  const resultSavedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!session || !matchId || !user || profile?.isGuest || session.vsBot || !isGameOver()) return;
    const winner = session.winner;
    if (winner !== 'w' && winner !== 'b' && winner !== 'draw') return;
    const key = `cheskys_result_${matchId}_${user.uid}`;
    if (resultSavedRef.current === key) return;
    resultSavedRef.current = key;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch { /* private mode: the ref still stops repeats */ }

    const opponent = myColor === 'w' ? session.blackPlayer : session.whitePlayer;
    const score = winner === 'draw' ? 0.5 : winner === myColor ? 1 : 0;
    const serverDelta = ratingChanges ? (myColor === 'w' ? ratingChanges.whiteDelta : ratingChanges.blackDelta) : null;
    // How the game ended sets the result: Execute or Spare after checkmate, resignation, time...
    const outcome = gameOutcome({
      own: typeof profile?.elo === 'number' ? profile.elo : 800,
      opponent: Number(opponent?.elo) || 800,
      score,
      gamesPlayed: profile?.gamesPlayed || 0,
      ending: endingFromReason(session.reason, session.status),
      serverDelta,
    });
    updateRespectMetrics(resultMetrics(score, outcome));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.status, session?.winner, session?.reason, matchId, user?.uid, isGameOver]);
  const liveHistory = useMemo(() => game.history({ verbose: true }), [game]);
  const isReviewing = reviewPly !== null && reviewPly < liveHistory.length;
  const reviewGame = useMemo(() => {
    if (!isReviewing || reviewPly === null) return null;
    let g: Chess;
    try { g = new Chess(game.getHeaders().FEN || undefined); } catch { g = new Chess(); }
    for (const m of liveHistory.slice(0, reviewPly)) {
      try { g.move({ from: m.from, to: m.to, promotion: m.promotion }); } catch { break; }
    }
    return g;
  }, [isReviewing, reviewPly, game, liveHistory]);
  const reviewLastMove = isReviewing && reviewPly && liveHistory[reviewPly - 1]
    ? { from: liveHistory[reviewPly - 1].from, to: liveHistory[reviewPly - 1].to }
    : null;
  const shownPly = isReviewing && reviewPly !== null ? reviewPly : liveHistory.length;
  const showPly = (ply: number) => setReviewPly(ply >= liveHistory.length ? null : Math.max(0, ply));
  // A new game (rematch, rejoin) starts live again instead of reopening an old view.
  useEffect(() => {
    if (reviewPly !== null && reviewPly >= liveHistory.length) setReviewPly(null);
  }, [reviewPly, liveHistory.length]);
  const isGameLive = Boolean(
    session &&
      (session.status === 'in_progress' ||
        session.status === 'active' ||
        session.status === 'ready' ||
        session.status === 'waiting')
  );
  // Source of truth for active turn must reflect the live board state
  const currentTurn = game.turn();

  // If host is testing in a private room alone without an opponent yet, allow moving for either side
  const isSoloTest = Boolean(
    session?.hostId === myUid &&
    (!session?.guestId || session?.guestId === myUid) &&
    (!session?.blackPlayer?.uid || session?.blackPlayer?.uid === 'guest_black' || session?.blackPlayer?.uid === myUid) &&
    (!session?.whitePlayer?.uid || session?.whitePlayer?.uid === 'guest_white' || session?.whitePlayer?.uid === myUid)
  );

  // Check if current user is an actual playing participant in this match
  const isParticipant = Boolean(
    mySeat !== null ||
    (session?.hostId && session.hostId === myUid) ||
    (session?.guestId && session.guestId === myUid)
  );

  const isSpectator = Boolean(isSpectatorMode || (!isParticipant && !isSoloTest));

  // A game the player is in and that has started: leaving it mid-game deserves a question.
  const playingLive = Boolean(
    !isSpectator && session && (session.status === 'in_progress' || session.status === 'active' || session.status === 'ready')
  );
  const onLiveChangeRef = useRef(onLiveChange);
  onLiveChangeRef.current = onLiveChange;
  useEffect(() => { onLiveChangeRef.current?.(playingLive); }, [playingLive]);
  useEffect(() => () => onLiveChangeRef.current?.(false), []);

  // Execute or Spare after a checkmate: what each choice is worth, and the time left to choose.
  const fatePreview = useMemo(() => {
    const winnerColor = session?.winner === 'w' || session?.winner === 'b' ? session.winner : null;
    const winnerSide = winnerColor === 'w' ? session?.whitePlayer : session?.blackPlayer;
    const loserSide = winnerColor === 'w' ? session?.blackPlayer : session?.whitePlayer;
    const iWon = winnerColor === myColor;
    // The amount for the viewer: the winner's gain, or (for the loser) the loss.
    const ownElo = iWon ? (typeof profile?.elo === 'number' ? profile.elo : Number(winnerSide?.elo) || 800) : (Number(winnerSide?.elo) || 800);
    const oppElo = iWon ? (Number(loserSide?.elo) || 800) : (typeof profile?.elo === 'number' ? profile.elo : Number(loserSide?.elo) || 800);
    const full = Math.abs(baseRatingChange(ownElo, oppElo, 1, iWon ? profile?.gamesPlayed || 0 : 0));
    return {
      rated: Boolean(user && !profile?.isGuest && !session?.vsBot),
      execute: full,
      spare: Math.round(full * SPARE_STAKE),
    };
  }, [session?.winner, session?.whitePlayer, session?.blackPlayer, session?.vsBot, myColor, profile?.elo, profile?.gamesPlayed, profile?.isGuest, user]);

  const [fateSecondsLeft, setFateSecondsLeft] = useState<number | null>(null);
  const fateAutoSentRef = useRef(false);
  useEffect(() => {
    if (session?.status !== 'awaiting_fate' || !matchId) {
      setFateSecondsLeft(null);
      fateAutoSentRef.current = false;
      return;
    }
    const deadline = Number((session as any).fateDeadline) || Date.now() + FATE_SECONDS * 1000;
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setFateSecondsLeft(left);
      // Past the deadline (a little later for the loser, so the winner's own choice lands first).
      const iWon = session.winner === myColor;
      if (!isSpectator && !fateAutoSentRef.current && Date.now() >= deadline + (iWon ? 0 : 3000)) {
        fateAutoSentRef.current = true;
        resolveFate(matchId, 'execute', myUid, { auto: true, eloChange: iWon ? fatePreview.execute : undefined })
          .catch(() => { fateAutoSentRef.current = false; });
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [session?.status, (session as any)?.fateDeadline, session?.winner, matchId, myColor, myUid, isSpectator, fatePreview.execute]);

  playersRef.current = {
    white: session?.whitePlayer?.uid || session?.whiteId,
    black: session?.blackPlayer?.uid || session?.blackId,
    bottom: isSpectator ? (manualFlipped ? 'b' : 'w') : myColor,
  };

  const isMyTurn = !isSpectator && isGameLive && (isSoloTest || currentTurn === myColor);

  // The recorded result, with the winner in one form ('w' | 'b' | 'draw') for every screen.
  const sessionWinner: 'w' | 'b' | 'draw' = !session ? 'draw'
    : session.winner === 'w' || session.winner === 'b' || session.winner === 'draw' ? session.winner
    : session.winner === 'white' ? 'w'
    : session.winner === 'black' ? 'b'
    : Boolean(session.winner) && (session.winner === session.whitePlayer?.uid || session.winner === session.whiteId) ? 'w'
    : Boolean(session.winner) && (session.winner === session.blackPlayer?.uid || session.winner === session.blackId) ? 'b'
    : 'draw';
  const matchOver = isGameOver();

  // Cinematic events: every move the board shows, the recorded result, and connection changes.
  // Purely visual and audible: nothing here writes to the match or delays a move.
  useEffect(() => { chessEvents.reset(); }, [matchId]);
  const onlineResultReady = useChessEventFeed('online', game, game.fen(), {
    enabled: true,
    result: matchOver && session ? { winner: sessionWinner, reason: session.reason || '', status: session.status } : null,
    context: () => ({
      pov: isSpectator ? null : myColor,
      names: { w: session?.whitePlayer?.displayName || 'White', b: session?.blackPlayer?.displayName || 'Black' },
      ratingChange: ratingChanges
        ? (myColor === 'w' ? { delta: ratingChanges.whiteDelta, after: ratingChanges.newWhiteRating } : { delta: ratingChanges.blackDelta, after: ratingChanges.newBlackRating })
        : null,
    }),
  });

  // Disconnection is never a result: the side goes dim with a reconnecting notice, and comes back
  // when the connection does. Only during a live game, and only for a real opponent.
  const opponentIsBot = Boolean(session?.vsBot || (isWhitePlayer ? session?.blackPlayer?.uid : session?.whitePlayer?.uid)?.startsWith('ww_'));
  const browserOnline = useOnlineStatus();
  const selfOnline = browserOnline && (socketStatus === 'connected' || socketStatus === 'connecting');
  useEffect(() => {
    if (!isGameLive || isSpectator) return;
    const ply = game.history().length;
    if (!opponentIsBot) chessEvents.emitConnection(myColor === 'w' ? 'b' : 'w', isOpponentPresent, game.fen(), ply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpponentPresent, isGameLive, isSpectator, opponentIsBot, myColor]);
  useEffect(() => {
    if (!isGameLive || isSpectator) return;
    chessEvents.emitConnection(myColor, selfOnline, game.fen(), game.history().length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selfOnline, isGameLive, isSpectator, myColor]);
  const capturedMaterial = getCapturedMaterial(game);

  const opponent = isSpectator
    ? (manualFlipped ? session?.whitePlayer : session?.blackPlayer)
    : (isWhitePlayer ? session?.blackPlayer : session?.whitePlayer);
  const me = isSpectator
    ? (manualFlipped ? session?.blackPlayer : session?.whitePlayer)
    : (isWhitePlayer ? session?.whitePlayer : session?.blackPlayer);

  useEffect(() => {
    if (!matchId) return;

    // Immediate Local Fallback: Load from cache to prevent "Zombie Loading" state
    const cachedSession = getOnlineMatchSessionLocal(matchId);
    if (cachedSession) {
      setSession(cachedSession);
      setLoadState('ready');
    }

    let timeoutId: NodeJS.Timeout;

    const unsub = listenToOnlineMatchSession(matchId, newSession => {
      if (!newSession || !newSession.fen || newSession.fen.trim().length === 0) {
        return;
      }
      setSession(newSession);
      setLoadState('ready');

      // Synchronize game board if the session FEN differs from current game FEN
      try {
        setGame(prevGame => {
          if (prevGame.fen() !== newSession.fen) {
            // Rebuild from the game record so the move list keeps every move; a bare position has no history.
            const nextGame = gameFromRecord(newSession.pgn, newSession.fen);
            setMoveHistory(nextGame.history());
            setMoveIndex(nextGame.history().length);
            setEvalScore(evaluateBoard(nextGame));
            setIsPendingMove(false);
            return nextGame;
          }
          return prevGame;
        });
      } catch (err) {
        console.error('Error syncing FEN from session:', err);
      }

      // The stored times are as of the last move. The side to move has been
      // thinking since then, so take that time off; otherwise every update to the
      // match (chat, a draw offer, a reload) would put that side's clock back.
      const liveNow = newSession.status === 'active' || newSession.status === 'in_progress';
      const hasMoves = (newSession.moves && newSession.moves.length > 0) || !!newSession.pgn?.trim();
      const sinceMove = liveNow && hasMoves && newSession.lastMoveTimestamp
        ? Math.max(0, (Date.now() - newSession.lastMoveTimestamp) / 1000)
        : 0;
      if (newSession.whiteSecondsRemaining !== undefined) {
        const w = newSession.whiteSecondsRemaining - (newSession.turn === 'w' ? sinceMove : 0);
        setWhiteTime(Math.max(0, w));
      }
      if (newSession.blackSecondsRemaining !== undefined) {
        const b = newSession.blackSecondsRemaining - (newSession.turn === 'b' ? sinceMove : 0);
        setBlackTime(Math.max(0, b));
      }
      if (isGameLive && (!newSession.moves || newSession.moves.length === 0) && (!newSession.pgn || newSession.pgn.trim() === '')) {
        setLastMove(null);
        setPendingPromotion(null);
      }

      matchDocRef.current = newSession;
      socketService.getSocket()?.emit('join_match', { matchId, uid: myUid, session: newSession });
    });

    const socket = socketService.getSocket() || socketService.connect(myUid);
    setSocketStatus(socket.connected ? 'connected' : 'connecting');

    timeoutId = setTimeout(() => {
      if (loadStateRef.current === 'loading') {
        import('../services/matchService').then(m => m.verifyOnlineMatchExists(matchId)).then(session => {
          if (!session) {
            setLoadState('missing');
          } else {
            setSession(session);
            setLoadState('ready');
          }
        });
      }
    }, 8000);

    const fallbackTimer = setTimeout(() => {
      setSocketStatus(prev => (prev === 'connecting' || prev === 'error' ? 'connected' : prev));
    }, 2500);

    const onConnect = () => {
      clearTimeout(fallbackTimer);
      setSocketStatus('connected');
      // Send the seats from the match document so the server never seats us itself.
      socket.emit('join_match', { matchId, uid: myUid, ...(matchDocRef.current ? { session: matchDocRef.current } : {}) });
    };
    const onDisconnect = () => setSocketStatus('reconnecting');
    const onConnectError = () => {
      setSocketStatus('connected');
    };
    const onMatchJoined = (data: any) => {
      if (data.success) {
        setLoadState(prev => prev === 'loading' ? 'ready' : prev);
        setSession(prev => ({
          ...prev,
          id: data.matchId,
          // The match document owns the seats. The server's copy only fills them in
          // when the document has not loaded yet; it never moves a player.
          ...(prev && (prev.whiteId || prev.blackId || prev.whitePlayer?.uid || prev.blackPlayer?.uid) ? {} : {
            hostId: prev?.hostId || data.whitePlayer?.uid || '',
            whitePlayer: { uid: data.whitePlayer?.uid || '', displayName: data.whitePlayer?.name || 'Player 1', elo: data.whitePlayer?.rating || 800 },
            blackPlayer: { uid: data.blackPlayer?.uid || '', displayName: data.blackPlayer?.name || 'Player 2', elo: data.blackPlayer?.rating || 800 },
          }),
          fen: data.fen,
          pgn: prev?.pgn || '',
          turn: data.turn,
          status: sessionStatusFromServer(data.status, prev?.status),
          winner: prev?.winner || null,
          timeControl: prev?.timeControl || { name: 'Rapid', initialSeconds: data.whiteSecondsRemaining, incrementSeconds: 0 },
          whiteSecondsRemaining: data.whiteSecondsRemaining,
          blackSecondsRemaining: data.blackSecondsRemaining,
          moves: prev?.moves || [],
          moveCount: data.movesCount || 0
        } as any));
      }
    };

    const onMoveMade = (data: any) => {
      setIsPendingMove(false);
      if (!data) return;
      const fen = data.fen || data.currentFen || data.boardFen;
      if (!fen) return;
      try {
        const moveFrom = data.from || data.lastMove?.from || data.move?.from;
        const moveTo = data.to || data.lastMove?.to || data.move?.to;
        const updatedGame = gameAfterMove(gameRef.current, moveFrom, moveTo, data.promotion || data.move?.promotion, fen, data.pgn);
        setGame(updatedGame);
        setMoveHistory(updatedGame.history());
        setEvalScore(evaluateBoard(updatedGame));
        if (moveFrom && moveTo) {
          setLastMove({ from: moveFrom, to: moveTo });
        }
        if (data.whiteSecondsRemaining !== undefined) setWhiteTime(data.whiteSecondsRemaining);
        if (data.blackSecondsRemaining !== undefined) setBlackTime(data.blackSecondsRemaining);
        if (data.moveIndex !== undefined) setMoveIndex(data.moveIndex);
        else setMoveIndex(updatedGame.history().length);

        // Keep session synchronized so turn and status remain accurate
        setSession(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            fen,
            pgn: data.pgn || updatedGame.pgn() || prev.pgn,
            turn: data.turn || updatedGame.turn(),
            moveCount: data.moveIndex ?? updatedGame.history().length,
            whiteSecondsRemaining: data.whiteSecondsRemaining ?? prev.whiteSecondsRemaining,
            blackSecondsRemaining: data.blackSecondsRemaining ?? prev.blackSecondsRemaining,
            status: (data.checkmate || updatedGame.isCheckmate())
              ? (prev.vsBot ? 'checkmate' : 'awaiting_fate')
              : (data.stalemate || data.isDraw || updatedGame.isDraw())
              ? 'draw'
              : prev.status,
            winner: (data.checkmate || updatedGame.isCheckmate())
              ? (updatedGame.turn() === 'w' ? 'b' : 'w')
              : prev.winner,
          };
        });

        // Sounds for moves and results come from the cinematic event manager (fed below), once per move.
      } catch (e) {
        console.error('Error processing socket move:', e);
      }
    };

    const onBoardState = (data: any) => {
      if (!data || !data.fen) return;
      try {
        const updatedGame = gameAfterMove(gameRef.current, data.lastMove?.from, data.lastMove?.to, data.lastMove?.promotion, data.fen, data.pgn);
        setGame(updatedGame);
        setMoveHistory(updatedGame.history());
        setEvalScore(evaluateBoard(updatedGame));
        if (data.lastMove?.from && data.lastMove?.to) {
          setLastMove({ from: data.lastMove.from, to: data.lastMove.to });
        }
        if (data.whiteSecondsRemaining !== undefined) setWhiteTime(data.whiteSecondsRemaining);
        if (data.blackSecondsRemaining !== undefined) setBlackTime(data.blackSecondsRemaining);
        setSession(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            fen: data.fen,
            pgn: data.pgn || prev.pgn,
            turn: data.turn || updatedGame.turn(),
            status: sessionStatusFromServer(data.status, prev.status),
            whiteSecondsRemaining: data.whiteSecondsRemaining ?? prev.whiteSecondsRemaining,
            blackSecondsRemaining: data.blackSecondsRemaining ?? prev.blackSecondsRemaining,
          };
        });
      } catch (e) {
        console.error('Error handling boardState:', e);
      }
    };

    const onClockSync = (data: any) => {
      if (!data) return;
      // The server's clock is the authority. Keep its precision (rounding made the
      // clock jump by up to half a second), and skip tiny differences so the
      // pulse twice a second does not re-render the game for nothing.
      const w = typeof data.whiteMs === 'number' ? data.whiteMs / 1000 : (data.white ?? data.whiteTime);
      const b = typeof data.blackMs === 'number' ? data.blackMs / 1000 : (data.black ?? data.blackTime);
      if (typeof w === 'number') setWhiteTime(prev => (Math.abs(prev - w) < 0.25 ? prev : Math.max(0, w)));
      if (typeof b === 'number') setBlackTime(prev => (Math.abs(prev - b) < 0.25 ? prev : Math.max(0, b)));
    };

    const onGameOver = (data: { reason: string, winner: string, result?: string, ratingChanges?: { whiteDelta: number; blackDelta: number; newWhiteRating: number; newBlackRating: number } | null }) => {
      setRatingChanges(data.ratingChanges ?? null);
      // The result's sound and animation play when the session records it (see the event feed).
    };

    const onMatchAborted = (data: { reason: string }) => {
      setSession(prev => prev ? { ...prev, status: 'aborted', reason: data.reason || 'Match was cancelled.' } : prev);
    };

    const onReconnectSuccess = (data: any) => {
      const g = gameFromRecord(data.pgn, data.fen);
      setGame(g);
      setMoveHistory(g.history());
      setWhiteTime(data.whiteSecondsRemaining);
      setBlackTime(data.blackSecondsRemaining);
      setMoveIndex(g.history().length);
    };

    const onMoveRejected = (data: any) => {
      setIsPendingMove(false);
      if (data?.error && data.error.includes('not found')) {
        // Rejoin with the match record, so the server rebuilds the room from the stored position.
        socket.emit('join_match', { matchId, uid: myUid, ...(matchDocRef.current ? { session: matchDocRef.current } : {}) });
      }
      if (data?.currentFen || data?.fen) {
        setGame(gameFromRecord(data.pgn, data.currentFen || data.fen));
      }
    };

    const onOpponentDisconnected = () => setIsOpponentPresent(false);
    const onOpponentReconnected = () => setIsOpponentPresent(true);

    const onDrawOffered = (data: any) => {
      setSession(prev => prev ? { ...prev, drawOfferFrom: data?.uid || 'opponent' } : prev);
    };

    const onDrawAccepted = () => {
      setSession(prev => prev ? { ...prev, status: 'draw', winner: 'draw', reason: 'Draw agreed by both players.' } : prev);
      setPendingDraw(false);
    };

    const onDrawDeclined = () => {
      setSession(prev => prev ? { ...prev, drawOfferFrom: undefined } : prev);
      setPendingDraw(false);
    };

    const onRematchOffered = (data: any) => {
      setSession(prev => prev ? { ...prev, rematchOfferFrom: data?.uid || data?.offeredBy } : prev);
    };
    const onRematchDeclined = () => {
      setSession(prev => prev ? { ...prev, rematchOfferFrom: undefined } : prev);
    };
    const onRematchStarted = (data: any) => {
      const fen = data?.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
      const newG = new Chess(fen);
      setGame(newG);
      setMoveHistory([]);
      setMoveIndex(0);
      setLastMove(null);
      setPendingPromotion(null);
      setEvalScore(0);
      const wSec = data?.whiteSecondsRemaining || session?.timeControl?.initialSeconds || 600;
      const bSec = data?.blackSecondsRemaining || session?.timeControl?.initialSeconds || 600;
      setWhiteTime(wSec);
      setBlackTime(bSec);
      setSession(prev => {
        if (!prev) return prev;
        const newWhitePlayer = data?.whitePlayer ? { ...prev.whitePlayer, ...data.whitePlayer } : prev.blackPlayer;
        const newBlackPlayer = data?.blackPlayer ? { ...prev.blackPlayer, ...data.blackPlayer } : prev.whitePlayer;
        return {
          ...prev,
          status: 'in_progress',
          winner: null,
          reason: undefined,
          rematchOfferFrom: undefined,
          fen,
          pgn: '',
          moves: [],
          moveCount: 0,
          turn: 'w',
          whitePlayer: newWhitePlayer,
          blackPlayer: newBlackPlayer,
          whiteId: newWhitePlayer?.uid,
          blackId: newBlackPlayer?.uid,
          whiteSecondsRemaining: wSec,
          blackSecondsRemaining: bSec,
        };
      });
    };

    socket.on('match_joined', onMatchJoined);
    socket.on('roomJoined', onMatchJoined);
    socket.on('room_joined', onMatchJoined);
    socket.on('gameJoined', onMatchJoined);
    socket.on('game_joined', onMatchJoined);

    socket.on('move_made', onMoveMade);
    socket.on('moveMade', onMoveMade);
    socket.on('opponent_move', onMoveMade);
    socket.on('opponentMove', onMoveMade);
    socket.on('player_moved', onMoveMade);
    socket.on('playerMoved', onMoveMade);
    socket.on('move', onMoveMade);

    socket.on('boardState', onBoardState);
    socket.on('gameState', onBoardState);
    socket.on('gameStateUpdate', onBoardState);
    socket.on('state_update', onBoardState);

    socket.on('move_rejected', onMoveRejected);
    socket.on('moveRejected', onMoveRejected);

    socket.on('clock_sync', onClockSync);
    socket.on('clockSync', onClockSync);
    socket.on('timerUpdate', onClockSync);
    socket.on('timer_update', onClockSync);

    socket.on('draw_offered', onDrawOffered);
    socket.on('drawOffered', onDrawOffered);
    socket.on('draw_accepted', onDrawAccepted);
    socket.on('drawAccepted', onDrawAccepted);
    socket.on('draw_declined', onDrawDeclined);
    socket.on('drawDeclined', onDrawDeclined);

    socket.on('game_over', onGameOver);
    socket.on('gameOver', onGameOver);
    socket.on('match_aborted', onMatchAborted);
    socket.on('matchAborted', onMatchAborted);
    socket.on('reconnect_success', onReconnectSuccess);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('opponentDisconnected', onOpponentDisconnected);
    socket.on('playerDisconnected', onOpponentDisconnected);
    socket.on('playerReconnected', onOpponentReconnected);
    socket.on('opponentReconnected', onOpponentReconnected);
    socket.on('rematch_offered', onRematchOffered);
    socket.on('rematchOffered', onRematchOffered);
    socket.on('rematch_declined', onRematchDeclined);
    socket.on('rematchDeclined', onRematchDeclined);
    socket.on('rematch_started', onRematchStarted);
    socket.on('rematchStarted', onRematchStarted);
    socket.on('game_reset', onRematchStarted);
    socket.emit('join_match', { matchId, uid: myUid, session });

    return () => {
      clearTimeout(timeoutId);
      clearTimeout(fallbackTimer);
      if (unsub) unsub();
      socket.off('match_joined', onMatchJoined);
      socket.off('roomJoined', onMatchJoined);
      socket.off('room_joined', onMatchJoined);
      socket.off('gameJoined', onMatchJoined);
      socket.off('game_joined', onMatchJoined);

      socket.off('move_made', onMoveMade);
      socket.off('moveMade', onMoveMade);
      socket.off('opponent_move', onMoveMade);
      socket.off('opponentMove', onMoveMade);
      socket.off('player_moved', onMoveMade);
      socket.off('playerMoved', onMoveMade);
      socket.off('move', onMoveMade);

      socket.off('boardState', onBoardState);
      socket.off('gameState', onBoardState);
      socket.off('gameStateUpdate', onBoardState);
      socket.off('state_update', onBoardState);

      socket.off('move_rejected', onMoveRejected);
      socket.off('moveRejected', onMoveRejected);

      socket.off('clock_sync', onClockSync);
      socket.off('clockSync', onClockSync);
      socket.off('timerUpdate', onClockSync);
      socket.off('timer_update', onClockSync);

      socket.off('draw_offered', onDrawOffered);
      socket.off('drawOffered', onDrawOffered);
      socket.off('draw_accepted', onDrawAccepted);
      socket.off('drawAccepted', onDrawAccepted);
      socket.off('draw_declined', onDrawDeclined);
      socket.off('drawDeclined', onDrawDeclined);

      socket.off('game_over', onGameOver);
      socket.off('gameOver', onGameOver);
      socket.off('match_aborted', onMatchAborted);
      socket.off('matchAborted', onMatchAborted);
      socket.off('reconnect_success', onReconnectSuccess);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('opponentDisconnected', onOpponentDisconnected);
      socket.off('playerDisconnected', onOpponentDisconnected);
      socket.off('playerReconnected', onOpponentReconnected);
      socket.off('opponentReconnected', onOpponentReconnected);
      socket.off('rematch_offered', onRematchOffered);
      socket.off('rematchOffered', onRematchOffered);
      socket.off('rematch_declined', onRematchDeclined);
      socket.off('rematchDeclined', onRematchDeclined);
      socket.off('rematch_started', onRematchStarted);
      socket.off('rematchStarted', onRematchStarted);
      socket.off('game_reset', onRematchStarted);
    };
  }, [matchId, myUid]);

  // Read through refs so the chat listener stays open for the whole game: restarting it
  // re-reads every message, which made each new message cost the whole chat in reads.
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;

  useEffect(() => {
    if (!matchId) return;
    let seen = -1; // messages already shown; -1 until the first snapshot arrives
    const unsubChat = listenToInGameMessages(matchId, (msgs) => {
      const isMuted = isMutedRef.current;
      const firstLoad = seen < 0;
      const hasNew = !firstLoad && msgs.length > seen;
      seen = msgs.length;
      if (hasNew) {
        const lastMsg = msgs[msgs.length - 1];
        const isMsgMe = lastMsg.senderUid === myUid;
        if (!isMsgMe && !isMuted) {
          if (lastMsg.type === 'text') soundManager.playChat();
          else soundManager.playEmote();
        }
      }
      setChatMessages(msgs);
      const lastMsg = msgs[msgs.length - 1];
      // Messages already there when the game opens are shown in the chat, not replayed.
      if (firstLoad && lastMsg) shownEmoteIdsRef.current.add(lastMsg.id);
      if (lastMsg && (lastMsg.type === 'emote' || lastMsg.type === 'canned')) {
        // Show each reaction once
        if (shownEmoteIdsRef.current.has(lastMsg.id)) return;
        shownEmoteIdsRef.current.add(lastMsg.id);
        // Only the two players' reactions are shown, and a flood from a modified
        // client is held to the same limits the reaction bar enforces
        const players = playersRef.current;
        const senderColor = lastMsg.senderUid === players.white ? 'w' : lastMsg.senderUid === players.black ? 'b' : null;
        if (!senderColor) return;
        const now = Date.now();
        const times = emoteTimesRef.current.get(lastMsg.senderUid) ?? [];
        if (!reactionAllowed(times, now).ok) return;
        emoteTimesRef.current.set(lastMsg.senderUid, [...times.filter(time => now - time < 60_000), now]);
        const isMsgMe = lastMsg.senderUid === myUid;
        if (isMuted && !isMsgMe) return;
        if (!isMsgMe) soundManager.playEmote();
        const newEmote: FloatingEmote = {
          id: `emote_${lastMsg.id}`,
          emote: lastMsg.text,
          isMe: senderColor === players.bottom
        };
        setFloatingEmotes(prev => [...prev, newEmote]);
        setTimeout(() => {
          setFloatingEmotes(prev => prev.filter(e => e.id !== newEmote.id));
        }, 2500);
      }
    });
    const unsubTyping = listenToInGameTypingStatus(matchId, setTypingMap);
    return () => {
      unsubChat();
      unsubTyping();
    };
  }, [matchId, myUid]);

  useEffect(() => {
    if (activeTab === 'chat') setSeenChatCount(chatMessages.length);
  }, [activeTab, chatMessages.length]);

  const unreadChatCount = Math.max(0, chatMessages.length - seenChatCount);

  useEffect(() => {
    if (!isGameLive) return;
    const isDisconnectedBeforeFirstMove = (!session?.moves || session.moves.length === 0) && (!isOpponentPresent || socketStatus !== 'connected');
    if (!isSpectator && isDisconnectedBeforeFirstMove) return;
    if (!isSpectator && (!session?.moves || session.moves.length === 0)) return;

    // Take off the real time that passed, not one second per tick: phones slow
    // timers down in the background and a tick can come late, which made the
    // clock run slow and then jump when the server corrected it.
    let last = performance.now();
    const interval = setInterval(() => {
      const now = performance.now();
      const spent = (now - last) / 1000;
      last = now;
      if (session?.turn === 'w') setWhiteTime(prev => Math.max(0, prev - spent));
      else setBlackTime(prev => Math.max(0, prev - spent));
    }, 500);
    return () => clearInterval(interval);
  }, [isGameLive, session?.turn, isOpponentPresent, socketStatus, isSpectator]);

  useEffect(() => {
    if (!session || !isGameLive) return;
    if (isMyTurn) return;

    const opp = isWhitePlayer ? session.blackPlayer : session.whitePlayer;
    if (opp?.uid?.startsWith('ww_')) {
      const timer = setTimeout(async () => {
        try {
          const currentG = gameFromRecord(session.pgn, session.fen);
          if (currentG.isGameOver()) return;
          const oppColor = isWhitePlayer ? 'b' : 'w';
          const botMove = getBotMoveForElo(currentG, opp.elo || 1800);
          if (!botMove) return;
          const moveResult = currentG.move({
            from: botMove.from,
            to: botMove.to,
            promotion: botMove.promotion || 'q'
          });
          if (!moveResult) return;
          // Its sound plays when the position arrives through the session (event feed).

          let nextStatus: 'in_progress' | 'checkmate' | 'draw' = 'in_progress';
          let nextWinner: 'w' | 'b' | 'draw' | null = null;
          let nextReason: string | undefined = undefined;

          if (currentG.isCheckmate()) {
            nextStatus = 'checkmate';
            nextWinner = oppColor;
            nextReason = `Checkmate! ${opp.displayName} wins the match.`;
            if (session?.tournamentId && session?.tournamentMatchId) {
              advanceTournamentMatch(session.tournamentId, session.tournamentMatchId, opp.uid).catch(console.error);
            }
          } else if (currentG.isDraw()) {
            nextStatus = 'draw';
            nextWinner = 'draw';
            nextReason = 'Game drawn.';
          }

          const inc = session.timeControl.incrementSeconds || 0;
          const newWhiteTime = oppColor === 'w' ? whiteTime + inc : whiteTime;
          const newBlackTime = oppColor === 'b' ? blackTime + inc : blackTime;

          await sendOnlineMove(
            matchId,
            currentG.fen(),
            currentG.pgn(),
            myColor,
            botMove.from,
            botMove.to,
            newWhiteTime,
            newBlackTime,
            nextStatus,
            nextWinner,
            nextReason
          );
        } catch (err) {
          console.error('Error calculating worldwide challenger move:', err);
        }
      }, 300 + Math.random() * 300);
      return () => clearTimeout(timer);
    }
  }, [session, isMyTurn, isWhitePlayer, myColor, whiteTime, blackTime, matchId]);

  const handleMakeMove = useCallback((from: string, to: string) => {
      if (isSpectator || !isMyTurn || !isGameLive || isPendingMove) return;
      const piece = game.get(from as Square);
      const isPawn = piece?.type === 'p';
      const isPromotion = isPawn && ((piece?.color === 'w' && to[1] === '8') || (piece?.color === 'b' && to[1] === '1'));
      if (isPromotion) {
        setPendingPromotion({ from: from as Square, to: to as Square | null });
        return;
      }
      // The position this move starts from. The stored match must still be this position to take the move.
      const baseFen = game.fen();
      const tempGame = gameFromRecord(game.pgn(), baseFen);
      const moveResult = tempGame.move({ from: from as Square, to: to as Square, promotion: 'q' });
      if (!moveResult) return;
      setIsPendingMove(true);
      setLastMove({ from, to });
      // Optimistically update board state for instantaneous feel
      setGame(tempGame);
      setMoveHistory(tempGame.history());
      setMoveIndex(tempGame.history().length);
      setEvalScore(evaluateBoard(tempGame));

      // The move's sound and animation come from the event feed when the board updates.

      const newFen = tempGame.fen();
      const newPgn = tempGame.pgn();
      const nextTurn = tempGame.turn();
      const isCheckmate = tempGame.isCheckmate();
      const isDraw = tempGame.isDraw();
      let nextStatus: 'in_progress' | 'awaiting_fate' | 'draw' = 'in_progress';
      let nextWinner: 'w' | 'b' | 'draw' | null = null;
      let nextReason: string | undefined = undefined;
      const moveColor = piece?.color || myColor;
      if (isCheckmate) {
        // The winner now chooses Execute or Spare.
        nextStatus = 'awaiting_fate';
        nextWinner = moveColor;
        nextReason = `Checkmate! ${me?.displayName || 'Player'} wins the match.`;
      } else if (isDraw) {
        nextStatus = 'draw';
        nextWinner = 'draw';
        nextReason = 'Game drawn.';
      }
      const inc = session?.timeControl?.incrementSeconds || 0;
      const newWhiteTime = moveColor === 'w' ? whiteTime + inc : whiteTime;
      const newBlackTime = moveColor === 'b' ? blackTime + inc : blackTime;

      // Keep session in React state synchronized
      setSession(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          fen: newFen,
          pgn: newPgn,
          turn: nextTurn,
          moves: [...(prev.moves || []), moveResult.san],
          moveCount: (prev.moveCount || 0) + 1,
          whiteSecondsRemaining: newWhiteTime,
          blackSecondsRemaining: newBlackTime,
          status: nextStatus,
          winner: nextWinner,
        };
      });

      sendOnlineMove(
        matchId,
        newFen,
        newPgn,
        nextTurn,
        from,
        to,
        newWhiteTime,
        newBlackTime,
        nextStatus,
        nextWinner,
        nextReason,
        baseFen
      )
        .then(result => {
          if (result.written === false) {
            // The stored game moved on without this board. Show the stored position and keep the
            // other player's moves instead of writing this board over them.
            setIsPendingMove(false);
            if (result.fen) {
              const stored = gameFromRecord(result.pgn, result.fen);
              setGame(stored);
              setMoveHistory(stored.history());
              setMoveIndex(stored.history().length);
              setEvalScore(evaluateBoard(stored));
              setLastMove(null);
              setSession(prev => prev ? { ...prev, fen: result.fen as string, pgn: result.pgn ?? prev.pgn, turn: result.turn ?? prev.turn } : prev);
            }
            return;
          }
          // Only a move the match document accepted goes to the server, so both paths agree on it.
          const socket = socketService.getSocket();
          if (socket) {
            const movePayload = {
              matchId,
              gameId: matchId,
              gameCode: matchId,
              uid: myUid,
              from,
              to,
              promotion: 'q',
              moveIndex,
              fen: newFen,
              fromFen: baseFen,
              session: {
                ...session,
                fen: newFen,
                pgn: newPgn,
                turn: nextTurn,
                status: nextStatus,
                whiteSecondsRemaining: newWhiteTime,
                blackSecondsRemaining: newBlackTime
              }
            };
            socket.emit('make_move', movePayload);
            socket.emit('makeMove', movePayload);
          }
        })
        .catch(err => console.error('Error updating move in Firestore:', err));

      // Automatic fallback to release pending move state
      setTimeout(() => setIsPendingMove(false), 800);
    }, [isMyTurn, isGameLive, session, myUid, matchId, moveIndex, isPendingMove, game, myColor, me, whiteTime, blackTime]);

  const handleConfirmPromotion = (promoPiece: 'q' | 'r' | 'b' | 'n') => {
    if (!pendingPromotion || !session) return;
    const { from, to } = pendingPromotion;
    setPendingPromotion(null);
    const tempGame = gameFromRecord(game.pgn(), game.fen());
    const moveResult = tempGame.move({ from, to: to as Square, promotion: promoPiece });
    if (!moveResult) return;
    setIsPendingMove(true);
    setLastMove({ from: from as string, to: to as string | null });
    // Optimistically update board state for instantaneous feel
    setGame(tempGame);
    setMoveHistory(tempGame.history());
    setMoveIndex(tempGame.history().length);
    setEvalScore(evaluateBoard(tempGame));

    // The move's sound and animation come from the event feed when the board updates.

    const newFen = tempGame.fen();
    const newPgn = tempGame.pgn();
    const nextTurn = tempGame.turn();
    const isCheckmate = tempGame.isCheckmate();
    const isDraw = tempGame.isDraw();
    let nextStatus: 'in_progress' | 'awaiting_fate' | 'draw' = 'in_progress';
    let nextWinner: 'w' | 'b' | 'draw' | null = null;
    let nextReason: string | undefined = undefined;
    if (isCheckmate) {
      // The winner now chooses Execute or Spare.
      nextStatus = 'awaiting_fate';
      nextWinner = myColor;
      nextReason = `Checkmate! ${me?.displayName || 'Player'} wins the match.`;
    } else if (isDraw) {
      nextStatus = 'draw';
      nextWinner = 'draw';
      nextReason = 'Game drawn.';
    }
    const inc = session.timeControl?.incrementSeconds || 0;
    const newWhiteTime = myColor === 'w' ? whiteTime + inc : whiteTime;
    const newBlackTime = myColor === 'b' ? blackTime + inc : blackTime;

    setSession(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        fen: newFen,
        pgn: newPgn,
        turn: nextTurn,
        moves: [...(prev.moves || []), moveResult.san],
        moveCount: (prev.moveCount || 0) + 1,
        whiteSecondsRemaining: newWhiteTime,
        blackSecondsRemaining: newBlackTime,
        status: nextStatus,
        winner: nextWinner,
      };
    });

    sendOnlineMove(
      matchId,
      newFen,
      newPgn,
      nextTurn,
      from as string,
      to as string,
      newWhiteTime,
      newBlackTime,
      nextStatus,
      nextWinner,
      nextReason
    ).catch(err => console.error('Error updating move in Firestore:', err));

    setTimeout(() => setIsPendingMove(false), 800);

    const socket = socketService.getSocket();
    if (socket) {
      const movePayload = {
        matchId,
        gameId: matchId,
        gameCode: matchId,
        uid: myUid,
        from: from as string,
        to: to as string,
        promotion: promoPiece,
        moveIndex,
        fen: newFen,
        session: {
          ...session,
          fen: newFen,
          pgn: newPgn,
          turn: nextTurn,
          status: nextStatus,
          whiteSecondsRemaining: newWhiteTime,
          blackSecondsRemaining: newBlackTime
        }
      };
      socket.emit('make_move', movePayload);
      socket.emit('makeMove', movePayload);
    }
  };

  const canClaimDraw = isGameLive && (game.isThreefoldRepetition() || game.isDraw());

  const handleClaimDraw = async () => {
    if (!session || !canClaimDraw) return;
    await finalizeOnlineMatch(matchId, 'draw', 'Game drawn by 50-move rule or threefold repetition.');
  };

  const handleRematch = async () => {
    if (!session || !myUid) return;

    const opp = isWhitePlayer ? session.blackPlayer : session.whitePlayer;
    const isBot = opp?.uid?.startsWith('ww_');

    await offerRematchOnlineMatch(matchId, myUid);

    const socket = socketService.getSocket();
    if (socket) {
      socket.emit('offer_rematch', { matchId, gameId: matchId, uid: myUid });
      socket.emit('offerRematch', { matchId, gameId: matchId, uid: myUid });
    }

    if (isBot) {
      // Bots accept rematches instantly
      await acceptRematchOnlineMatch(matchId, session);
      if (socket) {
        socket.emit('accept_rematch', { matchId, gameId: matchId, uid: opp?.uid || 'bot' });
        socket.emit('acceptRematch', { matchId, gameId: matchId, uid: opp?.uid || 'bot' });
      }
    }
  };

  const handleAcceptRematch = async () => {
    if (!session) return;
    await acceptRematchOnlineMatch(matchId, session);
    const socket = socketService.getSocket();
    if (socket) {
      socket.emit('accept_rematch', { matchId, gameId: matchId, uid: myUid });
      socket.emit('acceptRematch', { matchId, gameId: matchId, uid: myUid });
    }
  };

  const handleResign = async () => {
    if (!session || !isGameLive) return;
    if (window.confirm('Are you sure you want to resign the online match?')) {
      const socket = socketService.getSocket();
      if (socket) socket.emit('resign', { matchId, uid: myUid });
      if (session.tournamentId && session.tournamentMatchId) {
        const winnerColor = myColor === 'w' ? 'b' : 'w';
        const winnerPlayer = winnerColor === 'w' ? session.whitePlayer : session.blackPlayer;
        if (winnerPlayer) advanceTournamentMatch(session.tournamentId, session.tournamentMatchId, winnerPlayer.uid).catch(console.error);
      }
    }
  };

  const handleOfferDraw = async () => {
    if (!session) return;
    const currentUid = profile?.uid || user?.uid;
    const socket = socketService.getSocket();
    if (session.drawOfferFrom && session.drawOfferFrom !== currentUid) {
      await acceptDrawOnlineMatch(matchId);
      if (socket) {
        socket.emit('accept_draw', { matchId, gameId: matchId });
        socket.emit('acceptDraw', { matchId, gameId: matchId });
      }
    } else if (currentUid) {
      await offerDrawOnlineMatch(matchId, currentUid);
      setPendingDraw(true);
      if (socket) {
        socket.emit('offer_draw', { matchId, gameId: matchId, uid: currentUid });
        socket.emit('offerDraw', { matchId, gameId: matchId, uid: currentUid });
      }
    }
  };

  const handleSendMessage = async (text: string, type: 'text' | 'canned' | 'emote') => {
    if (!myUid) return;
    await sendInGameMessage(matchId, {
      senderUid: myUid,
      senderName: profile?.displayName || 'Player',
      text,
      type
    });
  };

  const handleTyping = (isTyping: boolean) => {
    if (!myUid) return;
    setInGameTypingStatus(matchId, myUid, isTyping);
  };

  const handleCopyMatchId = () => {
    if (navigator.clipboard) {
      void copyText(matchId);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const isDocLoading = loadState === 'loading' || !session || !session.fen || session.fen.trim().length === 0;

  if (isDocLoading) {
    return (
      <PanelContainer>
        <div className="obsidian-panel rounded-3xl p-10 flex flex-col items-center justify-center gap-4 text-center">
          {loadState === 'missing' ? (
            <>
              <AlertTriangle className="w-10 h-10 text-[#F59E0B]" />
              <h2 className="text-lg font-black text-white">Match not found</h2>
              <p className="text-xs text-[#94A3B8] max-w-sm">
                This match room no longer exists or has expired. Head back to the lobby and start a new match.
              </p>
            </>
          ) : (
            <>
              <div className="w-10 h-10 rounded-full border-4 border-[#F59E0B] border-t-transparent animate-spin" />
              <h2 className="text-lg font-black text-white">Loading Game...</h2>
              <p className="text-xs text-[#94A3B8]">Getting the board and players ready</p>
              <button
                onClick={() => window.location.reload()}
                className="mt-2 px-4 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold transition-colors cursor-pointer border border-white/10"
              >
                Try Again
              </button>
            </>
          )}
          <button
            onClick={onClose}
            className="mt-2 px-5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-black cursor-pointer"
          >
            Back to Lobby
          </button>
        </div>
      </PanelContainer>
    );
  }

  return (
    <PanelContainer>
      {/* In the page flow, above the match card, so it never covers the header's buttons. */}
      <div className="relative z-[100] w-full max-w-7xl mx-auto px-4 pt-4 flex flex-col items-stretch sm:items-end pointer-events-none">
        <ConnectionStatus
          status={socketStatus === 'connected' ? 'online' : socketStatus === 'reconnecting' ? 'syncing' : 'offline'}
          latency={24}
        />
      </div>

      <div className="relative z-10 w-full max-w-7xl mx-auto px-4 py-8 space-y-8">
        <div className="glass-panel p-3.5 sm:p-4 rounded-3xl border border-[#F5C453]/30 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-[#8C2425] via-[#52673A] to-[#F5C453] text-white border border-[#F5C453]/40 shadow-md">
              <Swords className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-white tracking-tight">
                  {isSpectator ? 'Watching Live' : 'Online Game'}
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-[#8C2425]/40 text-[#F5C453] text-[10px] font-black border border-[#F5C453]/40 uppercase">
                  {session?.timeControl?.name || 'Rapid'}
                </span>
                {isSpectator ? (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-black border border-emerald-500/40 uppercase flex items-center gap-1 shadow-sm">
                    <Eye className="w-3 h-3 text-emerald-400 animate-pulse" />
                    Watching
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-black border border-emerald-500/40 uppercase flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Real Player
                  </span>
                )}
              </div>
              <p className="text-xs text-[#DFD0B0]/70">
                {isSpectator
                  ? `${session?.whitePlayer?.displayName || 'White'} vs ${session?.blackPlayer?.displayName || 'Black'} • You are watching (you cannot move)`
                  : 'Play to win Elo and Respect Points'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isSpectator && (
              <button
                type="button"
                onClick={() => setManualFlipped(prev => prev === null ? (isWhitePlayer ? true : false) : !prev)}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 border border-white/10 transition-colors cursor-pointer"
                title="Flip Board"
              >
                <RotateCw className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">Flip View</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'moves' ? 'chat' : 'moves')}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer relative ${
                activeTab === 'chat'
                  ? 'bg-[#52673A] text-white border-[#F5C453] shadow-md'
                  : 'bg-white/5 hover:bg-white/10 text-white/80 hover:text-white border-white/10'
              }`}
              title="Show or hide chat"
            >
              <MessageSquare className="w-4 h-4 text-[#F59E0B]" />
              <span>{activeTab === 'chat' ? 'Show Moves' : 'Show Chat'}</span>
              {unreadChatCount > 0 && activeTab !== 'chat' && (
                <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center shadow-lg border-2 border-[var(--app-bg)] animate-bounce">
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleCopyMatchId}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/80 hover:text-white text-xs font-bold flex items-center gap-1.5 border border-white/10 transition-colors cursor-pointer"
              title="Copy Match ID"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="font-mono text-[11px]">{copiedLink ? 'Copied ID' : 'Match ID'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
            >
              {isSpectator ? <LogOut className="w-4 h-4 text-rose-400" /> : <X className="w-4 h-4" />}
              <span>{isSpectator ? 'Exit' : 'Leave'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 flex flex-col items-center relative">
            <div className="w-full max-w-[560px] mb-2.5">
              <ModernSpectatorWidget
                playerName={me?.displayName || 'Player'}
                onOpenSpectatorChat={() => setActiveTab('chat')}
              />
            </div>

            <div className="w-full max-w-[560px] mb-2 flex flex-col gap-1.5 relative">
              <ChessClock
                timeSeconds={
                  isSpectator
                    ? (manualFlipped ? whiteTime : blackTime)
                    : (isWhitePlayer ? blackTime : whiteTime)
                }
                totalTimeSeconds={session?.timeControl?.initialSeconds || 600}
                isActive={
                  isSpectator
                    ? (isGameLive && session?.turn === (manualFlipped ? 'w' : 'b'))
                    : (session?.turn !== myColor && isGameLive)
                }
                isWhite={isSpectator ? Boolean(manualFlipped) : !isWhitePlayer}
                playerName={
                  isSpectator
                    ? (manualFlipped ? session?.whitePlayer?.displayName || 'White' : session?.blackPlayer?.displayName || 'Black')
                    : (opponent?.displayName || 'Opponent')
                }
                playerTitle={
                  isSpectator
                    ? (manualFlipped ? session?.whitePlayer?.honorRank : session?.blackPlayer?.honorRank)
                    : opponent?.honorRank
                }
                avatar={
                  isSpectator
                    ? (manualFlipped ? session?.whitePlayer?.avatar || '♔' : session?.blackPlayer?.avatar || '♚')
                    : (opponent?.avatar || opponent?.photoURL || (isWhitePlayer ? '♚' : '♔'))
                }
                elo={
                  isSpectator
                    ? (manualFlipped ? session?.whitePlayer?.elo || 800 : session?.blackPlayer?.elo || 800)
                    : (opponent?.elo || 800)
                }
              />
              <ReactionChips reactions={floatingEmotes.filter(e => !e.isMe).map(e => ({ id: e.id, emoji: e.emote }))} />
              <div className="px-2 flex items-center justify-between">
                <CapturedPieces
                  pieces={isWhitePlayer ? capturedMaterial.capturedByBlack : capturedMaterial.capturedByWhite}
                  pieceTheme={settings.pieceTheme}
                  colorOfCapturedPieces={isWhitePlayer ? 'w' : 'b'}
                  materialAdvantage={
                    isWhitePlayer
                      ? capturedMaterial.materialDifference < 0
                        ? Math.abs(capturedMaterial.materialDifference)
                        : 0
                      : capturedMaterial.materialDifference > 0
                        ? capturedMaterial.materialDifference
                        : 0
                  }
                />
              </div>
            </div>

            <div className={`relative w-full max-w-[560px] p-2.5 sm:p-3.5 rounded-3xl bg-[#10140e] border-2 border-[#F5C453]/30 shadow-2xl ${settings.boardTheme === 'one-piece' ? 'one-piece-board-bg' : ''}`}>
              <AnimatePresence>
                {socketStatus !== 'connected' && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 z-[60] bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center gap-3 rounded-3xl"
                  >
                    <div className="w-10 h-10 rounded-full border-4 border-[#F5C453] border-t-transparent animate-spin" />
                    <span className="text-white font-black uppercase tracking-widest text-xs">
                      {socketStatus === 'reconnecting' ? 'Reconnecting...' : 'Connecting...'}
                    </span>
                  </motion.div>
                )}
                {socketStatus === 'connected' && session?.status === 'waiting' && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 z-[60] bg-black/85 backdrop-blur-md flex flex-col items-center justify-center gap-4 p-6 rounded-3xl text-center shadow-2xl"
                  >
                    <div className="relative w-16 h-16 flex items-center justify-center">
                      <div className="absolute inset-0 rounded-full bg-[#F5C453]/25 animate-ping" />
                      <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-[#52673A] to-[#F5C453] p-0.5 shadow-xl">
                        <div className="w-full h-full bg-[#161c12] rounded-full flex items-center justify-center text-[#F5C453]">
                          <Users className="w-7 h-7 animate-pulse" />
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10px] font-black uppercase text-[#F5C453] tracking-widest block">
                        Room Code
                      </span>
                      <span className="font-mono text-3xl font-black text-white tracking-[0.25em] select-all">
                        {session.code || matchId}
                      </span>
                    </div>
                    <p className="text-xs text-[#DFD0B0]/80 max-w-xs">
                      Waiting for your opponent to join. The game starts by itself when they arrive.
                    </p>
                    <button
                      onClick={handleCopyMatchId}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#52673A] to-[#8C2425] hover:brightness-110 text-white text-xs font-black flex items-center gap-1.5 shadow-lg border border-[#F5C453]/40 cursor-pointer transition-all"
                    >
                      {copiedLink ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                      <span>{copiedLink ? 'Copied to Clipboard' : 'Copy Room Code'}</span>
                    </button>
                  </motion.div>
                )}
                {session?.status === 'awaiting_fate' && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 z-[60] bg-black/80 backdrop-blur-md flex flex-col items-center justify-center gap-6 p-6 rounded-3xl text-center shadow-2xl border-2 border-[#F5C453]/30"
                  >
                    <div className="space-y-2">
                      <h2 className="text-3xl font-black text-white tracking-tighter uppercase">
                        Fate Decision
                      </h2>
                      <p className="text-xs text-[#DFD0B0]/70 font-bold uppercase tracking-widest">
                        {session.winner === myUid || (session.winner === 'w' && isWhitePlayer) || (session.winner === 'b' && !isWhitePlayer)
                          ? 'You won! Choose what happens to your opponent.'
                          : 'You lost. Your opponent is choosing what happens next...'}
                      </p>
                      {fateSecondsLeft !== null && (
                        <p className="text-[11px] text-[#DFD0B0]/60 font-bold">
                          {fateSecondsLeft > 0 ? `Execute happens on its own in ${fateSecondsLeft}s` : 'Finishing as Execute...'}
                        </p>
                      )}
                    </div>

                    {session.winner === myUid || (session.winner === 'w' && isWhitePlayer) || (session.winner === 'b' && !isWhitePlayer) ? (
                      <div className="flex flex-col sm:flex-row gap-4 w-full max-w-sm">
                        <button
                          onClick={async () => {
                            try { await resolveFate(matchId, 'execute', myUid, { eloChange: fatePreview.execute }); } catch (e) { console.error(e); }
                          }}
                          className="flex-1 py-4 px-6 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-black text-sm uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-rose-900/40 border border-rose-400/30 cursor-pointer"
                        >
                          <span className="block">Execute</span>
                          {fatePreview.rated && <span className="block mt-1 text-[10px] font-bold normal-case tracking-normal opacity-90">+{fatePreview.execute} Elo · +{RESPECT_FOR.execute} Respect</span>}
                        </button>
                        <button
                          onClick={async () => {
                            try { await resolveFate(matchId, 'spare', myUid, { eloChange: fatePreview.spare }); } catch (e) { console.error(e); }
                          }}
                          className="flex-1 py-4 px-6 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-emerald-900/40 border border-emerald-400/30 cursor-pointer"
                        >
                          <span className="block">Spare</span>
                          {fatePreview.rated && <span className="block mt-1 text-[10px] font-bold normal-case tracking-normal opacity-90">+{fatePreview.spare} Elo · +{RESPECT_FOR.spare} Respect</span>}
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-3">
                        <div className="w-12 h-12 rounded-full border-4 border-[#F5C453] border-t-transparent animate-spin" />
                        <span className="text-xs font-black text-[#F5C453] uppercase tracking-widest">
                          Waiting for your opponent to choose...
                        </span>
                        {fatePreview.rated && (
                          <span className="text-[11px] text-[#DFD0B0]/70 max-w-xs">
                            If they spare you, you lose {fatePreview.spare} instead of {fatePreview.execute} Elo.
                          </span>
                        )}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              <ChessBoard
                game={reviewGame ?? game}
                isFlipped={manualFlipped !== null ? manualFlipped : !isWhitePlayer}
                boardTheme={settings.boardTheme}
                pieceTheme={settings.pieceTheme}
                whitePieceTheme={settings.whitePieceTheme}
                blackPieceTheme={settings.blackPieceTheme}
                showCoordinates={settings.showCoordinates}
                highlightLastMove={settings.highlightLastMove}
                showLegalMoves={settings.showLegalMoves}
                lastMove={isReviewing ? reviewLastMove : lastMove}
                onMove={handleMakeMove}
                disabled={isSpectator || !isMyTurn || !isGameLive || isReviewing}
                evalScore={evalScore}
                showWeather={showWeather}
                showTerritory={showTerritory}
                is3dPerspective={is3dPerspective}
                showGameOverOverlay={false}
              />

              {liveHistory.length > 0 && (
                <div className="mt-2.5">
                  <MoveStepper ply={shownPly} total={liveHistory.length} onChange={showPly} keyboard={activeTab !== 'chat'} />
                </div>
              )}

              <div className="mt-2.5 px-4 py-2 rounded-2xl bg-black/80 backdrop-blur-md border border-[#F5C453]/30 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${isSpectator ? 'bg-emerald-400 animate-ping' : 'bg-[#F5C453] animate-ping'}`} />
                  <span className="font-bold text-white truncate">
                    {isSpectator
                      ? (!isGameLive
                          ? `Match ${session?.status?.toUpperCase() || 'ENDED'}`
                          : session?.turn === 'w'
                            ? `${session?.whitePlayer?.displayName || 'White'} to Move`
                            : `${session?.blackPlayer?.displayName || 'Black'} to Move`)
                      : (!isGameLive
                          ? `Match ${session?.status?.toUpperCase() || 'CONNECTING'}`
                          : isMyTurn
                            ? 'Your Turn'
                            : `${opponent?.displayName || 'Opponent'} is thinking...`)}
                  </span>
                </div>
                <span className="text-[#DFD0B0]/70 font-mono text-[11px] whitespace-nowrap">
                  {isSpectator
                    ? '👁️ Watching (you cannot move)'
                    : `You play as ${isWhitePlayer ? 'White' : 'Black'}`}
                </span>
              </div>
            </div>

            {isSpectator ? (
              <div className="w-full max-w-[560px] my-2 p-3 rounded-2xl bg-white/[0.04] border border-emerald-500/30 flex items-center justify-between gap-2 shadow-lg backdrop-blur-md flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/40">
                    <Eye className="w-4 h-4 animate-pulse" />
                  </div>
                  <div>
                    <div className="text-xs font-black text-emerald-300 flex items-center gap-1.5">
                      <span>You Are Watching</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/30 border border-emerald-500/40 font-mono font-bold text-emerald-200">
                        READ ONLY
                      </span>
                    </div>
                    <div className="text-[10px] text-[#DFD0B0]/70">
                      Live board • You cannot make moves
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    onClick={() => setManualFlipped(prev => prev === null ? (isWhitePlayer ? true : false) : !prev)}
                    className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 border border-white/10 transition-colors cursor-pointer"
                    title="Flip Board"
                  >
                    <RotateCw className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Flip View</span>
                  </button>
                  <button
                    onClick={onClose}
                    className="px-3 py-1.5 rounded-xl bg-red-950/60 hover:bg-red-900/80 text-red-200 border border-red-500/40 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Stop watching"
                  >
                    <LogOut className="w-3.5 h-3.5 text-red-400" />
                    <span>Exit</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="w-full max-w-[560px] my-2">
                <ModernFloatingControls
                  onResign={handleResign}
                  onOfferDraw={handleOfferDraw}
                  onClaimDraw={handleClaimDraw}
                  canClaimDraw={canClaimDraw}
                  is3dPerspective={is3dPerspective}
                  onToggle3dPerspective={() => setIs3dPerspective(!is3dPerspective)}
                  onFlipBoard={() => setManualFlipped(prev => prev === null ? isWhitePlayer : !prev)}
                  disabled={!isGameLive}
                />
              </div>
            )}

            <div className="w-full max-w-[560px] mt-2 flex flex-col gap-1.5 relative">
              <div className="px-2 flex items-center justify-between">
                <CapturedPieces
                  pieces={
                    isSpectator
                      ? (manualFlipped ? capturedMaterial.capturedByBlack : capturedMaterial.capturedByWhite)
                      : (isWhitePlayer ? capturedMaterial.capturedByWhite : capturedMaterial.capturedByBlack)
                  }
                  pieceTheme={settings.pieceTheme}
                  colorOfCapturedPieces={isSpectator ? (manualFlipped ? 'w' : 'b') : (isWhitePlayer ? 'b' : 'w')}
                  materialAdvantage={
                    isSpectator
                      ? (capturedMaterial.materialDifference > 0 ? capturedMaterial.materialDifference : 0)
                      : (isWhitePlayer
                          ? capturedMaterial.materialDifference > 0
                            ? capturedMaterial.materialDifference
                            : 0
                          : capturedMaterial.materialDifference < 0
                            ? Math.abs(capturedMaterial.materialDifference)
                            : 0)
                  }
                />
              </div>
              <ChessClock
                timeSeconds={
                  isSpectator
                    ? (manualFlipped ? blackTime : whiteTime)
                    : (isWhitePlayer ? whiteTime : blackTime)
                }
                totalTimeSeconds={session?.timeControl?.initialSeconds || 600}
                isActive={
                  isSpectator
                    ? (isGameLive && session?.turn === (manualFlipped ? 'b' : 'w'))
                    : (isMyTurn && isGameLive)
                }
                isWhite={isSpectator ? !Boolean(manualFlipped) : isWhitePlayer}
                playerName={
                  isSpectator
                    ? (manualFlipped ? session?.blackPlayer?.displayName || 'Black' : session?.whitePlayer?.displayName || 'White')
                    : (profile?.displayName || 'You')
                }
                playerTitle={
                  isSpectator
                    ? (manualFlipped ? session?.blackPlayer?.honorRank : session?.whitePlayer?.honorRank)
                    : profile?.honorRank
                }
                avatar={
                  isSpectator
                    ? (manualFlipped ? session?.blackPlayer?.avatar || '♚' : session?.whitePlayer?.avatar || '♔')
                    : (profile?.photoURL || (isWhitePlayer ? '♔' : '♚'))
                }
                elo={
                  isSpectator
                    ? (manualFlipped ? session?.blackPlayer?.elo || 800 : session?.whitePlayer?.elo || 800)
                    : (Number(profile?.elo) || 800)
                }
              />
              <ReactionChips reactions={floatingEmotes.filter(e => e.isMe).map(e => ({ id: e.id, emoji: e.emote }))} />
              {!isSpectator && (
                <div className="mt-1.5">
                  <ReactionBar onSend={emoji => handleSendMessage(emoji, 'emote')} disabled={!myUid} />
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-col gap-4 h-full min-h-0 overflow-hidden">
            <div className="glass-panel rounded-3xl border border-white/10 flex-1 flex flex-col overflow-hidden shadow-2xl relative min-h-[400px]">
              <div className="flex items-center p-1.5 bg-black/40 border-b border-white/10 shrink-0">
                <button
                  onClick={() => setActiveTab('moves')}
                  className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-2xl text-xs font-black uppercase tracking-wider transition-all relative whitespace-nowrap min-w-0 ${
                    activeTab === 'moves'
                      ? 'text-black'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {activeTab === 'moves' && (
                    <motion.div
                      layoutId="match-tab-bg"
                      className="absolute inset-0 bg-[#F5C453] rounded-2xl shadow-lg shadow-[#F5C453]/20"
                      transition={{ type: 'spring', bounce: 0.2, duration: 0.6 }}
                    />
                  )}
                  <Layers className="w-3.5 h-3.5 relative z-10" />
                  <span className="relative z-10">Moves</span>
                </button>
                <button
                  onClick={() => setActiveTab('chat')}
                  className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-2xl text-xs font-black uppercase tracking-wider transition-all relative whitespace-nowrap min-w-0 ${
                    activeTab === 'chat'
                      ? 'text-black'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {activeTab === 'chat' && (
                    <motion.div
                      layoutId="match-tab-bg"
                      className="absolute inset-0 bg-[#F5C453] rounded-2xl shadow-lg shadow-[#F5C453]/20"
                      transition={{ type: 'spring', bounce: 0.2, duration: 0.6 }}
                    />
                  )}
                  <MessageSquare className="w-3.5 h-3.5 relative z-10" />
                  <span className="relative z-10">Chat</span>
                  {unreadChatCount > 0 && activeTab !== 'chat' && (
                    <span className="absolute top-1 right-2 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center animate-bounce shadow-lg border-2 border-[var(--app-bg)] relative z-20">
                      {unreadChatCount}
                    </span>
                  )}
                </button>
              </div>

              <div className="flex-1 min-h-0 relative">
                <AnimatePresence mode="wait">
                  {activeTab === 'moves' ? (
                    <motion.div
                      key="match-moves"
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 10 }}
                      className="h-full flex flex-col"
                    >
                      <div className="flex items-center justify-between p-3 border-b border-white/5 bg-black/20">
                        <h4 className="text-[10px] font-black text-[#DFD0B0]/50 uppercase tracking-widest">
                          Moves
                        </h4>
                        <span className="px-2 py-0.5 rounded bg-white/5 text-[10px] text-white/60 font-mono">
                          {moveHistory.length} Moves
                        </span>
                      </div>
                      <div className="flex-1 overflow-y-auto space-y-1 p-3 custom-scrollbar">
                        {Array.from({ length: Math.ceil(moveHistory.length / 2) }).map((_, i) => (
                          <div key={i} className="grid grid-cols-6 items-center gap-2 py-1 border-b border-white/5 last:border-0 font-mono">
                            <span className="col-span-1 text-[10px] text-white/30 font-black">{i + 1}.</span>
                            <span role="button" tabIndex={0} onClick={() => showPly(i * 2 + 1)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showPly(i * 2 + 1); } }} className={`col-span-2 text-xs font-bold cursor-pointer hover:text-[#F5C453] transition-colors ${shownPly === i * 2 + 1 ? 'text-[#F5C453]' : 'text-white/80'}`}>
                              {moveHistory[i * 2]}
                            </span>
                            {moveHistory[i * 2 + 1] && (
                              <span role="button" tabIndex={0} onClick={() => showPly(i * 2 + 2)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showPly(i * 2 + 2); } }} className={`col-span-3 text-xs font-bold cursor-pointer hover:text-[#F5C453] transition-colors ${shownPly === i * 2 + 2 ? 'text-[#F5C453]' : 'text-white/80'}`}>
                                {moveHistory[i * 2 + 1]}
                              </span>
                            )}
                          </div>
                        ))}
                        {moveHistory.length === 0 && (
                          <div className="h-full flex flex-col items-center justify-center text-[#DFD0B0]/20 gap-3 py-10">
                            <Layers className="w-10 h-10 opacity-20" />
                            <span className="text-[10px] font-black uppercase tracking-widest">No moves yet</span>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="match-chat"
                      initial={{ opacity: 0, x: 10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -10 }}
                      className="h-full"
                    >
                      <InGameChatPanel
                        messages={chatMessages}
                        onSendMessage={handleSendMessage}
                        myUid={myUid}
                        opponentName={opponent?.displayName || 'Opponent'}
                        opponentUid={opponent?.uid}
                        isMuted={isMuted}
                        onToggleMute={() => setIsMuted(prev => !prev)}
                        typingMap={typingMap}
                        onTyping={handleTyping}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {Boolean(
              session?.status === 'aborted' ||
              (session?.status === 'abandoned' && !hasMovesPlayed)
            ) && (
              <div ref={endedDialogRef} className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
                <motion.div
                  initial={{ scale: 0.9, opacity: 0, y: 20 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  transition={{ type: 'spring', stiffness: 350, damping: 25 }}
                  className="relative obsidian-panel rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl text-center border-[#1F293D]"
                >
                  <button
                    onClick={onClose}
                    className="absolute top-4 right-4 text-[#94A3B8] hover:text-white p-1.5 rounded-xl hover:bg-[#1F293D] transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                  <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-[#0B0F19] border border-amber-500/40 text-amber-400 flex items-center justify-center shadow-2xl">
                    <AlertTriangle className="w-10 h-10" />
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-black text-white mb-2 tracking-tight uppercase">
                    Match Cancelled
                  </h2>
                  <p className="text-xs font-black text-[#94A3B8] uppercase tracking-[0.2em] mb-6 opacity-80">
                    {session?.reason ? translateReason(session.reason, t) : 'The match was cancelled before it started. Your rating did not change.'}
                  </p>
                  <button
                    onClick={onClose}
                    className="w-full flex items-center justify-center gap-2 py-4 px-4 rounded-2xl bg-[#52673A] hover:bg-[#627c45] text-white font-black text-sm transition-all shadow-xl active:scale-95 cursor-pointer uppercase tracking-widest"
                  >
                    <span>Return to Lobby</span>
                  </button>
                </motion.div>
              </div>
            )}

            {matchOver && onlineResultReady && (
              <GameOverModal
                result={{
                  winner: sessionWinner,
                  reason: session.reason || 'Game Over'
                }}
                pgn={session.pgn || game.pgn() || ''}
                playerColor={isSpectator ? null : myColor}
                plies={session.moves?.length ?? game.history().length}
                ratingChange={ratingChanges
                  ? (myColor === 'w'
                      ? { delta: ratingChanges.whiteDelta, after: ratingChanges.newWhiteRating }
                      : { delta: ratingChanges.blackDelta, after: ratingChanges.newBlackRating })
                  : null}
                rematchState={
                  session.rematchOfferFrom
                    ? session.rematchOfferFrom === myUid
                      ? 'offered_by_me'
                      : 'offered_by_opponent'
                    : 'none'
                }
                onRematch={handleRematch}
                onAcceptRematch={handleAcceptRematch}
                onNewGame={() => {
                  if (onClose) onClose();
                  else window.location.reload();
                }}
                onAnalyze={onClose}
                onClose={onClose}
              />
            )}

            <div className="glass-panel p-4 rounded-3xl border border-white/10 space-y-4">
              <h4 className="text-xs font-bold text-[#DFD0B0]/70 uppercase tracking-wider">
                Match Controls
              </h4>
              {session?.drawOfferFrom && session.drawOfferFrom !== profile?.uid && (
                <div className="p-3 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-200 text-xs flex items-center justify-between gap-2">
                  <span>Opponent offered a draw!</span>
                  <button
                    type="button"
                    onClick={handleOfferDraw}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-black font-black text-xs transition-colors cursor-pointer"
                  >
                    Accept Draw
                  </button>
                </div>
              )}
              <VoiceMoveDictator
                game={game}
                onVoiceMove={handleMakeMove}
                disabled={!isMyTurn || !isGameLive}
              />
              <LiveHypeMeter matchId={matchId} />
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showWeather}
                    onChange={e => setShowWeather(e.target.checked)}
                    className="form-checkbox text-amber-500 rounded bg-black/40 border-white/20"
                  />
                  <span className="text-xs text-white/80 font-bold">Weather Effects</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showTerritory}
                    onChange={e => setShowTerritory(e.target.checked)}
                    className="form-checkbox text-emerald-500 rounded bg-black/40 border-white/20"
                  />
                  <span className="text-xs text-white/80 font-bold">Square Control</span>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleOfferDraw}
                  disabled={!isGameLive}
                  className="py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-1.5 border border-white/10 transition-colors cursor-pointer"
                >
                  <Handshake className="w-4 h-4 text-amber-400" />
                  <span>Offer Draw</span>
                </button>
                <button
                  type="button"
                  onClick={handleResign}
                  disabled={!isGameLive}
                  className="py-2.5 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-40 text-rose-300 font-bold text-xs flex items-center justify-center gap-1.5 border border-rose-500/30 transition-colors cursor-pointer"
                >
                  <Flag className="w-4 h-4 text-rose-400" />
                  <span>Resign</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {pendingPromotion && (
        <div ref={promotionDialogRef} className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="glass-panel p-6 rounded-3xl border-2 border-[#F5C453] shadow-2xl max-w-xs w-full text-center space-y-4 animate-in zoom-in-95">
            <h3 className="text-lg font-black text-white">Promote Pawn</h3>
            <p className="text-xs text-[#DFD0B0]/70">
              Select piece for promotion:
            </p>
            <div className="grid grid-cols-4 gap-2 pt-1">
              <button
                onClick={() => handleConfirmPromotion('q')}
                className="p-3 rounded-2xl bg-white/10 hover:bg-[#52673A] border border-[#F5C453]/40 text-white hover:text-[#F5C453] flex flex-col items-center gap-1 transition-all cursor-pointer group"
                title="Queen"
              >
                <span className="text-3xl group-hover:scale-110 transition-transform">♛</span>
                <span className="text-[10px] font-black uppercase">Queen</span>
              </button>
              <button
                onClick={() => handleConfirmPromotion('r')}
                className="p-3 rounded-2xl bg-white/10 hover:bg-[#52673A] border border-[#F5C453]/40 text-white hover:text-[#F5C453] flex flex-col items-center gap-1 transition-all cursor-pointer group"
                title="Rook"
              >
                <span className="text-3xl group-hover:scale-110 transition-transform">♜</span>
                <span className="text-[10px] font-black uppercase">Rook</span>
              </button>
              <button
                onClick={() => handleConfirmPromotion('b')}
                className="p-3 rounded-2xl bg-white/10 hover:bg-[#52673A] border border-[#F5C453]/40 text-white hover:text-[#F5C453] flex flex-col items-center gap-1 transition-all cursor-pointer group"
                title="Bishop"
              >
                <span className="text-3xl group-hover:scale-110 transition-transform">♝</span>
                <span className="text-[10px] font-black uppercase">Bishop</span>
              </button>
              <button
                onClick={() => handleConfirmPromotion('n')}
                className="p-3 rounded-2xl bg-white/10 hover:bg-[#52673A] border border-[#F5C453]/40 text-white hover:text-[#F5C453] flex flex-col items-center gap-1 transition-all cursor-pointer group"
                title="Knight"
              >
                <span className="text-3xl group-hover:scale-110 transition-transform">♞</span>
                <span className="text-[10px] font-black uppercase">Knight</span>
              </button>
            </div>
            <button
              onClick={() => setPendingPromotion(null)}
              className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 text-xs font-bold transition-all cursor-pointer"
            >
              Cancel Move
            </button>
          </div>
        </div>
      )}
    </PanelContainer>
  );
};
