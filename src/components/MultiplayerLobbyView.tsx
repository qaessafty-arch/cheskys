import { friendlyOnlineError } from '../system/errors';
import { EmojiText } from './EmojiText';
import { toast } from 'sonner';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import SideDot from './SideDot';
import { brandUrl } from '../brand/Brand';
import { KurdishFlag } from './KurdishFlag';
import { PanelContainer } from './PanelContainer';
import { 
  AppSettings, 
  TimeControl, 
  PieceColor, 
  OnlineMatchPlayer,
  OnlineMatchSession 
} from '../types/chess';
import { TIME_CONTROLS } from '../utils/chessEngine';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { 
  createOnlineMatch, 
  joinOnlineMatch,
  joinWorldwideMatchmaking,
  listenToOnlineMatchSession,
  listenToPublicOpenMatches,
  generateGameRoomCode,
  listenToUserCreatedRooms,
  cancelUserCreatedRoom,
  listenToActiveLiveMatches,
  UserCreatedRoomItem
} from '../services/onlineMatchService';
import { 
  listenToTournaments,
  createTournament,
  joinTournament,
  startMatch
} from '../services/tournamentService';
import { soundManager } from '../utils/audio';
import { getLocalPlayerUid } from '../utils/identity';
import { socketService } from '../utils/socket';
import { 
  Swords, 
  Globe, 
  Plus, 
  Users, 
  Clock, 
  Shield, 
  Crown, 
  Zap, 
  Copy, 
  Check, 
  Play, 
  ArrowRight, 
  Sparkles, 
  RefreshCw,
  Search,
  Trophy,
  DoorOpen,
  Trash2,
  ExternalLink,
  X,
  Eye,
  Radio,
  Flame,
  Activity
} from 'lucide-react';
import { Tournament, TournamentPlayer } from '../types/chess';
import { ModernWaitingRoom } from './multiplayer/ModernWaitingRoom';
import { LiveGamesList } from './multiplayer/LiveGamesList';
import { ModernGameCreationModal } from './multiplayer/ModernGameCreationModal';
import { copyText } from '../utils/clipboard';
import { useFalcon } from '../brand/useFalcon';

/** Shown first in Quick Match; the rest open under "More times". */
const COMMON_TIME_IDS = ['blitz-3-2', 'blitz-5-3', 'rapid-10', 'rapid-15-10'];
const QUICK_TIME_KEY = 'cheskys_quick_time';
const lastQuickTime = (): TimeControl => {
  let id: string | null = null;
  try { id = localStorage.getItem(QUICK_TIME_KEY); } catch { /* storage blocked: use the default */ }
  return TIME_CONTROLS.find(tc => tc.id === id) ?? TIME_CONTROLS.find(tc => tc.id === 'blitz-5-3')!;
};

interface MultiplayerLobbyViewProps {
  settings: AppSettings;
  onStartMatch: (matchId: string) => void;
  onSpectateMatch?: (matchId: string) => void;
  onOpenWorldwideModal?: () => void;
  /** Leaves the search for a game against the bot. */
  onPlayBot?: () => void;
  /** Tab to open on, e.g. 'tournaments' when arriving from the Tournaments link. */
  initialTab?: 'quick' | 'create' | 'join' | 'my_rooms' | 'open_challenges' | 'spectate' | 'tournaments';
}

export const MultiplayerLobbyView: React.FC<MultiplayerLobbyViewProps> = ({
  settings,
  onStartMatch,
  onSpectateMatch,
  onOpenWorldwideModal,
  onPlayBot,
  initialTab = 'quick'
}) => {
  const { profile, user } = useAuth();
  const { t, i18n } = useTranslation();
  const falcon = useFalcon();
  // "5 | 3" keeps its order in right-to-left languages, where it would read "3 | 5"; plain minutes and "Unlimited" are translated
  const tcLabel = (tc: { name: string; initialSeconds: number; incrementSeconds: number }) =>
    tc.initialSeconds === 0
      ? t('lobby.unlimited', 'Unlimited')
      : tc.incrementSeconds > 0
        ? (i18n.dir() === 'rtl' ? `\u2066${tc.name}\u2069` : tc.name)
        : t('lobby.minShort', { min: tc.initialSeconds / 60, defaultValue: '{{min}} min' });

  const [activeTab, setActiveTab] = useState<'quick' | 'create' | 'join' | 'my_rooms' | 'open_challenges' | 'spectate' | 'tournaments'>(initialTab);

  // Spectate Active Matches state
  const [activeLiveMatches, setActiveLiveMatches] = useState<OnlineMatchSession[]>([]);

  useEffect(() => {
    const unsub = listenToActiveLiveMatches(matches => {
      // Your own game is reached through "Return to game", not as a spectator.
      const me = user?.uid || getLocalPlayerUid();
      setActiveLiveMatches(matches.filter(m => m.whitePlayer?.uid !== me && m.blackPlayer?.uid !== me));
    });
    return () => {
      if (unsub) unsub();
    };
  }, [user?.uid]);

  const handleSpectate = useCallback((matchId: string) => {
    soundManager.playCapture();
    if (onSpectateMatch) {
      onSpectateMatch(matchId);
    } else {
      onStartMatch(matchId);
    }
  }, [onSpectateMatch, onStartMatch]);

  // Quick matchmaking
  const [isSearching, setIsSearching] = useState(false);
  const [searchTimer, setSearchTimer] = useState(0);
  const [searchStatus, setSearchStatus] = useState<{ key: 'lookingReal' | 'opponentFound'; name?: string } | null>(null);
  const cancelSearchRef = useRef<(() => void) | null>(null);
  const [selectedQuickTime, setSelectedQuickTime] = useState<TimeControl>(lastQuickTime);
  const [showAllTimes, setShowAllTimes] = useState(false);
  const commonTimes = TIME_CONTROLS.filter(tc => COMMON_TIME_IDS.includes(tc.id));
  const quickTimes = showAllTimes
    ? TIME_CONTROLS
    : commonTimes.includes(selectedQuickTime) ? commonTimes : [selectedQuickTime, ...commonTimes.slice(0, 3)];
  const chooseQuickTime = (tc: TimeControl) => {
    setSelectedQuickTime(tc);
    try { localStorage.setItem(QUICK_TIME_KEY, tc.id); } catch { /* storage blocked: kept for this visit */ }
  };

  // Create Room state
  const [selectedTimeControl, setSelectedTimeControl] = useState<TimeControl>(TIME_CONTROLS[5]);
  const [selectedSide, setSelectedSide] = useState<'w' | 'b' | 'random'>('random');
  // Private rooms are joined by code only; public ones are also listed in Open Games.
  const [roomVisibility, setRoomVisibility] = useState<'private' | 'public'>('private');
  const [isCreating, setIsCreating] = useState(false);
  const [createdMatchId, setCreatedMatchId] = useState<string | null>(null);
  const [opponentJoined, setOpponentJoined] = useState(false);
  const [pregeneratedCode, setPregeneratedCode] = useState<string>(() => generateGameRoomCode());
  const [copiedCode, setCopiedCode] = useState(false);
  const [showCreationModal, setShowCreationModal] = useState(false);

  // My Rooms state
  const [myRooms, setMyRooms] = useState<UserCreatedRoomItem[]>([]);
  const [copiedRoomCode, setCopiedRoomCode] = useState<string | null>(null);
  const [roomFilter, setRoomFilter] = useState<'all' | 'waiting' | 'in_progress' | 'completed'>('all');
  const [roomSearchQuery, setRoomSearchQuery] = useState('');
  const [isCancellingRoom, setIsCancellingRoom] = useState<string | null>(null);

  // Join Room state
  const [joinMatchId, setJoinMatchId] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Auto-transition host into match when opponent joins with the code
  useEffect(() => {
    if (!createdMatchId) return;
    const unsub = listenToOnlineMatchSession(createdMatchId, session => {
      if (
        session &&
        (session.status === 'in_progress' ||
          (session.guestId && session.guestId !== buildLocalPlayer().uid))
      ) {
        setOpponentJoined(true);
        soundManager.playMatchFound();
        // Brief delay before starting
        setTimeout(() => {
          onStartMatch(createdMatchId);
          setOpponentJoined(false);
        }, 1500);
      }
    });
    return () => {
      if (unsub) unsub();
    };
  }, [createdMatchId, onStartMatch]);

  // Open Public Matches from Firestore
  const [openMatches, setOpenMatches] = useState<OnlineMatchSession[]>([]);

  // Tournaments
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [showCreateTournament, setShowCreateTournament] = useState(false);
  const [tournamentName, setTournamentName] = useState('');
  const [tournamentMaxPlayers, setTournamentMaxPlayers] = useState<number>(4);
  const [expandedTournamentId, setExpandedTournamentId] = useState<string | null>(null);

  // Search countdown interval
  useEffect(() => {
    let interval: any;
    if (isSearching) {
      interval = setInterval(() => {
        setSearchTimer(prev => prev + 1);
      }, 1000);
    } else {
      setSearchTimer(0);
    }
    return () => clearInterval(interval);
  }, [isSearching]);

  // Cancel any pending matchmaking search when leaving the lobby
  useEffect(() => {
    return () => {
      cancelSearchRef.current?.();
      cancelSearchRef.current = null;
    };
  }, []);

  const buildLocalPlayer = useCallback((): OnlineMatchPlayer => {
    const uid = profile?.uid || user?.uid || getLocalPlayerUid();
    const player: OnlineMatchPlayer = {
      uid,
      displayName: profile?.displayName || user?.displayName || 'Peshmerga Warrior',
      username: profile?.username || '',
      elo: Number(profile?.elo) || 800,
      respectPoints: profile?.respectPoints != null && !Number.isNaN(Number(profile.respectPoints)) ? Number(profile.respectPoints) : 100,
      honorRank: profile?.honorRank || 'Peshmerga Tactician',
      rankBadge: profile?.rankBadge || '🌿',
      country: profile?.country || 'Kurdistan',
      flag: profile?.flag || '☀️',
      avatar:
        profile?.photoURL ||
        user?.photoURL ||
        `https://api.dicebear.com/7.x/bottts-neutral/svg?seed=${encodeURIComponent(uid)}&backgroundColor=0B0F19`
    };
    const photoURL = profile?.photoURL || user?.photoURL;
    if (photoURL) player.photoURL = photoURL;
    return player;
  }, [profile, user]);



  // Stable identifier for the local user
  const currentUid = profile?.uid || user?.uid || getLocalPlayerUid();

  // Listen to all rooms created by the current user
  useEffect(() => {
    if (!currentUid) return;
    const unsub = listenToUserCreatedRooms(currentUid, rooms => {
      setMyRooms(rooms);
    });
    return () => unsub();
  }, [currentUid]);

  const handleCopyRoomCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedRoomCode(code);
      soundManager.playCapture();
      setTimeout(() => {
        setCopiedRoomCode(prev => (prev === code ? null : prev));
      }, 2000);
    } catch (err) {
      console.warn('Clipboard write error:', err);
    }
  };

  const handleCancelRoom = async (code: string) => {
    if (!currentUid) return;
    setIsCancellingRoom(code);
    try {
      await cancelUserCreatedRoom(code, currentUid);
      soundManager.playMove();
    } catch (err) {
      console.warn('Error cancelling room:', err);
    } finally {
      setIsCancellingRoom(null);
    }
  };

  const formatRoomTimeAgo = (isoString?: string) => {
    if (!isoString) return 'Recently';
    try {
      const diffMs = Date.now() - new Date(isoString).getTime();
      if (isNaN(diffMs)) return 'Recently';
      const diffSec = Math.floor(diffMs / 1000);
      if (diffSec < 60) return 'Just now';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      const diffHours = Math.floor(diffMin / 60);
      if (diffHours < 24) return `${diffHours}h ago`;
      const diffDays = Math.floor(diffHours / 24);
      return `${diffDays}d ago`;
    } catch {
      return 'Recently';
    }
  };

  const filteredMyRooms = myRooms.filter(room => {
    if (roomFilter === 'waiting' && room.status !== 'waiting') return false;
    if (roomFilter === 'in_progress' && room.status !== 'in_progress' && room.status !== 'ready') return false;
    if (roomFilter === 'completed' && ['waiting', 'in_progress', 'ready'].includes(room.status)) return false;

    if (roomSearchQuery.trim()) {
      const q = roomSearchQuery.trim().toLowerCase();
      const matchCode = room.code.toLowerCase().includes(q);
      const matchTC = (room.timeControl?.name || '').toLowerCase().includes(q);
      const matchOpponent = (room.opponent?.displayName || '').toLowerCase().includes(q);
      if (!matchCode && !matchTC && !matchOpponent) return false;
    }

    return true;
  });

  const waitingCount = myRooms.filter(r => r.status === 'waiting').length;
  const inProgressCount = myRooms.filter(r => r.status === 'in_progress' || r.status === 'ready').length;
  const completedCount = myRooms.filter(r => !['waiting', 'in_progress', 'ready'].includes(r.status)).length;
  const activeWaitingRooms = myRooms.filter(r => r.status === 'waiting');

  // Listen to open public challenges
  useEffect(() => {
    const unsub = listenToPublicOpenMatches(matches => {
      setOpenMatches(matches);
    });

    const socket = socketService.getSocket();
    const handleRoomListUpdate = (data: any) => {
      if (data?.action === 'create' && data?.room) {
        // Optimistically append to openMatches
        setOpenMatches(prev => {
          if (prev.some(m => m.code === data.room.code)) return prev;
          const newMatch = {
            id: data.room.code,
            code: data.room.code,
            hostId: data.room.hostId || 'unknown',
            whitePlayer: data.room.side === 'w' ? { displayName: data.room.hostName } : null,
            blackPlayer: data.room.side === 'b' ? { displayName: data.room.hostName } : null,
            status: data.room.status,
            timeControl: data.room.timeControl,
            createdAt: data.room.createdAt,
          } as any;
          return [newMatch, ...prev];
        });

        // Also update myRooms if the current user is the host
        if (data.room.hostId === currentUid) {
          setMyRooms((prev: UserCreatedRoomItem[]) => {
            if (prev.some(m => m.code === data.room.code)) return prev;
            const newMyRoom: UserCreatedRoomItem = {
              id: data.room.code,
              code: data.room.code,
              timeControl: data.room.timeControl,
              side: data.room.side,
              status: data.room.status,
              createdAt: data.room.createdAt,
              isHost: true,
            };
            return [newMyRoom, ...prev];
          });
        }
      }
    };

    if (socket) {
      socket.on('roomListUpdate', handleRoomListUpdate);
    }

    return () => {
      if (unsub) unsub();
      if (socket) socket.off('roomListUpdate', handleRoomListUpdate);
    };
  }, []);

  // Listen to tournaments
  useEffect(() => {
    const unsub = listenToTournaments(data => {
      setTournaments(data);
    });
    return () => {
      if (unsub) unsub();
    };
  }, []);

  // Quick Match Finder Logic — Firestore live queue, engine challenger as fallback
  const handleQuickMatch = async (tc: TimeControl) => {
    if (isSearching) return;
    setIsSearching(true);
    setSearchStatus(null);
    soundManager.playCapture();

    try {
      const { cancel } = await joinWorldwideMatchmaking(
        buildLocalPlayer(),
        tc,
        matchId => {
          cancelSearchRef.current = null;
          setIsSearching(false);
          setSearchStatus(null);
          soundManager.playMatchFound();
          onStartMatch(matchId);
        },
        (_text, key, values) => { if (key) setSearchStatus({ key, ...values }); },
        'human_strict'
      );
      cancelSearchRef.current = cancel;
    } catch (e) {
      console.error('Quick match error:', e);
      toast.error(friendlyOnlineError(e, 'Could not start the search.'));
      setIsSearching(false);
      setSearchStatus(null);
    }
  };

  const handleCancelQuickMatch = () => {
    cancelSearchRef.current?.();
    cancelSearchRef.current = null;
    setIsSearching(false);
    setSearchStatus(null);
  };

  const handleCreateRoom = async () => {
    setIsCreating(true);
    try {
      const code = (pregeneratedCode || generateGameRoomCode()).trim().toUpperCase();
      const matchId = await createOnlineMatch(buildLocalPlayer(), selectedTimeControl, selectedSide, code, roomVisibility);
      setCreatedMatchId(matchId);
      setIsCreating(false);
      soundManager.playCapture();
    } catch (e) {
      console.error('Create room error:', e);
      setIsCreating(false);
    }
  };

  const handleModalCreateGame = async (config: {
    timeControl: TimeControl;
    isRated: boolean;
    colorPreference: 'w' | 'b' | 'random';
    roomCode: string;
  }) => {
    const matchId = await createOnlineMatch(
      buildLocalPlayer(),
      config.timeControl,
      config.colorPreference,
      config.roomCode,
      roomVisibility
    );
    setCreatedMatchId(matchId);
    setSelectedTimeControl(config.timeControl);
    setSelectedSide(config.colorPreference);
    return matchId;
  };

  const handleJoinRoom = async () => {
    const cleanId = joinMatchId.trim().toUpperCase();
    if (!cleanId) {
      setJoinError('Please enter a valid 6-character match room code.');
      return;
    }

    setIsJoining(true);
    setJoinError(null);
    try {
      await joinOnlineMatch(cleanId, buildLocalPlayer());
      setIsJoining(false);
      soundManager.playMatchFound();
      onStartMatch(cleanId);
    } catch (e: any) {
      console.error('Join room error:', e);
      setJoinError(friendlyOnlineError(e, 'Match not found or already completed.'));
      setIsJoining(false);
    }
  };

  const handleCopyCode = () => {
    if (!createdMatchId) return;
    void copyText(createdMatchId);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCreateTournament = async () => {
    if (!tournamentName.trim()) return;
    try {
      const local = buildLocalPlayer();
      const p: TournamentPlayer = {
        uid: local.uid,
        displayName: local.displayName,
        elo: local.elo,
        avatar: local.avatar,
        rankBadge: local.rankBadge
      };
      await createTournament(tournamentName, p, tournamentMaxPlayers, selectedTimeControl);
      setShowCreateTournament(false);
      setTournamentName('');
      soundManager.playCapture();
    } catch (e) {
      console.error(e);
    }
  };

  const handleJoinTournament = async (tId: string) => {
    try {
      const local = buildLocalPlayer();
      const p: TournamentPlayer = {
        uid: local.uid,
        displayName: local.displayName,
        elo: local.elo,
        avatar: local.avatar,
        rankBadge: local.rankBadge
      };
      await joinTournament(tId, p);
      soundManager.playCapture();
    } catch (e) {
      console.error(e);
      alert(e instanceof Error ? e.message : 'Error joining tournament');
    }
  };

  const handleStartTournamentMatch = async (tId: string, matchId: string, tc: TimeControl) => {
    try {
      const sessionId = await startMatch(tId, matchId, tc);
      onStartMatch(sessionId);
    } catch (e) {
      console.error(e);
    }
  };


  if (createdMatchId) {
    return (
      <div className="w-full h-full min-h-screen flex items-center justify-center p-4 sm:p-8 bg-ui-inset backdrop-blur-sm animate-in fade-in">
        <ModernWaitingRoom
          gameCode={createdMatchId}
          timeControlName={selectedTimeControl.name || 'Custom'}
          isRated={true}
          playerSide={selectedSide || 'random'}
          onCancel={() => {
            setCreatedMatchId(null);
            setPregeneratedCode(generateGameRoomCode());
          }}
          onEnterBoard={() => onStartMatch(createdMatchId)}
          opponentJoined={opponentJoined}
        />
      </div>
    );
  }

  return (
    <PanelContainer className="short-land:!p-2 short-land:!gap-2">
      {/* Hero Header */}
      <div className="glass-panel p-3 sm:p-5 short-land:!p-2 rounded-3xl border border-ui-accent-line shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 min-w-0">
        <div className="flex items-center gap-3.5">
          <div className="max-sm:hidden short-land:hidden w-12 h-12 rounded-2xl ui-icon-tile bg-ui-accent p-0.5 flex-shrink-0">
            <div className="w-full h-full bg-ui-panel rounded-[14px] flex items-center justify-center text-ui-accent-text">
              <Swords className="w-6 h-6" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl sm:text-2xl font-black font-heading text-ui-text tracking-tight whitespace-nowrap">
                {t('lobby.title', 'Play Online')}
              </h2>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black px-2 py-0.5 rounded-full text-ui-text-2 border border-ui-line uppercase tracking-wider">
                <span className="w-1.5 h-1.5 rounded-full bg-ui-success" aria-hidden />
                {t('lobby.live', 'Live')}
              </span>
            </div>
            <p className="max-sm:hidden short-land:hidden text-xs text-ui-text-2">
              {t('lobby.subtitle', 'Play live against people around the world, invite a friend with a room code, or join an open game.')}
            </p>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1.5 bg-ui-panel p-1.5 rounded-2xl border border-ui-line max-w-full overflow-x-auto no-scrollbar [&>button]:shrink-0 lg:flex-wrap">
          <button
            aria-pressed={activeTab === 'quick'}
            onClick={() => setActiveTab('quick')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'quick'
                ? 'bg-ui-accent text-ui-text shadow-md border border-ui-accent-line'
                : 'text-ui-text-2 hover:text-ui-text'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-ui-accent-text" />
            <span>{t('lobby.quickMatch', 'Quick Match')}</span>
          </button>

          <button
            aria-pressed={activeTab === 'create'}
            onClick={() => setActiveTab('create')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'create'
                ? 'bg-ui-accent text-ui-text shadow-md border border-ui-accent-line'
                : 'text-ui-text-2 hover:text-ui-text'
            }`}
          >
            <Plus className="w-3.5 h-3.5 text-ui-accent-text" />
            <span>{t('lobby.createRoom', 'Create Room')}</span>
          </button>

          <button
            aria-pressed={activeTab === 'join'}
            onClick={() => setActiveTab('join')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'join'
                ? 'bg-ui-accent text-ui-text shadow-md border border-ui-accent-line'
                : 'text-ui-text-2 hover:text-ui-text'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-ui-accent-text" />
            <span>{t('lobby.joinByCode', 'Join by Code')}</span>
          </button>

          <button
            aria-pressed={activeTab === 'my_rooms'}
            onClick={() => setActiveTab('my_rooms')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'my_rooms'
                ? 'bg-ui-accent text-ui-text shadow-md border border-ui-accent-line'
                : 'text-ui-text-2 hover:text-ui-text'
            }`}
          >
            <Crown className="w-3.5 h-3.5 text-ui-accent-text" />
            <span>{t('lobby.rooms', 'Rooms')}</span>
            {myRooms.length > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                activeTab === 'my_rooms' ? 'bg-ui-accent text-ui-text' : 'bg-ui-fill-2 text-ui-text-2'
              }`}>
                {myRooms.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('open_challenges')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'open_challenges'
                ? 'bg-ui-accent text-ui-text shadow-md border border-ui-accent-line'
                : 'text-ui-text-2 hover:text-ui-text'
            }`}
          >
            <Globe className="w-3.5 h-3.5 text-ui-accent-text" />
            <span>{t('lobby.openGames', { count: openMatches.length, defaultValue: 'Open Games ({{count}})' })}</span>
          </button>

          <button
            aria-pressed={activeTab === 'spectate'}
            onClick={() => setActiveTab('spectate')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'spectate'
                ? 'bg-ui-success text-ui-text shadow-md border border-ui-success-line'
                : 'text-ui-text-2 hover:text-ui-text'
            }`}
          >
            <div className="relative flex items-center justify-center">
              <span className="w-2 h-2 rounded-full bg-ui-success animate-ping absolute" />
              <Eye className="w-3.5 h-3.5 text-ui-success-text relative" />
            </div>
            <span>{t('lobby.watchLive', 'Watch Live')}</span>
            {activeLiveMatches.length > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                activeTab === 'spectate' ? 'bg-ui-success text-ui-text' : 'bg-ui-success-soft text-ui-success-text border border-ui-success-line'
              }`}>
                {activeLiveMatches.length}
              </span>
            )}
          </button>
          
          <button
            onClick={() => setActiveTab('tournaments')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'tournaments'
                ? 'bg-ui-accent text-ui-text shadow-md border border-ui-accent-line'
                : 'text-ui-text-2 hover:text-ui-text'
            }`}
          >
            <Trophy className="w-3.5 h-3.5 text-ui-accent-text" />
            <span>{t('nav.tournaments', 'Tournaments')}</span>
          </button>
        </div>
      </div>

      {/* User Stats Ribbon */}
      <div className="max-md:order-last short-land:order-last glass-panel p-3.5 rounded-2xl border border-ui-line flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-ui-accent border border-ui-accent-line-2 flex items-center justify-center font-black text-ui-text text-xs">
            {(profile?.displayName || 'Guest').charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="text-xs font-black text-ui-text flex items-center gap-1.5">
              <span>{profile?.displayName || user?.displayName || t('players.guest', 'Guest')}</span>
              {profile?.honorRank && (
                <span className="text-[10px] font-mono text-ui-accent-text">
                  (<EmojiText text={profile.rankBadge ? `${profile.rankBadge} ` : ''} />{profile.honorRank})
                </span>
              )}
            </div>
            <div className="text-[10px] text-ui-text-2">
              {t('header.rating', 'Rating')}: <strong className="text-ui-text font-mono">{profile?.elo || 800} Elo</strong> • <span title={t('lobby.respectHint', 'Earned by fair play. See Respect Points below.')}>{t('lobby.respect', 'Respect')}</span>: <strong className="text-ui-accent-text font-mono">{profile?.respectPoints ?? 100} {t('lobby.pts', 'pts')}</strong>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onOpenWorldwideModal && (
            <button
              onClick={onOpenWorldwideModal}
              className="px-3 py-1.5 rounded-xl bg-ui-fill hover:bg-ui-fill-2 text-ui-text-2 text-xs font-bold flex items-center gap-1.5 border border-ui-line cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-ui-accent-text" />
              <span>{t('lobby.leaderboard', 'Leaderboard')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Active Waiting Room Alert (When not on My Rooms tab and not currently in the Create waiting room) */}
      {activeWaitingRooms.length > 0 && activeTab !== 'my_rooms' && !createdMatchId && (
        <div className="p-3.5 rounded-2xl bg-ui-warning-soft border border-ui-warning-line flex items-center justify-between gap-3 flex-wrap animate-in fade-in">
          <div className="flex items-center gap-3">
            <span className="w-2.5 h-2.5 rounded-full bg-ui-warning animate-pulse flex-shrink-0" />
            <div className="text-xs text-ui-warning-text">
              <span className="font-bold">Your Open Room:</span>{' '}
              <span className="font-mono font-black text-ui-accent-text bg-ui-inset px-2 py-0.5 rounded border border-ui-warning-line">
                {activeWaitingRooms[0].code}
              </span>
              <span className="text-ui-text-2 ml-2 hidden sm:inline">
                ({activeWaitingRooms[0].timeControl?.name || 'Rapid 10m'})
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleCopyRoomCode(activeWaitingRooms[0].code)}
              className="px-2.5 py-1 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 text-ui-text text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-ui-line"
              title="Copy code to clipboard"
            >
              {copiedRoomCode === activeWaitingRooms[0].code ? (
                <>
                  <Check className="w-3 h-3 text-ui-success-text" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3 text-ui-accent-text" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
            <button
              onClick={() => setActiveTab('my_rooms')}
              className="px-3 py-1 rounded-xl bg-ui-accent hover:bg-ui-accent-hover text-ui-text text-xs font-black flex items-center gap-1 cursor-pointer border border-ui-accent-line shadow-sm"
            >
              <span>View in My Rooms</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: QUICK MATCHMAKING */}
      {activeTab === 'quick' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Quick Match Time Controls */}
          <div className="lg:col-span-8 space-y-4">
            <div className="glass-panel p-4 sm:p-5 short-land:!p-3 rounded-3xl border border-ui-accent-line shadow-xl space-y-4 short-land:space-y-2">
              <h3 className="text-base font-black text-ui-text flex items-center gap-2">
                <Zap className="w-5 h-5 text-ui-accent-text" />
                <span>{t('lobby.chooseTime', 'Choose a Time Control')}</span>
              </h3>

              <div id="quick-times" className={`grid grid-cols-2 gap-3 ${showAllTimes ? 'sm:grid-cols-3' : 'sm:grid-cols-4'}`}>
                {quickTimes.map(tc => {
                  const isSelected = selectedQuickTime.id === tc.id;
                  return (
                    <button
                      key={tc.id}
                      disabled={isSearching}
                      aria-pressed={isSelected}
                      onClick={() => chooseQuickTime(tc)}
                      className={`p-3.5 rounded-2xl border text-start transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-ui-accent-soft border-ui-accent-line-2'
                          : 'bg-transparent border-ui-line hover:border-ui-line-2 hover:bg-ui-fill'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-black text-ui-text font-mono">{tcLabel(tc)}</span>
                        <span className="text-[10px] uppercase font-bold text-ui-accent-text">{t(`lobby.${tc.category}`, tc.category.charAt(0).toUpperCase() + tc.category.slice(1))}</span>
                      </div>
                      <div className="text-[11px] text-ui-text-2">
                        {tc.initialSeconds === 0
                          ? t('lobby.noClock', 'No clock')
                          : t('lobby.minEach', { min: tc.initialSeconds / 60, defaultValue: '{{min}} min each' }) +
                            (tc.incrementSeconds > 0 ? t('lobby.sep', ', ') + t('lobby.increment', { sec: tc.incrementSeconds, defaultValue: '+{{sec}}s a move' }) : '')}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Start Searching Button or Active Searching Spinner */}
              {!isSearching ? (
                <>
                <button
                  onClick={() => handleQuickMatch(selectedQuickTime)}
                  className="w-full py-4 rounded-2xl bg-ui-accent hover:bg-ui-accent-hover text-ui-text font-black text-base flex items-center justify-center gap-2 border border-ui-accent-line transition-all hover:scale-[1.01] active:scale-[0.99] cursor-pointer"
                >
                  <Swords className="w-5 h-5" />
                  <span>{t('lobby.findMatch', { tc: tcLabel(selectedQuickTime), defaultValue: 'Find Match ({{tc}})' })}</span>
                </button>
                <button
                  type="button"
                  aria-expanded={showAllTimes}
                  aria-controls="quick-times"
                  onClick={() => setShowAllTimes(open => !open)}
                  className="w-full min-h-11 rounded-xl text-xs font-bold text-ui-text-2 hover:text-ui-text cursor-pointer"
                >
                  {showAllTimes ? t('lobby.fewerTimes', 'Show fewer times') : t('lobby.moreTimes', 'More times')}
                </button>
                </>
              ) : (
                <div className="p-6 rounded-2xl bg-ui-well border-2 border-ui-accent-line-2 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full border-4 border-ui-accent-line-2 border-t-transparent animate-spin mx-auto" />
                  <h4 className="text-base font-black text-ui-text">{t('lobby.searching', 'Looking for an opponent…')}</h4>
                  <p role="status" className="text-xs text-ui-text-2">
                    {searchStatus?.key === 'opponentFound'
                      ? t('lobby.opponentFound', { name: searchStatus.name, defaultValue: 'Opponent found: {{name}}! Starting game…' })
                      : searchStatus && t('lobby.lookingReal', 'Looking for a real player…')}
                  </p>
                  <p className="text-xs text-ui-text-2 font-mono">
                    {tcLabel(selectedQuickTime)} • {t('lobby.elapsed', { sec: searchTimer, defaultValue: '{{sec}}s' })}
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      onClick={handleCancelQuickMatch}
                      className="px-4 py-1.5 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 text-ui-text text-xs font-bold cursor-pointer"
                    >
                      {t('lobby.cancelSearch', 'Cancel search')}
                    </button>
                    {onPlayBot && (
                      <button
                        onClick={() => { handleCancelQuickMatch(); onPlayBot(); }}
                        className="px-4 py-1.5 rounded-xl bg-ui-accent hover:bg-ui-accent-hover border border-ui-accent-line text-ui-accent-text text-xs font-bold cursor-pointer"
                      >
                        {t('lobby.playBotNow', 'Play the bot now')}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Quick Tips & Rules */}
          <div className="lg:col-span-4 space-y-4">
            <div className="glass-panel p-5 rounded-3xl border border-ui-line space-y-3">
              <h4 className="text-xs font-bold text-ui-text-2 uppercase tracking-wider flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-ui-accent-text" />
                <span>{t('lobby.howTitle', 'How Online Play Works')}</span>
              </h4>
              <ul className="text-xs text-ui-text-2 space-y-2 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="text-ui-accent-text font-bold">•</span>
                  <span><strong>{t('lobby.howClockTitle', 'Live Clock:')}</strong> {t('lobby.howClock', 'Your clock runs on your turn. Each move adds the time bonus, if there is one.')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-ui-accent-text font-bold">•</span>
                  <span><strong>{t('lobby.howRespectTitle', 'Respect Points:')}</strong> {t('lobby.howRespect', 'Everyone starts at 800 Elo. After a checkmate the winner chooses: Execute for the full rating change and +10 Respect, or Spare for 75% of the change on both sides and +25 Respect. A win by resignation gives +5 Respect, a draw +3.')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-ui-accent-text font-bold">•</span>
                  <span><strong>{t('lobby.howWaitTitle', 'No Waiting:')}</strong> {t('lobby.howWait', 'If no player is free right now, you can play our bot straight away.')}</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CREATE CUSTOM ROOM */}
      {activeTab === 'create' && (
        <div className="glass-panel p-6 rounded-3xl border border-ui-accent-line shadow-xl max-w-2xl mx-auto space-y-5">
          <div className="flex items-center gap-3 border-b border-ui-line pb-3">
            <Plus className="w-6 h-6 text-ui-accent-text" />
            <div>
              <h3 className="text-base font-black text-ui-text">Create a Room</h3>
              <p className="text-xs text-ui-text-2">
                Pick the time and your color, then send the room code to your friend.
              </p>
            </div>
          </div>

          {true ? (
            <div className="space-y-4">
              {/* Unique 6-character Game Code Banner */}
              <div className="p-4 rounded-2xl bg-ui-well border border-ui-accent-line flex flex-col sm:flex-row items-center justify-between gap-3 shadow-lg">
                <div>
                  <span className="text-[10px] font-black uppercase text-ui-accent-text tracking-widest block">
                    Your 6-Character Room Code
                  </span>
                  <span className="font-mono text-2xl sm:text-3xl font-black text-ui-text tracking-[0.25em]">
                    {pregeneratedCode}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void copyText(pregeneratedCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    className="px-3 py-2 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 text-ui-text text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-ui-success-text" /> : <Copy className="w-3.5 h-3.5 text-ui-accent-text" />}
                    <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPregeneratedCode(generateGameRoomCode())}
                    className="p-2 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 text-ui-text-2 hover:text-ui-text transition-all cursor-pointer"
                    title="Get a new code"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-ui-text-2">Time Control</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {TIME_CONTROLS.map(tc => (
                    <button
                      key={tc.id}
                      type="button"
                      onClick={() => setSelectedTimeControl(tc)}
                      className={`p-2.5 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                        selectedTimeControl.id === tc.id
                          ? 'bg-ui-accent text-ui-text border-ui-accent-line-2 font-bold'
                          : 'bg-ui-inset text-ui-text-2 border-ui-line hover:bg-ui-fill-2'
                      }`}
                    >
                      <div className="font-mono">{tc.name}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-ui-text-2">Choose Your Side</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedSide('w')}
                    className={`py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      selectedSide === 'w'
                        ? 'bg-ui-accent text-ui-text border-ui-accent-line-2'
                        : 'bg-ui-inset text-ui-text-2 border-ui-line'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2"><SideDot color="w" />White</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSide('b')}
                    className={`py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      selectedSide === 'b'
                        ? 'bg-ui-accent text-ui-text border-ui-accent-line-2'
                        : 'bg-ui-inset text-ui-text-2 border-ui-line'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2"><SideDot color="b" />Black</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSide('random')}
                    className={`py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      selectedSide === 'random'
                        ? 'bg-ui-accent text-ui-text border-ui-accent-line-2'
                        : 'bg-ui-inset text-ui-text-2 border-ui-line'
                    }`}
                  >
                    🎲 Random
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-ui-text-2">Who Can Join</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRoomVisibility('private')}
                    aria-pressed={roomVisibility === 'private'}
                    className={`py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      roomVisibility === 'private'
                        ? 'bg-ui-accent text-ui-text border-ui-accent-line-2'
                        : 'bg-ui-inset text-ui-text-2 border-ui-line'
                    }`}
                  >
                    Only with the code
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoomVisibility('public')}
                    aria-pressed={roomVisibility === 'public'}
                    className={`py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      roomVisibility === 'public'
                        ? 'bg-ui-accent text-ui-text border-ui-accent-line-2'
                        : 'bg-ui-inset text-ui-text-2 border-ui-line'
                    }`}
                  >
                    Anyone (Open Games)
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  onClick={handleCreateRoom}
                  disabled={isCreating}
                  className="flex-1 py-3.5 rounded-2xl bg-ui-accent hover:bg-ui-accent-hover text-ui-text font-black text-sm flex items-center justify-center gap-2 border border-ui-accent-line transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{isCreating ? 'Creating Room...' : `Create Game (${pregeneratedCode})`}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreationModal(true)}
                  className="px-5 py-3.5 rounded-2xl bg-ui-fill-2 hover:bg-ui-fill-3 text-ui-text font-bold text-xs flex items-center justify-center gap-2 border border-ui-line transition-all cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-ui-warning-text" />
                  <span>More Options</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('my_rooms')}
                  className="px-4 py-3.5 rounded-2xl bg-ui-accent-soft hover:bg-ui-accent-soft-2 text-ui-text-2 font-bold text-xs flex items-center justify-center gap-2 border border-ui-accent-line transition-all cursor-pointer"
                  title="View all rooms created by you"
                >
                  <Crown className="w-4 h-4 text-ui-accent-text" />
                  <span>My Rooms ({myRooms.length})</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <ModernWaitingRoom
                gameCode={createdMatchId}
                timeControlName={selectedTimeControl.name}
                isRated={true}
                playerSide={selectedSide}
                onCancel={() => {
                  setCreatedMatchId(null);
                  setPregeneratedCode(generateGameRoomCode());
                }}
                onEnterBoard={() => onStartMatch(createdMatchId)}
              />
              <div className="flex items-center justify-between text-xs px-2 text-ui-text-2">
                <span>Room is saved to your history.</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('my_rooms')}
                  className="text-ui-accent-text hover:underline font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span>Go to My Rooms</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: JOIN ROOM BY CODE */}
      {activeTab === 'join' && (
        <div className="glass-panel p-6 rounded-3xl border border-ui-accent-line shadow-xl max-w-md mx-auto space-y-4">
          <div className="flex items-center gap-3 border-b border-ui-line pb-3">
            <Users className="w-6 h-6 text-ui-accent-text" />
            <div>
              <h3 className="text-base font-black text-ui-text">Join by Code</h3>
              <p className="text-xs text-ui-text-2">
                Type the 6-character code your friend sent you.
              </p>
            </div>
          </div>

          {joinError && (
            <div className="p-3 rounded-2xl bg-ui-panel border border-ui-danger-line text-ui-text text-xs font-bold">
              {joinError}
            </div>
          )}

          <div className="space-y-2">
            <label className="text-xs font-bold text-ui-text-2">6-Character Game Code</label>
            <input
              type="text"
              value={joinMatchId}
              onChange={e => setJoinMatchId(e.target.value.toUpperCase())}
              maxLength={12}
              placeholder="e.g. K9X2P7"
              className="w-full px-4 py-3.5 rounded-2xl bg-ui-well border-2 border-ui-accent-line text-ui-text font-mono text-center text-xl font-black tracking-[0.25em] focus:border-ui-accent-line-2 focus:outline-none transition-all placeholder:text-ui-text-3"
            />
          </div>

          <button
            onClick={handleJoinRoom}
            disabled={isJoining || !joinMatchId.trim()}
            className="w-full py-3.5 rounded-2xl bg-ui-accent hover:bg-ui-accent-hover disabled:opacity-40 text-ui-text font-black text-sm flex items-center justify-center gap-2 border border-ui-accent-line transition-all cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            <span>{isJoining ? 'Joining...' : 'Join Game'}</span>
          </button>
        </div>
      )}

      {/* TAB: DEDICATED MY ROOMS SECTION */}
      {activeTab === 'my_rooms' && (
        <div className="space-y-5 animate-in fade-in duration-200">
          {/* Section Header */}
          <div className="glass-panel p-5 rounded-3xl border border-ui-accent-line shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-ui-accent-soft border border-ui-accent-line flex items-center justify-center text-ui-accent-text">
                  <Crown className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-black text-ui-text flex items-center gap-2">
                  <span>My Rooms</span>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-ui-accent text-ui-accent-text font-mono font-bold border border-ui-accent-line">
                    {myRooms.length}
                  </span>
                </h3>
              </div>
              <p className="text-xs text-ui-text-2 max-w-xl">
                All the rooms you have created.
              </p>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                onClick={() => setActiveTab('create')}
                className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-ui-accent hover:bg-ui-accent-hover text-ui-text font-black text-xs inline-flex items-center justify-center gap-2 cursor-pointer shadow-md border border-ui-accent-line transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>{t('lobby.createRoom', 'Create Room')}</span>
              </button>
            </div>
          </div>

          {/* Filter Bar & Search */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            {/* Status Filter Buttons */}
            <div className="flex items-center gap-1.5 bg-ui-panel p-1.5 rounded-2xl border border-ui-line overflow-x-auto">
              <button
                onClick={() => setRoomFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  roomFilter === 'all'
                    ? 'bg-ui-accent text-ui-text shadow-sm border border-ui-accent-line'
                    : 'text-ui-text-2 hover:text-ui-text'
                }`}
              >
                All ({myRooms.length})
              </button>

              <button
                onClick={() => setRoomFilter('waiting')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  roomFilter === 'waiting'
                    ? 'bg-ui-warning text-ui-text shadow-sm border border-ui-warning-line'
                    : 'text-ui-text-2 hover:text-ui-text'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-ui-warning animate-pulse inline-block" />
                <span>Waiting ({waitingCount})</span>
              </button>

              <button
                onClick={() => setRoomFilter('in_progress')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  roomFilter === 'in_progress'
                    ? 'bg-ui-success text-ui-text shadow-sm border border-ui-success-line'
                    : 'text-ui-text-2 hover:text-ui-text'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-ui-success inline-block animate-ping" />
                <span>In Progress ({inProgressCount})</span>
              </button>

              <button
                onClick={() => setRoomFilter('completed')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  roomFilter === 'completed'
                    ? 'bg-ui-raised text-ui-text shadow-sm border border-ui-line'
                    : 'text-ui-text-2 hover:text-ui-text'
                }`}
              >
                Finished ({completedCount})
              </button>
            </div>

            {/* Search Input */}
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-ui-text-3 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={roomSearchQuery}
                onChange={e => setRoomSearchQuery(e.target.value)}
                placeholder="Search room code or time control..."
                className="w-full pl-9 pr-8 py-2 rounded-2xl bg-ui-inset border border-ui-line text-ui-text text-xs placeholder:text-ui-text-3 focus:border-ui-accent-line-2 focus:outline-none transition-all"
              />
              {roomSearchQuery && (
                <button
                  onClick={() => setRoomSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ui-text-3 hover:text-ui-text cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Rooms Grid / Empty State */}
          {filteredMyRooms.length === 0 ? (
            <div className="glass-panel p-10 rounded-3xl border border-ui-line text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-ui-accent-soft border border-ui-accent-line mx-auto flex items-center justify-center text-ui-accent-text">
                <Crown className="w-7 h-7" />
              </div>
              <div className="space-y-1 max-w-sm mx-auto">
                <h4 className="text-sm font-black text-ui-text">
                  {myRooms.length === 0
                    ? 'No Rooms Created Yet'
                    : 'No Matching Rooms Found'}
                </h4>
                <p className="text-xs text-ui-text-2">
                  {myRooms.length === 0
                    ? "You haven't created any rooms yet. Create a room and send the 6-character code to a friend to start!"
                    : 'No rooms match your filter or search query. Try switching to "All" or clearing the search.'}
                </p>
              </div>
              {myRooms.length === 0 ? (
                <button
                  onClick={() => setActiveTab('create')}
                  className="px-5 py-2.5 rounded-xl bg-ui-accent hover:bg-ui-accent-hover text-ui-text font-bold text-xs inline-flex items-center gap-2 cursor-pointer shadow-md border border-ui-accent-line"
                >
                  <Plus className="w-4 h-4 text-ui-accent-text" />
                  <span>Create Your First Room</span>
                </button>
              ) : (
                <button
                  onClick={() => {
                    setRoomFilter('all');
                    setRoomSearchQuery('');
                  }}
                  className="px-4 py-2 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 text-ui-text font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer border border-ui-line"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Show All Rooms</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredMyRooms.map(room => {
                const isWaiting = room.status === 'waiting';
                const isInProgress = room.status === 'in_progress' || room.status === 'ready';
                const isFinished = !isWaiting && !isInProgress;
                const isCopied = copiedRoomCode === room.code;

                return (
                  <div
                    key={room.id || room.code}
                    className="glass-panel p-5 rounded-2xl border border-ui-line hover:border-ui-accent-line transition-all flex flex-col justify-between gap-4 shadow-lg group relative overflow-hidden"
                  >
                    {/* Top Row: Room Code with Copy Button & Status Badge */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        {/* Room Code Badge */}
                        <div className="px-3 py-1.5 rounded-xl bg-ui-well border border-ui-accent-line flex items-center gap-2 shadow-inner">
                          <span className="text-[10px] text-ui-text-2 uppercase font-bold tracking-wider">
                            Code
                          </span>
                          <span className="font-mono font-black text-base tracking-[0.15em] text-ui-accent-text select-all">
                            {room.code}
                          </span>
                        </div>

                        {/* Copy Code to Clipboard Button */}
                        <button
                          id={`copy-btn-${room.code}`}
                          onClick={() => handleCopyRoomCode(room.code)}
                          title="Copy room code to clipboard"
                          className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer border shadow-sm ${
                            isCopied
                              ? 'bg-ui-success-soft text-ui-success-text border-ui-success-line'
                              : 'bg-ui-fill-2 hover:bg-ui-fill-3 text-ui-text-2 hover:text-ui-text border-ui-line'
                          }`}
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-ui-success-text" />
                              <span>Copied!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-ui-accent-text" />
                              <span>Copy Code</span>
                            </>
                          )}
                        </button>
                      </div>

                      {/* Status Badge */}
                      <div>
                        {isWaiting && (
                          <span className="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-ui-warning-soft text-ui-warning-text border border-ui-warning-line inline-flex items-center gap-1.5 shadow-sm">
                            <span className="w-2 h-2 rounded-full bg-ui-warning animate-pulse inline-block" />
                            <span>Waiting</span>
                          </span>
                        )}
                        {isInProgress && (
                          <span className="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-ui-success-soft text-ui-success-text border border-ui-success-line inline-flex items-center gap-1.5 shadow-sm">
                            <span className="w-2 h-2 rounded-full bg-ui-success animate-ping inline-block" />
                            <span>In Progress</span>
                          </span>
                        )}
                        {isFinished && (
                          <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-ui-fill-3 text-ui-text-2 border border-ui-line-2 inline-flex items-center gap-1.5">
                            <span>{room.status === 'aborted' ? 'Cancelled' : 'Finished'}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Middle Info Block: Time Control & Opponent / Side details */}
                    <div className="bg-ui-inset p-3.5 rounded-xl border border-ui-line space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        {/* Time Control details */}
                        <div className="flex items-center gap-2">
                          <div className="p-1 rounded-lg bg-ui-accent-soft border border-ui-accent-line text-ui-accent-text">
                            <Clock className="w-3.5 h-3.5" />
                          </div>
                          <div>
                            <span className="font-black text-ui-text text-xs">
                              {room.timeControl?.name || 'Rapid 10m'}
                            </span>
                            <span className="text-[10px] text-ui-text-2 ml-1.5 font-mono">
                              ({room.timeControl?.initialSeconds ? `${Math.round(room.timeControl.initialSeconds / 60)}m` : '10m'}
                              {room.timeControl?.incrementSeconds ? ` + ${room.timeControl.incrementSeconds}s` : ''})
                            </span>
                          </div>
                        </div>

                        <span className="text-[10px] text-ui-text-2">
                          {formatRoomTimeAgo(room.createdAt)}
                        </span>
                      </div>

                      {/* Opponent & Side Information */}
                      <div className="text-xs text-ui-text-2 flex items-center justify-between pt-1 border-t border-ui-line">
                        <div className="flex items-center gap-2">
                          {room.opponent ? (
                            <div className="flex items-center gap-1.5">
                              <div className="w-5 h-5 rounded-full overflow-hidden bg-ui-accent border border-ui-line flex items-center justify-center text-[10px] text-ui-text font-bold">
                                {room.opponent.avatar ? (
                                  <img
                                    src={room.opponent.avatar}
                                    alt="Opponent"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  room.opponent.displayName?.charAt(0) || '?'
                                )}
                              </div>
                              <span className="text-ui-text font-bold truncate max-w-[120px]">
                                {room.opponent.displayName}
                              </span>
                              {room.opponent.elo && (
                                <span className="text-[10px] text-ui-accent-text font-mono">
                                  ({room.opponent.elo})
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-ui-text-2 italic flex items-center gap-1">
                              {isWaiting ? (
                                <>
                                  <Users className="w-3 h-3 text-ui-warning-text" />
                                  <span>Waiting for an opponent</span>
                                </>
                              ) : (
                                <span>No opponent record</span>
                              )}
                            </span>
                          )}
                        </div>

                        <span className="text-[10px] font-mono text-ui-accent-text uppercase tracking-wider bg-ui-fill px-2 py-0.5 rounded border border-ui-line">
                          Side: {room.side === 'w' ? 'White' : room.side === 'b' ? 'Black' : 'Random'}
                        </span>
                      </div>
                    </div>

                    {/* Bottom Row: Actions */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-ui-line">
                      {/* Enter Room / Board Action */}
                      {isWaiting && (
                        <button
                          onClick={() => onStartMatch(room.code)}
                          className="flex-1 py-2 rounded-xl bg-ui-accent hover:bg-ui-accent-hover text-ui-text font-black text-xs flex items-center justify-center gap-1.5 shadow-md border border-ui-accent-line transition-all cursor-pointer"
                        >
                          <DoorOpen className="w-3.5 h-3.5 text-ui-accent-text" />
                          <span>Enter Waiting Room</span>
                        </button>
                      )}

                      {isInProgress && (
                        <button
                          onClick={() => onStartMatch(room.code)}
                          className="flex-1 py-2 rounded-xl bg-ui-success hover:brightness-110 text-ui-text font-black text-xs flex items-center justify-center gap-1.5 shadow-md border border-ui-success-line transition-all cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Resume Match</span>
                        </button>
                      )}

                      {isFinished && (
                        <button
                          onClick={() => onStartMatch(room.code)}
                          className="flex-1 py-2 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 text-ui-text font-bold text-xs flex items-center justify-center gap-1.5 border border-ui-line transition-all cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Review Match</span>
                        </button>
                      )}

                      {/* Cancel Room Action (available for waiting rooms) */}
                      {isWaiting && (
                        <button
                          onClick={() => handleCancelRoom(room.code)}
                          disabled={isCancellingRoom === room.code}
                          title="Close this waiting room"
                          className="px-3 py-2 rounded-xl bg-ui-danger-soft hover:brightness-110 text-ui-danger-text border border-ui-danger-line font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">
                            {isCancellingRoom === room.code ? 'Closing...' : 'Close Room'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: OPEN PUBLIC ARENA CHALLENGES */}
      {activeTab === 'open_challenges' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-ui-text flex items-center gap-2">
              <Globe className="w-5 h-5 text-ui-accent-text" />
              <span>{t('lobby.openGames', { count: openMatches.length, defaultValue: 'Open Games ({{count}})' })}</span>
            </h3>
          </div>

          {openMatches.length === 0 ? (
            <div className="glass-panel p-8 rounded-3xl border border-ui-line text-center space-y-3">
              <Swords className="w-10 h-10 text-ui-accent-text mx-auto" />
              <h4 className="text-sm font-bold text-ui-text">No Public Waiting Matches</h4>
              <p className="text-xs text-ui-text-2 max-w-sm mx-auto">
                No players are currently waiting in the open lobby. Create a new challenge or use Quick Match!
              </p>
              <button
                onClick={() => setActiveTab('create')}
                className="px-4 py-2 rounded-xl bg-ui-accent hover:bg-ui-accent-hover text-ui-text font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                <Plus className="w-3.5 h-3.5 text-ui-accent-text" />
                <span>{t('lobby.createRoom', 'Create Room')}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {openMatches.map(m => (
                <div
                  key={m.id}
                  className="glass-panel p-4 rounded-2xl border border-ui-line hover:border-ui-accent-line transition-all flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-ui-text">{m.whitePlayer?.displayName || 'Host Player'}</span>
                      <span className="text-[10px] font-mono text-ui-accent-text">{m.whitePlayer?.elo || 800} Elo</span>
                    </div>
                    <div className="text-[11px] text-ui-text-2 font-mono mt-0.5">
                      {m.timeControl?.name || 'Rapid'} • Waiting for opponent
                    </div>
                  </div>

                  <button
                    onClick={() => onStartMatch(m.id)}
                    className="px-3 py-1.5 rounded-xl bg-ui-accent hover:bg-ui-accent-hover text-ui-text font-black text-xs flex items-center gap-1 cursor-pointer border border-ui-accent-line shadow-md"
                  >
                    <span>Join</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {/* WATCH LIVE */}
      {activeTab === 'spectate' && (
        <LiveGamesList
          matches={activeLiveMatches}
          pieceTheme={settings.pieceTheme}
          timeLabel={tcLabel}
          onWatch={handleSpectate}
          onPlay={() => setActiveTab('quick')}
        />
      )}
      {/* TAB 5: TOURNAMENTS */}
      {activeTab === 'tournaments' && (
        <div className="space-y-6">
          {/* Arena header: the obsidian arena artwork, the whole flag (never cropped) and the brand lettering. */}
          <div className="cks-arena relative overflow-hidden rounded-2xl border shadow-lg min-h-[132px] sm:min-h-[168px] flex items-center" data-ds-keep>
            <img src={brandUrl('banner-1200.webp')} alt="" aria-hidden="true" loading="lazy" decoding="async"
              className="absolute inset-0 w-full h-full object-cover object-[38%_30%] select-none" draggable={false} />
            <div className="cks-arena-fade absolute inset-0" />
            <div className="relative flex items-center gap-4 p-4 sm:p-6 min-w-0">
              <KurdishFlag className="h-12 sm:h-16 aspect-[3/2] w-auto shrink-0 rounded-[4px] shadow-xl ring-1 ring-ui-line" title="Flag of Kurdistan" />
              <div className="min-w-0">
                <div className="brand-wordmark text-[11px] sm:text-xs">Cheskys</div>
                <div className="cks-display text-2xl sm:text-3xl font-bold text-ui-text leading-tight">Tournament Arena</div>
                <div className="text-[11px] tracking-[0.22em] uppercase text-ui-text-2 mt-1">Play · Compete · Strategize</div>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black text-ui-text flex items-center gap-2">
                <Trophy className="w-5 h-5 text-ui-accent-text" />
                <span>{t('nav.tournaments', 'Tournaments')}</span>
              </h3>
              <p className="text-xs text-ui-text-2 mt-1">Join or create knockout tournaments.</p>
            </div>
            
            <button
              onClick={() => setShowCreateTournament(!showCreateTournament)}
              className="px-4 py-2 rounded-xl bg-ui-accent text-ui-text font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-md border border-ui-accent-line"
            >
              <Plus className="w-4 h-4" />
              <span>Create Tournament</span>
            </button>
          </div>

          {showCreateTournament && (
            <div className="glass-panel p-5 rounded-2xl border border-ui-accent-line space-y-4 animate-in slide-in-from-top-4">
              <h4 className="text-sm font-bold text-ui-text">Create New Tournament</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-ui-text-2">Tournament Name</label>
                  <input
                    type="text"
                    value={tournamentName}
                    onChange={e => setTournamentName(e.target.value)}
                    placeholder="e.g. Weekly Masters"
                    className="w-full px-3 py-2.5 rounded-xl bg-ui-inset border border-ui-line text-ui-text text-xs font-bold focus:border-ui-accent-line-2 focus:outline-none"
                  />
                </div>
                
                <div className="space-y-1.5">
                  <label htmlFor="tournament-max-players" className="text-xs font-bold text-ui-text-2">Max Players</label>
                  <select 
                    id="tournament-max-players"
                    value={tournamentMaxPlayers} 
                    onChange={e => setTournamentMaxPlayers(Number(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-xl bg-ui-inset border border-ui-line text-ui-text text-xs font-bold focus:border-ui-accent-line-2 focus:outline-none"
                  >
                    <option value={4}>4 Players</option>
                    <option value={8}>8 Players</option>
                    <option value={16}>16 Players</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-ui-text-2">Time Control</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {TIME_CONTROLS.map(tc => (
                    <button
                      key={tc.id}
                      onClick={() => setSelectedTimeControl(tc)}
                      className={`p-2 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                        selectedTimeControl.id === tc.id
                          ? 'bg-ui-accent text-ui-text border-ui-accent-line-2 font-bold'
                          : 'bg-ui-inset text-ui-text-2 border-ui-line'
                      }`}
                    >
                      {tc.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={handleCreateTournament}
                  disabled={!tournamentName.trim()}
                  className="px-6 py-2.5 rounded-xl bg-ui-accent text-ui-text font-bold text-xs shadow-md border border-ui-accent-line cursor-pointer disabled:opacity-50"
                >
                  Create Tournament
                </button>
              </div>
            </div>
          )}

          {tournaments.length === 0 ? (
            <div className={`${falcon ? 'falcon-empty ' : ''}glass-panel p-8 rounded-3xl border border-ui-line text-center space-y-3`} data-testid="tournaments-empty">
              {falcon
                ? <span className="falcon-mark text-ui-accent-text mx-auto" aria-hidden />
                : <Trophy className="w-10 h-10 text-ui-accent-text mx-auto" />}
              <h4 className="text-sm font-bold text-ui-text">No Active Tournaments</h4>
              <p className="text-xs text-ui-text-2 max-w-sm mx-auto">
                There are no open tournaments right now. Be the first to host one!
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {tournaments.map(t => {
                const isJoined = t.players.some(p => p.uid === user?.uid);
                
                return (
                  <div key={t.id} className="glass-panel p-5 rounded-2xl border border-ui-line hover:border-ui-accent-line transition-all flex flex-col gap-4">
                    <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-black text-ui-text">{t.name}</h4>
                          <span className={`text-[10px] px-2 py-0.5 rounded-md uppercase font-bold border ${
                            t.status === 'registration' ? 'bg-ui-warning-soft text-ui-warning-text border-ui-warning-line' :
                            t.status === 'in_progress' ? 'bg-ui-success-soft text-ui-success-text border-ui-success-line' :
                            'bg-ui-fill-3 text-ui-text-2 border-ui-line-2'
                          }`}>
                            {t.status.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="text-xs text-ui-text-2 mt-1 flex items-center gap-3">
                          <span>Host: <strong>{t.creatorName}</strong></span>
                          <span>•</span>
                          <span>{t.timeControl.name}</span>
                          <span>•</span>
                          <span>{t.players.length}/{t.maxPlayers} Players</span>
                        </div>
                      </div>
                      
                      <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
                        {t.status === 'registration' && !isJoined && (
                          <button
                            onClick={() => handleJoinTournament(t.id)}
                            className="px-5 py-2 rounded-xl bg-ui-accent text-ui-text font-bold text-xs border border-ui-accent-line cursor-pointer whitespace-nowrap shadow-md"
                          >
                            Join Tournament
                          </button>
                        )}
                        
                        {t.status !== 'registration' && (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => setExpandedTournamentId(expandedTournamentId === t.id ? null : t.id)}
                              className="px-4 py-2 rounded-xl bg-ui-fill hover:bg-ui-fill-2 text-ui-text-2 font-bold text-xs border border-ui-line cursor-pointer whitespace-nowrap"
                            >
                              {expandedTournamentId === t.id ? 'Hide Bracket' : 'View Bracket'}
                            </button>
                            
                            {t.matches.some(m => m.status === 'ready' && (m.player1?.uid === user?.uid || m.player2?.uid === user?.uid)) && (
                              <button
                                onClick={() => {
                                  const myMatch = t.matches.find(m => m.status === 'ready' && (m.player1?.uid === user?.uid || m.player2?.uid === user?.uid));
                                  if (myMatch) {
                                    if (myMatch.matchSessionId) {
                                      onStartMatch(myMatch.matchSessionId);
                                    } else {
                                      handleStartTournamentMatch(t.id, myMatch.id, t.timeControl);
                                    }
                                  }
                                }}
                                className="px-5 py-2 rounded-xl bg-ui-success hover:brightness-110 text-ui-text font-black text-xs border border-ui-success-line cursor-pointer whitespace-nowrap"
                              >
                                Enter Match
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    
                    {/* Bracket View */}
                    {expandedTournamentId === t.id && (
                      <div className="mt-2 p-4 sm:p-6 rounded-2xl bg-ui-well border border-ui-line overflow-x-auto">
                      <div className="flex items-start gap-8 min-w-max">
                        {Array.from({ length: Math.log2(t.maxPlayers) }).map((_, roundIndex) => {
                          const roundMatches = t.matches.filter(m => m.round === roundIndex + 1);
                          return (
                            <div key={`round-${roundIndex}`} className="flex flex-col gap-4">
                              <h5 className="text-[10px] font-black text-ui-accent-text uppercase tracking-widest text-center mb-2">
                                {roundIndex + 1 === Math.log2(t.maxPlayers) ? 'Finals' : `Round ${roundIndex + 1}`}
                              </h5>
                              {roundMatches.map(m => (
                                <div key={m.id} className={`w-48 p-2.5 rounded-xl border flex flex-col gap-1.5 ${m.status === 'completed' ? 'bg-ui-well border-ui-line' : m.status === 'in_progress' ? 'bg-ui-accent-soft border-ui-success-line' : 'bg-ui-inset border-ui-line'}`}>
                                  <div className={`flex items-center justify-between text-xs px-2 py-1.5 rounded-lg ${m.winnerId === m.player1?.uid ? 'bg-ui-accent-soft-2 font-black text-ui-text' : 'bg-ui-fill text-ui-text-2'}`}>
                                    <span className="truncate">{m.player1?.displayName || 'TBD'}</span>
                                    {m.winnerId === m.player1?.uid && <Check className="w-3 h-3 text-ui-accent-text" />}
                                  </div>
                                  <div className={`flex items-center justify-between text-xs px-2 py-1.5 rounded-lg ${m.winnerId === m.player2?.uid ? 'bg-ui-accent-soft-2 font-black text-ui-text' : 'bg-ui-fill text-ui-text-2'}`}>
                                    <span className="truncate">{m.player2?.displayName || 'TBD'}</span>
                                    {m.winnerId === m.player2?.uid && <Check className="w-3 h-3 text-ui-accent-text" />}
                                  </div>
                                  {m.status === 'in_progress' && (
                                    <div className="text-[10px] text-ui-success-text font-bold uppercase tracking-wider text-center mt-1">Live Match</div>
                                  )}
                                </div>
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          )}
        </div>
      )}

      {/* Advanced Custom Game Creation Modal */}
      <ModernGameCreationModal
        isOpen={showCreationModal}
        onClose={() => setShowCreationModal(false)}
        onCreateGame={handleModalCreateGame}
        onStartMatch={onStartMatch}
      />
    </PanelContainer>
  );
};
