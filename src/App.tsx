import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, Suspense, lazy } from 'react';
import { Chess, Square, Move } from 'chess.js';
import {
  GameMode,
  BotProfile,
  TimeControl,
  PieceColor,
  PieceType,
  AppSettings,
  MoveLog,
  GameResult,
  OpeningInfo,
  RespectProfile
} from './types/chess';
import { BOT_PROFILES, TIME_CONTROLS, getBotMove, evaluateBoard, getCapturedMaterial, classifyMove } from './utils/chessEngine';
import { detectOpening } from './utils/openings';
import { soundManager } from './utils/audio';
import { chessEvents } from './fx/manager';
import { useChessEventFeed, useFxSettingsSync } from './fx/useChessEventFeed';
import { AntiCheatEngine } from "./utils/security";
import { restoreTheme } from './themes/resolver';
import { setLookLocked } from './themes/lookLock';
import { getRespectProfile, recordVictory, recordMercy } from './utils/respectSystem';
import { useAuth } from './context/AuthContext';
import { useRoom } from './context/RoomContext';
import { useSettings } from './context/SettingsContext';
import { Scenery } from './brand/Scenery';
import { verifyOnlineMatchExists } from './services/matchService';
import { normalizeRoomCode } from './utils/roomResolver';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'motion/react';

import { Layers, Lightbulb, FlipVertical2, Flag, Crown, Lock, X } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { AmbientBackground } from './components/AmbientBackground';
import { ChessBoard } from './components/ChessBoard';
import { EvalBar } from './components/EvalBar';
import { CapturedPieces } from './components/CapturedPieces';
import { GlassCard } from './components/GlassUI';
import { ChessClock } from './components/ChessClock';
import { MoveStepper } from './components/MoveStepper';
import { MoveHistory } from './components/MoveHistory';
import { StrategicVisionPanel } from './components/StrategicVisionPanel';
import { GameControls } from './components/GameControls';
import { GlassButton } from './components/GlassButton';
import { PromotionModal } from './components/PromotionModal';
import { Watermark } from './components/Watermark';
import { AppRail, AppTabBar, NavId, navIdForMode, RAIL_COMPACT_MODES, readRailPreference, writeRailPreference } from './components/AppNav';
import { usePlatform } from './system/PlatformProvider';
import { useLocks } from './system/LockProvider';
import { LockedScreen } from './components/locks/ChainLock';
import { isModeDisabled, type PanelId } from './admin/platformConfig';
import { targetsForMode } from './admin/chainLocks';
import { ViewFallback } from './components/ViewFallback';
import { LeaveGameDialog } from './components/LeaveGameDialog';
import { ReturnToGamePill } from './components/ReturnToGamePill';
import { isDialogOpen } from './system/useDialogRef';
import { appBase } from './system/routes';
import { storedGuestUid } from './services/guestSession';
import { pageMeta } from './system/pageMeta';
import { SCREEN_PATHS, screenFromLocation, pathForScreen, sameScreen, PLAYER_KEY, type ScreenLocation } from './system/screenRoutes';
import { OPEN_PROFILE_EVENT } from './services/profileNav';
import { loadSavedLocalGame, storeLocalGame, clearLocalGame, replayMoves, isMatchParticipant, type SavedLocalGame } from './system/gameResume';
import { NewsStrip, SystemBanners } from './system/SystemBanners';
import type { SkeletonVariant } from './system/Skeleton';

/** The loading placeholder that matches the screen being opened. */
function skeletonFor(mode: string): SkeletonVariant {
  switch (mode) {
    case 'profile_page': return 'profile';
    case 'leaderboard': return 'leaderboard';
    case 'tournament': return 'tournament';
    case 'logging': case 'database': return 'history';
    case 'home': case 'watch': case 'multiplayer': case 'private_room': case 'dev_panel': case 'login': return 'dashboard';
    default: return 'match';
  }
}
import type { SettingsTab } from './components/SettingsModal';
import { usePresence } from './hooks/usePresence';
import { logCompletedGame } from './services/loggingService';
import { FriendUser } from './types/chess';
import { engine } from './engine/client';
import type { ReviewedMistake } from './coach/review';
import { CoachWarning } from './components/board/CoachWarning';
import { cloneGame, drawReason, canStillMate, pgnWithHeaders } from './utils/gameRules';

const lazyPreload = <P extends object>(load: () => Promise<{ default: React.ComponentType<P> }>) => {
  const Component = lazy(load) as React.LazyExoticComponent<React.ComponentType<P>> & { preload: () => void };
  Component.preload = () => { void load(); };
  return Component;
};

// Screens that show the Obsidian Blue scenery; screens with a board stay plain
const SCENERY_MODES = new Set<GameMode>(['home', 'watch', 'coach', 'academy', 'shop', 'profile_page', 'leaderboard', 'tournament', 'multiplayer', 'login', 'private_room']);
// Each screen has its own address (see system/screenRoutes): the address decides
// the screen on load, so a refresh keeps the player where they were and the app
// never opens on a bot game by itself.
const INITIAL_SCREEN = screenFromLocation(window.location.pathname, window.location.search, appBase());
const AboutUsModal = lazyPreload(() => import('./components/AboutUsModal').then(m => ({ default: m.AboutUsModal })));
const ProModal = lazyPreload(() => import('./components/ProModal').then(m => ({ default: m.ProModal })));
const KeyboardShortcutsModal = lazyPreload(() => import('./components/KeyboardShortcutsModal').then(m => ({ default: m.KeyboardShortcutsModal })));
const GameOverModal = lazyPreload(() => import('./components/GameOverModal').then(m => ({ default: m.GameOverModal })));
const NewGameModal = lazyPreload(() => import('./components/NewGameModal').then(m => ({ default: m.NewGameModal })));
const SettingsModal = lazyPreload(() => import('./components/SettingsModal').then(m => ({ default: m.SettingsModal })));
const PuzzlePractice = lazyPreload(() => import('./components/PuzzlePractice').then(m => ({ default: m.PuzzlePractice })));
const PuzzleRace = lazyPreload(() => import('./components/PuzzleRace').then(m => ({ default: m.PuzzleRace })));
const PuzzleMode = lazyPreload(() => import('./components/PuzzleMode').then(m => ({ default: m.PuzzleMode })));
const DailyPuzzleView = lazyPreload(() => import('./components/DailyPuzzleView').then(m => ({ default: m.DailyPuzzleView })));
const AnalysisPanel = lazyPreload(() => import('./components/AnalysisPanel').then(m => ({ default: m.AnalysisPanel })));
import { gameOutcome, resultMetrics, endingFromReason, STARTING_RATING, type GameEnding } from './utils/rating';
import type { CoachReviewRequest } from './components/CoachPanel';
const CoachPanel = lazyPreload(() => import('./components/CoachPanel').then(m => ({ default: m.CoachPanel })));
const AcademyView = lazyPreload(() => import('./components/academy/AcademyView').then(m => ({ default: m.AcademyView })));
const ShopView = lazyPreload(() => import('./components/shop/ShopView').then(m => ({ default: m.ShopView })));
const ThemesRoom = lazyPreload(() => import('./components/themes/ThemesRoom').then(m => ({ default: m.ThemesRoom })));
const CheckmateJudgmentModal = lazyPreload(() => import('./components/CheckmateJudgmentModal').then(m => ({ default: m.CheckmateJudgmentModal })));
const LeaderboardModal = lazyPreload(() => import('./components/LeaderboardModal').then(m => ({ default: m.LeaderboardModal })));
const ProfileModal = lazyPreload(() => import('./components/ProfileModal').then(m => ({ default: m.ProfileModal })));
const FriendsModal = lazyPreload(() => import('./components/FriendsModal').then(m => ({ default: m.FriendsModal })));
const FriendChatModal = lazyPreload(() => import('./components/FriendChatModal').then(m => ({ default: m.FriendChatModal })));
const OnlineMatchView = lazyPreload(() => import('./components/OnlineMatchView').then(m => ({ default: m.OnlineMatchView })));
const WorldwideMatchModal = lazyPreload(() => import('./components/WorldwideMatchModal').then(m => ({ default: m.WorldwideMatchModal })));
const WorldwideLeaderboardView = lazyPreload(() => import('./components/WorldwideLeaderboardView').then(m => ({ default: m.WorldwideLeaderboardView })));
const AuthoringView = lazyPreload(() => import('./components/AuthoringView').then(m => ({ default: m.AuthoringView })));
const LoggingView = lazyPreload(() => import('./components/LoggingView').then(m => ({ default: m.LoggingView })));
const DatabaseView = lazyPreload(() => import('./components/DatabaseView').then(m => ({ default: m.DatabaseView })));
const DevPanel = lazyPreload(() => import('./components/DevPanel').then(m => ({ default: m.DevPanel })));
const MultiplayerLobbyView = lazyPreload(() => import('./components/MultiplayerLobbyView').then(m => ({ default: m.MultiplayerLobbyView })));
const PrivateRoom = lazyPreload(() => import('./components/PrivateRoom').then(m => ({ default: m.PrivateRoom })));
const LoginPage = lazyPreload(() => import('./components/LoginPage').then(m => ({ default: m.LoginPage })));
const UsernamePrompt = lazy(() => import('./components/social/UsernamePrompt').then(m => ({ default: m.UsernamePrompt })));
const SpatialBoard = lazyPreload(() => import('./components/SpatialBoard').then(m => ({ default: m.SpatialBoard })));
const HomeDashboard = lazyPreload(() => import('./components/home/HomeDashboard').then(m => ({ default: m.HomeDashboard })));
const ResumeGamePrompt = lazy(() => import('./components/home/ResumeGamePrompt').then(m => ({ default: m.ResumeGamePrompt })));
const PublicProfilePage = lazyPreload(() => import('./components/profile/PublicProfilePage').then(m => ({ default: m.PublicProfilePage })));
const UserProfilePage = lazyPreload(() => import('./components/UserProfilePage').then(m => ({ default: m.UserProfilePage })));

export default function App() {
  const { user, profile: authProfile, updateRespectMetrics, isGuest: isGuestSession, needsUsername, loading: authLoading, isDeveloper, isAdmin } = useAuth();
  // The coach's records follow a signed-in player across devices; guests keep theirs on this device.
  useEffect(() => {
    if (!user?.uid || user.isAnonymous || isGuestSession) return;
    // Loaded on demand so the coach's data stays out of the first download.
    let stop: (() => void) | null = null, cancelled = false;
    const uid = user.uid;
    import('./services/coachSync').then(m => { if (!cancelled) stop = m.startCoachSync(uid); }).catch(() => { /* offline: the device copy is used */ });
    return () => { cancelled = true; stop?.(); };
  }, [user?.uid, user?.isAnonymous, isGuestSession]);
  // The game database screen is for the team, as in Settings; its data stays guarded by the rules either way.
  const canUseDatabase = isDeveloper || isAdmin;
  // Players without a username are asked once per visit (the login page asks on its own).
  const [usernamePromptDismissed, setUsernamePromptDismissed] = useState(() => sessionStorage.getItem('chess_username_later') === '1');
  const dismissUsernamePrompt = () => { sessionStorage.setItem('chess_username_later', '1'); setUsernamePromptDismissed(true); };
  // Friends see you as online while the app is open (real accounts only).
  usePresence(authProfile?.uid, !!user && !isGuestSession && !!authProfile);
  const { currentRoom, activeGameId, acceptInvite, declineInvite, joinRoom, joinRoomWithContext } = useRoom();
  const { t, i18n } = useTranslation();
  const { settings, updateSettings } = useSettings();

  // Pass updaters through so they run against the latest settings, not a stale closure
  const setSettings = useCallback(
    (action: React.SetStateAction<AppSettings>) => {
      updateSettings(action);
    },
    [updateSettings]
  );

  const [respectProfile, setRespectProfile] = useState<RespectProfile>(() => getRespectProfile());

  useEffect(() => {
    const cleanup = AntiCheatEngine.initializeTelemetry();
    return () => { cleanup(); };
  }, []);

  useEffect(() => {
    const preload = () => {
      NewGameModal.preload();
      GameOverModal.preload();
      SettingsModal.preload();
      KeyboardShortcutsModal.preload();
    };
    const idle = window.requestIdleCallback;
    if (idle) {
      const handle = idle(preload);
      return () => window.cancelIdleCallback?.(handle);
    }
    const timer = window.setTimeout(preload, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (authProfile) {
      setRespectProfile({
        respectPoints: Number(authProfile.respectPoints || 0),
        elo: Number(authProfile.elo || 800),
        executions: Number(authProfile.executions || 0),
        merciesGranted: Number(authProfile.merciesGranted || 0),
        honorRank: authProfile.honorRank || 'Peshmerga Tactician',
        rankBadge: authProfile.rankBadge || '🌿',
        gamesPlayed: Number(authProfile.gamesPlayed || 0),
        wins: Number(authProfile.wins || 0)
      });
    }
  }, [authProfile]);

  // A match address is opened only after the match is checked (see the restore effect below).
  const [activeMode, setActiveMode] = useState<GameMode>(() => INITIAL_SCREEN.mode === 'online_match' ? 'multiplayer' : INITIAL_SCREEN.mode);
  const [activeOnlineMatchId, setActiveOnlineMatchId] = useState<string | null>(null);
  // Another player's profile on the profile screen (uid or @username); null for your own.
  const [viewedPlayer, setViewedPlayer] = useState<string | null>(() => INITIAL_SCREEN.mode === 'profile_page' ? INITIAL_SCREEN.player ?? null : null);
  const [isSpectatingOnlineMatch, setIsSpectatingOnlineMatch] = useState<boolean>(false);

  // ---- Screen addresses -------------------------------------------------------
  // The address follows the screen: each screen change adds a history entry, so
  // Back/Forward move between screens, and a redirect (a signed-in player sent
  // away from /login, a match that cannot be reopened) replaces the entry instead.
  // The first sync only tidies the address the app was opened at, so it replaces.
  const replaceNextRef = useRef(true);
  const goHomeReplacing = useCallback(() => { replaceNextRef.current = true; setActiveMode('home'); }, []);
  // A match address waiting to be checked before it opens (on load or via Back/Forward).
  const [matchToRestore, setMatchToRestore] = useState<{ id: string; spectate: boolean } | null>(
    () => INITIAL_SCREEN.mode === 'online_match' && INITIAL_SCREEN.matchId ? { id: INITIAL_SCREEN.matchId, spectate: !!INITIAL_SCREEN.spectate } : null,
  );

  // An online game the player stepped away from while it was still being played. A pill on
  // every other screen leads back to it until they return or it ends.
  const DOCK_KEY = 'cheskys_docked_match';
  const [dockedMatchId, setDockedMatchId] = useState<string | null>(() => { try { return sessionStorage.getItem(DOCK_KEY); } catch { return null; } });
  const dockMatch = useCallback((id: string | null) => {
    setDockedMatchId(id);
    try { if (id) sessionStorage.setItem(DOCK_KEY, id); else sessionStorage.removeItem(DOCK_KEY); } catch { /* storage off */ }
  }, []);
  // The match on screen and whether the player is in it while it is under way (read by Back/Forward).
  const liveMatchRef = useRef<{ id: string | null; live: boolean }>({ id: null, live: false });

  // The tab, history and shared links name the screen, not only the site.
  useEffect(() => { document.title = pageMeta(SCREEN_PATHS[activeMode] ?? '').title; }, [activeMode]);

  useEffect(() => {
    if (matchToRestore) return; // the address stays on the match until it is checked
    const base = appBase();
    const here = screenFromLocation(window.location.pathname, window.location.search, base);
    const next: ScreenLocation = activeMode === 'online_match'
      ? { mode: 'online_match', matchId: activeOnlineMatchId ?? undefined, spectate: isSpectatingOnlineMatch || undefined }
      : activeMode === 'profile_page' && viewedPlayer ? { mode: activeMode, player: viewedPlayer } : { mode: activeMode };
    const replace = replaceNextRef.current;
    replaceNextRef.current = false;
    const target = pathForScreen(next);
    // Same screen at its own address: nothing to do. An alias of it (/index.html,
    // /match with no id) is rewritten in place to the screen's address.
    const currentSeg = (window.location.pathname.startsWith(base) ? window.location.pathname.slice(base.length) : '').replace(/\/+$/, '').toLowerCase();
    if (sameScreen(here, next) && currentSeg === target.split('?')[0] && here.player === next.player) return;
    const url = base + target;
    try {
      if (replace) window.history.replaceState({ cheskysScreen: true }, '', url);
      else window.history.pushState({ cheskysScreen: true }, '', url);
    } catch { /* history unavailable (sandboxed frame): the screen still changes */ }
  }, [activeMode, activeOnlineMatchId, isSpectatingOnlineMatch, matchToRestore, viewedPlayer]);

  useEffect(() => {
    const onPop = () => {
      const loc = screenFromLocation(window.location.pathname, window.location.search, appBase());
      closeTransientUi();
      // Back/Forward away from a game under way leaves the way back on screen.
      const leaving = liveMatchRef.current;
      if (leaving.live && leaving.id && loc.matchId !== leaving.id) dockMatch(leaving.id);
      if (loc.mode === 'online_match' && loc.matchId) {
        setMatchToRestore({ id: loc.matchId, spectate: !!loc.spectate });
        return;
      }
      setMatchToRestore(null);
      setActiveOnlineMatchId(null);
      setViewedPlayer(loc.mode === 'profile_page' ? loc.player ?? null : null);
      setActiveMode(loc.mode);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Any screen can open a player's profile (leaderboard rows, friends, opponents).
  useEffect(() => {
    const onOpen = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      if (typeof key !== 'string' || !PLAYER_KEY.test(key)) return;
      closeTransientUi();
      setViewedPlayer(key);
      setActiveMode('profile_page');
    };
    window.addEventListener(OPEN_PROFILE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_PROFILE_EVENT, onOpen);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Reopen a match from its address only when it is still being played and the
  // signed-in player has a seat in it (or asked to watch). Otherwise go to the lobby.
  useEffect(() => {
    if (!matchToRestore || authLoading) return;
    let cancelled = false;
    const { id, spectate } = matchToRestore;
    void verifyOnlineMatchExists(id).then(session => {
      if (cancelled) return;
      // A guest is matched by the guest id the server signed for this browser.
      const ok = !!session && (spectate || isMatchParticipant(session, user?.uid ?? storedGuestUid() ?? undefined));
      if (ok) {
        setActiveOnlineMatchId(id);
        setIsSpectatingOnlineMatch(spectate);
        setActiveMode('online_match');
      } else {
        replaceNextRef.current = true;
        setActiveMode('multiplayer');
        toast.info(t('routing.matchUnavailable', 'That match has ended or is no longer available.'));
      }
      setMatchToRestore(null);
    }).catch(() => {
      if (cancelled) return;
      replaceNextRef.current = true;
      setActiveMode('multiplayer');
      setMatchToRestore(null);
      toast.error(t('routing.matchCheckFailed', 'Could not reopen that match. Check your connection and try again.'));
    });
    return () => { cancelled = true; };
  }, [matchToRestore, authLoading, user?.uid, t]);

  // A signed-in player has no business on the login page: send them home.
  useEffect(() => {
    if (activeMode === 'login' && !authLoading && user && !isGuestSession) goHomeReplacing();
  }, [activeMode, authLoading, user, isGuestSession, goHomeReplacing]);

  // =========================================================================
  // CRITICAL FIX: GLOBAL EVENT LISTENERS FOR PRIVATE ROOMS
  // =========================================================================
  useEffect(() => {
    const handleRoomInviteResponse = async (e: Event) => {
      const customEvent = e as CustomEvent;
      const { status, inviteId, roomCode } = customEvent.detail || {};
      const cleanCode = normalizeRoomCode(roomCode);
      try {
        if (status === 'accepted') {
          setActiveMode('private_room');
          await acceptInvite(inviteId, cleanCode);
        } else {
          await declineInvite(inviteId, cleanCode);
        }
      } catch (err: any) {
        console.error('[App] room_invite_response failure:', err);
        setActiveMode('home');
      }
    };

    const handleAcceptChallenge = async (e: Event) => {
      const customEvent = e as CustomEvent;
      const { matchId, roomCode, inviteId, invite, fallbackInvite } = customEvent.detail || {};
      const targetInvite = invite || fallbackInvite;
      const cleanCode = normalizeRoomCode(roomCode || matchId || targetInvite?.roomCode);

      try {
        if (inviteId) {
          setActiveMode('private_room');
          await acceptInvite(inviteId, cleanCode);
        } else if (cleanCode && cleanCode.length <= 10) {
          setActiveMode('private_room');
          await joinRoomWithContext(targetInvite || cleanCode);
        } else if (matchId) {
          setActiveOnlineMatchId(matchId);
          setActiveMode('online_match');
        }
      } catch (err: any) {
        console.error('[App] accept-challenge join failure:', err);
        setActiveMode('home'); // Revert to home on failure
        // Note: RoomContext.tsx handles the toast for joinError,
        // but we can add a fallback here if needed.
      }
    };

    const handleNavigateToMatch = (e: Event) => {
      const customEvent = e as CustomEvent;
      const { matchId, isSpectator } = customEvent.detail || {};
      if (matchId) {
        setActiveOnlineMatchId(matchId);
        setIsSpectatingOnlineMatch(Boolean(isSpectator));
        setActiveMode('online_match');
      }
    };

    const handleNavigateToRoom = () => {
      setActiveMode('private_room');
    };

    window.addEventListener('room_invite_response', handleRoomInviteResponse);
    window.addEventListener('accept-challenge', handleAcceptChallenge);
    window.addEventListener('navigate-to-match', handleNavigateToMatch);
    window.addEventListener('navigate-to-room', handleNavigateToRoom);

    return () => {
      window.removeEventListener('room_invite_response', handleRoomInviteResponse);
      window.removeEventListener('accept-challenge', handleAcceptChallenge);
      window.removeEventListener('navigate-to-match', handleNavigateToMatch);
      window.removeEventListener('navigate-to-room', handleNavigateToRoom);
    };
  }, [acceptInvite, declineInvite, joinRoomWithContext]);

  useEffect(() => {
    if (currentRoom && activeMode !== 'private_room' && activeMode !== 'online_match') {
      setActiveMode('private_room');
    }
  }, [currentRoom, activeMode]);

  useEffect(() => {
    if (activeGameId && (activeMode !== 'online_match' || activeOnlineMatchId !== activeGameId)) {
      setActiveOnlineMatchId(activeGameId);
      setActiveMode('online_match');
    }
  }, [activeGameId, activeMode, activeOnlineMatchId]);

  // ... (Rest of your game state, clocks, and handlers remain the same) ...
  const [currentBot, setCurrentBot] = useState<BotProfile>(BOT_PROFILES[2]);
  const [timeControl, setTimeControl] = useState<TimeControl>(TIME_CONTROLS[5]);
  const [playerColor, setPlayerColor] = useState<PieceColor>('w');
  const [game, setGame] = useState<Chess>(() => new Chess());
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [moveLogs, setMoveLogs] = useState<MoveLog[]>([]);
  const [redoStack, setRedoStack] = useState<MoveLog[]>([]);
  const [viewingMoveIndex, setViewingMoveIndex] = useState<number>(-1);
  const [evalScore, setEvalScore] = useState<number>(0);
  const [gameResult, setGameResult] = useState<GameResult | null>(null);
  // True once the current game's outcome has been written to the player's stats.
  const resultRecordedRef = useRef(false);
  // Rating change applied for the current game, so the saved game log shows the real number.
  const lastEloDeltaRef = useRef(0);
  // Wall-clock length of the current game, from its first move to its result
  const gameStartedAtRef = useRef<number | null>(null);
  const [gameDurationSeconds, setGameDurationSeconds] = useState<number | null>(null);
  const [isAiThinking, setIsAiThinking] = useState(false);
  // The coach stops a bot game after a costly move, before the bot answers. It holds for that position only.
  const [coachStop, setCoachStop] = useState<{ game: Chess; mistake: ReviewedMistake } | null>(null);
  const warned = coachStop && coachStop.game === game && settings.coachWarnings && activeMode === 'ai' && !gameResult ? coachStop.mistake : null;
  const judgedMoveRef = useRef('');
  const [whiteTime, setWhiteTime] = useState<number>(timeControl.initialSeconds);
  const [blackTime, setBlackTime] = useState<number>(timeControl.initialSeconds);
  const [isClockRunning, setIsClockRunning] = useState<boolean>(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  // Desktop rail: the person's own choice wins; otherwise game screens show it icons-only.
  const [railPref, setRailPref] = useState<boolean | null>(() => readRailPreference());
  // Whether the player is in an online game that is under way, and a move away waiting on their answer.
  const [isPlayingLiveMatch, setIsPlayingLiveMatch] = useState(false);
  const [pendingLeave, setPendingLeave] = useState<null | (() => void)>(null);
  const [isNewGameModalOpen, setIsNewGameModalOpen] = useState(false);
  // An unfinished game from before a refresh, offered on the game screen until answered.
  const [resumeOffer, setResumeOffer] = useState<SavedLocalGame | null>(() => loadSavedLocalGame());
  // A finished game opened in analysis (from Home or the profile).
  const [analysisSeed, setAnalysisSeed] = useState<{ key: number; pgn?: string; fen?: string } | null>(null);
  const openInAnalysis = useCallback((pgn?: string, fen?: string) => {
    setAnalysisSeed({ key: Date.now(), pgn: pgn || undefined, fen: fen || undefined });
    setActiveMode('analysis');
  }, []);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('gameplay');
  const [isLeaderboardModalOpen, setIsLeaderboardModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  // A shared link (?u=name) opens Find players with that name searched.
  const [friendSearchFromLink, setFriendSearchFromLink] = useState(() => {
    const u = new URLSearchParams(window.location.search).get('u');
    return u ? u.replace(/[^a-zA-Z0-9_.@]/g, '').slice(0, 21) : '';
  });
  const [isFriendsModalOpen, setIsFriendsModalOpen] = useState(() => !!friendSearchFromLink);
  useEffect(() => {
    if (!friendSearchFromLink) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('u');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [isWorldwideMatchModalOpen, setIsWorldwideMatchModalOpen] = useState(false);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const [isAboutUsModalOpen, setIsAboutUsModalOpen] = useState(false);
  const [isProModalOpen, setIsProModalOpen] = useState(false);
  const [activeChatFriend, setActiveChatFriend] = useState<FriendUser | null>(null);
  const [isJudgmentModalOpen, setIsJudgmentModalOpen] = useState(false);
  const [pendingCheckmateResult, setPendingCheckmateResult] = useState<GameResult | null>(null);
  const [hintMessage, setHintMessage] = useState<string | null>(null);
  // Dialogs belong to the screen they were opened on. A change of screen (Back,
  // Forward, a tab) closes them, so no dialog is left over the next screen.
  const closeTransientUi = () => {
    setIsNewGameModalOpen(false);
    setIsSettingsModalOpen(false);
    setIsLeaderboardModalOpen(false);
    setIsProfileModalOpen(false);
    setIsFriendsModalOpen(false);
    setIsWorldwideMatchModalOpen(false);
    setIsShortcutsModalOpen(false);
    setIsAboutUsModalOpen(false);
    setIsProModalOpen(false);
    setIsJudgmentModalOpen(false);
    setActiveChatFriend(null);
    setIsSidebarOpen(false);
  };

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && activeMode === 'online_match' && activeOnlineMatchId && user) {
        // Loaded on demand: socket.io is only needed once an online match has opened it.
        const matchId = activeOnlineMatchId, uid = user.uid;
        void import('./utils/socket').then(({ socketService }) => socketService.emitTabBlur(matchId, uid));
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [activeMode, activeOnlineMatchId, user]);

  useFxSettingsSync(settings);

  useEffect(() => {
    soundManager.setEnabled(settings.sound);
    soundManager.setVolume(settings.volume);
    soundManager.setTheme(settings.pieceTheme);
  }, [settings.sound, settings.volume, settings.pieceTheme]);

  useEffect(() => {
    try {
      const activeTheme = restoreTheme();
      setSettings(prev => ({ ...prev, uiThemeId: activeTheme.id }));
    } catch (e) { console.error(e); }
  }, []);

  useEffect(() => {
    const isRtl = i18n.language === 'ckb' || i18n.language === 'ar';
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
    document.documentElement.lang = i18n.language;
  }, [i18n.language]);

  // viewingMoveIndex: -1 is the live position, -2 the starting position, and
  // 0..n-1 the position after that move. Looking back is view-only.
  const displayGame = React.useMemo(() => {
    if (viewingMoveIndex === -2) {
      try { return new Chess(game.getHeaders().FEN || undefined); } catch { return new Chess(); }
    }
    if (viewingMoveIndex >= 0 && viewingMoveIndex < moveLogs.length) {
      return new Chess(moveLogs[viewingMoveIndex].fen);
    }
    return game;
  }, [game, viewingMoveIndex, moveLogs]);
  const viewPly = viewingMoveIndex === -1 ? moveLogs.length : viewingMoveIndex === -2 ? 0 : viewingMoveIndex + 1;
  const setViewPly = useCallback((ply: number) => {
    setViewingMoveIndex(ply >= moveLogs.length ? -1 : ply <= 0 ? -2 : ply - 1);
  }, [moveLogs.length]);
  const shownLastMove = viewingMoveIndex === -2
    ? null
    : viewingMoveIndex >= 0 && moveLogs[viewingMoveIndex]
      ? { from: moveLogs[viewingMoveIndex].from as Square, to: moveLogs[viewingMoveIndex].to as Square }
      : lastMove;

  // Wrap game state initialization to ensure gameResult is explicitly nullified upon entering 'ai' or 'pass_and_play' modes
  const prevModeRef = useRef<GameMode | null>(null);
  useEffect(() => {
    if (activeMode === 'ai' || activeMode === 'pass_and_play') {
      // Explicitly nullify gameResult upon initial mount or switching into 'ai' or 'pass_and_play' modes
      if (prevModeRef.current !== activeMode) {
        setGameResult(null);
        setPendingCheckmateResult(null);
        setIsJudgmentModalOpen(false);
      }
      if (moveLogs.length === 0 && (game.isGameOver() || gameResult !== null)) {
        setGame(new Chess());
        setGameResult(null);
        setPendingCheckmateResult(null);
        setIsJudgmentModalOpen(false);
      }
    }
    prevModeRef.current = activeMode;
  }, [activeMode, moveLogs.length, game, gameResult]);

  const checkGameOver = useCallback((currentGame: Chess): GameResult | null => {
    if (!currentGame || currentGame.history().length === 0) {
      return null;
    }
    if (currentGame.isCheckmate()) {
      const winner = currentGame.turn() === 'w' ? 'b' : 'w';
      return { winner, reason: 'by checkmate' };
    }
    if (currentGame.isDraw()) {
      return { winner: 'draw', reason: drawReason(currentGame) };
    }
    return null;
  }, []);

  // Clock time still owed by the side that just moved: the time since the last tick.
  const pendingClockChargeRef = useRef<{ side: 'w' | 'b'; seconds: number; plies: number } | null>(null);

  useEffect(() => {
    // The clock is charged by real elapsed time (performance.now), not by counting
    // one-second ticks: this effect restarts on every move, so tick counting never
    // charged a move made in under a second, and background tabs slow intervals down.
    const flagFall = (side: 'w' | 'b') => {
      if (side === 'w') {
        setGameResult(canStillMate(game, 'b')
          ? { winner: 'b', reason: 'White ran out of time' }
          : { winner: 'draw', reason: 'White ran out of time, but Black has no mating material' });
        // The time-out sound and animation come from the event manager when the result is recorded.
      } else {
        setGameResult(canStillMate(game, 'w')
          ? { winner: 'w', reason: 'Black ran out of time' }
          : { winner: 'draw', reason: 'Black ran out of time, but White has no mating material' });
      }
    };
    let flagged = false;
    const charge = (side: 'w' | 'b', seconds: number) => {
      if (flagged || seconds <= 0) return;
      (side === 'w' ? setWhiteTime : setBlackTime)(prev => {
        const next = prev - seconds;
        if (next > 0) return next;
        if (!flagged) { flagged = true; queueMicrotask(() => flagFall(side)); }
        return 0;
      });
    };

    // Settle the previous turn only when exactly one move was made since (not after
    // a new game, an undo or a mode switch).
    const pending = pendingClockChargeRef.current;
    pendingClockChargeRef.current = null;
    if (pending && !gameResult && moveLogs.length === pending.plies + 1) charge(pending.side, pending.seconds);

    if (activeMode !== 'ai' && activeMode !== 'pass_and_play') return;
    if (!isClockRunning || gameResult || timeControl.category === 'unlimited') return;
    // The clock rests while the coach explains.
    if (moveLogs.length === 0 || warned) return;

    const side = game.turn();
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      charge(side, (now - last) / 1000);
      last = now;
    }, 100);
    return () => {
      clearInterval(timer);
      if (!flagged) pendingClockChargeRef.current = { side, seconds: (performance.now() - last) / 1000, plies: moveLogs.length };
    };
  }, [isClockRunning, game, gameResult, timeControl, activeMode, moveLogs.length, warned]);

  const executeMove = useCallback(
    (from: Square, to: Square, promotionPiece?: PieceType) => {
      try {
        AntiCheatEngine.recordMoveTiming();
        const isWhiteTurn = game.turn() === 'w';
        const newGame = cloneGame(game);
        const moveResult = newGame.move({ from, to, promotion: promotionPiece || 'q' });
        if (!moveResult) return false;
        soundManager.setLastMoveInfo(moveResult.piece, moveResult.color);
        // Games against the bot and pass-and-play get their move sounds from the event manager
        // (one sound per move, chosen with the animation); other modes keep the direct sounds.
        if (activeMode !== 'ai' && activeMode !== 'pass_and_play') {
          if (newGame.isCheckmate()) soundManager.playVictory();
          else if (newGame.inCheck()) soundManager.playCheck();
          else if (moveResult.captured) soundManager.playCapture();
          else soundManager.playMove();
        }

        if (timeControl.incrementSeconds > 0) {
          isWhiteTurn ? setWhiteTime(t => t + timeControl.incrementSeconds) : setBlackTime(t => t + timeControl.incrementSeconds);
        }
        if (!isClockRunning && timeControl.category !== 'unlimited') setIsClockRunning(true);

        // A quick static score until the engine search below replaces it; moves are
        // labelled only from searched scores, so sacrifices are not called blunders.
        const newScore = evaluateBoard(newGame);
        const newLog: MoveLog = {
          san: moveResult.san, from: moveResult.from, to: moveResult.to, piece: moveResult.piece as PieceType,
          color: moveResult.color as PieceColor, captured: moveResult.captured as PieceType | undefined,
          promotion: moveResult.promotion as PieceType | undefined, fen: newGame.fen(), evaluation: newScore,
          classification: newGame.isCheckmate() ? 'best' : undefined
        };

        setGame(newGame);
        setLastMove({ from: moveResult.from, to: moveResult.to });
        setMoveLogs(prev => [...prev, newLog]);
        setRedoStack([]);
        setViewingMoveIndex(-1);
        setEvalScore(newScore);

        const overResult = checkGameOver(newGame);
        if (overResult) {
          setIsClockRunning(false);
          if (newGame.isCheckmate()) {
            const playerDeliveredCheckmate = activeMode === 'pass_and_play' || (activeMode === 'ai' && overResult.winner === playerColor);
            if (playerDeliveredCheckmate) {
              setPendingCheckmateResult(overResult);
              setIsJudgmentModalOpen(true);
            } else {
              setGameResult(overResult);
            }
          } else {
            setGameResult(overResult);
          }
        }
        return true;
      } catch { return false; }
    },
    [game, evalScore, timeControl, isClockRunning, checkGameOver, activeMode, playerColor]
  );
  const executeMoveRef = useRef(executeMove);
  executeMoveRef.current = executeMove;

  useEffect(() => {
    if (activeMode !== 'ai' || gameResult || isJudgmentModalOpen) return;
    const isAiTurn = (playerColor === 'w' && game.turn() === 'b') || (playerColor === 'b' && game.turn() === 'w');
    if (!isAiTurn || warned) { setIsAiThinking(false); return; }
    setIsAiThinking(true);
    const delay = Math.min(1500, Math.max(400, 300 + currentBot.depth * 80));
    // The bot gets the whole game, not just the current position, so it can see repetitions.
    const startFen = game.getHeaders().FEN || new Chess().fen();
    const playedUci = game.history({ verbose: true }).map(m => m.from + m.to + (m.promotion ?? ''));
    // The search runs in a worker and cannot be interrupted, so a reply that arrives
    // after this position is gone (new game, resignation, bot change) is discarded
    // instead of being played onto the old game.
    let cancelled = false;
    const timeoutId = setTimeout(async () => {
      const line = playedUci.join(), mine = game.history({ verbose: true }).at(-1);
      if (settingsRef.current.coachWarnings && mine && judgedMoveRef.current !== line) {
        judgedMoveRef.current = line;
        const { judgeMove } = await import('./coach/live');
        const mistake = await judgeMove(mine, user?.uid || authProfile?.uid || 'guest', currentBot.name, () => cancelled);
        if (cancelled) return;
        if (mistake) { setCoachStop({ game, mistake }); return; }
      }
      try {
        const res = await engine.botMove({ fen: startFen, moves: playedUci }, currentBot.id);
        if (cancelled) return;
        if (res.bestMove && res.bestMove.length >= 4) {
          executeMoveRef.current(res.bestMove.slice(0, 2) as Square, res.bestMove.slice(2, 4) as Square, res.bestMove[4] as PieceType | undefined);
        }
      } catch {
        if (cancelled) return;
        const botMove = getBotMove(game, currentBot);
        if (botMove) executeMoveRef.current(botMove.from as Square, botMove.to as Square, botMove.promotion as PieceType | undefined);
      } finally {
        if (!cancelled) setIsAiThinking(false);
      }
    }, delay);
    return () => { cancelled = true; clearTimeout(timeoutId); setIsAiThinking(false); };
    // executeMove is read through a ref: it changes when the background evaluation
    // updates, which must not restart or cancel the bot's search for the same position.
  }, [activeMode, game, playerColor, gameResult, currentBot, isJudgmentModalOpen, warned]);

  const handleBoardMove = useCallback((from: Square, to: Square) => {
    if (gameResult || isAiThinking || isJudgmentModalOpen) return;
    if (activeMode === 'ai') {
      const isPlayerTurn = (playerColor === 'w' && game.turn() === 'w') || (playerColor === 'b' && game.turn() === 'b');
      if (!isPlayerTurn) return;
    }
    const piece = game.get(from);
    const isPawn = piece && piece.type === 'p';
    const isPromotingWhite = isPawn && piece.color === 'w' && to.endsWith('8');
    const isPromotingBlack = isPawn && piece.color === 'b' && to.endsWith('1');
    if (isPromotingWhite || isPromotingBlack) {
      if (settings.autoQueen) executeMove(from, to, 'q');
      else setPendingPromotion({ from, to });
      return;
    }
    executeMove(from, to);
  }, [gameResult, isAiThinking, isJudgmentModalOpen, activeMode, playerColor, game, settings.autoQueen, executeMove]);

  const handlePromotionSelect = (promoPiece: PieceType) => {
    if (pendingPromotion) {
      executeMove(pendingPromotion.from, pendingPromotion.to, promoPiece);
      setPendingPromotion(null);
    }
  };

  const handleStartGame = (config: { mode: GameMode; bot: BotProfile; playerColor: PieceColor | 'random'; timeControl: TimeControl }) => {
    clearLocalGame();
    setResumeOffer(null);
    const resolvedColor: PieceColor = config.playerColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : config.playerColor;
    setActiveMode(config.mode);
    setCurrentBot(config.bot);
    setPlayerColor(resolvedColor);
    setTimeControl(config.timeControl);
    // A new game: the same opening position may play its events again.
    chessEvents.reset();
    setGame(new Chess());
    setLastMove(null);
    setMoveLogs([]);
    setRedoStack([]);
    setViewingMoveIndex(-1);
    setEvalScore(0);
    setGameResult(null);
    setIsAiThinking(false);
    setIsJudgmentModalOpen(false);
    setPendingCheckmateResult(null);
    setWhiteTime(config.timeControl.initialSeconds);
    setBlackTime(config.timeControl.initialSeconds);
    setIsClockRunning(false);
  };

  const handleResign = () => {
    if (gameResult || isJudgmentModalOpen) return;
    const resigningColor = game.turn();
    const winningColor = resigningColor === 'w' ? 'b' : 'w';
    setGameResult({ winner: winningColor, reason: `${resigningColor === 'w' ? 'White' : 'Black'} resigned` });
    if (activeMode !== 'ai' && activeMode !== 'pass_and_play') soundManager.playDefeat();
    setIsClockRunning(false);
  };

  const handleUndo = () => {
    if (['multiplayer', 'puzzle', 'online_match', 'analysis', 'authoring', 'logging', 'database'].includes(activeMode)) return;
    if (moveLogs.length === 0 || gameResult || isAiThinking) return;
    // Against a bot its answer goes too, unless the coach stopped the game before it.
    const undoCount = activeMode === 'ai' && game.turn() === playerColor ? 2 : 1;
    const remainingLogs = moveLogs.slice(0, Math.max(0, moveLogs.length - undoCount));
    const undoneLogs = moveLogs.slice(Math.max(0, moveLogs.length - undoCount));
    const newGame = new Chess();
    for (const log of remainingLogs) newGame.move({ from: log.from, to: log.to, promotion: log.promotion });
    chessEvents.silence('app', newGame);
    setGame(newGame);
    setMoveLogs(remainingLogs);
    setRedoStack(prev => [...undoneLogs, ...prev]);
    setViewingMoveIndex(-1);
    setLastMove(remainingLogs.length > 0 ? { from: remainingLogs[remainingLogs.length - 1].from, to: remainingLogs[remainingLogs.length - 1].to } : null);
    setEvalScore(evaluateBoard(newGame));
    soundManager.playMove();
  };

  const handleRedo = () => {
    if (['multiplayer', 'puzzle', 'online_match', 'analysis', 'authoring', 'logging', 'database'].includes(activeMode)) return;
    if (redoStack.length === 0 || gameResult || isAiThinking) return;
    const redoCount = activeMode === 'ai' ? Math.min(2, redoStack.length) : 1;
    const movesToRedo = redoStack.slice(0, redoCount);
    const nextLogs = [...moveLogs, ...movesToRedo];
    const newGame = new Chess();
    for (const log of nextLogs) newGame.move({ from: log.from, to: log.to, promotion: log.promotion });
    chessEvents.silence('app', newGame);
    setGame(newGame);
    setMoveLogs(nextLogs);
    setRedoStack(prev => prev.slice(redoCount));
    setViewingMoveIndex(-1);
    const last = movesToRedo[movesToRedo.length - 1];
    setLastMove({ from: last.from, to: last.to });
    setEvalScore(evaluateBoard(newGame));
    soundManager.playMove();
  };

  // Latest position, for async callbacks that must not act on a position that has changed.
  const currentFenRef = useRef(game.fen());
  currentFenRef.current = game.fen();

  // The hint's move as an arrow on the board, until the position changes.
  const [hintArrow, setHintArrow] = useState<{ from: string; to: string }[]>([]);
  useEffect(() => { setHintArrow([]); }, [game]);
  // A move may be planned while the bot thinks.
  const warnArrow = React.useMemo(() => (warned?.bestUci ? [{ from: warned.bestUci.slice(0, 2), to: warned.bestUci.slice(2, 4) }] : null), [warned]);
  const planFor = settings.premoveEnabled !== false && activeMode === 'ai' && !gameResult && !warned && viewingMoveIndex === -1 && !isJudgmentModalOpen ? playerColor : null;

  const handleGetHint = () => {
    if (gameResult || isAiThinking || warned) return;
    const fen = game.fen();
    // Searched in the engine worker so the board and clocks keep running.
    engine
      .search({ fen }, { timeMs: 800, depth: 16 })
      .then(res => {
        if (!res.bestMove || currentFenRef.current !== fen) return;
        const move = new Chess(fen).move({ from: res.bestMove.slice(0, 2), to: res.bestMove.slice(2, 4), promotion: res.bestMove[4] as PieceType | undefined });
        soundManager.playCheck();
        setHintMessage(`Hint: Play ${move.san} (${move.from} to ${move.to})`);
        setHintArrow([{ from: move.from, to: move.to }]);
        setTimeout(() => setHintMessage(null), 5000);
      })
      .catch(() => {});
  };

  const handleUndoRef = useRef(handleUndo);
  const handleRedoRef = useRef(handleRedo);
  const handleResignRef = useRef(handleResign);
  const handleGetHintRef = useRef(handleGetHint);
  const settingsRef = useRef(settings);
  const activeModeRef = useRef(activeMode);
  const gameResultRef = useRef(gameResult);
  const isJudgmentModalOpenRef = useRef(isJudgmentModalOpen);

  useEffect(() => {
    handleUndoRef.current = handleUndo;
    handleRedoRef.current = handleRedo;
    handleResignRef.current = handleResign;
    handleGetHintRef.current = handleGetHint;
    settingsRef.current = settings;
    activeModeRef.current = activeMode;
    gameResultRef.current = gameResult;
    isJudgmentModalOpenRef.current = isJudgmentModalOpen;
  }, [handleUndo, handleRedo, handleResign, handleGetHint, settings, activeMode, gameResult, isJudgmentModalOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 1. Ignore if typing in text inputs, textareas, selects, or editable elements
      const target = e.target as HTMLElement | null;
      // While a dialog is open its own keys apply (Escape closes it); the game's shortcuts
      // (flip, sound, undo, resign) stay quiet so nothing changes behind it.
      if (isDialogOpen()) return;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      ) {
        return;
      }

      const key = e.key;
      const code = e.code;
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;

      // 2. Undo & Redo (Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y)
      if (isCtrlOrMeta && (code === 'KeyZ' || key.toLowerCase() === 'z')) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedoRef.current();
        } else {
          handleUndoRef.current();
        }
        return;
      }

      if (isCtrlOrMeta && (code === 'KeyY' || key.toLowerCase() === 'y')) {
        e.preventDefault();
        handleRedoRef.current();
        return;
      }

      // If other modifier keys like Ctrl or Cmd are active, do not trigger single-key hotkeys
      if (isCtrlOrMeta) return;

      // 3. Escape: dismiss open modals
      if (code === 'Escape' || key === 'Escape') {
        setIsSidebarOpen(false);
        setIsShortcutsModalOpen(false);
        setIsNewGameModalOpen(false);
        setIsSettingsModalOpen(false);
        setIsAboutUsModalOpen(false);
        setIsLeaderboardModalOpen(false);
        setIsProfileModalOpen(false);
        setIsFriendsModalOpen(false);
        setIsWorldwideMatchModalOpen(false);
        return;
      }

      // 4. Question Mark (?) or Slash (/): Toggle Keyboard Shortcuts Guide
      if (key === '?' || (e.shiftKey && (code === 'Slash' || key === '/'))) {
        e.preventDefault();
        setIsShortcutsModalOpen(prev => !prev);
        return;
      }

      // 5. Flip Board: 'F' or 'f'
      if (code === 'KeyF' || key.toLowerCase() === 'f') {
        e.preventDefault();
        const nextFlip = !settingsRef.current.flipBoard;
        setSettings(s => ({ ...s, flipBoard: nextFlip }));
        toast.info(nextFlip ? 'Board flipped (Black at the bottom)' : 'Board reset (White at the bottom)', {
          icon: <FlipVertical2 className="w-4 h-4" aria-hidden />,
          duration: 1600
        });
        return;
      }

      // 6. Toggle Sound Effects: 'S' or 's' or 'M' or 'm'
      if (code === 'KeyS' || key.toLowerCase() === 's' || code === 'KeyM' || key.toLowerCase() === 'm') {
        e.preventDefault();
        const nextSound = !settingsRef.current.sound;
        setSettings(s => ({ ...s, sound: nextSound }));
        if (nextSound) {
          soundManager.playMove();
          toast.success('Sound effects on', { duration: 1500 });
        } else {
          toast.info('Sound effects muted', { duration: 1500 });
        }
        return;
      }

      // 7. Resign Match: 'Shift + R' or 'Alt + R'
      if ((e.shiftKey || e.altKey) && (code === 'KeyR' || key.toLowerCase() === 'r')) {
        e.preventDefault();
        if (['ai', 'pass_and_play'].includes(activeModeRef.current)) {
          if (gameResultRef.current || isJudgmentModalOpenRef.current) return;
          handleResignRef.current();
          toast.error('Match resigned', { icon: <Flag className="w-4 h-4" aria-hidden />, duration: 2500 });
        } else {
          toast.info('Use the Resign button in online games', { icon: <Flag className="w-4 h-4" aria-hidden />, duration: 2000 });
        }
        return;
      }

      // 7b. Safety prompt if user taps lowercase 'r' alone without shift during match
      if (!e.shiftKey && !e.altKey && (code === 'KeyR' || key.toLowerCase() === 'r')) {
        if (!gameResultRef.current && !isJudgmentModalOpenRef.current && ['ai', 'pass_and_play'].includes(activeModeRef.current)) {
          e.preventDefault();
          toast.warning('Press Shift + R to resign the match', {
            icon: <Flag className="w-4 h-4" aria-hidden />,
            duration: 2500
          });
          return;
        }
      }

      // 8. Request Tactical Hint: 'H' or 'h'
      if (code === 'KeyH' || key.toLowerCase() === 'h') {
        e.preventDefault();
        if (['ai', 'pass_and_play'].includes(activeModeRef.current)) {
          handleGetHintRef.current();
        }
        return;
      }

      // 9. New Game: 'N' or 'n'
      if (code === 'KeyN' || key.toLowerCase() === 'n') {
        e.preventDefault();
        setIsNewGameModalOpen(true);
        toast.info('New Game', { icon: <Crown className="w-4 h-4" aria-hidden />, duration: 1200 });
        return;
      }

      // 10. Single-key 'U' for undo
      if (code === 'KeyU' || key.toLowerCase() === 'u') {
        e.preventDefault();
        handleUndoRef.current();
        return;
      }

      // 11. Single-key 'Y' for redo
      if (code === 'KeyY' || key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedoRef.current();
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setSettings]);

  // Rating change for a finished bot game, using the same rules as rated games in
  // src/utils/rating.ts: K by experience, capped at 50 per game.
  // Games against the computer move the practice rating (it starts where the main rating stands);
  // the main rating comes only from online games, saved by the game server.
  const botGameOutcome = (score: 0 | 0.5 | 1, ending: GameEnding) => gameOutcome({
    own: typeof authProfile?.practiceRating === 'number' ? authProfile.practiceRating
      : typeof authProfile?.elo === 'number' ? authProfile.elo : STARTING_RATING,
    opponent: currentBot.elo,
    score,
    gamesPlayed: authProfile?.practiceGames || 0,
    ending,
  });

  // The player's own rating and record for the clock card: the account's when signed in,
  // otherwise the local profile kept for guests.
  // Against the computer it is the practice rating and record.
  const mainRating = typeof authProfile?.elo === 'number' ? authProfile.elo : Number(respectProfile.elo) || STARTING_RATING;
  const practiceView = activeMode === 'ai';
  const playerRating = practiceView && typeof authProfile?.practiceRating === 'number' ? authProfile.practiceRating : mainRating;
  const playerRecord = authProfile && !authProfile.isGuest
    ? practiceView
      ? { wins: authProfile.practiceWins || 0, losses: authProfile.practiceLosses || 0, draws: authProfile.practiceDraws || 0 }
      : { wins: authProfile.wins || 0, losses: authProfile.losses || 0, draws: authProfile.draws || 0 }
    : {};

  // Leaving a game that is under way asks first; everything else goes straight through.
  const guardLeave = (go: () => void) => {
    if (activeMode === 'online_match' && activeOnlineMatchId && isPlayingLiveMatch) setPendingLeave(() => go);
    else go();
  };
  // The look is chosen before or after a game, in the Themes room. On a game screen, or while a
  // game waits to be finished, nothing can change it (src/themes/lookLock.ts).
  const onGameScreen = activeMode === 'ai' || activeMode === 'pass_and_play' || activeMode === 'online_match';
  const localGameUnderway = moveLogs.length > 0 && !gameResult && !isJudgmentModalOpen;
  const gameUnderway = !!dockedMatchId || (activeMode === 'online_match' && isPlayingLiveMatch) || localGameUnderway;
  useLayoutEffect(() => { setLookLocked(onGameScreen || gameUnderway); }, [onGameScreen, gameUnderway]);
  useEffect(() => () => setLookLocked(false), []);
  // A new screen starts at its top.
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [activeMode]);
  const openThemes = () => {
    if (onGameScreen && gameUnderway) toast.info(t('look.finishFirst', 'Finish your game first. Then you can change your theme and board.'), { icon: <Lock className="w-4 h-4" aria-hidden /> });
    else goToMode('themes');
  };
  const endLocalGame = () => {
    clearLocalGame();
    setGame(new Chess()); setMoveLogs([]); setRedoStack([]); setLastMove(null); setViewingMoveIndex(-1);
    setEvalScore(0); setIsAiThinking(false); setIsClockRunning(false);
  };
  const goToMode = (mode: GameMode) => guardLeave(() => {
    closeTransientUi();
    // The Profile tab is always your own profile.
    if (mode === 'profile_page') setViewedPlayer(null);
    if (activeMode === 'online_match') setActiveOnlineMatchId(null);
    setActiveMode(mode);
  });
  const railCompact = railPref ?? RAIL_COMPACT_MODES.includes(activeMode);
  liveMatchRef.current = { id: activeMode === 'online_match' ? activeOnlineMatchId : null, live: activeMode === 'online_match' && isPlayingLiveMatch };
  useEffect(() => {
    if (dockedMatchId && activeMode === 'online_match' && activeOnlineMatchId === dockedMatchId) dockMatch(null);
  }, [dockedMatchId, activeMode, activeOnlineMatchId, dockMatch]);
  // While away, check now and then that the game is still being played; a finished game drops the pill.
  const dockCheckedAt = useRef(0);
  useEffect(() => {
    if (!dockedMatchId || Date.now() - dockCheckedAt.current < 30_000) return;
    dockCheckedAt.current = Date.now();
    const id = dockedMatchId;
    void verifyOnlineMatchExists(id).then(session => {
      if (!session || !isMatchParticipant(session, user?.uid)) dockMatch(null);
    }).catch(() => { /* offline: keep the pill, the check runs again later */ });
  }, [dockedMatchId, activeMode, user?.uid, dockMatch]);
  const returnToDockedMatch = () => {
    const id = dockedMatchId;
    if (!id) return;
    void verifyOnlineMatchExists(id).then(session => {
      if (session && isMatchParticipant(session, user?.uid)) {
        closeTransientUi();
        setIsSpectatingOnlineMatch(false);
        setActiveOnlineMatchId(id);
        setActiveMode('online_match');
      } else {
        dockMatch(null);
        toast.info(t('routing.matchUnavailable', 'That match has ended or is no longer available.'));
      }
    }).catch(() => toast.error(t('returnToGame.offline', 'Could not reach the game. Check your connection and try again.')));
  };

  // Each clock belongs to a colour; in a bot game the side that is not the player's is the bot.
  const handleNavSelect = (id: NavId) => {
    if (id === 'friends') {
      openFriends();
      return;
    }
    const modes: Record<Exclude<NavId, 'friends'>, GameMode> = {
      home: 'home',
      watch: 'watch',
      play: 'multiplayer',
      puzzles: 'puzzle',
      analysis: 'analysis',
      learn: 'academy',
      shop: 'shop',
      tournaments: 'tournament',
      profile: 'profile_page',
    };
    goToMode(modes[id]);
  };
  const activeNavId = navIdForMode(activeMode, isSpectatingOnlineMatch);
  // Parts of the app the team switched off (Command Center → Global Controls).
  const platform = usePlatform();
  const modeOff = isModeDisabled(platform, activeMode);
  const focusedGame = activeMode === 'online_match' && !isSpectatingOnlineMatch && !!activeOnlineMatchId;
  const hiddenNav = (['puzzles', 'analysis', 'learn', 'tournaments', 'friends'] as const)
    .filter(id => platform.panels[id as PanelId] === false) as NavId[];
  // Chain locks (Command Center → Chain Security): locked parts stay in the menus with chains on
  // them, and open to a "locked" screen for everyone the owner has not given access. A game
  // already being played online is not cut off.
  const locks = useLocks();
  const lockBlock = activeMode === 'online_match' || activeMode === 'login' ? null : locks.blocking(activeMode);
  const lockOf = (id: NavId) => locks.view(id);
  const modeLock = (mode: GameMode) => {
    const views = targetsForMode(mode).map(tg => locks.view(tg.id));
    return views.includes('locked') ? 'locked' : views.includes('unlocked-for-you') ? 'unlocked-for-you' : 'open';
  };
  function openFriends() {
    if (!locks.canOpen('friends')) {
      toast.error(t('locks.friendsLocked', 'Friends is locked by an admin.'));
      return;
    }
    setIsFriendsModalOpen(true);
  }

  const renderClock = (color: PieceColor, detail?: React.ReactNode) => {
    const isWhite = color === 'w';
    const isBot = activeMode === 'ai' && color !== playerColor;
    const isPlayer = activeMode === 'ai' && color === playerColor;
    return (
      <ChessClock
        timeSeconds={isWhite ? whiteTime : blackTime}
        totalTimeSeconds={timeControl.initialSeconds}
        isActive={isClockRunning && game.turn() === color}
        isWhite={isWhite}
        playerName={isBot ? currentBot.name : isPlayer ? t('players.you', 'Player (You)') : isWhite ? t('players.white', 'White Player') : t('players.black', 'Black Player')}
        playerTitle={isBot ? currentBot.title : undefined}
        // Bots show a monogram in the player bar (their emoji stays in the bot picker)
        avatar={isBot ? currentBot.name.charAt(0).toUpperCase() : isWhite ? '♔' : '♚'}
        elo={isBot ? currentBot.elo : playerRating}
        {...(isPlayer ? playerRecord : {})}
        isUnlimited={timeControl.category === 'unlimited'}
        detail={detail}
      />
    );
  };

  // Searched evaluation of each position (White's view, in pawns), cached by FEN.
  const searchedEvalRef = useRef<Map<string, { pawns: number; mate: number | null }>>(new Map());
  const [evalMate, setEvalMate] = useState<number | null>(null);
  const [coachReview, setCoachReview] = useState<CoachReviewRequest | null>(null);
  const [autoCoachReview, setAutoCoachReview] = useState(false);

  // After every move, a short engine search gives the real evaluation for the eval bar
  // and header, and labels the move by how much it lost compared with the best move.
  useEffect(() => {
    if (activeMode !== 'ai' && activeMode !== 'pass_and_play') return;
    let cancelled = false;
    const evalOf = async (fen: string) => {
      const cached = searchedEvalRef.current.get(fen);
      if (cached) return cached;
      const probe = new Chess(fen);
      if (probe.isCheckmate()) return { pawns: probe.turn() === 'w' ? -100 : 100, mate: 0 };
      if (probe.isDraw()) return { pawns: 0, mate: null };
      const res = await engine.search({ fen }, { timeMs: 350, depth: 14 });
      const whiteToMove = probe.turn() === 'w';
      const mate = res.mateIn === null ? null : whiteToMove ? res.mateIn : -res.mateIn;
      const value = { pawns: mate !== null ? Math.sign(mate) * 50 : res.scoreWhite / 100, mate };
      searchedEvalRef.current.set(fen, value);
      return value;
    };
    (async () => {
      try {
        const n = moveLogs.length;
        const cur = await evalOf(game.fen());
        if (cancelled) return;
        setEvalScore(cur.pawns);
        setEvalMate(cur.mate);
        if (n === 0) return;
        const last = moveLogs[n - 1];
        const prevFen = n >= 2 ? moveLogs[n - 2].fen : (game.getHeaders().FEN || new Chess().fen());
        const prev = await evalOf(prevFen);
        if (cancelled) return;
        const classification = classifyMove(prev.pawns, cur.pawns, last.color === 'w', {
          isCapture: !!last.captured,
          isCheckmate: last.san.endsWith('#')
        });
        setMoveLogs(logs => (logs.length === n && logs[n - 1].fen === last.fen
          ? logs.map((l, i) => (i === n - 1 ? { ...l, evaluation: cur.pawns, classification } : l))
          : logs));
      } catch {
        // Engine unavailable: keep the static score.
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveLogs.length, activeMode]);

  // PGN for copying, saving and the result screen, with real player names and result.
  const exportPgn = React.useMemo(() => {
    const you = authProfile?.displayName || 'Player';
    const bot = currentBot.name;
    const white = activeMode === 'ai' ? (playerColor === 'w' ? you : bot) : 'White';
    const black = activeMode === 'ai' ? (playerColor === 'w' ? bot : you) : 'Black';
    const result = !gameResult ? '*' : gameResult.winner === 'w' ? '1-0' : gameResult.winner === 'b' ? '0-1' : '1/2-1/2';
    return pgnWithHeaders(game, { white, black, result, event: activeMode === 'ai' ? `Game against ${bot}` : 'Casual game' });
  }, [game, gameResult, activeMode, playerColor, currentBot.name, authProfile?.displayName]);

  useEffect(() => {
    if (moveLogs.length === 0) gameStartedAtRef.current = null;
    else if (gameStartedAtRef.current === null) gameStartedAtRef.current = Date.now();
  }, [moveLogs.length]);

  useEffect(() => {
    setGameDurationSeconds(gameResult && gameStartedAtRef.current !== null ? (Date.now() - gameStartedAtRef.current) / 1000 : null);
  }, [gameResult]);

  // ---- Unfinished local games survive a refresh -------------------------------
  // The moves, clocks, bot, colour and time control of a game in progress are kept
  // in this tab's sessionStorage (no account data). A finished or new game clears it.
  const clockRef = useRef({ white: whiteTime, black: blackTime });
  clockRef.current = { white: whiteTime, black: blackTime };
  const snapshotLocalGame = useCallback((): SavedLocalGame | null => {
    if (activeMode !== 'ai' && activeMode !== 'pass_and_play') return null;
    if (moveLogs.length === 0 || gameResult || isJudgmentModalOpen) return null;
    return {
      v: 1, mode: activeMode, botId: currentBot.id, timeControl, playerColor,
      moves: moveLogs.map(m => ({ from: m.from, to: m.to, ...(m.promotion ? { promotion: m.promotion } : {}) })),
      whiteTime: Math.max(0, Math.round(clockRef.current.white)), blackTime: Math.max(0, Math.round(clockRef.current.black)),
      savedAt: Date.now(),
    };
  }, [activeMode, moveLogs, gameResult, isJudgmentModalOpen, currentBot.id, timeControl, playerColor]);
  useEffect(() => {
    if (resumeOffer) return; // an earlier game is waiting for the player's answer: keep it
    if (activeMode !== 'ai' && activeMode !== 'pass_and_play') return;
    const snap = snapshotLocalGame();
    if (snap) storeLocalGame(snap); else clearLocalGame();
  }, [snapshotLocalGame, activeMode, resumeOffer]);
  useEffect(() => {
    // Clocks tick between moves: write the latest times when the page goes away.
    const flush = () => { if (!resumeOffer) { const snap = snapshotLocalGame(); if (snap) storeLocalGame(snap); } };
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', onVisibility); };
  }, [snapshotLocalGame, resumeOffer]);

  const resumeLocalGame = useCallback((saved: SavedLocalGame) => {
    const replay = replayMoves(saved.moves);
    setResumeOffer(null);
    if (!replay) { clearLocalGame(); return; }
    const bot = BOT_PROFILES.find(b => b.id === saved.botId) ?? currentBot;
    chessEvents.reset();
    chessEvents.silence('app', replay.game);
    resultRecordedRef.current = false;
    setActiveMode(saved.mode);
    setCurrentBot(bot);
    setPlayerColor(saved.playerColor);
    setTimeControl(saved.timeControl);
    setGame(replay.game);
    setMoveLogs(replay.logs);
    setRedoStack([]);
    setViewingMoveIndex(-1);
    const last = replay.logs[replay.logs.length - 1];
    setLastMove(last ? { from: last.from, to: last.to } : null);
    setEvalScore(evaluateBoard(replay.game));
    setGameResult(null);
    setPendingCheckmateResult(null);
    setIsJudgmentModalOpen(false);
    setWhiteTime(saved.whiteTime);
    setBlackTime(saved.blackTime);
    // The player chose to continue, so the clock of the side to move runs again.
    setIsClockRunning(saved.timeControl.category !== 'unlimited');
  }, [currentBot]);
  const discardLocalGame = useCallback(() => {
    clearLocalGame();
    setResumeOffer(null);
  }, []);

  // The local game kept in memory while the player looks at other screens.
  const lastLocalModeRef = useRef<'ai' | 'pass_and_play'>('ai');
  if (activeMode === 'ai' || activeMode === 'pass_and_play') lastLocalModeRef.current = activeMode;
  const inMemoryGameOn = moveLogs.length > 0 && !gameResult && !isJudgmentModalOpen;
  const resumableGame = resumeOffer
    ? { mode: resumeOffer.mode, opponent: resumeOffer.mode === 'ai' ? (BOT_PROFILES.find(b => b.id === resumeOffer.botId)?.name ?? currentBot.name) : t('resume.localOpponent', 'a friend'), moves: resumeOffer.moves.length }
    : inMemoryGameOn
      ? { mode: lastLocalModeRef.current, opponent: lastLocalModeRef.current === 'ai' ? currentBot.name : t('resume.localOpponent', 'a friend'), moves: moveLogs.length }
      : null;
  // Play vs AI: back to a game in progress (or the offer to resume one), otherwise choose a bot.
  const handlePlayAi = useCallback(() => {
    if (resumeOffer) { setActiveMode(resumeOffer.mode); return; }
    if (inMemoryGameOn) { setActiveMode(lastLocalModeRef.current); return; }
    setActiveMode('ai');
    setIsNewGameModalOpen(true);
  }, [resumeOffer, inMemoryGameOn]);

  // Records wins, losses and draws against the bot. Checkmates the player delivers are
  // recorded by the Execute judgment instead, which sets resultRecordedRef first.
  useEffect(() => {
    if (!gameResult) {
      resultRecordedRef.current = false;
      return;
    }
    if (activeMode !== 'ai' || resultRecordedRef.current || moveLogs.length < 2) return;
    resultRecordedRef.current = true;
    const score = gameResult.winner === playerColor ? 1 : gameResult.winner === 'w' || gameResult.winner === 'b' ? 0 : 0.5;
    // How it ended matters: the bot's checkmate is an Execute, a resignation or flag less so.
    const outcome = botGameOutcome(score, endingFromReason(gameResult.reason));
    lastEloDeltaRef.current = outcome.elo;
    updateRespectMetrics(resultMetrics(score, outcome));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameResult]);

  // Feeds the bot and pass-and-play games to the cinematic event system. Declared after the
  // rating effect so a result's animation carries the rating change just recorded for it.
  const gameFeedOn = activeMode === 'ai' || activeMode === 'pass_and_play';
  const resultPanelReady = useChessEventFeed('app', game, game.fen(), {
    enabled: gameFeedOn,
    result: gameFeedOn && !isJudgmentModalOpen ? gameResult : null,
    context: () => ({
      pov: activeMode === 'ai' ? playerColor : null,
      names: activeMode === 'ai'
        ? { [playerColor]: authProfile?.displayName || 'You', [playerColor === 'w' ? 'b' : 'w']: currentBot.name }
        : { w: 'White', b: 'Black' },
      ratingChange: activeMode === 'ai' && resultRecordedRef.current ? { delta: lastEloDeltaRef.current } : null,
    }),
  });

  const handleExecuteJudgment = () => {
    setIsJudgmentModalOpen(false);
    const updated = recordVictory(respectProfile);
    setRespectProfile(updated);
    // Pass-and-play is two people on one device, so only games against the bot count toward ranked stats.
    resultRecordedRef.current = true;
    const outcome = botGameOutcome(1, 'execute');
    lastEloDeltaRef.current = activeMode === 'ai' ? outcome.elo : 0;
    updateRespectMetrics(activeMode === 'ai' ? resultMetrics(1, outcome) : { executions: 1 });
    if (pendingCheckmateResult) setGameResult({ ...pendingCheckmateResult, reason: 'by checkmate (executed)' });
  };

  const handleMercyJudgment = () => {
    setIsJudgmentModalOpen(false);
    const updated = recordMercy(respectProfile);
    setRespectProfile(updated);
    // Spare ends the game as a win too: a smaller rating change for both sides and more Respect.
    // Pass-and-play is two people on one device, so it only counts the mercy.
    resultRecordedRef.current = true;
    const outcome = botGameOutcome(1, 'spare');
    lastEloDeltaRef.current = activeMode === 'ai' ? outcome.elo : 0;
    updateRespectMetrics(activeMode === 'ai' ? resultMetrics(1, outcome) : { merciesGranted: 1 });
    if (pendingCheckmateResult) setGameResult({ ...pendingCheckmateResult, reason: 'by checkmate (spared)' });
    setPendingCheckmateResult(null);
  };


  useEffect(() => {
    if (!gameResult) return;
    // Keep the finished bot game so the coach can review it.
    if (activeMode === 'ai' && game.history().length > 0) {
      setCoachReview({
        id: `${Date.now()}`,
        startFen: game.getHeaders().FEN || new Chess().fen(),
        moves: game.history(),
        playerColor,
        opponent: currentBot.name,
      });
      setAutoCoachReview(false);
    }
    try {
      const isWin = gameResult.winner === playerColor;
      const isDraw = gameResult.winner === 'draw';
      const resultType = isWin ? 'win' : isDraw ? 'draw' : 'loss';
      logCompletedGame({
        userId: user?.uid, mode: activeMode, opponentName: activeMode === 'ai' ? currentBot.name : 'Opponent Player',
        opponentAvatar: activeMode === 'ai' ? currentBot.avatar : '♚', opponentElo: activeMode === 'ai' ? currentBot.elo : 800,
        playerColor, result: resultType, reason: gameResult.reason, movesCount: moveLogs.length,
        timeControlName: timeControl.name, pgn: exportPgn, finalFen: game.fen(),
        respectChange: 0, eloChange: activeMode === 'ai' ? lastEloDeltaRef.current : 0,
        ...(activeMode === 'ai' ? { practice: true } : {}),
      });
    } catch (e) { console.warn(e); }
  }, [gameResult]);

  const capturedMaterial = getCapturedMaterial(displayGame);
  const openingInfo: OpeningInfo | null = detectOpening(moveLogs.map(l => l.san));
  const isBoardFlipped = activeMode === 'pass_and_play'
    ? (settings.whiteBottom ? false : (settings.flipBoard || game.turn() === 'b'))
    : (settings.whiteBottom ? playerColor === 'b' : (settings.flipBoard || playerColor === 'b'));

  return (
    <div id="app-root-container" className="min-h-screen flex flex-col relative overflow-x-clip font-jakarta text-white selection:bg-[#FFD700]/30 selection:text-white">
      {hintMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-top-2 duration-300">
          <div className="flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-black/90 border border-[#F5C453] text-[#F5C453] text-xs font-bold shadow-2xl backdrop-blur-xl">
            <Lightbulb className="w-4 h-4 flex-shrink-0" aria-hidden />
            <span role="status">{hintMessage}</span>
            <GlassButton onClick={() => setHintMessage(null)} variant="ghost" size="sm" className="!px-2 !py-1 ml-2 text-xs" ariaLabel="Dismiss hint"><X className="w-3.5 h-3.5" aria-hidden /></GlassButton>
          </div>
        </div>
      )}

      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        activeMode={activeMode}
        onSelectMode={mode => guardLeave(() => {
          if (activeMode === 'online_match') setActiveOnlineMatchId(null);
          setActiveMode(mode);
        })}
        onOpenFriends={openFriends}
        onOpenWorldwideMatch={() => setIsWorldwideMatchModalOpen(true)}
        onOpenLeaderboard={() => goToMode('leaderboard')}
        onOpenThemes={openThemes}
        themesLocked={gameUnderway}
        onOpenSettings={() => { setSettingsTab('gameplay'); setIsSettingsModalOpen(true); }}
        onOpenAbout={() => setIsAboutUsModalOpen(true)}
        onOpenPro={() => setIsProModalOpen(true)}
        onOpenProfile={() => goToMode('profile_page')}
        currentThemeName={settings.pieceTheme}
      />

      <AmbientBackground />
      <Header onToggleSidebar={() => setIsSidebarOpen(prev => !prev)} isSidebarOpen={isSidebarOpen} onOpenProfile={() => goToMode('profile_page')} onOpenLogin={() => goToMode('login')} onOpenPro={() => setIsProModalOpen(true)} onOpenShop={() => goToMode('shop')} showKuro={activeMode === 'shop' || activeMode === 'academy'} respectProfile={respectProfile}
        evaluation={activeMode === 'ai' || activeMode === 'pass_and_play' ? evalScore : null}
        mateIn={activeMode === 'ai' || activeMode === 'pass_and_play' ? evalMate : null}
        resultLabel={(activeMode === 'ai' || activeMode === 'pass_and_play') && gameResult ? (gameResult.winner === 'w' ? '1-0' : gameResult.winner === 'b' ? '0-1' : '½-½') : null}
        />
      <AppRail
        active={activeNavId}
        onSelect={handleNavSelect}
        hidden={hiddenNav}
        lockOf={lockOf}
        modeLock={modeLock}
        mode={activeMode}
        onSelectMode={goToMode}
        compact={railCompact}
        onToggleCompact={() => { const next = !railCompact; setRailPref(next); writeRailPreference(next); }}
        onOpenSettings={() => { setSettingsTab('gameplay'); setIsSettingsModalOpen(true); }}
        onOpenThemes={openThemes}
        themesLocked={gameUnderway}
        onOpenMore={() => setIsSidebarOpen(true)}
      />

      {SCENERY_MODES.has(activeMode) && <Scenery />}
      <main data-rail={railCompact ? 'compact' : 'wide'} className={`flex-1 flex flex-col justify-start overflow-x-clip relative w-full lg:w-auto short-land:w-auto min-h-0 ${focusedGame ? 'pb-[env(safe-area-inset-bottom)]' : 'pb-[calc(56px+env(safe-area-inset-bottom))]'} lg:pb-0 short-land:pb-0 lg:ms-[68px] short-land:ms-[68px] ${railCompact ? '' : 'xl:ms-[232px]'} transition-[margin] duration-200`}>
        <NewsStrip atBoard={onGameScreen} />
        <Suspense fallback={<ViewFallback variant={skeletonFor(activeMode)} />}>
        <AnimatePresence mode="wait" initial={false}>
          {modeOff ? (
            <motion.div key="feature-off" className="w-full flex-1 flex items-center justify-center p-6" data-feature-off={activeMode}>
              <div role="status" className="max-w-md text-center p-6 rounded-2xl border border-[var(--ds-border,rgba(255,255,255,0.1))] bg-[var(--ds-elevated,rgba(255,255,255,0.03))]">
                <h2 className="text-lg font-semibold mb-2">This part of Cheskys is switched off for now</h2>
                <p className="text-sm text-[var(--ds-text-2,rgba(255,255,255,0.7))] mb-4">The team has paused it. Your progress and data are kept. Other parts of Cheskys work as usual.</p>
                {activeMode !== 'profile_page' && <button type="button" className="px-4 py-2 rounded-xl bg-[var(--ds-accent,#0a84ff)] text-white text-sm font-semibold" onClick={() => setActiveMode('profile_page')}>Go to your profile</button>}
              </div>
            </motion.div>
          ) : lockBlock && locks.loading ? (
            <motion.div key="lock-check" className="w-full h-full" aria-busy="true">
              <ViewFallback variant={skeletonFor(activeMode)} />
            </motion.div>
          ) : lockBlock ? (
            <motion.div key={`locked-${lockBlock.id}`} className="w-full flex-1">
              <LockedScreen target={lockBlock} note={locks.config.targets[lockBlock.id]?.note} onHome={() => setActiveMode('home')} />
            </motion.div>
          ) : matchToRestore ? (
            <motion.div key="match-restore" className="w-full h-full" aria-busy="true">
              <ViewFallback variant="match" />
            </motion.div>
          ) : activeMode === 'home' ? (
            <motion.div key="home" className="w-full">
              <HomeDashboard
                pieceTheme={settings.pieceTheme}
                resumable={resumableGame}
                onNavigate={mode => setActiveMode(mode)}
                onPlayAi={handlePlayAi}
                onOpenFriends={openFriends}
                onOpenLogin={() => setActiveMode('login')}
                onOpenGame={log => openInAnalysis(log.pgn, log.finalFen)}
              />
            </motion.div>
          ) : activeMode === 'login' ? (
            <motion.div key="login" className="w-full">
              <LoginPage onSuccess={() => goHomeReplacing()} onCancel={() => setActiveMode('home')} onNavigateHome={() => setActiveMode('home')} />
            </motion.div>
          ) : activeMode === 'profile_page' ? (
            <motion.div key="profile" className="w-full">
              {viewedPlayer && viewedPlayer !== user?.uid && !(authProfile?.username && viewedPlayer === `@${authProfile.username}`) ? (
                <PublicProfilePage
                  key={viewedPlayer}
                  profileKey={viewedPlayer}
                  onBack={() => window.history.length > 1 ? window.history.back() : goToMode('home')}
                  onOpenOwnProfile={() => setViewedPlayer(null)}
                  onSignIn={() => setActiveMode('login')}
                  onOpenFriends={openFriends}
                  onAnalyzeGame={(pgn, fen) => openInAnalysis(pgn, fen)}
                />
              ) : (
              <UserProfilePage onChallenge={() => { setActiveMode('ai'); setIsNewGameModalOpen(true); }} onAnalyzeGame={(pgn, fen) => openInAnalysis(pgn, fen)} onNavigateHome={() => setActiveMode('home')} onOpenFriends={openFriends} onEditProfileModal={() => setIsProfileModalOpen(true)} />
              )}
            </motion.div>
          ) : activeMode === 'online_match' && activeOnlineMatchId ? (
            <motion.div key="online-match-view" className="w-full h-full">
              <OnlineMatchView
                matchId={activeOnlineMatchId}
                settings={settings}
                isSpectatorMode={isSpectatingOnlineMatch}
                onLiveChange={setIsPlayingLiveMatch}
                onClose={() => {
                  setActiveOnlineMatchId(null);
                  setIsSpectatingOnlineMatch(false);
                  setActiveMode('multiplayer');
                }}
              />
            </motion.div>
          ) : (activeMode === 'multiplayer' || activeMode === 'tournament' || activeMode === 'watch' || (activeMode === 'online_match' && !activeOnlineMatchId)) ? (
            <motion.div key={activeMode === 'tournament' ? 'tournament-lobby' : activeMode === 'watch' ? 'watch-lobby' : 'multiplayer-lobby'} className="w-full h-full">
              <MultiplayerLobbyView
                onPlayBot={() => goToMode('ai')}
                settings={settings}
                initialTab={activeMode === 'tournament' ? 'tournaments' : activeMode === 'watch' ? 'spectate' : 'quick'}
                onStartMatch={matchId => {
                  setActiveOnlineMatchId(matchId);
                  setIsSpectatingOnlineMatch(false);
                  setActiveMode('online_match');
                }}
                onSpectateMatch={matchId => {
                  setActiveOnlineMatchId(matchId);
                  setIsSpectatingOnlineMatch(true);
                  setActiveMode('online_match');
                }}
                onOpenWorldwideModal={() => setIsWorldwideMatchModalOpen(true)}
              />
            </motion.div>
          ) : activeMode === 'private_room' ? (
            <motion.div key="private-room-view" className="w-full h-full">
              <PrivateRoom onStartMatch={matchId => { setActiveOnlineMatchId(matchId); setActiveMode('online_match'); }} onNavigateHome={() => setActiveMode('home')} />
            </motion.div>
          ) : activeMode === 'authoring' ? (
            <motion.div key="authoring-view" className="w-full h-full">
              <AuthoringView settings={settings} onOpenAnalysisWithFen={fen => { try { const g = new Chess(fen); setGame(g); setActiveMode('analysis'); } catch {} }} />
            </motion.div>
          ) : activeMode === 'logging' ? (
            <motion.div key="logging-view" className="w-full h-full">
              <LoggingView settings={settings} onOpenAnalysisWithFen={fen => { try { const g = new Chess(fen); setGame(g); setActiveMode('analysis'); } catch {} }} />
            </motion.div>
          ) : activeMode === 'database' ? (
            <motion.div key="database-view" className="w-full h-full">
              {canUseDatabase ? (
                <DatabaseView onClose={() => setActiveMode('home')} />
              ) : authLoading ? (
                <ViewFallback variant={skeletonFor(activeMode)} />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-6" data-testid="database-restricted">
                  <div role="status" className="max-w-md text-center p-6 rounded-2xl border border-[var(--ds-border,rgba(255,255,255,0.1))] bg-[var(--ds-elevated,rgba(255,255,255,0.03))]">
                    <h2 className="text-lg font-semibold mb-2">The game database is for the Cheskys team</h2>
                    <p className="text-sm text-[var(--ds-text-2,rgba(255,255,255,0.7))] mb-4">Sign in with a team account to open it. Your own games are in your profile.</p>
                    <button type="button" className="px-4 py-2 rounded-xl bg-[var(--ds-accent,#0a84ff)] text-[var(--ds-on-accent,#fff)] text-sm font-semibold" onClick={() => setActiveMode('home')}>Go to Home</button>
                  </div>
                </div>
              )}
            </motion.div>
          ) : activeMode === 'leaderboard' ? (
            <motion.div key="leaderboard-view" className="w-full h-full">
              <WorldwideLeaderboardView onOpenChat={friend => setActiveChatFriend(friend)} />
            </motion.div>
          ) : activeMode === 'dev_panel' ? (
            <motion.div key="dev-panel" className="w-full h-full">
              <DevPanel onClose={() => setActiveMode('home')} onNavigate={mode => setActiveMode(mode as GameMode)} />
            </motion.div>
          ) : activeMode === 'daily_puzzle' ? (
            <motion.div key="daily-puzzle-view" className="w-full h-full">
              <DailyPuzzleView settings={settings} onNavigateMode={() => setActiveMode('home')} />
            </motion.div>
          ) : activeMode === 'puzzle' ? (
            <motion.div key="puzzle-mode" className="w-full h-full">
              <PuzzleMode settings={settings} onOpenRace={() => setActiveMode('puzzle_race')} />
            </motion.div>
          ) : activeMode === 'puzzle_race' ? (
            <motion.div key="puzzle-race" className="w-full h-full">
              <PuzzleRace settings={settings} />
            </motion.div>
          ) : activeMode === 'puzzle_practice' ? (
            <motion.div key="puzzle-practice" className="w-full h-full">
              <PuzzlePractice settings={settings} onNavigateHome={() => setActiveMode('home')} />
            </motion.div>
          ) : activeMode === 'analysis' ? (
            <motion.div key={`analysis-panel-${analysisSeed?.key ?? 0}`} className="w-full h-full">
              <AnalysisPanel settings={settings} onUpdateSettings={updates => setSettings(s => ({ ...s, ...updates }))} initialPgn={analysisSeed?.pgn} initialFen={analysisSeed?.fen} />
            </motion.div>
          ) : activeMode === 'coach' ? (
            <motion.div key="coach-panel" className="w-full h-full">
              <CoachPanel settings={settings} onUpdateSettings={updates => setSettings(s => ({ ...s, ...updates }))} reviewGame={coachReview} autoReview={autoCoachReview} onOpenAcademy={() => goToMode('academy')} />
            </motion.div>
          ) : activeMode === 'academy' ? (
            <motion.div key="academy-view" className="w-full h-full">
              <AcademyView settings={settings} onOpenCoach={() => goToMode('coach')} onOpenShop={() => goToMode('shop')} />
            </motion.div>
          ) : activeMode === 'shop' ? (
            <motion.div key="shop-view" className="w-full h-full">
              <ShopView settings={settings} onUpdateSettings={updates => setSettings(s => ({ ...s, ...updates }))} onOpenPro={() => setIsProModalOpen(true)} onNavigate={where => goToMode(where)} />
            </motion.div>
          ) : activeMode === 'themes' ? (
            <motion.div key="themes-view" className="w-full">
              <ThemesRoom
                onBackToGame={dockedMatchId ? returnToDockedMatch : localGameUnderway ? handlePlayAi : undefined}
                onEndGame={!dockedMatchId && localGameUnderway ? endLocalGame : undefined}
                onPlay={() => goToMode('multiplayer')}
                onOpenShop={() => goToMode('shop')}
              />
            </motion.div>
          ) : (
            <motion.div key="local-game-view" className="match-grid w-full max-w-[1400px] mx-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-5 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)] short-land:grid-cols-[auto_minmax(0,1fr)] short-land:py-2 gap-4 lg:gap-8 items-start justify-center relative z-10">
              <section aria-label="Game board" className="match-board flex flex-col items-center relative min-w-0">
                {/* The board is sized to the viewport so both player rows stay on screen */}
                <div className={`w-full max-w-[min(760px,max(250px,calc(100svh-400px)))] sm:max-w-[min(760px,calc(100svh-310px))] ${settings.boardView === '3d' ? 'lg:max-w-[min(980px,calc((100svh-280px)*1.25))]' : 'lg:max-w-[min(760px,calc(100svh-190px))]'} grid grid-cols-[auto_1fr] gap-x-2 sm:gap-x-3 gap-y-2 items-stretch short-land:w-auto short-land:max-w-none short-land:grid-cols-[auto_max(240px,calc(100svh-90px))_clamp(92px,16vw,130px)] ${settings.boardView === '3d' ? 'short-land:grid-rows-[auto_auto_1fr]' : 'short-land:grid-rows-[auto_1fr_auto]'}`}>
                  <div className="col-start-2 min-w-0 short-land:col-start-3 short-land:row-start-1">
                    {renderClock(isBoardFlipped ? 'w' : 'b', (
                      <>
                        <CapturedPieces pieces={isBoardFlipped ? capturedMaterial.capturedByBlack : capturedMaterial.capturedByWhite} pieceTheme={settings.pieceTheme} colorOfCapturedPieces={isBoardFlipped ? 'w' : 'b'} materialAdvantage={isBoardFlipped ? (capturedMaterial.materialDifference < 0 ? Math.abs(capturedMaterial.materialDifference) : 0) : (capturedMaterial.materialDifference > 0 ? capturedMaterial.materialDifference : 0)} />
                        {isAiThinking && (isBoardFlipped ? 'w' : 'b') !== playerColor && (
                          <span role="status" className="flex items-center gap-1.5 text-[12px] text-[var(--ds-text-2,var(--secondary-accent))]"><span className="w-1.5 h-1.5 rounded-full bg-[var(--ds-accent,var(--secondary-accent))] animate-pulse" />{t('board.thinking', 'Thinking…')}</span>
                        )}
                      </>
                    ))}
                  </div>
                  {settings.showEvalBar && settings.boardView !== '3d' && (
                    <div className="col-start-1 row-start-2 flex short-land:row-start-1 short-land:row-span-3">
                      <div className="w-2.5 sm:w-3 h-full overflow-hidden rounded-full eval-bar-track"><EvalBar score={evalScore} isFlipped={isBoardFlipped} mateIn={activeMode === 'ai' || activeMode === 'pass_and_play' ? evalMate : null} /></div>
                    </div>
                  )}
                  <div className="col-start-2 row-start-2 flex justify-center min-w-0 short-land:row-start-1 short-land:row-span-3">
                    <div className="relative group w-full glass-platform board-stage">
                      <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 w-[90%] h-6 bg-black/40 blur-2xl rounded-full pointer-events-none" />
                      <div className="absolute inset-0 z-[5] pointer-events-none rounded-[2rem] bg-gradient-to-tr from-[#FFD700]/10 via-transparent to-white/10 opacity-50" />
                      {settings.boardView === '3d' ? (
                        <Suspense fallback={<div className="w-full aspect-[4/3] rounded-[14px] ds-skeleton" aria-busy="true" />}>
                          <SpatialBoard game={displayGame} isFlipped={isBoardFlipped} boardTheme={settings.boardTheme} lastMove={shownLastMove} onMove={handleBoardMove} disabled={viewingMoveIndex !== -1 || isAiThinking || !!gameResult || isJudgmentModalOpen} showLegalMoves={settings.showLegalMoves} highlightLastMove={settings.highlightLastMove} planFor={planFor} arrows={warnArrow ?? (settings.showMoveArrows ? hintArrow : undefined)} onUnsupported={() => { setSettings(s => ({ ...s, boardView: '2d' })); toast.error('3D view needs WebGL, which this browser does not provide.'); }} />
                        </Suspense>
                      ) : (
                        <ChessBoard allowSpatial={false} game={displayGame} isFlipped={isBoardFlipped} boardTheme={settings.boardTheme} pieceTheme={settings.pieceTheme} whitePieceTheme={settings.whitePieceTheme} blackPieceTheme={settings.blackPieceTheme} showCoordinates={settings.showCoordinates} highlightLastMove={settings.highlightLastMove} showLegalMoves={settings.showLegalMoves} lastMove={shownLastMove} onMove={handleBoardMove} disabled={viewingMoveIndex !== -1 || isAiThinking || !!gameResult || isJudgmentModalOpen} showTerritory={settings.showTerritory} showWeather={settings.showWeather} planFor={planFor} arrows={warnArrow ?? (settings.showMoveArrows ? hintArrow : undefined)} />
                      )}
                    </div>
                  </div>
                  <div className="col-start-2 row-start-3 min-w-0 short-land:col-start-3 short-land:row-start-3">
                    {warned && <div className="mb-2 lg:hidden short-land:fixed short-land:inset-x-2 short-land:bottom-2 short-land:z-50 short-land:mb-0"><CoachWarning mistake={warned} onTakeBack={handleUndo} onPlayOn={() => setCoachStop(null)} /></div>}
                    {renderClock(isBoardFlipped ? 'b' : 'w', (
                      <>
                        <CapturedPieces pieces={isBoardFlipped ? capturedMaterial.capturedByWhite : capturedMaterial.capturedByBlack} pieceTheme={settings.pieceTheme} colorOfCapturedPieces={isBoardFlipped ? 'b' : 'w'} materialAdvantage={isBoardFlipped ? (capturedMaterial.materialDifference > 0 ? capturedMaterial.materialDifference : 0) : (capturedMaterial.materialDifference < 0 ? Math.abs(capturedMaterial.materialDifference) : 0)} />
                        {isAiThinking && (isBoardFlipped ? 'b' : 'w') !== playerColor && (
                          <span role="status" className="flex items-center gap-1.5 text-[12px] text-[var(--ds-text-2,#FFD700)]"><span className="w-1.5 h-1.5 rounded-full bg-[var(--ds-accent,#FFD700)] animate-pulse" />{t('board.thinking', 'Thinking…')}</span>
                        )}
                      </>
                    ))}
                  </div>
                </div>
              </section>
              <aside aria-label="Game panel" className="match-panel flex flex-col gap-4 w-full max-w-[760px] mx-auto lg:max-w-none min-w-0">
                {warned && <div className="hidden lg:block"><CoachWarning mistake={warned} onTakeBack={handleUndo} onPlayOn={() => setCoachStop(null)} /></div>}
                {moveLogs.length > 0 && (
                  <div className="order-0 px-1">
                    <MoveStepper ply={viewPly} total={moveLogs.length} onChange={setViewPly} />
                  </div>
                )}
                <div className="order-1 lg:order-2">
                  <GameControls onNewGame={() => setIsNewGameModalOpen(true)} onFlipBoard={() => setSettings(s => ({ ...s, flipBoard: !s.flipBoard }))} onUndo={handleUndo} onRedo={handleRedo} onResign={handleResign} onHint={handleGetHint} soundEnabled={settings.sound} onToggleSound={() => setSettings(s => ({ ...s, sound: !s.sound }))} canUndo={moveLogs.length > 0 && !gameResult && !isAiThinking && (activeMode as string) !== 'multiplayer' && (activeMode as string) !== 'puzzle' && (activeMode as string) !== 'online_match'} canRedo={redoStack.length > 0 && !gameResult && !isAiThinking && (activeMode as string) !== 'multiplayer' && (activeMode as string) !== 'puzzle' && (activeMode as string) !== 'online_match'} isAiMode={activeMode === 'ai'} onOpenShortcuts={() => setIsShortcutsModalOpen(true)} />
                </div>
                <div className="match-moves flex flex-col gap-4 h-full order-3">
                  <GlassCard className="flex-1 !rounded-[2rem] border-white/10 shadow-2xl overflow-hidden flex flex-col">
                    <h2 className="flex items-center gap-2 px-4 pt-3 pb-1 text-[13px] font-medium text-[var(--ds-text,#fff)] shrink-0">
                      <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                      {t('controls.moves', 'Moves')}
                    </h2>
                    <div className="flex-1 min-h-0 flex flex-col p-1">
                      <MoveHistory moveLogs={moveLogs} currentMoveIndex={viewingMoveIndex >= 0 ? viewingMoveIndex : viewingMoveIndex === -2 ? -1 : moveLogs.length - 1} onSelectMoveIndex={idx => { if (idx === moveLogs.length - 1) setViewingMoveIndex(-1); else setViewingMoveIndex(idx); }} openingInfo={openingInfo} pgn={exportPgn} fen={displayGame.fen()} />
                    </div>
                  </GlassCard>
                  <GlassCard className="p-4 !rounded-[2rem] border-white/10 shadow-2xl">
                    <StrategicVisionPanel settings={settings} withCoach={activeMode === 'ai'} onUpdateSettings={updates => setSettings(s => ({ ...s, ...updates }))} />
                  </GlassCard>
                </div>
                <div className="p-4 obsidian-panel flex items-center justify-between order-4">
                  <div className="flex items-center gap-3">
                    <div className="w-2.5 h-2.5 rounded-full bg-[var(--secondary-accent)]" />
                    <div className="flex flex-col">
                      <span className="text-[10px] font-black text-white uppercase tracking-widest leading-none">{activeMode === 'ai' ? `VS ${currentBot.name}` : 'Local Game'}</span>
                      <span className="text-[10px] font-mono text-[#94A3B8] mt-1">Game in progress</span>
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-[var(--app-bg)] border border-[var(--glass-border)] text-[10px] font-black text-[var(--ds-accent-ink,var(--secondary-accent))] uppercase tracking-tighter">{timeControl.name}</div>
                </div>
              </aside>
            </motion.div>
          )}
          </AnimatePresence>
        </Suspense>
      </main>

      {/* A live game has the whole phone screen; Leave and the menu are still there */}
      {!focusedGame && <AppTabBar active={activeNavId} onSelect={handleNavSelect} hidden={hiddenNav} lockOf={lockOf} onOpenMore={() => setIsSidebarOpen(true)} moreOpen={isSidebarOpen} />}
      {dockedMatchId && activeMode !== 'online_match' && !matchToRestore && <ReturnToGamePill onReturn={returnToDockedMatch} />}
      {pendingLeave && (
        <LeaveGameDialog
          onStay={() => setPendingLeave(null)}
          onLeave={() => { const go = pendingLeave; setPendingLeave(null); if (activeOnlineMatchId) dockMatch(activeOnlineMatchId); go(); }}
        />
      )}

      <AboutUsModal isOpen={isAboutUsModalOpen} onClose={() => setIsAboutUsModalOpen(false)} />
      {isProModalOpen && <ProModal isOpen={isProModalOpen} onClose={() => setIsProModalOpen(false)} onSignIn={() => setActiveMode('login')} />}
      <SystemBanners onSignIn={() => setActiveMode('login')} />
      {pendingPromotion && (
        <PromotionModal color={game.turn() as PieceColor} pieceTheme={settings.pieceTheme} onSelect={handlePromotionSelect} />
      )}
      <Suspense fallback={null}>
      {resumeOffer && moveLogs.length === 0 && (activeMode === 'ai' || activeMode === 'pass_and_play') && resumableGame && (
        <ResumeGamePrompt
          opponent={resumableGame.opponent}
          moves={resumableGame.moves}
          onResume={() => resumeLocalGame(resumeOffer)}
          onNewGame={() => { discardLocalGame(); setIsNewGameModalOpen(true); }}
        />
      )}
      {isJudgmentModalOpen && (
        <CheckmateJudgmentModal onExecute={handleExecuteJudgment} onMercy={handleMercyJudgment} onClose={() => { setIsJudgmentModalOpen(false); if (pendingCheckmateResult) setGameResult(pendingCheckmateResult); }} winnerName={activeMode === 'ai' ? undefined : pendingCheckmateResult?.winner === 'w' ? 'White' : 'Black'} opponentName={activeMode === 'ai' ? currentBot.name : pendingCheckmateResult?.winner === 'w' ? 'Black' : 'White'} eloGain={activeMode === 'ai' ? botGameOutcome(1, 'execute').elo : null} spareEloGain={activeMode === 'ai' ? botGameOutcome(1, 'spare').elo : null} ratingUnit={activeMode === 'ai' ? 'practice' : 'Elo'} />
      )}
      {gameResult && !isJudgmentModalOpen && resultPanelReady && (activeMode === 'ai' || activeMode === 'pass_and_play') && (
        <GameOverModal
          result={gameResult}
          pgn={exportPgn}
          onRematch={() => {
            handleStartGame({
              mode: activeMode,
              bot: currentBot,
              playerColor: playerColor === 'w' ? 'b' : 'w',
              timeControl: timeControl
            });
          }}
          onNewGame={() => { setGameResult(null); setIsNewGameModalOpen(true); }}
          onPracticePuzzles={() => { setGameResult(null); setActiveMode("puzzle_practice"); }}
          onAnalyze={() => { setGameResult(null); setActiveMode('analysis'); }}
          onReviewWithCoach={activeMode === 'ai' ? () => { setGameResult(null); setAutoCoachReview(true); setActiveMode('coach'); } : undefined}
          onClose={() => setGameResult(null)}
          playerColor={activeMode === 'ai' ? playerColor : null}
          plies={moveLogs.length}
          durationSeconds={gameDurationSeconds}
          ratingChange={activeMode === 'ai' && resultRecordedRef.current ? { delta: lastEloDeltaRef.current, practice: true } : null}
        />
      )}
      {isNewGameModalOpen && (
        <NewGameModal isOpen={isNewGameModalOpen} onClose={() => setIsNewGameModalOpen(false)} onStartGame={handleStartGame} onOpenWorldwideMatch={() => { setIsWorldwideMatchModalOpen(true); }} onOpenDailyPuzzle={() => { setIsNewGameModalOpen(false); setActiveMode('daily_puzzle'); }} />
      )}
      {isWorldwideMatchModalOpen && (
        <WorldwideMatchModal isOpen={isWorldwideMatchModalOpen} onClose={() => setIsWorldwideMatchModalOpen(false)} onMatchFound={matchId => { setIsWorldwideMatchModalOpen(false); setActiveOnlineMatchId(matchId); setActiveMode('online_match'); }} />
      )}
      {isSettingsModalOpen && (
        <SettingsModal isOpen={isSettingsModalOpen} initialTab={settingsTab} onClose={() => setIsSettingsModalOpen(false)} settings={settings} onUpdateSettings={newS => setSettings(prev => ({ ...prev, ...newS }))} onOpenThemes={() => { setIsSettingsModalOpen(false); openThemes(); }} onOpenAnalysisWithFen={fen => { try { const g = new Chess(fen); setGame(g); setIsSettingsModalOpen(false); setActiveMode('analysis'); } catch {} }} />
      )}
      {isLeaderboardModalOpen && (
        <LeaderboardModal profile={respectProfile} onClose={() => setIsLeaderboardModalOpen(false)} />
      )}
      {isProfileModalOpen && (
        <ProfileModal isOpen={isProfileModalOpen} onClose={() => setIsProfileModalOpen(false)} />
      )}
      {needsUsername && !usernamePromptDismissed && activeMode !== 'login' && (
        <Suspense fallback={null}><UsernamePrompt onClose={dismissUsernamePrompt} /></Suspense>
      )}
      {isFriendsModalOpen && (
        <FriendsModal isOpen={isFriendsModalOpen} initialSearch={friendSearchFromLink || undefined} onClose={() => { setIsFriendsModalOpen(false); setFriendSearchFromLink(''); }} onOpenChat={friend => { setIsFriendsModalOpen(false); setActiveChatFriend(friend); }} onChallengeFriend={friend => { setIsFriendsModalOpen(false); setActiveChatFriend(friend); }} />
      )}
      {activeChatFriend && (
        <FriendChatModal isOpen={!!activeChatFriend} onClose={() => setActiveChatFriend(null)} friend={activeChatFriend} onStartOnlineMatch={matchId => { setActiveChatFriend(null); setActiveOnlineMatchId(matchId); setActiveMode('online_match'); }} />
      )}
      {isShortcutsModalOpen && (
        <KeyboardShortcutsModal isOpen={isShortcutsModalOpen} onClose={() => setIsShortcutsModalOpen(false)} />
      )}
      </Suspense>
      {/* The fixed badge would sit on top of controls on the board screens. */}
      {activeMode !== 'ai' && activeMode !== 'pass_and_play' && activeMode !== 'authoring' && activeMode !== 'online_match' && (
        <Watermark onClick={() => setIsAboutUsModalOpen(true)} />
      )}
    </div>
  );
}
