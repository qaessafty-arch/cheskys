import React, { useState, useEffect } from 'react';
import { showStat } from '../config/privilegedAccounts';
import { PanelContainer } from './PanelContainer';
import { Trophy, Search, Zap, ChevronLeft, ChevronRight, Flame, Snowflake, Medal, Shield, Globe, Users, Clock, Hash, Percent, History, BarChart2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { fetchRankedPlayers, fetchRankForScore, fetchPinnedPlayers, RankedPlayer } from '../services/leaderboardService';
import { FriendUser } from '../types/chess';
import { useSocialGraph } from '../hooks/useSocialGraph';
import { fetchSuggestedPlayers } from '../services/friendService';
import { PlayerRow, RelationButton } from './social/PlayerRow';

/** A JSON reply from the ranking server (absent on static hosting, where /api returns a page). */
const isJson = (r: Response) => r.ok && (r.headers.get('content-type') || '').includes('application/json');
import { TableRowsSkeleton } from '../system/Skeleton';
import { ThroneHall, type ThronePlayer } from './ThroneHall';

interface LeaderboardUser {
  uid: string;
  /** The owner or Sky account, pinned to the top. */
  pinned?: 'owner' | 'sky';
  displayName: string;
  username: string;
  photoURL: string;
  avatar: string;
  country: string;
  flag: string;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  streak: number;
  streakType: 'win' | 'loss';
  rank: number;
  title: string;
  honorRank?: string;
  isCurrentUser?: boolean;
}

interface HistogramData {
  range: string;
  count: number;
  start: number;
}

const PAGE_SIZE = 50;
// Unreachable avatar URLs would show the browser's broken-image icon: swap in a
// plain king silhouette instead (inline SVG, allowed by the CSP's data: img-src).
const AVATAR_PLACEHOLDER = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#52673A"/><text x="32" y="44" font-size="34" text-anchor="middle" fill="#F5C453">♚</text></svg>'
)}`;
const replaceBrokenAvatar = (e: React.SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  if (img.src !== AVATAR_PLACEHOLDER) img.src = AVATAR_PLACEHOLDER;
};

const buildLocalHistogram = (list: LeaderboardUser[]): HistogramData[] => {
  const counts = new Map<number, number>();
  list.forEach(p => {
    const start = Math.floor(p.elo / 200) * 200;
    counts.set(start, (counts.get(start) || 0) + 1);
  });
  return [...counts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([start, count]) => ({ range: `${start}-${start + 200}`, count, start }));
};

// The rating bracket that holds the middle player, weighting each bracket by its player count.
const medianBracket = (data: HistogramData[]): string | null => {
  const sorted = [...data].sort((a, b) => a.start - b.start);
  const total = sorted.reduce((sum, d) => sum + d.count, 0);
  if (total === 0) return null;
  let seen = 0;
  for (const d of sorted) {
    seen += d.count;
    if (seen >= total / 2) return `${d.start}–${d.start + 200}`;
  }
  return null;
};

const asFriendUser = (p: LeaderboardUser): FriendUser => ({
  uid: p.uid,
  displayName: p.displayName,
  username: p.username || undefined,
  photoURL: p.photoURL || p.avatar || undefined,
  elo: p.elo,
  respectPoints: 0,
  honorRank: p.honorRank || '',
  rankBadge: '',
});

export const WorldwideLeaderboardView: React.FC<{ onOpenChat?: (friend: FriendUser) => void }> = ({ onOpenChat }) => {
  const { user, profile, isGuest } = useAuth();
  // Friends, requests and suggestions for the signed-in player.
  const graph = useSocialGraph(user?.uid, !!user && !isGuest);
  const [suggested, setSuggested] = useState<FriendUser[]>([]);
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);
  const notify = (text: string, ok: boolean) => {
    setToast({ text, ok });
    setTimeout(() => setToast(t => (t?.text === text ? null : t)), 3500);
  };
  const socialKey = [...graph.friendIds, ...graph.outgoing.map(r => r.toUserId), ...graph.incoming.map(r => r.fromUserId), ...graph.blocked.map(b => b.uid)].join(',');
  useEffect(() => {
    if (!user?.uid || isGuest) return;
    const myElo = typeof profile?.elo === 'number' ? profile.elo : 800;
    fetchSuggestedPlayers(user.uid, myElo, new Set(socialKey.split(',').filter(Boolean)), 5).then(setSuggested);
  }, [user?.uid, isGuest, socialKey, profile?.elo]);
  const [activeMode, setActiveMode] = useState<'bullet' | 'blitz' | 'rapid' | 'puzzle' | 'daily'>('blitz');
  const [scope, setScope] = useState<'global' | 'country' | 'friends'>('global');
  const [period, setPeriod] = useState<'week' | 'month' | 'all'>('all');
  
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [players, setPlayers] = useState<LeaderboardUser[]>([]);
  // The founders, shown on their thrones above the numbered board.
  const [thrones, setThrones] = useState<ThronePlayer[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  // Rows read directly from Firestore when the server ranking is unavailable.
  const directRowsRef = React.useRef<{ key: string; rows: RankedPlayer[] } | null>(null);
  const friendIdsRef = React.useRef<Set<string>>(new Set());
  const [histogramData, setHistogramData] = useState<HistogramData[]>([]);
  
  const [myRankData, setMyRankData] = useState<LeaderboardUser | null>(null);

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 500);
    return () => clearTimeout(handler);
  }, [search]);

  // Reset page on filter change
  useEffect(() => {
    setPage(1);
  }, [activeMode, scope, period]);

  // Fetch Leaderboard
  useEffect(() => {
    const fetchLeaderboard = async () => {
      setIsLoading(true);
      try {
        let url = `/api/leaderboard?mode=${activeMode}&scope=${scope}&period=${period}&page=${page}&limit=50&search=${debouncedSearch}`;
        if (scope === 'country' && profile?.country) {
          url += `&country=${profile.country}`;
        }
        
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        // Static hosting has no ranking server: skip straight to the direct read below.
        const data = isJson(res) ? await res.json() : {};
        
        if (Array.isArray(data.data) && data.data.length > 0 && scope !== 'friends') {
          let formattedPlayers = data.data.map((p: any) => ({
            ...p,
            isCurrentUser: p.uid === user?.uid
          }));
          // The founders take the thrones and Sky leads the board, as in the direct read below.
          const { owners, sky } = await fetchPinnedPlayers();
          const ownerIds = new Set(owners.map(p => p.uid));
          setThrones(owners.map(p => ({ ...p, isCurrentUser: p.uid === user?.uid })));
          formattedPlayers = formattedPlayers.filter((p: any) => !ownerIds.has(p.uid));
          if (page === 1 && scope === 'global' && !debouncedSearch.trim()) {
            const skyIds = new Set(sky.map(p => p.uid));
            formattedPlayers = [...sky, ...formattedPlayers.filter((p: any) => !skyIds.has(p.uid))]
              .map((p: any, i: number) => ({ ...p, rank: i + 1, isCurrentUser: p.uid === user?.uid }));
          }
          setPlayers(formattedPlayers);
          setTotalPages(data.totalPages || 1);
          setNeedsSignIn(false);
          setIsLoading(false);
          return;
        }
      } catch (e) {
        console.error('Failed to fetch leaderboard', e);
      }
      // The server could not read the ranking (it has no signed-in Firestore session), so
      // signed-in players read the same users collection directly. Guests cannot read it.
      if (!user?.uid) {
        setPlayers([]);
        setThrones([]);
        setTotalPages(1);
        setNeedsSignIn(true);
        setIsLoading(false);
        return;
      }
      setNeedsSignIn(false);
      try {
        const key = `${activeMode}:${user.uid}`;
        if (directRowsRef.current?.key !== key) {
          directRowsRef.current = { key, rows: await fetchRankedPlayers('elo', 500, user.uid, activeMode) };
        }
        const allRows = directRowsRef.current.rows;
        setThrones(allRows.filter(p => p.pinned === 'owner'));
        let rows = allRows.filter(p => p.pinned !== 'owner');
        const term = debouncedSearch.trim().toLowerCase().replace('@', '');
        if (term) rows = rows.filter(p => p.displayName.toLowerCase().includes(term) || p.username.toLowerCase().includes(term));
        if (scope === 'country' && profile?.country) rows = rows.filter(p => p.country === profile.country);
        if (scope === 'friends') rows = rows.filter(p => p.uid === user.uid || friendIdsRef.current.has(p.uid));
        setPlayers(rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE));
        setTotalPages(Math.max(1, Math.ceil(rows.length / PAGE_SIZE)));
        setHistogramData(buildLocalHistogram(directRowsRef.current.rows.filter(r => !r.pinned)));
        const mine = directRowsRef.current.rows.find(p => p.uid === user.uid);
        if (mine) {
          setMyRankData(mine);
        } else if (profile && typeof profile.elo === 'number') {
          const rank = (profile.gamesPlayed || 0) > 0 ? await fetchRankForScore('elo', profile.elo, activeMode) : null;
          setMyRankData({
            uid: user.uid,
            displayName: profile.displayName,
            username: profile.username || '',
            photoURL: profile.photoURL || '',
            avatar: profile.photoURL || '',
            country: profile.country,
            flag: profile.flag,
            elo: profile.elo,
            wins: profile.wins || 0,
            losses: profile.losses || 0,
            draws: profile.draws || 0,
            winRate: 0,
            streak: 0,
            streakType: 'win',
            rank: rank || 0,
            title: '',
            isCurrentUser: true
          });
        }
      } catch (e) {
        console.error('Failed to read leaderboard from Firestore', e);
        setPlayers([]);
        setTotalPages(1);
      }
      setIsLoading(false);
    };
    
    fetchLeaderboard();
  }, [activeMode, scope, period, page, debouncedSearch, user?.uid, profile?.country, scope === 'friends' ? graph.friendIds.size : 0]);
  
  // Fetch Histogram & My Rank
  useEffect(() => {
    const fetchMeta = async () => {
      try {
        const histData = await fetch(`/api/leaderboard/distribution?mode=${activeMode}`, { signal: AbortSignal.timeout(8000) })
          .then(r => (isJson(r) ? r.json() : null))
          .catch(() => null);
        if (Array.isArray(histData) && histData.length > 0) setHistogramData(histData);
        
        if (user?.uid) {
          const rankRes = await fetch(`/api/leaderboard/rank/${user.uid}?mode=${activeMode}`);
          if (isJson(rankRes)) {
            const rankData = await rankRes.json();
            if (rankData.userData) {
              setMyRankData({
                ...rankData.userData,
                isCurrentUser: true
              });
            }
          }
        }
      } catch (e) {
        console.error('Failed to fetch metadata', e);
      }
    };
    
    fetchMeta();
  }, [activeMode, user?.uid]);

  friendIdsRef.current = graph.friendIds;
  const top3 = players.slice(0, 3);
  
  // Helper to render title badge
  const renderTitleBadge = (title: string) => {
    if (!title) return null;
    let bg = 'bg-slate-700/50 text-slate-300 border-slate-600/50';
    if (title === 'CELESTIAL') bg = 'bg-gradient-to-r from-purple-500/30 to-sky-500/30 text-purple-200 border-purple-400/50 shadow-[0_0_15px_rgba(8,124,255,0.4)] animate-pulse';
    else if (title === 'GM') bg = 'bg-red-500/20 text-red-300 border-red-500/40 shadow-[0_0_10px_rgba(239,68,68,0.3)]';
    else if (title === 'IM') bg = 'bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-[0_0_10px_rgba(245,158,11,0.3)]';
    else if (title === 'FM') bg = 'bg-blue-500/20 text-blue-300 border-blue-500/40 shadow-[0_0_10px_rgba(59,130,246,0.3)]';
    else if (title === 'NM') bg = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-[0_0_10px_rgba(16,185,129,0.3)]';
    
    return (
      <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-sm border ${bg}`}>
        {title === 'CELESTIAL' ? '🦋 CELESTIAL' : title}
      </span>
    );
  };

  const getRankMedal = (rank: number, uid?: string) => {
    if (rank === 1) return <Medal className="w-5 h-5 text-yellow-400 drop-shadow-[0_0_8px_rgba(250,204,21,0.6)]" />;
    if (rank === 2) return <Medal className="w-5 h-5 text-slate-300 drop-shadow-[0_0_8px_rgba(203,213,225,0.6)]" />;
    if (rank === 3) return <Medal className="w-5 h-5 text-amber-600 drop-shadow-[0_0_8px_rgba(217,119,6,0.6)]" />;
    return <span className="text-white/40 font-mono text-sm">{rank}</span>;
  };

  // Reorder Top 3 for visual podium (2, 1, 3)
  const podiumPlayers = [top3[1], top3[0], top3[2]].filter(Boolean);

  return (
    <PanelContainer className="min-h-[100dvh] pb-24 md:pb-12 text-slate-100 font-ui overflow-y-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4 glass-panel p-5 rounded-3xl border border-[#F5C453]/30 shadow-2xl relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-[#F5C453]/10 rounded-full blur-3xl pointer-events-none" />
        <div className="flex items-center gap-4 z-10">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#8C2425] via-[#52673A] to-[#F5C453] p-0.5 shadow-lg flex-shrink-0">
            <div className="w-full h-full bg-black/60 backdrop-blur-md rounded-2xl flex items-center justify-center">
              <Trophy className="w-7 h-7 text-[#F5C453]" />
            </div>
          </div>
          <div>
            <h1 className="text-2xl font-black text-white tracking-tight">Leaderboard</h1>
            <p className="text-sm text-[#DFD0B0]/70">See the top players and play rated games to move up.</p>
            {needsSignIn && (
              <p className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[11px] font-bold text-amber-300">
                Sign in to see the worldwide ranking
              </p>
            )}
          </div>
        </div>
        
        {/* Search Bar */}
        <div className="relative w-full md:w-64 z-10">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search player..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/50 border border-white/10 text-sm text-white focus:outline-none focus:border-[#F5C453]/50 transition-colors placeholder:text-white/30"
          />
        </div>
      </div>

      {/* Filters Ribbon */}
      <div className="flex flex-col lg:flex-row items-center gap-4">
        {/* Modes */}
        <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-black/40 border border-white/5 w-full lg:w-auto overflow-x-auto hide-scrollbar">
          {[
            { id: 'bullet', label: 'Bullet', icon: <Zap className="w-3.5 h-3.5" /> },
            { id: 'blitz', label: 'Blitz', icon: <Flame className="w-3.5 h-3.5" /> },
            { id: 'rapid', label: 'Rapid', icon: <Clock className="w-3.5 h-3.5" /> },
            { id: 'puzzle', label: 'Puzzles', icon: <Shield className="w-3.5 h-3.5" /> },
            { id: 'daily', label: 'Daily', icon: <History className="w-3.5 h-3.5" /> },
          ].map(m => (
            <button
              key={m.id}
              onClick={() => setActiveMode(m.id as any)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                activeMode === m.id
                  ? 'bg-gradient-to-r from-[#8C2425] to-[#52673A] text-white shadow-md border border-[#F5C453]/30'
                  : 'text-white/60 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              {m.icon}
              <span>{m.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 ml-auto w-full lg:w-auto">
          {/* Scope Filters */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-black/40 border border-white/5">
            {[
              { id: 'global', label: 'Worldwide', icon: <Globe className="w-4 h-4" /> },
              { id: 'country', label: 'My country', icon: <span className="text-sm" aria-hidden>🏳️</span> },
              { id: 'friends', label: 'Friends', icon: <Users className="w-4 h-4" /> }
            ].map(s => (
              <button
                key={s.id}
                type="button"
                aria-label={s.label}
                title={s.label}
                aria-pressed={scope === s.id}
                onClick={() => setScope(s.id as any)}
                className={`p-2 rounded-lg transition-all ${
                  scope === s.id ? 'bg-white/10 text-[#F5C453]' : 'text-white/40 hover:text-white/80'
                }`}
              >
                {s.icon}
              </button>
            ))}
          </div>

          {/* Period Filters */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-black/40 border border-white/5">
            {['week', 'month', 'all'].map(p => (
              <button
                key={p}
                onClick={() => setPeriod(p as any)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg capitalize transition-all ${
                  period === p ? 'bg-white/10 text-white' : 'text-white/40 hover:text-white/80'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Podium & Table */}
        <div className="xl:col-span-8 flex flex-col gap-6">
          
          {/* The founders' thrones, above every ranked player */}
          {page === 1 && !search && scope === 'global' && <ThroneHall thrones={thrones} />}

          {/* Top 3 Podium Hero */}
          {page === 1 && !search && podiumPlayers.length > 0 && (
            <div className="glass-panel p-6 sm:p-8 rounded-3xl border border-[#F5C453]/20 flex items-end justify-center gap-4 sm:gap-8 h-[240px]">
              {podiumPlayers.map((p, i) => {
                const isFirst = p.rank === 1;
                const isSecond = p.rank === 2;
                const isThird = p.rank === 3;
                const height = isFirst ? 'h-32' : isSecond ? 'h-24' : 'h-20';
                const color = isFirst ? 'from-yellow-600/40 to-yellow-900/40 border-yellow-500/50' 
                            : isSecond ? 'from-slate-500/40 to-slate-800/40 border-slate-400/50'
                            : 'from-amber-700/40 to-amber-900/40 border-amber-600/50';

                return (
                  <div key={p.uid} className="flex flex-col items-center gap-3">
                    <div className="flex flex-col items-center gap-1.5">
                      {renderTitleBadge(p.title)}
                      <div className={`relative rounded-full p-1 border-2 ${isFirst ? 'border-yellow-400' : isSecond ? 'border-slate-300' : 'border-amber-600'}`}>
                        {p.photoURL || p.avatar ? (
                          <img src={p.photoURL || p.avatar} alt={p.displayName} onError={replaceBrokenAvatar} className={`${isFirst ? 'w-14 h-14' : 'w-12 h-12'} rounded-full object-cover`} />
                        ) : (
                          <div className={`${isFirst ? 'w-14 h-14' : 'w-12 h-12'} rounded-full bg-black/50 flex items-center justify-center font-bold`}>
                            {p.displayName.charAt(0)}
                          </div>
                        )}
                        <div className="absolute -bottom-2 -right-2 bg-black rounded-full border border-white/20 p-0.5">
                          {p.flag}
                        </div>
                      </div>
                      <span className="text-xs font-bold text-white truncate max-w-[80px]">{p.displayName}</span>
                    </div>
                    
                    <div className={`w-20 sm:w-24 ${height} rounded-t-xl bg-gradient-to-b ${color} border-t-2 flex flex-col items-center justify-start pt-3 shadow-[0_0_20px_rgba(0,0,0,0.5)] ${p.pinned === 'sky' ? 'from-purple-600/40 to-purple-900/40 border-purple-500/50' : ''}`}>
                      <span className="text-2xl font-black text-white/90">
                        {p.rank}
                      </span>
                      <span className="text-xs font-mono font-bold text-white/70">
                        {showStat(p.elo)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Leaderboard Table Container */}
          <div className="glass-panel rounded-3xl border border-white/10 overflow-hidden flex flex-col relative">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[700px]">
                <thead>
                  <tr className="bg-black/40 border-b border-white/10">
                    <th className="p-4 text-xs font-bold text-white/50 w-16 text-center">Rank</th>
                    <th className="p-4 text-xs font-bold text-white/50">Player</th>
                    <th className="p-4 text-xs font-bold text-white/50 text-right">Rating</th>
                    <th className="p-4 text-xs font-bold text-white/50 text-right">W/L/D</th>
                    <th className="p-4 text-xs font-bold text-white/50 text-right">Win %</th>
                    <th className="p-4 text-xs font-bold text-white/50 text-right">Streak</th>
                    {user && !isGuest && <th className="p-4 text-xs font-bold text-white/50 text-right"><span className="sr-only">Friend</span></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {isLoading ? (
                    <tr>
                      <td colSpan={7} className="px-4" role="status" aria-busy="true">
                        <span className="sr-only">Loading ranking data…</span>
                        <div className="sys-skeleton"><TableRowsSkeleton rows={8} columns={6} /></div>
                      </td>
                    </tr>
                  ) : players.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-white/50">
                        {/* Pinned to the visible part of the horizontally scrolling table on phones. */}
                        <p className="sticky left-4 max-w-[16rem] sm:static sm:max-w-none sm:text-center whitespace-normal">
                          {needsSignIn ? 'Sign in with Google to see real players.' : scope === 'friends' ? 'No friends on the board yet. Add players from the list or the suggestions.' : 'No ranked players yet. Finish a game against the bot to appear here.'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    players.map((p) => (
                      <tr 
                        key={p.uid} 
                        className={`transition-colors hover:bg-white/[0.02] ${p.isCurrentUser ? 'bg-[#52673A]/20' : ''}`}
                      >
                        <td className="p-4 text-center">
                          <div className="flex justify-center">{getRankMedal(p.rank, p.uid)}</div>
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            <div className="relative">
                              {p.photoURL || p.avatar ? (
                                <img src={p.photoURL || p.avatar} alt={p.displayName} onError={replaceBrokenAvatar} className="w-8 h-8 rounded-full object-cover border border-white/10" />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-xs font-bold border border-white/10">
                                  {p.displayName.charAt(0)}
                                </div>
                              )}
                              <span className="absolute -bottom-1 -right-1 text-[10px] bg-black rounded-full leading-none">{p.flag}</span>
                            </div>
                            <div className="flex flex-col">
                              <div className="flex items-center gap-1.5">
                                {renderTitleBadge(p.title)}
                                <span className={`text-sm font-bold ${p.isCurrentUser ? 'text-[#F5C453]' : 'text-white'}`}>
                                  {p.displayName}
                                </span>
                              </div>
                              {p.username && <span className="text-[10px] font-mono text-white/40">@{p.username}</span>}
                            </div>
                          </div>
                        </td>
                        <td className="p-4 text-right">
                          <span className={`text-sm font-black font-mono ${p.isCurrentUser ? 'text-[#F5C453]' : p.pinned === 'sky' ? 'text-purple-300' : 'text-white/90'}`}>
                            {showStat(p.elo)}
                          </span>
                        </td>
                        <td className="p-4 text-right">
                          <span className="text-xs font-mono text-white/60">
                            <span className="text-emerald-400">{p.wins}</span>/
                            <span className="text-rose-400">{p.losses}</span>/
                            <span className="text-slate-400">{p.draws}</span>
                          </span>
                        </td>
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <span className="text-xs font-bold text-white/80">{p.winRate}%</span>
                          </div>
                        </td>
                        <td className="p-4 text-right">
                          {p.streak > 0 ? (
                            <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black ${
                              p.streakType === 'win' 
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            }`}>
                              {p.streakType === 'win' ? <Flame className="w-3 h-3" /> : <Snowflake className="w-3 h-3" />}
                              <span>{p.streak}{p.streakType === 'win' ? 'W' : 'L'}</span>
                            </div>
                          ) : (
                            <span className="text-white/20">-</span>
                          )}
                        </td>
                        {user && !isGuest && (
                          <td className="p-4 text-right">
                            <RelationButton player={asFriendUser(p)} relation={graph.relationTo(p.uid)} graph={graph} onMessage={onOpenChat} onResult={notify} compact />
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Sticky "Your Rank" Row */}
            {myRankData && !isLoading && (
              <div className="border-t border-[#F5C453]/40 bg-gradient-to-r from-[#161c12] to-[#1a2315] p-0">
                <table className="w-full text-left border-collapse min-w-[700px]">
                  <tbody>
                    <tr>
                      <td className="p-4 text-center w-16">
                        <div className="flex justify-center text-[#F5C453] font-bold text-xs whitespace-nowrap">
                          {myRankData.pinned === 'owner' ? '👑 Throne' : myRankData.rank ? `#${myRankData.rank}` : 'Unranked — Play a rated game to appear'}
                        </div>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <div className="relative">
                            <div className="w-8 h-8 rounded-full bg-[#52673A]/40 flex items-center justify-center text-xs font-bold border border-[#F5C453]/40">
                              You
                            </div>
                          </div>
                          <div className="flex flex-col">
                            <div className="flex items-center gap-1.5">
                              {renderTitleBadge(myRankData.title)}
                              <span className="text-sm font-bold text-[#F5C453]">
                                {myRankData.displayName}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-4 text-right">
                        <span className="text-sm font-black font-mono text-[#F5C453]">
                          {showStat(myRankData.elo)}
                        </span>
                      </td>
                      <td className="p-4 text-right">
                        <span className="text-xs font-mono text-white/60">
                          {myRankData.wins}/{myRankData.losses}/{myRankData.draws}
                        </span>
                      </td>
                      <td className="p-4 text-right">
                        <span className="text-xs font-bold text-[#F5C453]">{myRankData.winRate}%</span>
                      </td>
                      <td className="p-4 text-right">
                        <span className="text-xs font-bold text-white/60">-</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination */}
            <div className="p-4 border-t border-white/10 bg-black/40 flex items-center justify-between">
              <span className="text-xs text-white/40 font-mono">
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={page === 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white transition-colors disabled:opacity-30 border border-white/10"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next page"
                  disabled={page === totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white transition-colors disabled:opacity-30 border border-white/10"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Rating Distribution */}
        <div className="xl:col-span-4 flex flex-col gap-6">
          {user && !isGuest && suggested.length > 0 && (
            <div className="glass-panel p-5 rounded-3xl border border-white/10 shadow-xl space-y-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2 mb-2">
                <Users className="w-4 h-4 text-[#F5C453]" />
                <span>Suggested players</span>
              </h3>
              {suggested.map(p => (
                <PlayerRow key={p.uid} player={p} graph={graph} onMessage={onOpenChat} onResult={notify} />
              ))}
            </div>
          )}
          <div className="glass-panel p-5 rounded-3xl border border-white/10 shadow-xl">
            <h3 className="text-sm font-bold text-white flex items-center gap-2 mb-6">
              <BarChart2 className="w-4 h-4 text-blue-400" />
              <span>Rating Distribution</span>
            </h3>
            
            <div className="h-[300px] w-full">
              {histogramData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={histogramData} margin={{ top: 5, right: 5, left: -20, bottom: 5 }}>
                    <XAxis 
                      dataKey="range" 
                      tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }} 
                      axisLine={false} 
                      tickLine={false} 
                    />
                    <YAxis 
                      tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }} 
                      axisLine={false} 
                      tickLine={false} 
                    />
                    <Tooltip 
                      cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                      contentStyle={{ backgroundColor: 'rgba(0,0,0,0.8)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px' }}
                      itemStyle={{ color: '#fff', fontSize: '12px', fontWeight: 'bold' }}
                      labelStyle={{ color: 'rgba(255,255,255,0.5)', fontSize: '10px', marginBottom: '4px' }}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {histogramData.map((entry, index) => {
                        // Highlight user's bracket
                        let isUserBracket = false;
                        if (myRankData) {
                          const userElo = myRankData.elo;
                          const bracketStart = Math.floor(userElo / 200) * 200;
                          isUserBracket = entry.start === bracketStart;
                        }
                        
                        return (
                          <Cell 
                            key={`cell-${index}`} 
                            fill={isUserBracket ? '#F5C453' : 'rgba(82, 103, 58, 0.6)'} 
                          />
                        );
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-white/30 text-xs">
                  Not enough data for distribution
                </div>
              )}
            </div>
            
            <div className="mt-4 p-4 rounded-xl bg-black/30 border border-white/5 flex flex-col gap-2">
              <div className="text-xs text-white/50">Median Rating</div>
              <div className="text-xl font-black text-white font-mono">
                {medianBracket(histogramData) ?? '—'}
              </div>
            </div>
          </div>
        </div>
        
      </div>
      {toast && (
        <div role="status" className={`fixed left-1/2 -translate-x-1/2 bottom-6 z-50 px-4 py-2.5 rounded-xl text-sm font-bold shadow-xl ${toast.ok ? 'bg-emerald-500 text-black' : 'bg-rose-500 text-white'}`}>
          {toast.text}
        </div>
      )}
    </PanelContainer>
  );
};
