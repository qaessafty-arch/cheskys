import React, { useState, useEffect } from 'react';
import { EmojiText } from './EmojiText';
import { useDialogRef } from '../system/useDialogRef';
import { showStat } from '../config/privilegedAccounts';
import { motion, AnimatePresence } from 'motion/react';
import { RespectProfile, RespectLeaderboardEntry } from '../types/chess';
import { HONOR_RANKS, getHonorRank } from '../utils/respectSystem';
import { fetchRankForScore } from '../services/leaderboardService';
import { Trophy, Sword, HeartHandshake, Shield, Sparkles, X, Award, ChevronRight, Flame, RefreshCw, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { useGlassFloat } from '../hooks/useGlassFloat';

interface LeaderboardModalProps {
  profile: RespectProfile;
  onClose: () => void;
}

const AVATAR_PLACEHOLDER = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#1F293D"/><text x="32" y="44" font-size="34" text-anchor="middle" fill="#F59E0B">♚</text></svg>'
)}`;

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({ profile, onClose }) => {
  const dialogRef = useDialogRef(onClose);
  const { syncWithCloudLeaderboard, user, profile: account } = useAuth();
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'leaderboard' | 'ranks' | 'lore'>('leaderboard');
  const [leaderboardType, setLeaderboardType] = useState<'respect' | 'elo'>('respect');
  const [leaderboard, setLeaderboard] = useState<RespectLeaderboardEntry[]>([]);
  const [isLoadingCloud, setIsLoadingCloud] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const rankInfo = getHonorRank(profile.respectPoints);
  const floatVariants = useGlassFloat(1.15);

  const fetchCloudData = async (type: 'respect' | 'elo') => {
    setLoadError(null);
    // The ranking lives in Firestore, which only signed-in players can read.
    if (!user || !account || account.isGuest) {
      setLeaderboard([]);
      return;
    }
    setIsLoadingCloud(true);
    try {
      const entries = await syncWithCloudLeaderboard(type);
      // Keep the player's own row visible even when they are outside the top 50.
      const myScore = type === 'elo' ? account.elo : account.respectPoints;
      if (!entries.some(e => e.isCurrentUser) && typeof myScore === 'number') {
        const rank = await fetchRankForScore(type, myScore);
        entries.push({
          id: account.uid,
          rank: rank ?? '—',
          username: account.displayName,
          title: account.honorRank,
          country: account.country,
          flag: account.flag,
          respectPoints: account.respectPoints,
          elo: account.elo,
          executions: account.executions,
          mercies: account.merciesGranted,
          avatar: account.photoURL || '',
          isCurrentUser: true,
        });
      }
      setLeaderboard(entries);
    } catch (err) {
      console.error('Failed to sync leaderboard:', err);
      setLoadError('The leaderboard could not be loaded. Check your connection and try again.');
    } finally {
      setIsLoadingCloud(false);
    }
  };

  useEffect(() => {
    fetchCloudData(leaderboardType);
  }, [leaderboardType, user?.uid]);

  return (
    <div ref={dialogRef} className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <motion.div
        initial={{ scale: 0.9, opacity: 0, y: 20 }}
        animate={["visible", "float"]}
        variants={{
          visible: { scale: 1, opacity: 1, y: 0 },
          ...floatVariants
        }}
        transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
        className="relative obsidian-panel rounded-3xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl border border-[#1F293D] max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Ambient Top Glow */}
        <div className="absolute top-0 right-0 w-72 h-72 bg-[#F59E0B]/5 rounded-full blur-3xl pointer-events-none" />

        {/* Header */}
        <div className="flex items-center justify-between pb-6 border-b border-[var(--glass-border)] relative z-10">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--app-bg)] border border-[var(--secondary-accent)] flex items-center justify-center text-2xl shadow-2xl">
              <Trophy className="w-7 h-7 text-[var(--ds-accent-ink,var(--secondary-accent))]" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-[var(--text-main)] tracking-tight uppercase">
                {t('leaderboard.worldwideLeaderboard')}
              </h2>
              <p className="text-[11px] font-black text-[var(--text-muted)] uppercase tracking-[0.2em] mt-1 opacity-70">
                Top players by respect and rating
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchCloudData(leaderboardType)}
              disabled={isLoadingCloud}
              className="w-10 h-10 rounded-xl bg-[var(--glass-bg)] hover:bg-[var(--glass-bg-hover)] text-[var(--ds-accent-ink,var(--secondary-accent))] transition-all border border-[var(--glass-border)] active:scale-95 flex items-center justify-center disabled:opacity-50 cursor-pointer"
              title="Refresh Leaderboard"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingCloud ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="w-10 h-10 rounded-xl bg-[var(--glass-bg)] hover:bg-[var(--glass-bg-hover)] text-[var(--text-muted)] transition-all border border-[var(--glass-border)] active:scale-95 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Player Honor Summary Card */}
        <div className="my-6 p-5 rounded-2xl bg-[var(--app-bg)] border border-[var(--glass-border)] shadow-inner relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-r from-[var(--secondary-accent)]/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
          
          <div className="flex flex-wrap items-center justify-between gap-6 relative z-10">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-xl bg-[var(--glass-bg)] border border-[var(--secondary-accent)]/30 flex items-center justify-center text-3xl shadow-xl">
                <EmojiText text={profile.rankBadge || '♟️'} />
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] uppercase tracking-widest text-[var(--ds-accent-ink,var(--secondary-accent))] font-black">Your Rank</span>
                  <span className="w-1.5 h-1.5 bg-[#10B981] rounded-full animate-pulse" />
                </div>
                <h3 className="text-xl font-black text-[var(--text-main)] uppercase tracking-tight">{profile.honorRank}</h3>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-center px-4 py-2 rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)]">
                <span className="text-[10px] text-[var(--text-muted)] uppercase block font-black mb-1">Respect</span>
                <span className="text-lg font-black text-[var(--ds-accent-ink,var(--secondary-accent))] flex items-center justify-center gap-1">
                  <EmojiText text="✊" /> {profile.respectPoints}
                </span>
              </div>

              <div className="text-center px-4 py-2 rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)]">
                <span className="text-[10px] text-[var(--text-muted)] uppercase block font-black mb-1">Rating</span>
                <span className="text-lg font-black text-[var(--text-main)]">
                  <EmojiText text="⚔️" /> {profile.elo}
                </span>
              </div>
            </div>
          </div>

          {/* Progress Bar */}
          {rankInfo.nextRank && (
            <div className="mt-5 pt-5 border-t border-[var(--glass-border)]">
              <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-widest mb-2">
                <span className="text-[var(--text-muted)]">Next Rank: <strong className="text-[var(--text-main)]">{rankInfo.nextRank.title}</strong></span>
                <span className="text-[var(--ds-accent-ink,var(--secondary-accent))]">{isNaN(rankInfo.nextRank.pointsNeeded) ? 0 : rankInfo.nextRank.pointsNeeded} <EmojiText text="✊" /> Remaining</span>
              </div>
              <div className="w-full h-1.5 bg-[var(--app-bg)] rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(100, Math.max(10, ((Number(profile.respectPoints || 0) % 100) / 100) * 100)) || 10}%` }}
                  className="h-full bg-[var(--secondary-accent)] rounded-full shadow-[0_0_10px_rgba(245,158,11,0.5)]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between gap-2 mb-6 border-b border-[var(--glass-border)] pb-2">
          <div className="flex items-center gap-1">
            {['leaderboard', 'ranks', 'lore'].map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab as any)}
                className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap ${
                  activeTab === tab
                    ? 'bg-[var(--secondary-accent)] text-[var(--app-bg)] shadow-lg shadow-[var(--secondary-accent)]/20'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--glass-bg)]'
                }`}
              >
                {tab === 'lore' ? 'How Points Work' : tab}
              </button>
            ))}
          </div>

          {activeTab === 'leaderboard' && (
            <div className="flex items-center p-1 rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)]">
              <button
                onClick={() => setLeaderboardType('respect')}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-tighter transition-all ${
                  leaderboardType === 'respect'
                    ? 'bg-[var(--secondary-accent)] text-[var(--app-bg)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                Respect
              </button>
              <button
                onClick={() => setLeaderboardType('elo')}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-tighter transition-all ${
                  leaderboardType === 'elo'
                    ? 'bg-[var(--secondary-accent)] text-[var(--app-bg)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                Rating
              </button>
            </div>
          )}
        </div>

        {/* Tab Contents */}
        <div className="flex-1 overflow-y-auto pr-2 space-y-3 custom-scrollbar">
          <AnimatePresence mode="wait">
            {activeTab === 'leaderboard' && (
              <motion.div
                key="leaderboard"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="space-y-3"
              >
                {!isLoadingCloud && leaderboard.length === 0 && (
                  <div className="p-6 rounded-2xl bg-[var(--app-bg)] border border-[var(--glass-border)] text-center text-xs font-bold text-[var(--text-muted)]">
                    {loadError
                      ?? (!user || account?.isGuest
                        ? 'Sign in with Google, email or phone to see the real leaderboard and your position.'
                        : 'No ranked players yet. Finish a game against the bot to appear here.')}
                  </div>
                )}
                {leaderboard.map((entry) => {
                  const isTop3 = Number(entry.rank) <= 3;
                  const isCelestial = entry.pinned === 'sky' || entry.id === 'sky_celestial_account_uid';
                  // A founder on their throne: crowned, above the numbered ranks.
                  const isThrone = entry.pinned === 'owner';
                  return (
                    <div
                      key={entry.id}
                      className={`flex items-center justify-between p-4 rounded-2xl border transition-all ${
                        isThrone
                          ? 'bg-gradient-to-r from-[#F5C453]/15 to-[#8C2425]/15 border-[#F5C453]/60 shadow-xl shadow-[#F5C453]/20'
                          : isCelestial
                          ? 'bg-gradient-to-r from-purple-500/10 to-sky-500/10 border-purple-400/50 shadow-xl shadow-purple-500/20'
                          : entry.isCurrentUser
                            ? 'bg-[var(--glass-bg)] border-[var(--secondary-accent)] shadow-xl'
                            : 'bg-[var(--app-bg)] border-[var(--glass-border)] hover:border-[var(--text-muted)]/30'
                      }`}
                    >
                      <div className="flex items-center gap-4">
                        <div aria-label={isThrone ? 'Founder throne' : undefined} className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-xs ${
                          isThrone
                            ? 'bg-gradient-to-b from-[#FCE7A8] to-[#8A6418] text-[var(--app-bg)] shadow-lg'
                            : isCelestial
                            ? 'bg-gradient-to-r from-purple-500 to-sky-500 text-white shadow-lg'
                            : entry.rank === 1 ? 'bg-[var(--secondary-accent)] text-[var(--app-bg)]' :
                            entry.rank === 2 ? 'bg-slate-300 text-[var(--app-bg)]' :
                            entry.rank === 3 ? 'bg-amber-700 text-white' :
                            'bg-[var(--glass-bg)] text-[var(--text-muted)] border border-[var(--glass-border)]'
                        }`}>
                          {isThrone ? <EmojiText text="👑" /> : entry.rank}
                        </div>
                        <div className="relative">
                          <img
                            src={entry.avatar || AVATAR_PLACEHOLDER}
                            onError={e => { if (e.currentTarget.src !== AVATAR_PLACEHOLDER) e.currentTarget.src = AVATAR_PLACEHOLDER; }}
                            referrerPolicy="no-referrer"
                            alt={entry.username}
                            className={`w-10 h-10 rounded-xl object-cover border ${
                              isTop3 ? 'border-[var(--secondary-accent)]' : 'border-[var(--glass-border)]'
                            }`}
                          />
                          {entry.isCurrentUser && (
                            <div className="absolute -top-1 -right-1 w-3 h-3 bg-[#10B981] border-2 border-[var(--app-bg)] rounded-full" />
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className={`text-[13px] font-black uppercase tracking-tight ${isCelestial ? 'text-purple-300' : 'text-[var(--text-main)]'}`}>{entry.username}</span>
                            <span className="text-xs"><EmojiText text={entry.flag} /></span>
                          </div>
                          <div className="flex items-center gap-2 text-[10px] font-black uppercase text-[var(--text-muted)] tracking-widest">
                            <span className={isCelestial ? 'text-purple-300' : 'text-[var(--ds-accent-ink,var(--secondary-accent))]'}>
                              <EmojiText text={isCelestial ? '🦋 DESIGNER' : isThrone ? '👑 DEVELOPER' : entry.title} />
                            </span>
                            <span>•</span>
                            <span>{showStat(entry.elo)} ELO</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`text-lg font-black ${isCelestial ? 'text-purple-300' : 'text-[var(--text-main)]'}`}>
                          <EmojiText text={leaderboardType === 'elo' ? `⚔️ ${showStat(entry.elo)}` : `✊ ${showStat(entry.respectPoints)}`} />
                        </div>
                        <div className="text-[10px] font-black uppercase text-[var(--text-muted)] tracking-tighter opacity-60">
                          Total {leaderboardType}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            )}

            {activeTab === 'ranks' && (
              <motion.div
                key="ranks"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="space-y-3"
              >
                {HONOR_RANKS.map(rank => {
                  const isUnlocked = Number(profile.respectPoints) >= rank.minRespect;
                  return (
                    <div
                      key={rank.title}
                      className={`p-4 rounded-2xl border transition-all ${
                        isUnlocked
                          ? 'bg-[var(--glass-bg)] border-[var(--secondary-accent)]/50 text-[var(--text-main)]'
                          : 'bg-[var(--app-bg)] border-[var(--glass-border)] opacity-40 grayscale text-[var(--text-muted)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="text-3xl"><EmojiText text={rank.badge} /></div>
                          <div>
                            <h4 className="font-black text-[13px] uppercase tracking-widest mb-1">
                              {rank.title}
                            </h4>
                            <p className="text-[10px] font-black uppercase opacity-60 tracking-tighter">
                              {rank.description}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-black text-[var(--ds-accent-ink,var(--secondary-accent))] block">
                            {rank.minRespect} <EmojiText text="✊" />
                          </span>
                          <span className="text-[10px] font-black uppercase tracking-tighter text-[var(--text-muted)]">
                            Requirement
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            )}

            {activeTab === 'lore' && (
              <motion.div
                key="lore"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="space-y-4"
              >
                <div className="p-5 rounded-2xl bg-[#0B0F19] border border-[#1F293D] space-y-6">
                  <section>
                    <div className="flex items-center gap-3 mb-3 text-[#10B981]">
                      <HeartHandshake className="w-5 h-5" />
                      <h4 className="text-[13px] font-black uppercase tracking-widest">Spare (Mercy)</h4>
                    </div>
                    <p className="text-[11px] font-black text-[#94A3B8] uppercase leading-relaxed tracking-widest opacity-80">
                      After checkmate you choose Spare or Execute. Spare gives <span className="text-[#F59E0B]">+12 Respect</span>, takes back the mating move, and play goes on.
                    </p>
                  </section>
                  
                  <section>
                    <div className="flex items-center gap-3 mb-3 text-[#EF4444]">
                      <Sword className="w-5 h-5" />
                      <h4 className="text-[13px] font-black uppercase tracking-widest">Execute</h4>
                    </div>
                    <p className="text-[11px] font-black text-[#94A3B8] uppercase leading-relaxed tracking-widest opacity-80">
                      Execute ends the game as a win with <span className="text-[#EF4444]">no Respect</span>. Rating (ELO) changes when a game against the bot or a rated online game ends.
                    </p>
                  </section>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
};
