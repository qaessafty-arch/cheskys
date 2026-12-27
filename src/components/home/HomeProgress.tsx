import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { GraduationCap } from 'lucide-react';
import { LEVELS, LESSONS } from '../../academy/curriculum';
import { academyApi, loadLocalProgress } from '../../academy/client';
import { fetchRankedPlayers, type RankedPlayer } from '../../services/leaderboardService';
import { openPlayerProfile } from '../../services/profileNav';
import type { GameMode } from '../../types/chess';

interface HomeProgressProps {
  signedIn: boolean;
  uid?: string;
  onNavigate: (mode: GameMode) => void;
  /** Parts the owner has chained: not shown here, their own screens explain it. */
  locked: { learn: boolean; leaderboard: boolean };
}

const TOP = 5;

/** Where the learner is in the Academy, and the top of the leaderboard. Both are read, never guessed. */
const HomeProgress: React.FC<HomeProgressProps> = ({ signedIn, uid, onNavigate, locked }) => {
  const { t } = useTranslation();
  const [lessons, setLessons] = useState<Record<string, unknown>>(() => loadLocalProgress().lessons);
  useEffect(() => {
    if (!signedIn || locked.learn) return;
    let alive = true;
    academyApi.me().then(s => { if (alive) setLessons(s.lessons); }).catch(() => undefined);
    return () => { alive = false; };
  }, [signedIn, uid, locked.learn]);
  const done = LESSONS.filter(l => lessons[l.id]).length;
  const next = LESSONS.find(l => !lessons[l.id]);
  const level = next ? LEVELS.find(l => l.n === next.level) : undefined;

  // The leaderboard is read once it is about to be seen.
  const board = useRef<HTMLElement>(null);
  const [players, setPlayers] = useState<RankedPlayer[] | null>(null);
  useEffect(() => {
    const el = board.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let alive = true;
    const io = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      io.disconnect();
      fetchRankedPlayers('elo', TOP).then(r => { if (alive) setPlayers(r.slice(0, TOP)); }).catch(() => { if (alive) setPlayers([]); });
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => { alive = false; io.disconnect(); };
  }, []);

  return (
    <>
      {!locked.learn && (
        <button type="button" className="home-academy" onClick={() => onNavigate('academy')} data-testid="home-academy">
          <span className="home-academy__icon" aria-hidden><GraduationCap /></span>
          <span className="home-academy__text">
            <span className="home-academy__title">
              {next
                ? (done > 0 ? t('home.academyNext', 'Next lesson: {{title}}', { title: next.title }) : t('home.academyStart', 'Start with: {{title}}', { title: next.title }))
                : t('home.academyDone', 'Every lesson finished')}
            </span>
            <span className="home-academy__detail">
              {level ? `${t('home.academyLevel', 'Level {{level}}', { level: level.n })}, ` : ''}
              {t('home.academyCount', '{{done}} of {{total}} lessons', { done, total: LESSONS.length })}
            </span>
            <span className="home-academy__bar" aria-hidden><span style={{ width: `${(done / LESSONS.length) * 100}%` }} /></span>
          </span>
        </button>
      )}
      {!locked.leaderboard && (players === null || players.length > 0) && (
        <section className="home-panel" aria-labelledby="home-top-title" ref={board} data-testid="home-panel-leaderboard" aria-busy={players === null}>
          <div className="home-panel__head">
            <h2 className="home-panel__title" id="home-top-title">{t('home.topPlayers', 'Top players')}</h2>
            <button type="button" className="home-panel__link" onClick={() => onNavigate('leaderboard')}>{t('home.viewAll', 'View all')}</button>
          </div>
          <ol className="home-top">
            {players === null
              ? Array.from({ length: TOP }, (_, i) => <li key={i} className="home-top__wait" aria-hidden />)
              : players.map((p, i) => (
                <li key={p.uid}>
                  <button type="button" className="home-top__row" onClick={() => openPlayerProfile(p.uid)}>
                    <span className="home-top__place">{i + 1}</span>
                    <span className="home-top__name">{p.displayName}</span>
                    <span className="home-top__elo">{Math.round(p.elo)}</span>
                  </button>
                </li>
              ))}
          </ol>
        </section>
      )}
    </>
  );
};

export default HomeProgress;
