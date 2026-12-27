import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Bot, ChevronRight, Clapperboard, DoorOpen, Play, Puzzle, TrendingDown, TrendingUp, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getLocalGameLogs, syncGameLogs } from '../../services/loggingService';
import { listenToFriendsList } from '../../services/friendService';
import { MiniBoard } from '../MiniBoard';
import { getDailyPuzzleForDate, getTodayDateKey, loadDailyProgress } from '../../utils/dailyPuzzles';
import { outcomeOf } from '../../utils/profileStats';
import type { FriendUser, GameMode, MatchLogRecord, PieceThemeId } from '../../types/chess';
import { accountCounts, compareCounts, greetingFor, historyCounts, latestRatingChange, recentGames } from './homeData';
import { useLocks } from '../../system/LockProvider';
import { targetsForMode, type LockView } from '../../admin/chainLocks';
import { ChainOverlay } from '../locks/ChainLock';
import { useFalcon } from '../../brand/useFalcon';
import { filmOf, FilmPlayer, type FilmSource } from '../../film';
import '../../styles/home.css';

// Asks the server for the leaderboard and the learner's record, so it loads after the page is up.
const HomeProgress = lazy(() => import('./HomeProgress'));

/** A game against the bot or pass-and-play that can be picked up again. */
export interface ResumableGame { mode: 'ai' | 'pass_and_play'; opponent: string; moves: number }

interface HomeDashboardProps {
  pieceTheme: PieceThemeId;
  resumable: ResumableGame | null;
  onNavigate: (mode: GameMode) => void;
  onPlayAi: () => void;
  onOpenFriends: () => void;
  onOpenLogin: () => void;
  onOpenGame: (log: MatchLogRecord) => void;
}

const IMG = './home/';
const FALCON = './brand/falcon/';
const srcSet = (name: string, small: number, large: number, dir = IMG) => `${dir}${name}-${small}.webp ${small}w, ${dir}${name}-${large}.webp ${large}w`;

export const HomeDashboard: React.FC<HomeDashboardProps> = ({ pieceTheme, resumable, onNavigate, onPlayAi, onOpenFriends, onOpenLogin, onOpenGame }) => {
  const { t } = useTranslation();
  const falcon = useFalcon();
  const { user, profile, isGuest } = useAuth();
  const signedIn = !!user && !!profile && !isGuest && !profile.isGuest;

  // Game history: this device first, then the account's cloud history once it arrives.
  const [synced, setSynced] = useState(0);
  useEffect(() => {
    if (!user?.uid || !signedIn) return;
    let alive = true;
    syncGameLogs(user.uid).then(() => { if (alive) setSynced(n => n + 1); }).catch(() => undefined);
    return () => { alive = false; };
  }, [user?.uid, signedIn]);
  const logs = useMemo(() => getLocalGameLogs(), [profile?.gamesPlayed, synced]); // eslint-disable-line react-hooks/exhaustive-deps

  const [friends, setFriends] = useState<FriendUser[] | null>(null);
  useEffect(() => {
    if (!user?.uid || !signedIn) { setFriends(null); return; }
    return listenToFriendsList(user.uid, setFriends);
  }, [user?.uid, signedIn]);
  const onlineFriends = friends ? friends.filter(f => f.isOnline).length : null;

  const displayName = profile?.displayName || user?.displayName || t('home.guest', 'Guest');
  const parsedElo = Number(profile?.elo);
  const rating = Number.isFinite(parsedElo) && parsedElo > 0 ? Math.round(parsedElo) : null;
  const ratingChange = useMemo(() => latestRatingChange(logs), [logs]);
  const greeting = greetingFor(new Date().getHours());

  const account = useMemo(() => accountCounts(profile), [profile]);
  const history = useMemo(() => historyCounts(logs), [logs]);
  const stats = account ?? history;
  const discrepancy = useMemo(() => compareCounts(account, history), [account, history]);
  const recent = useMemo(() => recentGames(logs, 3), [logs]);
  const [film, setFilm] = useState<FilmSource | null>(null);

  const todayKey = getTodayDateKey();
  const puzzle = useMemo(() => getDailyPuzzleForDate(todayKey), [todayKey]);
  const progress = useMemo(() => loadDailyProgress(todayKey), [todayKey]);

  // Chain locks: locked tiles and panels stay in place with chains on them.
  const locks = useLocks();
  const worst = (views: LockView[]): LockView => (views.includes('locked') ? 'locked' : views.includes('unlocked-for-you') ? 'unlocked-for-you' : 'open');
  const modeView = (mode: GameMode) => worst(targetsForMode(mode).map(tg => locks.view(tg.id)));
  const tileLock: Record<string, LockView> = {
    online: modeView('multiplayer'), ai: modeView('ai'), puzzles: modeView('puzzle'),
    learn: modeView('coach'), tournaments: modeView('tournament'), room: modeView('private_room'), friends: locks.view('friends'),
  };
  const panelLock = {
    daily: worst([locks.view('panel.home.daily'), modeView('daily_puzzle')]),
    recent: locks.view('panel.home.recent'),
    stats: locks.view('panel.home.stats'),
  };
  /** A locked panel: chains over it, its content hidden from everyone but those with access. */
  const panelProps = (v: LockView) => (v === 'locked'
    ? { 'data-locked': 'locked', inert: true, 'aria-label': t('locks.panelLocked', 'Locked by admin') } as Record<string, unknown>
    : v === 'unlocked-for-you' ? { 'data-locked': v } : {});
  /** The two places to go besides a game, each with a picture. */
  const features: { id: string; img: string; dir: string; small: number; large: number; title: string; detail: string; onClick: () => void }[] = [
    falcon
      ? { id: 'tournaments', img: 'falcon-soaring', dir: FALCON, small: 400, large: 800, title: t('home.tiles.tournaments', 'Tournaments'), detail: t('home.tiles.tournamentsDetail', 'Compete in events'), onClick: () => onNavigate('tournament') }
      : { id: 'tournaments', img: 'scene-flag', dir: IMG, small: 480, large: 960, title: t('home.tiles.tournaments', 'Tournaments'), detail: t('home.tiles.tournamentsDetail', 'Compete in events'), onClick: () => onNavigate('tournament') },
    { id: 'learn', img: 'scene-knight', dir: IMG, small: 480, large: 960, title: t('sidebar.academy', 'Academy'), detail: t('home.tiles.academyDetail', 'From the first move to mastery'), onClick: () => onNavigate('academy') },
  ];
  const ways: { id: string; icon: React.ComponentType<{ 'aria-hidden'?: boolean }>; title: string; detail: string; onClick: () => void }[] = [
    { id: 'ai', icon: Bot, title: t('home.tiles.ai', 'Play vs AI'), detail: resumable ? t('home.tiles.aiResume', 'Resume your game') : t('home.tiles.aiDetail', 'Choose a bot'), onClick: onPlayAi },
    { id: 'room', icon: DoorOpen, title: t('home.tiles.room', 'Private room'), detail: t('home.tiles.roomDetail', 'Share a code with a friend'), onClick: () => onNavigate('private_room') },
    { id: 'puzzles', icon: Puzzle, title: t('home.tiles.puzzles', 'Puzzles'), detail: t('home.tiles.puzzlesDetail', 'Sharpen tactics'), onClick: () => onNavigate('puzzle') },
    {
      id: 'friends', icon: Users, title: t('home.tiles.friends', 'Friends'),
      detail: onlineFriends === null
        ? t('home.tiles.friendsDetail', 'Find players')
        : t('home.tiles.friendsOnline', '{{count}} online', { count: onlineFriends }),
      onClick: onOpenFriends,
    },
  ];

  return (
    <div className="home-dash" data-testid="home-dashboard">
      {/* Hero: who is here, and the one thing most people came to do */}
      <section className={`home-hero${falcon ? ' home-hero--falcon' : ''}`} aria-labelledby="home-title">
        <div className="home-hero__art" aria-hidden>
          {falcon
            ? <img src={`${FALCON}falcon-portrait-800.webp`} srcSet={`${FALCON}falcon-portrait-480.webp 480w, ${FALCON}falcon-portrait-800.webp 800w, ${FALCON}falcon-portrait-1200.webp 1200w`} sizes="(min-width: 640px) 60vw, 100vw" alt="" width={800} height={800} fetchPriority="high" decoding="async" onError={e => { e.currentTarget.hidden = true; }} />
            : (
              <picture>
                <source media="(max-width: 639px)" srcSet={srcSet('scene-tall', 720, 1080)} sizes="100vw" width={1080} height={1296} />
                <img src={`${IMG}banner-kurdistan-1600.webp`} srcSet={srcSet('banner-kurdistan', 900, 1600)} sizes="(min-width: 1024px) 860px, 80vw" alt="" width={1600} height={900} fetchPriority="high" decoding="async" />
              </picture>
            )}
        </div>
        <div className="home-hero__text">
          {signedIn ? (
            <>
              <p className="home-hero__greeting">{t(`home.greeting.${greeting}`, greeting === 'morning' ? 'Good morning,' : greeting === 'afternoon' ? 'Good afternoon,' : 'Good evening,')}</p>
              <h1 className="home-hero__name" id="home-title">{displayName}</h1>
              {rating !== null && (
                <p className="home-hero__rating" aria-label={t('home.ratingAria', 'Rating {{rating}}', { rating })}>
                  <span className="home-hero__rating-value">{rating}</span>
                  <span className="home-hero__rating-label">Elo</span>
                  {ratingChange !== null && (
                    <span className={`home-hero__delta ${ratingChange > 0 ? 'is-up' : 'is-down'}`} title={t('home.lastGameChange', 'Change from your last game')}>
                      {ratingChange > 0 ? <TrendingUp aria-hidden /> : <TrendingDown aria-hidden />}
                      {ratingChange > 0 ? `+${ratingChange}` : ratingChange}
                    </span>
                  )}
                </p>
              )}
            </>
          ) : (
            <>
              <h1 className="home-hero__name" id="home-title">{t('home.headline', 'The art of competition')}</h1>
              <p className="home-hero__tagline">{t('home.guestLine', 'Play people, challenge the bots, learn from the first move. No account needed.')}</p>
            </>
          )}
          <div className="home-hero__actions">
            {/* Opens the lobby; it never starts a game by itself */}
            <button type="button" className="home-play chain-locked" onClick={() => onNavigate('multiplayer')} data-testid="home-play-now" data-locked={tileLock.online === 'open' ? undefined : tileLock.online}>
              <span>{t('home.playNow', 'Play Now')}</span>
              <ArrowRight aria-hidden />
              <ChainOverlay view={tileLock.online} size="md" angle={-8} />
            </button>
            {!signedIn && (
              <button type="button" className="home-hero__signin" onClick={onOpenLogin}>{t('home.signIn', 'Sign in')}</button>
            )}
          </div>
        </div>
      </section>

      <div className="home-dash__layout">
        <div className="home-dash__main">
          {resumable && (
            <button type="button" className="home-continue" onClick={() => (resumable.mode === 'ai' ? onPlayAi() : onNavigate('pass_and_play'))} data-testid="home-continue">
              <span className="home-continue__icon" aria-hidden><Play /></span>
              <span className="home-continue__text">
                <span className="home-continue__title">{t('home.continue', 'Continue playing')}</span>
                <span className="home-continue__detail">{t('home.continueDetail', '{{opponent}}, {{count}} moves played', { opponent: resumable.opponent, count: resumable.moves })}</span>
              </span>
              <ChevronRight className="home-chev" aria-hidden />
            </button>
          )}

          <nav className="home-ways" aria-label={t('home.tilesLabel', 'Ways to play')}>
            {ways.map(({ id, icon: Icon, title, detail, onClick }) => (
              <button key={id} type="button" className="home-way chain-locked" onClick={onClick} data-testid={`home-tile-${id}`} data-locked={tileLock[id] === 'open' ? undefined : tileLock[id]}>
                <Icon aria-hidden />
                <span className="home-way__text">
                  <span className="home-way__title">{title}</span>
                  <span className="home-way__detail">{detail}</span>
                </span>
                {tileLock[id] === 'locked' && <span className="sr-only"> ({t('locks.locked', 'locked')})</span>}
                <ChainOverlay view={tileLock[id]} size="md" />
              </button>
            ))}
          </nav>

          <section aria-labelledby="home-featured-title">
            <h2 className="home-section__title" id="home-featured-title">{t('home.featured', 'Featured')}</h2>
            <div className="home-features">
              {features.map(f => (
                <button key={f.id} type="button" className={`home-feature home-feature--${f.id} chain-locked`} onClick={f.onClick} data-testid={`home-tile-${f.id}`} data-locked={tileLock[f.id] === 'open' ? undefined : tileLock[f.id]}>
                  <img src={`${f.dir}${f.img}-${f.small}.webp`} srcSet={srcSet(f.img, f.small, f.large, f.dir)} sizes="(min-width: 1024px) 380px, 50vw" alt="" loading="lazy" decoding="async" />
                  <span className="home-feature__text">
                    <span className="home-feature__title">{f.title}</span>
                    <span className="home-feature__detail">{f.detail}</span>
                  </span>
                  {tileLock[f.id] === 'locked' && <span className="sr-only"> ({t('locks.locked', 'locked')})</span>}
                  <ChainOverlay view={tileLock[f.id]} size="md" label="top" />
                </button>
              ))}
            </div>
          </section>

          <Suspense fallback={null}>
            <HomeProgress signedIn={signedIn} uid={user?.uid} onNavigate={onNavigate} locked={{ learn: tileLock.learn === 'locked', leaderboard: modeView('leaderboard') === 'locked' }} />
          </Suspense>
        </div>

        <div className="home-dash__side">
          {/* Daily puzzle */}
          <section className="home-panel chain-locked" aria-labelledby="home-daily-title" data-testid="home-panel-daily" {...panelProps(panelLock.daily)}>
            <ChainOverlay view={panelLock.daily} size="md" label angle={-12} />
            <div className="home-panel__head">
              <h2 className="home-panel__title" id="home-daily-title">{t('home.dailyPuzzle', 'Daily Puzzle')}</h2>
              <span className="home-panel__meta">{progress.solved ? t('home.solvedToday', 'Solved today') : t('home.newToday', 'New today')}</span>
            </div>
            <button type="button" className="home-daily" onClick={() => onNavigate('daily_puzzle')} data-testid="home-daily">
              <MiniBoard fen={puzzle.fen} theme={pieceTheme} flipped={puzzle.playerColor === 'b'} />
              <span className="home-daily__text">
                <span className="home-daily__name">{puzzle.title}</span>
                <span className="home-daily__row">
                  <span className={`home-chip home-chip--${puzzle.difficulty.toLowerCase()}`}>{t(`home.difficulty.${puzzle.difficulty.toLowerCase()}`, puzzle.difficulty)}</span>
                  <span className="home-daily__rating">{puzzle.rating}</span>
                </span>
                <span className="home-daily__streak">
                  {progress.streak > 0
                    ? t('home.streak', '{{count}}-day streak', { count: progress.streak })
                    : t('home.noStreak', 'Solve it to start a streak')}
                </span>
              </span>
              <ChevronRight className="home-daily__chev" aria-hidden />
            </button>
          </section>

          {/* Recent games */}
          <section className="home-panel chain-locked" aria-labelledby="home-recent-title" data-testid="home-panel-recent" {...panelProps(panelLock.recent)}>
            <ChainOverlay view={panelLock.recent} size="md" label angle={-12} />
            <div className="home-panel__head">
              <h2 className="home-panel__title" id="home-recent-title">{t('home.recentGames', 'Recent Games')}</h2>
              {recent.length > 0 && <button type="button" className="home-panel__link" onClick={() => onNavigate('profile_page')}>{t('home.viewAll', 'View all')}</button>}
            </div>
            {recent.length === 0 ? (
              <p className="home-empty">{t('home.noGames', 'No games yet. Your finished games will show here.')}</p>
            ) : (
              <ul className="home-games">
                {recent.map((g, i) => {
                  const o = outcomeOf(g.result);
                  const label = o === 'win' ? t('home.won', 'Won') : o === 'loss' ? t('home.lost', 'Lost') : t('home.draw', 'Draw');
                  const when = g.date ? new Date(g.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
                  const source = filmOf({ ...g, result: o, moves: g.movesCount });
                  return (
                    <li key={g.id || i}>
                      <button type="button" className="home-game" onClick={() => onOpenGame(g)} disabled={!g.finalFen && !g.pgn}>
                        <span className={`home-game__result is-${o}`}>{label}</span>
                        <span className="home-game__who">
                          <span className="home-game__opp">{t('home.vs', 'vs')} {g.opponentName || t('home.opponent', 'Opponent')}</span>
                          <span className="home-game__meta">{[g.timeControlName, when].filter(Boolean).join(' · ')}</span>
                        </span>
                        {typeof g.eloChange === 'number' && g.eloChange !== 0 && (
                          <span className={`home-game__delta ${g.eloChange > 0 ? 'is-up' : 'is-down'}`}>{g.eloChange > 0 ? `+${Math.round(g.eloChange)}` : Math.round(g.eloChange)}</span>
                        )}
                      </button>
                      {source && (
                        <button type="button" className="home-game__film" onClick={() => setFilm(source)} aria-label={t('film.watchGame', 'Watch the film of your game against {{name}}', { name: g.opponentName || t('home.opponent', 'Opponent') })}>
                          <Clapperboard aria-hidden="true" />
                          <span>{t('film.short', 'Film')}</span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Stats */}
          <section className="home-panel chain-locked" aria-labelledby="home-stats-title" data-testid="home-panel-stats" {...panelProps(panelLock.stats)}>
            <ChainOverlay view={panelLock.stats} size="md" label angle={-12} />
            <div className="home-panel__head">
              <h2 className="home-panel__title" id="home-stats-title">{t('home.yourStats', 'Your Stats')}</h2>
            </div>
            <dl className="home-stats" data-testid="home-stats">
              <div><dt>{t('home.games', 'Games')}</dt><dd>{stats.games}</dd></div>
              <div><dt>{t('home.wins', 'Wins')}</dt><dd className="is-win">{stats.wins}</dd></div>
              <div><dt>{t('home.losses', 'Losses')}</dt><dd className="is-loss">{stats.losses}</dd></div>
              <div><dt>{t('home.draws', 'Draws')}</dt><dd>{stats.draws}</dd></div>
            </dl>
            {discrepancy.kind !== 'none' && (
              <p className="home-note" data-testid="home-stats-note">
                {discrepancy.kind === 'history-shorter'
                  ? t('home.historyShorter', 'Totals are from your account. Game history here lists {{history}} of {{account}} games; older games or games on other devices may not be listed.', { history: discrepancy.history, account: discrepancy.account })
                  : t('home.historyLonger', 'Totals are from your account. Game history here lists {{history}} games; some results were not added to your account totals.', { history: discrepancy.history })}
              </p>
            )}
          </section>
        </div>
      </div>
      {film && <Suspense fallback={null}><FilmPlayer {...film} onClose={() => setFilm(null)} /></Suspense>}
    </div>
  );
};

export default HomeDashboard;
