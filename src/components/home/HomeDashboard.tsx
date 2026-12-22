import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Chess } from 'chess.js';
import { ArrowRight, ChevronRight, Clapperboard, TrendingDown, TrendingUp } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getLocalGameLogs, syncGameLogs } from '../../services/loggingService';
import { listenToFriendsList } from '../../services/friendService';
import { getDailyPuzzleForDate, getTodayDateKey, loadDailyProgress } from '../../utils/dailyPuzzles';
import { outcomeOf } from '../../utils/profileStats';
import { ChessPiece } from '../ChessPiece';
import type { FriendUser, GameMode, MatchLogRecord, PieceThemeId, PieceType, PieceColor } from '../../types/chess';
import { accountCounts, compareCounts, greetingFor, historyCounts, latestRatingChange, recentGames } from './homeData';
import { useLocks } from '../../system/LockProvider';
import { targetsForMode, type LockView } from '../../admin/chainLocks';
import { ChainOverlay } from '../locks/ChainLock';
import { useFalcon } from '../../brand/useFalcon';
import { filmOf, FilmPlayer, type FilmSource } from '../../film';
import '../../styles/home.css';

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
    learn: modeView('coach'), tournaments: modeView('tournament'), friends: locks.view('friends'),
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
  const tiles: { id: string; img: string; dir?: string; title: string; detail: string; onClick: () => void }[] = [
    { id: 'online', img: 'tile-online', title: t('home.tiles.online', 'Play Online'), detail: t('home.tiles.onlineDetail', 'Rated games'), onClick: () => onNavigate('multiplayer') },
    {
      id: 'ai', img: 'tile-ai', title: t('home.tiles.ai', 'Play vs AI'),
      detail: resumable ? t('home.tiles.aiResume', 'Resume your game') : t('home.tiles.aiDetail', 'Choose a bot'),
      onClick: onPlayAi,
    },
    { id: 'puzzles', img: 'tile-puzzles', title: t('home.tiles.puzzles', 'Puzzles'), detail: t('home.tiles.puzzlesDetail', 'Sharpen tactics'), onClick: () => onNavigate('puzzle') },
    { id: 'learn', img: 'tile-learn', title: t('home.tiles.learn', 'Learn'), detail: t('home.tiles.learnDetail', 'Lessons with a coach'), onClick: () => onNavigate('coach') },
    { id: 'tournaments', img: falcon ? 'falcon-soaring' : 'tile-tournaments', dir: falcon ? FALCON : IMG, title: t('home.tiles.tournaments', 'Tournaments'), detail: t('home.tiles.tournamentsDetail', 'Compete in events'), onClick: () => onNavigate('tournament') },
    {
      id: 'friends', img: 'tile-friends', title: t('home.tiles.friends', 'Friends'),
      detail: onlineFriends === null
        ? t('home.tiles.friendsDetail', 'Find players')
        : t('home.tiles.friendsOnline', '{{count}} online', { count: onlineFriends }),
      onClick: onOpenFriends,
    },
  ];

  return (
    <div className="home-dash" data-testid="home-dashboard">
      <div className="home-dash__layout">
        <div className="home-dash__main">
          {/* Hero: greeting, name, rating */}
          <section className={`home-hero${falcon ? ' home-hero--falcon' : ''}`} aria-labelledby="home-greeting">
            <div className="home-hero__art" aria-hidden>
            {falcon ? (
              <img className="home-hero__falcon" src={`${FALCON}falcon-portrait-800.webp`} srcSet={`${FALCON}falcon-portrait-480.webp 480w, ${FALCON}falcon-portrait-800.webp 800w, ${FALCON}falcon-portrait-1200.webp 1200w`} sizes="(min-width: 1024px) 400px, 55vw" alt="" width={800} height={800} fetchPriority="high" decoding="async" onError={e => { e.currentTarget.hidden = true; }} />
            ) : (
              <img className="home-hero__king" src={`${IMG}hero-king-560.webp`} srcSet={srcSet('hero-king', 560, 960)} sizes="(min-width: 1024px) 320px, 45vw" alt="" width={560} height={763} fetchPriority="high" decoding="async" />
            )}
            </div>
            <div className="home-hero__text">
              {falcon && <p className="home-hero__eyebrow">{t('home.eyebrow', 'The art of precision')}</p>}
              <p className="home-hero__greeting" id="home-greeting">{t(`home.greeting.${greeting}`, greeting === 'morning' ? 'Good morning,' : greeting === 'afternoon' ? 'Good afternoon,' : 'Good evening,')}</p>
              <h1 className="home-hero__name">{displayName}</h1>
              <p className="home-hero__tagline">{t('home.tagline', 'Better moves. A stronger you.')}</p>
              {rating !== null && (
                <p className="home-hero__rating" aria-label={t('home.ratingAria', 'Rating {{rating}}', { rating })}>
                  <span className="home-hero__rating-value">{rating}</span>
                  <span className="home-hero__rating-label">ELO</span>
                  {ratingChange !== null && (
                    <span className={`home-hero__delta ${ratingChange > 0 ? 'is-up' : 'is-down'}`} title={t('home.lastGameChange', 'Change from your last game')}>
                      {ratingChange > 0 ? <TrendingUp aria-hidden /> : <TrendingDown aria-hidden />}
                      {ratingChange > 0 ? `+${ratingChange}` : ratingChange}
                    </span>
                  )}
                </p>
              )}
              {!signedIn && (
                <button type="button" className="home-hero__signin" onClick={onOpenLogin}>{t('home.signIn', 'Sign in')}</button>
              )}
            </div>
          </section>

          {/* Play now: opens the lobby; it never starts a game by itself */}
          <button type="button" className={`home-play chain-locked${falcon ? ' home-play--falcon' : ''}`} onClick={() => onNavigate('multiplayer')} data-testid="home-play-now" data-locked={tileLock.online === 'open' ? undefined : tileLock.online}>
            <span className="home-play__text">
              <span className="home-play__title">{t('home.playNow', 'Play Now')}</span>
              <span className="home-play__detail">{t('home.playNowDetail', 'Find an opponent online')}</span>
            </span>
            {falcon && <span className="home-play__wings" aria-hidden />}
            <span className="home-play__arrow" aria-hidden><ArrowRight /></span>
            <span className="home-play__board" aria-hidden />
            <ChainOverlay view={tileLock.online} size="md" angle={-8} />
          </button>

          <nav className="home-tiles" aria-label={t('home.tilesLabel', 'Ways to play')}>
            {tiles.map(tile => (
              <button key={tile.id} type="button" className="home-tile chain-locked" onClick={tile.onClick} data-testid={`home-tile-${tile.id}`} data-locked={tileLock[tile.id] === 'open' ? undefined : tileLock[tile.id]}>
                <img className="home-tile__img" src={`${tile.dir ?? IMG}${tile.img}-400.webp`} srcSet={srcSet(tile.img, 400, 800, tile.dir)} sizes="(min-width: 1024px) 240px, 33vw" alt="" width={400} height={300} loading="lazy" decoding="async" />
                <span className="home-tile__text">
                  <span className="home-tile__title">{tile.title}</span>
                  <span className="home-tile__detail">{tile.detail}</span>
                </span>
                {tileLock[tile.id] === 'locked' && <span className="sr-only"> ({t('locks.locked', 'locked')})</span>}
                <ChainOverlay view={tileLock[tile.id]} size="md" label="top" />
              </button>
            ))}
          </nav>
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

/** A small, static board for the daily puzzle preview. */
const MiniBoard: React.FC<{ fen: string; theme: PieceThemeId; flipped: boolean }> = ({ fen, theme, flipped }) => {
  const rows = useMemo(() => {
    try { return new Chess(fen).board(); } catch { return null; }
  }, [fen]);
  if (!rows) return <span className="home-mini home-mini--empty" aria-hidden />;
  const ordered = flipped ? [...rows].reverse().map(r => [...r].reverse()) : rows;
  return (
    <span className="home-mini" aria-hidden>
      {ordered.flatMap((row, r) => row.map((sq, c) => (
        <span key={`${r}-${c}`} className={(r + c) % 2 === 0 ? 'is-light' : 'is-dark'}>
          {sq && <ChessPiece type={sq.type as PieceType} color={sq.color as PieceColor} theme={theme} />}
        </span>
      )))}
    </span>
  );
};

export default HomeDashboard;
