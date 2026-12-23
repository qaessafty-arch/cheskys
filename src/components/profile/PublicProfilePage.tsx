import React, { useEffect, useMemo, useState } from 'react';
import { EmojiText } from '../EmojiText';
import { ArrowLeft, Award, Ban, CalendarDays, Check, Code2, Compass, Crown, Feather, Flag, History, Lock, Medal, MessageSquare, PieChart, Share2, Shield, ShieldCheck, Sprout, Star, Swords, Trophy, User, UserCheck, UserMinus, UserPlus, X } from 'lucide-react';
import type { IdentityId, PublicProfileView } from '../../../server/profile/publicProfile';
import { REPORT_REASONS, type ReportReason } from '../../../server/profile/reports';
import { PanelContainer } from '../PanelContainer';
import { KurdishFlag } from '../KurdishFlag';
import { useAuth } from '../../context/AuthContext';
import { bannerOf } from '../../utils/profileBanners';
import { categoryOf, computeAchievements, type ProfileStats } from '../../utils/profileStats';
import { MilestoneBadge, TierChip } from './MilestoneBadge';
import { TIME_CONTROLS } from '../../utils/chessEngine';
import { detectOpening } from '../../utils/openings';
import { Chess } from 'chess.js';
import { copyText } from '../../utils/clipboard';
import {
  blockUser, cancelFriendRequest, listenToBlockedUsers, listenToFriendRequests, listenToFriendsList,
  removeFriendRelationship, respondToFriendRequest, sendFriendRequest, unblockUser,
} from '../../services/friendService';
import type { FriendRequestItem } from '../../types/chess';
import { Empty, GamesTab, RatingChart } from './ProfileSections';
import { ProfileTabs } from './ProfileTabs';
import type { ChartPoint, MatchItem } from './types';
import '../../styles/profile.css';

interface Props {
  /** A uid, or @username. */
  profileKey: string;
  onBack?: () => void;
  onOpenOwnProfile?: () => void;
  onSignIn?: () => void;
  /** Opens the Friends panel, where messages and direct challenges are sent. */
  onOpenFriends?: () => void;
  onAnalyzeGame?: (pgn?: string, fen?: string) => void;
}

const IDENTITY_ICON: Record<IdentityId, React.ComponentType<{ className?: string }>> = {
  founder: Crown, designer: Feather, developer: Code2, administrator: Shield, moderator: ShieldCheck,
  guest: User, beginner: Sprout, regular: Star, experienced: Medal, expert: Trophy,
};

const opening = (pgn: string | null): string => {
  if (!pgn) return 'Opening not recorded';
  try { const g = new Chess(); g.loadPgn(pgn); return detectOpening(g.history())?.name || 'Unknown opening'; } catch { return 'Unknown opening'; }
};

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; view: PublicProfileView };

export async function fetchPublicProfile(key: string): Promise<PublicProfileView> {
  const r = await fetch(`/api/profile/${encodeURIComponent(key)}`, { credentials: 'same-origin' });
  const json = (r.headers.get('content-type') || '').includes('application/json') ? await r.json() : {};
  if (!r.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Could not load this profile.');
  return json as PublicProfileView;
}

export const PublicProfilePage: React.FC<Props> = ({ profileKey, onBack, onOpenOwnProfile, onSignIn, onOpenFriends, onAnalyzeGame }) => {
  const { user, profile } = useAuth();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [tab, setTab] = useState<'overview' | 'games' | 'achievements'>('overview');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [failedAvatar, setFailedAvatar] = useState(false);
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());
  const [incoming, setIncoming] = useState<FriendRequestItem[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestItem[]>([]);
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason | ''>('');
  const [reportNote, setReportNote] = useState('');

  useEffect(() => {
    let alive = true;
    setLoad({ state: 'loading' });
    fetchPublicProfile(profileKey)
      .then(view => { if (alive) setLoad({ state: 'ready', view }); })
      .catch((e: Error) => { if (alive) setLoad({ state: 'error', message: e.message }); });
    return () => { alive = false; };
  }, [profileKey]);

  // A real account (not a guest) can befriend and block.
  const member = !!user && !!profile && !profile.isGuest && !user.isAnonymous;
  useEffect(() => {
    if (!member || !user) return;
    const offs = [
      listenToFriendsList(user.uid, list => setFriendIds(new Set(list.map(f => f.uid)))),
      listenToFriendRequests(user.uid, (inc, out) => { setIncoming(inc); setOutgoing(out); }),
      listenToBlockedUsers(user.uid, list => setBlocked(new Set(list.map(b => b.uid)))),
    ];
    return () => offs.forEach(off => off?.());
  }, [member, user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const view = load.state === 'ready' ? load.view : null;
  const games: MatchItem[] = useMemo(() => (view?.competitive?.recent ?? []).map(g => ({
    id: g.id,
    opponentName: g.opponent.name || 'Opponent',
    opponentRating: 0,
    result: g.result,
    ratingChange: g.ratingChange,
    accuracy: null,
    timeControl: g.timeControl || 'Time control not recorded',
    category: categoryOf(g.timeControl || '', TIME_CONTROLS),
    mode: 'online_match',
    playerColor: g.color,
    date: g.date ? new Date(g.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '',
    openingName: opening(g.pgn),
    moves: g.moves ?? 0,
    pgn: g.pgn ?? undefined,
  })), [view]);
  const chart: ChartPoint[] = useMemo(() => {
    const pts = [...(view?.competitive?.recent ?? [])].filter(g => g.ratingAfter !== null && g.date).reverse();
    if (pts.length < 2) return [];
    return pts.map(g => {
      const d = new Date(g.date!);
      return {
        date: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        fullDate: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
        rating: g.ratingAfter!,
        change: g.ratingChange === null ? '' : g.ratingChange >= 0 ? `+${g.ratingChange}` : `${g.ratingChange}`,
        opponent: g.opponent.name || 'Opponent',
      };
    });
  }, [view]);

  // Only milestones the server's own numbers prove. Streaks and wins against strong players need the
  // full game history, which public profiles do not hold, so they are left out rather than guessed.
  const verified = useMemo(() => {
    const comp = view?.competitive;
    if (!comp || comp.exempt) return [];
    const best = Math.max(comp.rating ?? 0, comp.peakVerified ?? 0);
    const stats = { total: { games: comp.games, wins: comp.wins }, peak: best, longestWinStreak: 0, bestWinAgainst: null } as unknown as ProfileStats;
    return computeAchievements(stats, comp.respect ?? 0).filter(a => a.id !== 'streak_5' && a.id !== 'giant_slayer');
  }, [view]);

  if (load.state === 'loading') {
    return (
      <PanelContainer className="min-h-[100dvh] pb-24 md:pb-12">
        <div className="pf-card flex items-center justify-center min-h-[240px]" role="status" aria-live="polite" data-testid="public-profile-loading">
          <span className="pf-muted">Loading profile…</span>
        </div>
      </PanelContainer>
    );
  }
  if (load.state === 'error') {
    return (
      <PanelContainer className="min-h-[100dvh] pb-24 md:pb-12">
        <section className="pf-card" data-testid="public-profile-error">
          <Empty title="Profile unavailable" text={load.message} action={onBack && <button type="button" className="pf-btn" onClick={onBack}><ArrowLeft className="w-4 h-4" aria-hidden />Back</button>} />
        </section>
      </PanelContainer>
    );
  }

  const v = load.view;
  const self = !!user && user.uid === v.uid;
  const isFriend = friendIds.has(v.uid);
  const theirRequest = incoming.find(r => r.fromUserId === v.uid);
  const myRequest = outgoing.find(r => r.toUserId === v.uid);
  const isBlocked = blocked.has(v.uid);
  const Icon = IDENTITY_ICON[v.identity.id];
  const initials = v.displayName.trim().split(/\s+/).map(w => w.match(/[\p{L}\p{N}]/u)?.[0] ?? '').join('').slice(0, 2).toUpperCase() || '♚';
  const c = v.competitive;
  const d = v.details;

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true); setNote(null);
    try {
      const r = await fn();
      const failed = r === false || (r && typeof r === 'object' && 'success' in r && (r as { success: boolean }).success === false);
      setNote(failed ? ((r as { message?: string })?.message || 'That did not work. Try again.') : done);
    } catch { setNote('That did not work. Try again.'); }
    setBusy(false);
  };

  const share = () => {
    const url = new URL(window.location.href);
    url.search = `?player=${encodeURIComponent(v.username ? `@${v.username}` : v.uid)}`;
    void copyText(url.toString());
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const me = profile ? { uid: profile.uid, displayName: profile.displayName, username: profile.username, photoURL: profile.photoURL, elo: profile.elo, honorRank: profile.honorRank } : null;

  const actions = (
    <div className="pf-hero__actions" data-testid="public-profile-actions">
      {self ? (
        <button type="button" className="pf-btn pf-btn--primary" onClick={onOpenOwnProfile}>Open my profile</button>
      ) : !member ? (
        <button type="button" className="pf-btn pf-btn--primary" onClick={onSignIn} data-testid="public-profile-signin">Sign in</button>
      ) : isBlocked ? (
        <button type="button" className="pf-btn" disabled={busy} onClick={() => act(() => unblockUser(user!.uid, v.uid), 'Unblocked.')}>Unblock</button>
      ) : isFriend ? (
        <>
          <button type="button" className="pf-btn pf-btn--primary" onClick={onOpenFriends} data-testid="public-profile-challenge"><Swords className="w-4 h-4" aria-hidden />Challenge</button>
          <button type="button" className="pf-btn" onClick={onOpenFriends}><MessageSquare className="w-4 h-4" aria-hidden />Message</button>
        </>
      ) : theirRequest ? (
        <>
          <button type="button" className="pf-btn pf-btn--primary" disabled={busy} onClick={() => act(() => respondToFriendRequest(theirRequest.id, true, user!.uid, v.uid), 'Friend request accepted.')}><UserCheck className="w-4 h-4" aria-hidden />Accept</button>
          <button type="button" className="pf-btn" disabled={busy} onClick={() => act(() => respondToFriendRequest(theirRequest.id, false, user!.uid, v.uid), 'Request declined.')}><X className="w-4 h-4" aria-hidden />Decline</button>
        </>
      ) : myRequest ? (
        <button type="button" className="pf-btn" disabled={busy} onClick={() => act(() => cancelFriendRequest(myRequest.id), 'Request cancelled.')}>Cancel request</button>
      ) : v.identity.id !== 'guest' && me ? (
        <button type="button" className="pf-btn pf-btn--primary" disabled={busy} data-testid="public-profile-add" onClick={() => act(() => sendFriendRequest(me, { uid: v.uid, displayName: v.displayName, username: v.username ?? undefined }), 'Friend request sent.')}><UserPlus className="w-4 h-4" aria-hidden />Add friend</button>
      ) : null}
      <button type="button" className="pf-btn" onClick={share} aria-live="polite" data-testid="public-profile-share">
        {copied ? <Check className="w-4 h-4" aria-hidden /> : <Share2 className="w-4 h-4" aria-hidden />}{copied ? 'Link copied' : 'Share'}
      </button>
    </div>
  );

  const sendReport = () => {
    if (!reportReason) return;
    void act(async () => {
      const r = await fetch(`/api/profile/${encodeURIComponent(v.uid)}/report`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reportReason, note: reportNote }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) return { success: false, message: json.error || 'Could not send the report.' };
      setReporting(false); setReportReason(''); setReportNote('');
      return { success: true };
    }, 'Report sent. Our moderators will review it.');
  };

  const reportForm = reporting && (
    <form className="pf-card mt-0 flex flex-col gap-2" onSubmit={e => { e.preventDefault(); sendReport(); }} aria-label={`Report ${v.displayName}`} data-testid="public-profile-report-form">
      <label className="pf-tile-label" htmlFor="ppf-report-reason">What is wrong?</label>
      <select id="ppf-report-reason" className="pf-input pf-input--select" value={reportReason} onChange={e => setReportReason(e.target.value as ReportReason)} required>
        <option value="" disabled>Choose a reason</option>
        {(Object.entries(REPORT_REASONS) as [ReportReason, string][]).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      <label className="pf-tile-label" htmlFor="ppf-report-note">Details (optional)</label>
      <textarea id="ppf-report-note" className="pf-input" rows={3} maxLength={500} value={reportNote} onChange={e => setReportNote(e.target.value)} placeholder="What happened, and in which game?" />
      <p className="pf-muted m-0">Moderators see your account with the report. {v.displayName} does not.</p>
      <div className="flex gap-2">
        <button type="submit" className="pf-btn pf-btn--primary" disabled={!reportReason || busy} data-testid="public-profile-report-send">Send report</button>
        <button type="button" className="pf-btn" onClick={() => setReporting(false)}>Cancel</button>
      </div>
    </form>
  );

  const more = member && !self && (
    <div className="pf-hero__more">
      {isFriend && (
        <button type="button" className="pf-btn pf-btn--quiet" disabled={busy} onClick={() => act(() => removeFriendRelationship(user!.uid, v.uid), 'Removed from friends.')}><UserMinus className="w-4 h-4" aria-hidden />Remove friend</button>
      )}
      {!isBlocked && (confirmBlock ? (
        <span className="inline-flex items-center gap-2" role="group" aria-label="Confirm block">
          <span className="pf-muted">Block {v.displayName}?</span>
          <button type="button" className="pf-btn pf-btn--quiet" disabled={busy} data-testid="public-profile-block-confirm" onClick={() => { setConfirmBlock(false); void act(() => blockUser(user!.uid, v.uid, v.displayName), 'Blocked. They can no longer message or befriend you.'); }}>Block</button>
          <button type="button" className="pf-btn pf-btn--quiet" onClick={() => setConfirmBlock(false)}>Keep</button>
        </span>
      ) : (
        <button type="button" className="pf-btn pf-btn--quiet" onClick={() => setConfirmBlock(true)} data-testid="public-profile-block"><Ban className="w-4 h-4" aria-hidden />Block</button>
      ))}
      {!reporting && (
        <button type="button" className="pf-btn pf-btn--quiet" onClick={() => setReporting(true)} data-testid="public-profile-report"><Flag className="w-4 h-4" aria-hidden />Report</button>
      )}
    </div>
  );

  return (
    <PanelContainer className="min-h-[100dvh] pb-24 md:pb-12">
      {onBack && (
        <button type="button" className="pf-btn pf-btn--quiet self-start" onClick={onBack}><ArrowLeft className="w-4 h-4" aria-hidden />Back</button>
      )}
      <div className="pf-head" data-testid="public-profile" data-uid={v.uid}>
        <header className="pf-card pf-hero" aria-label={`${v.displayName}'s profile`}>
          <div className="pf-hero__art" data-banner={bannerOf(d?.bannerId)} aria-hidden />
          <div className="pf-hero__body">
            <div className="relative shrink-0">
              {v.avatar && !failedAvatar ? (
                <img src={v.avatar} alt="" className="w-[72px] h-[72px] sm:w-24 sm:h-24 rounded-2xl object-cover" referrerPolicy="no-referrer" onError={() => setFailedAvatar(true)} />
              ) : (
                <div aria-hidden className="w-[72px] h-[72px] sm:w-24 sm:h-24 rounded-2xl flex items-center justify-center text-2xl sm:text-3xl font-semibold select-none" style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>{initials}</div>
              )}
              {d?.online && <span className="pf-dot absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full" style={{ background: 'var(--ds-c-green, #30d158)', boxShadow: '0 0 0 3px var(--ds-surface)' }} aria-hidden />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h1 className="pf-hero__name m-0 break-words">{v.displayName}</h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold" style={{ background: v.identity.staff ? 'var(--ds-accent-soft)' : 'var(--ds-fill-hover)', color: v.identity.staff ? 'var(--ds-accent-text)' : 'var(--ds-text)' }} data-testid="public-profile-identity">
                  <Icon className="w-3.5 h-3.5" aria-hidden />{v.identity.label}
                </span>
                {d?.title && <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold" style={{ background: 'var(--ds-fill-hover)', color: 'var(--ds-text)' }}>{d.title}</span>}
              </div>
              <div className="pf-sub mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {v.username ? <span>@{v.username}</span> : v.identity.id === 'guest' ? <span>Guest account</span> : null}
                {(d?.flag || d?.country) && (
                  <span className="inline-flex items-center gap-1">
                    {/kurd/i.test(d?.country || '') || d?.flag === '☀️'
                      ? <KurdishFlag className="inline-block w-[21px] h-[14px] rounded-[2px] shadow-sm align-[-2px]" title="Flag of Kurdistan" />
                      : d?.flag ? <span aria-hidden><EmojiText text={d.flag} /></span> : null}
                    {d?.country && <span>{d.country}</span>}
                  </span>
                )}
                {d?.joined && <span className="inline-flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" aria-hidden />Joined {new Date(d.joined).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>}
              </div>
              {d && d.online !== null && (
                <div className="mt-2">
                  <span className="pf-status" data-testid="public-profile-presence">
                    <span className="pf-dot" style={{ background: d.online ? 'var(--ds-c-green, #30d158)' : 'var(--ds-text-3, #8a8a93)' }} aria-hidden />
                    {d.online ? 'Online' : 'Offline'}
                  </span>
                </div>
              )}
              {d?.bio && <p className="pf-sub mt-2 mb-0 max-w-prose italic">“{d.bio}”</p>}
            </div>
            {actions}
          </div>
          {more}
          {note && <p className="pf-sub m-0 px-4 pb-3" role="status" aria-live="polite" data-testid="public-profile-note">{note}</p>}
        </header>
        {reportForm}

        {v.private && !c ? (
          <section className="pf-card flex items-center gap-3" data-testid="public-profile-private">
            <Lock className="w-5 h-5 shrink-0" style={{ color: 'var(--ds-text-3)' }} aria-hidden />
            <p className="m-0 pf-sub">This player keeps their profile private. Their games and statistics are hidden.</p>
          </section>
        ) : c && (
          <dl className="pf-card pf-statbar m-0" aria-label="Performance" data-testid="public-profile-stats">
            <div className="pf-stat">
              <Crown className="pf-stat__icon" aria-hidden />
              <dt className="pf-tile-label">Rating</dt>
              <dd className="pf-stat__value pf-num m-0">{c.exempt ? <span className="text-base">Not rated</span> : c.rating ?? '—'}</dd>
            </div>
            <div className="pf-stat">
              <Trophy className="pf-stat__icon" aria-hidden />
              <dt className="pf-tile-label">Games played</dt>
              <dd className="pf-stat__value pf-num m-0">{c.exempt ? '—' : c.games}</dd>
            </div>
            <div className="pf-stat">
              <PieChart className="pf-stat__icon" aria-hidden />
              <dt className="pf-tile-label">Win rate</dt>
              <dd className="pf-stat__value pf-num m-0">
                {c.winRate === null ? '—' : `${c.winRate}%`}
                {!c.exempt && c.games > 0 && <span className="pf-stat__delta pf-muted">{c.wins}W / {c.draws}D / {c.losses}L</span>}
              </dd>
            </div>
            <div className="pf-stat">
              <Flag className="pf-stat__icon" aria-hidden />
              <dt className="pf-tile-label">Respect</dt>
              <dd className="pf-stat__value pf-num m-0">{c.respect ?? '—'}</dd>
            </div>
            <div className="pf-stat pf-stat--extra">
              <Medal className="pf-stat__icon" aria-hidden />
              <dt className="pf-tile-label">Best verified rating</dt>
              <dd className="pf-stat__value pf-num m-0">{c.peakVerified ?? '—'}</dd>
            </div>
          </dl>
        )}
      </div>

      {c && (
        <>
          {c.exempt && (
            <p className="pf-sub m-0" data-testid="public-profile-exempt">{v.identity.label} accounts play outside the rating system: their games never count towards a rating or a leaderboard.</p>
          )}
          <ProfileTabs
            tabs={[
              { id: 'overview', label: 'Overview', icon: <Compass className="w-4 h-4" /> },
              { id: 'games', label: 'Games', icon: <History className="w-4 h-4" />, count: games.length },
              ...(verified.length ? [{ id: 'achievements' as const, label: 'Achievements', icon: <Award className="w-4 h-4" />, count: `${verified.filter(a => a.earned).length}/${verified.length}` }] : []),
            ]}
            active={tab}
            onChange={id => setTab(id === 'games' || id === 'achievements' ? id : 'overview')}
          />
          <div role="tabpanel" id={`pf-panel-${tab}`} aria-labelledby={`pf-tab-${tab}`} tabIndex={0} className="outline-none">
            {tab === 'achievements' ? (
              <section className="pf-card" aria-label="Verified achievements" data-testid="public-profile-achievements">
                <p className="pf-sub mt-0 mb-3">Checked against the server's record of this player's rated games, rating and respect.</p>
                <ul className="list-none p-0 m-0 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {verified.map(a => (
                    <li key={a.id} className="pf-tile" data-milestone={a.id} data-earned={a.earned ? 'true' : 'false'}>
                      <div className="flex items-start gap-3">
                        <MilestoneBadge id={a.id} earned={a.earned} />
                        <div className="min-w-0 flex-1">
                          <h3 className="m-0 text-base font-semibold" style={{ color: 'var(--ds-text)' }}>{a.name}</h3>
                          <p className="pf-sub mt-0.5 mb-2">{a.desc}</p>
                          <div className="flex items-center gap-2"><TierChip id={a.id} /><span className="pf-muted">{a.earned ? 'Earned' : a.progress}</span></div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : tab === 'overview' ? (
              <section className="pf-card" aria-label="Rating progression">
                <h2 className="pf-tile-label m-0 mb-2">Rating in verified online games</h2>
                {chart.length ? <RatingChart data={chart} /> : (
                  <Empty title="Not enough verified games" text="The chart appears after two rated online games. Games against the computer and local games are not shown on public profiles." />
                )}
              </section>
            ) : (
              <>
                <p className="pf-sub mt-0 mb-2 inline-flex items-center gap-1"><History className="w-3.5 h-3.5" aria-hidden />Rated online games recorded by the server, newest first.</p>
                <GamesTab matches={games} onAnalyze={onAnalyzeGame} />
              </>
            )}
          </div>
        </>
      )}
    </PanelContainer>
  );
};
