import React, { useEffect, useMemo, useState } from 'react';
import { EmojiText } from './EmojiText';
import { Award, BarChart3, Compass, History, Lock, Users } from 'lucide-react';
import { Chess } from 'chess.js';
import { PanelContainer } from './PanelContainer';
import { ChessAvatarModal } from './ChessAvatarModal';
import { RespectHonorBadge } from './RespectHonorBadge';
import { ProfileHeader } from './profile/ProfileHeader';
import { ProfileTabs, TabDef } from './profile/ProfileTabs';
import { AchievementsTab, FriendsTab, GamesTab, OverviewTab, StatisticsTab } from './profile/ProfileSections';
import { ChartPoint, FriendRow, MatchItem, TabId } from './profile/types';
import { useAuth } from '../context/AuthContext';
import { getLocalGameLogs, syncGameLogs } from '../services/loggingService';
import { listenToFriendsList } from '../services/friendService';
import { categoryOf, computeProfileStats, isGameLog, outcomeOf } from '../utils/profileStats';
import { computeMilestones, longestRun } from '../utils/milestones';
import { computeChessDna } from '../utils/chessDna';
import { loadMemory } from '../services/coachMemory';
import { activeDaysFrom, computeActivityStreak, dayKeyOf } from '../utils/activityStreak';
import { loadDailyProgress } from '../utils/dailyPuzzles';
import { TIME_CONTROLS } from '../utils/chessEngine';
import { detectOpening } from '../utils/openings';
import type { FriendUser } from '../types/chess';
import '../styles/profile.css';
import { copyText } from '../utils/clipboard';
import { UsernamePrompt } from './social/UsernamePrompt';

interface UserProfilePageProps {
  onChallenge?: () => void;
  onAnalyzeGame?: (pgn?: string, fen?: string) => void;
  onEditProfileModal?: () => void;
  onNavigateHome?: () => void;
  /** Opens the Friends panel, where requests are really sent. */
  onOpenFriends?: () => void;
  onOpenAbout?: () => void;
}

// Names the opening from the moves actually played, instead of a fixed label.
const openingFromPgn = (pgn?: string): string => {
  if (!pgn) return 'Unknown opening';
  try {
    const g = new Chess();
    g.loadPgn(pgn);
    return detectOpening(g.history())?.name || 'Unknown opening';
  } catch {
    return 'Unknown opening';
  }
};

/** A join date from a Firestore timestamp, a date string or a number; undefined when unknown. */
const joinDate = (value: unknown): string | undefined => {
  let ms: number | undefined;
  if (value && typeof value === 'object') {
    const v = value as { toDate?: () => Date; seconds?: number };
    if (typeof v.toDate === 'function') ms = v.toDate().getTime();
    else if (typeof v.seconds === 'number') ms = v.seconds * 1000;
  } else if (typeof value === 'string' || typeof value === 'number') {
    ms = new Date(value).getTime();
  }
  if (!ms || Number.isNaN(ms)) return undefined;
  return new Date(ms).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
};

const chip = 'inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold';

export const UserProfilePage: React.FC<UserProfilePageProps> = ({ onChallenge, onAnalyzeGame, onEditProfileModal, onNavigateHome, onOpenFriends }) => {
  const { user, profile, isSkyAccount, isOwner, signOut, updateProfileDetails } = useAuth();
  const handleSignOut = async () => {
    await signOut();
    onNavigateHome?.();
  };
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [copied, setCopied] = useState(false);
  const [choosingUsername, setChoosingUsername] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const [titleBadge, setTitleBadge] = useState<string | null>(null);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [friends, setFriends] = useState<FriendUser[]>([]);

  useEffect(() => {
    if (!user?.uid) return;
    fetch(`/api/leaderboard/rank/${user.uid}?mode=blitz`)
      .then(r => (r.ok && (r.headers.get('content-type') || '').includes('application/json') ? r.json() : ({} as any)))
      .then(data => {
        if (data.userData?.title && ['GM', 'IM', 'FM', 'NM'].includes(data.userData.title)) setTitleBadge(data.userData.title);
      })
      .catch(() => undefined);
  }, [user?.uid]);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);

  useEffect(() => {
    if (!user?.uid) { setFriends([]); return; }
    return listenToFriendsList(user.uid, setFriends);
  }, [user?.uid]);

  const displayName = profile?.displayName || user?.displayName || 'Guest';
  // Guests have no username; a signed-in player without one is offered to choose it.
  const signedInPlayer = !!user && !!profile && !profile.isGuest;
  const username = profile?.username || '';
  const avatarUrl = profile?.photoURL || user?.photoURL || null;
  const initials = displayName.trim().split(/\s+/).map(w => w.match(/[\p{L}\p{N}]/u)?.[0] ?? '').join('').slice(0, 2).toUpperCase() || '♚';

  // One rating, the profile's own (it may be stored as a string); 800 (the starting rating) for a guest
  const parsedElo = Number(profile?.elo);
  const rating = Number.isFinite(parsedElo) && parsedElo > 0 ? Math.round(parsedElo) : 800;

  // Everything below comes from this player's own game log on this device
  // Games from the player's other devices are merged in once the cloud history arrives.
  const [historySynced, setHistorySynced] = useState(0);
  useEffect(() => {
    if (!user?.uid) return;
    let alive = true;
    syncGameLogs(user.uid).then(() => { if (alive) setHistorySynced(n => n + 1); });
    return () => { alive = false; };
  }, [user?.uid]);
  const logs = useMemo(() => getLocalGameLogs(), [profile?.gamesPlayed, historySynced]);
  const stats = useMemo(() => computeProfileStats(logs, rating, TIME_CONTROLS, pgn => openingFromPgn(pgn)), [logs, rating]);

  const gameLogs = useMemo(() => logs.filter(isGameLog), [logs]);
  const matches: MatchItem[] = useMemo(
    // Every game in the history; the Games tab pages through them.
    () => logs.filter(isGameLog).map((l, i) => ({
      id: l.id || `log-${i}`,
      opponentName: l.opponentName || 'Opponent',
      opponentRating: l.opponentElo || 0,
      result: outcomeOf(l.result),
      ratingChange: typeof l.eloChange === 'number' ? l.eloChange : 0,
      accuracy: typeof l.accuracy === 'number' ? l.accuracy : null,
      timeControl: l.timeControlName || 'Unlimited',
      category: categoryOf(l.timeControlName || '', TIME_CONTROLS),
      mode: l.mode || '',
      playerColor: l.playerColor === 'b' ? 'b' : 'w',
      date: l.date ? new Date(l.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '',
      openingName: openingFromPgn(l.pgn),
      moves: l.movesCount || 0,
      pgn: l.pgn,
      fen: l.finalFen,
    })),
    [logs]
  );

  const chartFor = (range: '1W' | '1M' | '1Y' | 'ALL'): ChartPoint[] => {
    const days = { '1W': 7, '1M': 30, '1Y': 365, ALL: 36500 }[range];
    const since = Date.now() - days * 86400000;
    const points = stats.history.filter(p => new Date(p.date).getTime() >= since);
    if (points.length < 2) return [];
    return points.map(p => {
      const d = new Date(p.date);
      return {
        date: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        fullDate: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
        rating: p.rating,
        change: p.change === undefined ? '' : p.change >= 0 ? `+${p.change}` : `${p.change}`,
        opponent: p.opponent ?? 'start',
      };
    });
  };
  const overviewChart = useMemo(() => chartFor('ALL'), [stats]); // eslint-disable-line react-hooks/exhaustive-deps

  // Activity streak: finished games and solved daily puzzles, on this device
  const puzzleDays = useMemo(() => loadDailyProgress().solvedDates ?? [], [logs]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeDays = useMemo(() => activeDaysFrom(logs.filter(isGameLog).map(l => l.date).filter(Boolean), puzzleDays), [logs, puzzleDays]);
  const streak = useMemo(() => computeActivityStreak(activeDays, dayKeyOf(Date.now())), [activeDays]);

  // Milestones are worked out from the player's own records each time; nothing is awarded or stored.
  const coachAccount = user?.uid || profile?.uid || 'guest';
  const achievements = useMemo(() => computeMilestones({
    logs, stats, respectPoints: Number(profile?.respectPoints) || 0, puzzleDays, activeDays,
    coach: loadMemory(coachAccount), friends: friends.length,
  }), [logs, stats, profile?.respectPoints, puzzleDays, activeDays, coachAccount, friends.length]);
  const earned = achievements.filter(a => a.earned).length;
  const dna = useMemo(() => computeChessDna(logs, loadMemory(coachAccount), openingFromPgn), [logs, coachAccount]);
  const bestStreak = useMemo(() => longestRun(activeDays).longest, [activeDays]);
  // The latest game's rating change, when the log recorded one.
  const lastGame = useMemo(() => logs.filter(isGameLog)[0], [logs]);
  const ratingDelta = typeof lastGame?.eloChange === 'number' ? lastGame.eloChange : null;

  const friendRows: FriendRow[] = friends.map(f => ({ id: f.uid, name: f.displayName, rating: f.elo, online: !!f.isOnline, badge: f.rankBadge || '', avatar: f.photoURL || '' }));

  const handleShare = () => {
    void copyText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  // `isOwner` is the app's owner role, not this profile's owner: the private gate is about
  // whether the person looking is the player whose profile this is.
  const viewingOwnProfile = !!user && (!profile?.uid || profile.uid === user.uid);
  if (profile && profile.isPublic === false && !viewingOwnProfile) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-center px-4" style={{ color: 'var(--ds-text)' }}>
        <Lock className="w-12 h-12 mb-4" style={{ color: 'var(--ds-text-3)' }} aria-hidden />
        <h2 className="text-xl font-semibold mb-2">Private profile</h2>
        <p className="text-sm max-w-sm" style={{ color: 'var(--ds-text-2)' }}>This profile is private and cannot be viewed.</p>
      </div>
    );
  }

  const avatar = avatarUrl && avatarUrl !== failedAvatar ? (
    <img src={avatarUrl} alt={displayName} className="w-[72px] h-[72px] sm:w-24 sm:h-24 rounded-2xl object-cover" referrerPolicy="no-referrer" onError={() => setFailedAvatar(avatarUrl)} />
  ) : (
    <div role="img" aria-label={displayName} className="w-[72px] h-[72px] sm:w-24 sm:h-24 rounded-2xl flex items-center justify-center text-2xl sm:text-3xl font-semibold select-none" style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
      {initials}
    </div>
  );

  const badges = (
    <>
      {titleBadge && <span className={chip} style={{ background: 'var(--ds-fill-hover)', color: 'var(--ds-text)' }}>{titleBadge}</span>}
      {isOwner && <span className={chip} style={{ background: 'var(--ds-accent-soft)', color: 'var(--ds-accent-text)' }}>Founder</span>}
      {isSkyAccount && <span className={chip} style={{ background: 'var(--ds-accent-soft)', color: 'var(--ds-accent-text)' }}>Celestial</span>}
      {/* Special badges such as 💎 PRO (set by staff); the default "#12" numbering stays in the account panel. */}
      {profile?.customBadge && !/^#\d+$/.test(profile.customBadge.trim()) && !isOwner && (
        <span className={chip} style={{ background: 'var(--ds-accent-soft)', color: 'var(--ds-accent-text)' }}><EmojiText text={profile.customBadge} /></span>
      )}
    </>
  );

  const tabs: TabDef[] = [
    { id: 'overview', label: 'Overview', icon: <Compass className="w-4 h-4" /> },
    { id: 'games', label: 'Games', icon: <History className="w-4 h-4" />, count: matches.length },
    { id: 'statistics', label: 'Statistics', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'achievements', label: 'Achievements', icon: <Award className="w-4 h-4" />, count: `${earned}/${achievements.length}` },
    { id: 'friends', label: 'Friends', icon: <Users className="w-4 h-4" />, count: friendRows.length },
  ];

  return (
    <PanelContainer className="min-h-[100dvh] pb-24 md:pb-12">
      <ProfileHeader
        displayName={displayName}
        username={username}
        onChooseUsername={signedInPlayer ? () => setChoosingUsername(true) : undefined}
        avatar={avatar}
        onEditAvatar={() => setAvatarOpen(true)}
        flag={profile?.flag || undefined}
        country={profile?.country || undefined}
        memberSince={joinDate((profile as { createdAt?: unknown } | null)?.createdAt)}
        // Your own profile has no presence to report; it only notes when this device is offline.
        online={online ? undefined : false}
        badges={badges}
        respect={<RespectHonorBadge respectPoints={profile?.respectPoints ?? 100} honorRank={profile?.honorRank} rankBadge={profile?.rankBadge} variant="header-rank" />}
        bio={profile?.customStatus || undefined}
        rating={rating}
        ratingDelta={ratingDelta}
        peak={stats.peak}
        games={stats.total.games}
        wins={stats.total.wins}
        losses={stats.total.losses}
        winRate={stats.total.winRate}
        streak={streak.length}
        bestStreak={bestStreak}
        copied={copied}
        onNewGame={onChallenge}
        onFriends={onOpenFriends}
        onShare={handleShare}
        onSettings={onEditProfileModal}
        onSignOut={profile ? handleSignOut : undefined}
        bannerId={profile?.bannerId}
        onChangeBanner={profile ? id => { void updateProfileDetails({ bannerId: id }); } : undefined}
      />

      <ProfileTabs tabs={tabs} active={activeTab} onChange={setActiveTab} />

      <div role="tabpanel" id={`pf-panel-${activeTab}`} aria-labelledby={`pf-tab-${activeTab}`} tabIndex={0} className="outline-none">
        {activeTab === 'overview' && (
          <OverviewTab stats={stats} rating={rating} matches={matches} chartData={overviewChart} earned={earned} totalAchievements={achievements.length} onTab={setActiveTab} onNewGame={onChallenge} streak={streak} dna={dna} milestones={achievements} />
        )}
        {activeTab === 'games' && <GamesTab matches={matches} onAnalyze={onAnalyzeGame} onNewGame={onChallenge} />}
        {activeTab === 'statistics' && <StatisticsTab uid={user?.uid || profile?.uid || 'guest'} logs={gameLogs} stats={stats} rating={rating} chartFor={chartFor} practice={profile && !profile.isGuest ? {
          rating: typeof profile.practiceRating === 'number' ? profile.practiceRating : null,
          games: profile.practiceGames || 0, wins: profile.practiceWins || 0, losses: profile.practiceLosses || 0, draws: profile.practiceDraws || 0,
        } : undefined} />}
        {activeTab === 'achievements' && <AchievementsTab achievements={achievements} />}
        {activeTab === 'friends' && <FriendsTab friends={friendRows} signedIn={!!user && !profile?.isGuest} onOpenFriends={onOpenFriends} />}
      </div>

      <ChessAvatarModal isOpen={avatarOpen} onClose={() => setAvatarOpen(false)} />
      {choosingUsername && <UsernamePrompt onClose={() => setChoosingUsername(false)} />}
    </PanelContainer>
  );
};
