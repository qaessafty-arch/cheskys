import React, { Suspense, useMemo, useState } from 'react';
import { EmojiText } from '../EmojiText';
import { MilestoneBadge, TierChip } from './MilestoneBadge';
import { Activity, Award, BarChart3, Bot, Check, ChevronRight, Clapperboard, Clock, Flame, Layers, Lock, Search, Sparkles, Swords, TrendingUp, Trophy, Users, Zap } from 'lucide-react';
import type { ProfileStats, Category, Record3 } from '../../utils/profileStats';
import { ChartPoint, FriendRow, MatchItem, RESULT_CLASS, RESULT_LABEL, TabId } from './types';
import { StreakCard } from './StreakCard';
import type { ActivityStreak } from '../../utils/activityStreak';
import { MILESTONE_CATEGORIES, type Milestone, type MilestoneCategory } from '../../utils/milestones';
import type { ChessDna, DnaArea } from '../../utils/chessDna';
import { filmOf, FilmPlayer, type FilmSource } from '../../film';

const pct = (r: Record3) => (r.winRate === null ? '—' : `${r.winRate}%`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/* ------------------------------------------------------------------ *
 * Small shared pieces
 * ------------------------------------------------------------------ */

const Section: React.FC<{ icon: React.ReactNode; title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ icon, title, action, children, className = '' }) => (
  <section className={`pf-card ${className}`}>
    <div className="flex items-center justify-between gap-2 mb-3">
      <h2 className="pf-title">{icon}<span>{title}</span></h2>
      {action}
    </div>
    {children}
  </section>
);

export const Empty: React.FC<{ title: string; text: string; action?: React.ReactNode }> = ({ title, text, action }) => (
  <div className="pf-empty">
    <strong>{title}</strong>
    <p className="m-0 mb-3 mx-auto max-w-sm text-sm">{text}</p>
    {action}
  </div>
);

/** Win / draw / loss as one bar, with the numbers written out beside it. */
const ResultBar: React.FC<{ record: Record3; label: string }> = ({ record, label }) => {
  const total = record.games || 1;
  return (
    <div>
      <div className="pf-bar" role="img" aria-label={`${label}: ${plural(record.wins, 'win')}, ${plural(record.draws, 'draw')}, ${plural(record.losses, 'loss', 'losses')}`}>
        {record.games > 0 && (
          <>
            <span className="w" style={{ width: `${(record.wins / total) * 100}%` }} />
            <span className="d" style={{ width: `${(record.draws / total) * 100}%` }} />
            <span className="l" style={{ width: `${(record.losses / total) * 100}%` }} />
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-sm" style={{ color: 'var(--ds-text-2)' }}>
        <span className="inline-flex items-center gap-1.5"><span className="pf-dot w" aria-hidden />Wins <b className="pf-num" style={{ color: 'var(--ds-text)' }}>{record.wins}</b></span>
        <span className="inline-flex items-center gap-1.5"><span className="pf-dot d" aria-hidden />Draws <b className="pf-num" style={{ color: 'var(--ds-text)' }}>{record.draws}</b></span>
        <span className="inline-flex items-center gap-1.5"><span className="pf-dot l" aria-hidden />Losses <b className="pf-num" style={{ color: 'var(--ds-text)' }}>{record.losses}</b></span>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ *
 * Rating chart
 * ------------------------------------------------------------------ */

export const RatingChart: React.FC<{ data: ChartPoint[]; compact?: boolean }> = ({ data, compact = false }) => {
  const [sel, setSel] = useState<number | null>(null);
  const W = 640;
  const H = compact ? 140 : 220;
  const padX = 10;
  const padY = 14;
  const ratings = data.map(d => d.rating);
  const lo = Math.min(...ratings) - 20;
  const hi = Math.max(...ratings) + 20;
  const pts = data.map((d, i) => ({
    x: padX + (data.length === 1 ? 0.5 : i / (data.length - 1)) * (W - padX * 2),
    y: H - padY - ((d.rating - lo) / (hi - lo || 1)) * (H - padY * 2),
  }));
  const line = pts.map((p, i) => `${i ? 'L' : 'M'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const area = `${line} L ${pts[pts.length - 1].x} ${H - padY} L ${pts[0].x} ${H - padY} Z`;
  const shown = sel === null ? data.length - 1 : sel;
  const d = data[shown];

  const pick = (clientX: number, el: SVGSVGElement) => {
    const rect = el.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * W;
    let best = 0;
    pts.forEach((p, i) => { if (Math.abs(p.x - x) < Math.abs(pts[best].x - x)) best = i; });
    setSel(best);
  };

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full block touch-pan-y"
        style={{ height: compact ? 120 : 200 }}
        role="img"
        tabIndex={0}
        aria-label={`Rating over time, from ${data[0].rating} to ${data[data.length - 1].rating}. Use the arrow keys to move between games.`}
        onPointerMove={e => pick(e.clientX, e.currentTarget)}
        onPointerDown={e => pick(e.clientX, e.currentTarget)}
        onPointerLeave={() => setSel(null)}
        onKeyDown={e => {
          if (e.key === 'ArrowRight') { e.preventDefault(); setSel(Math.min(data.length - 1, shown + 1)); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); setSel(Math.max(0, shown - 1)); }
        }}
        onBlur={() => setSel(null)}
      >
        <defs>
          <linearGradient id={`pf-area-${compact ? 'c' : 'f'}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: 'var(--ds-accent)', stopOpacity: 0.28 }} />
            <stop offset="100%" style={{ stopColor: 'var(--ds-accent)', stopOpacity: 0 }} />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map(f => (
          <line key={f} x1={padX} x2={W - padX} y1={padY + f * (H - padY * 2)} y2={padY + f * (H - padY * 2)} style={{ stroke: 'var(--ds-border)' }} strokeWidth="1" />
        ))}
        <path d={area} fill={`url(#pf-area-${compact ? 'c' : 'f'})`} />
        <path d={line} fill="none" style={{ stroke: 'var(--ds-accent)' }} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <line x1={pts[shown].x} x2={pts[shown].x} y1={padY} y2={H - padY} style={{ stroke: 'var(--ds-border-strong)' }} strokeWidth="1" strokeDasharray="4 4" />
        <circle cx={pts[shown].x} cy={pts[shown].y} r="7" style={{ fill: 'var(--ds-accent)', stroke: 'var(--ds-surface)' }} strokeWidth="3" />
      </svg>
      <div className="flex justify-between pf-muted mt-1" aria-hidden>
        <span>{data[0].date}</span>
        <span>{data[data.length - 1].date}</span>
      </div>
      <p className="pf-sub mt-2 mb-0" aria-live="polite">
        <b className="pf-num" style={{ color: 'var(--ds-text)' }}>{d.rating}</b>
        {d.change && <span className="pf-num"> ({d.change})</span>} · {d.fullDate} · vs {d.opponent}
      </p>
    </div>
  );
};

/* ------------------------------------------------------------------ *
 * Overview
 * ------------------------------------------------------------------ */

const CATEGORY_CARDS: { id: Category; title: string; time: string; icon: React.ReactNode }[] = [
  { id: 'bullet', title: 'Bullet', time: '1–2 min', icon: <Zap className="w-4 h-4" aria-hidden /> },
  { id: 'blitz', title: 'Blitz', time: '3–5 min', icon: <Flame className="w-4 h-4" aria-hidden /> },
  { id: 'rapid', title: 'Rapid', time: '10–15 min', icon: <Clock className="w-4 h-4" aria-hidden /> },
  { id: 'classical', title: 'Classical', time: '30+ min', icon: <Layers className="w-4 h-4" aria-hidden /> },
];

interface OverviewProps {
  stats: ProfileStats;
  rating: number;
  matches: MatchItem[];
  chartData: ChartPoint[];
  earned: number;
  totalAchievements: number;
  onTab: (t: TabId) => void;
  onNewGame?: () => void;
  /** Worked out from the player's own records; absent areas are shown as not measured yet. */
  dna?: ChessDna;
  milestones?: Milestone[];
}

/* Radar of the measured areas: only drawn when four or more are measured, so the shape means something. */
const DnaRadar: React.FC<{ areas: DnaArea[] }> = ({ areas }) => {
  const size = 160, c = size / 2, r = 60;
  const pt = (i: number, f: number) => {
    const a = (Math.PI * 2 * i) / areas.length - Math.PI / 2;
    return [c + Math.cos(a) * r * f, c + Math.sin(a) * r * f] as const;
  };
  const ring = (f: number) => areas.map((_, i) => pt(i, f).join(',')).join(' ');
  const shape = areas.map((a, i) => pt(i, (a.score ?? 0) / 100).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-40 h-40 mx-auto block" role="img" aria-label={`Chess DNA: ${areas.map(a => `${a.label} ${a.score}%`).join(', ')}`} data-testid="dna-radar">
      {[0.25, 0.5, 0.75, 1].map(f => <polygon key={f} points={ring(f)} fill="none" stroke="var(--ds-border)" strokeWidth="1" />)}
      {areas.map((_, i) => { const [x, y] = pt(i, 1); return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="var(--ds-border)" strokeWidth="1" />; })}
      <polygon points={shape} fill="var(--ds-accent-soft)" stroke="var(--ds-accent)" strokeWidth="1.5" />
    </svg>
  );
};

const ChessDnaCard: React.FC<{ dna: ChessDna }> = ({ dna }) => (
  <Section icon={<Sparkles className="w-5 h-5" aria-hidden />} title="Chess DNA">
    <div data-testid="chess-dna" data-measured={dna.measured.length} className="flex flex-col gap-3 flex-1">
      {dna.radar && <DnaRadar areas={dna.measured} />}
      <ul className="list-none p-0 m-0 space-y-2.5">
        {dna.areas.map(a => (
          <li key={a.id} data-dna={a.id} title={a.source}>
            <div className="pf-dna-bar">
              <span className="text-sm truncate" style={{ color: 'var(--ds-text)' }}>{a.label}</span>
              {a.score === null
                ? <span className="pf-muted truncate">Not measured yet</span>
                : <div className="pf-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={a.score} aria-label={a.label}><span style={{ width: `${a.score}%` }} /></div>}
              <span className="pf-num text-right text-sm" style={{ color: a.score === null ? 'var(--ds-text-3)' : 'var(--ds-text)' }}>{a.score === null ? '—' : `${a.score}%`}</span>
            </div>
            <div className="pf-muted mt-0.5">{a.score === null ? a.needs : a.sample}</div>
          </li>
        ))}
      </ul>
      {dna.strongest && dna.weakest && dna.strongest.id !== dna.weakest.id && (
        <p className="pf-sub m-0" data-testid="dna-summary">
          Strongest: <b style={{ color: 'var(--ds-text)' }}>{dna.strongest.label}</b> · To work on: <b style={{ color: 'var(--ds-text)' }}>{dna.weakest.label}</b>
        </p>
      )}
      <p className="pf-muted m-0 mt-auto">Measured from your own games and coach exercises on this device. Strategy has no fair measure yet, so it is not shown.</p>
    </div>
  </Section>
);

/** Earned milestones, newest first, then the ones closest to being earned. */
const highlightMilestones = (all: Milestone[], n = 6): Milestone[] => {
  const earned = all.filter(m => m.earned).sort((a, b) => (b.earnedAt ?? '').localeCompare(a.earnedAt ?? ''));
  const next = all.filter(m => !m.earned).sort((a, b) => ((b.current ?? 0) / (b.target || 1)) - ((a.current ?? 0) / (a.target || 1)));
  return [...earned, ...next].slice(0, n);
};

const initialsOf = (name: string) => name.trim().split(/\s+/).map(w => w.match(/[\p{L}\p{N}]/u)?.[0] ?? '').join('').slice(0, 2).toUpperCase() || '?';

export const OverviewTab: React.FC<OverviewProps & { streak?: ActivityStreak }> = ({ stats, rating, matches, chartData, earned, totalAchievements, onTab, onNewGame, streak, dna, milestones }) => {
  const none = stats.total.games === 0;
  return (
    <div className="space-y-4">
      <div className="pf-trio" data-testid="profile-trio">
        {dna && <ChessDnaCard dna={dna} />}

        <Section
          icon={<Award className="w-5 h-5" aria-hidden />}
          title="Achievements"
          action={<button type="button" className="pf-link" onClick={() => onTab('achievements')}>View all<ChevronRight className="w-4 h-4" aria-hidden /></button>}
        >
          <div className="pf-sub mb-2"><b className="pf-num" style={{ color: 'var(--ds-text)' }}>{earned}</b> of {totalAchievements} earned</div>
          <div className="pf-progress mb-3" role="progressbar" aria-valuemin={0} aria-valuemax={totalAchievements} aria-valuenow={earned} aria-label="Achievements earned"><span style={{ width: `${(earned / (totalAchievements || 1)) * 100}%` }} /></div>
          {milestones && milestones.length > 0 && (
            <ul className="pf-badge-grid list-none p-0 m-0" data-testid="milestone-highlights">
              {highlightMilestones(milestones).map(m => (
                <li key={m.id} className="pf-badge" data-earned={m.earned} title={m.desc}>
                  <MilestoneBadge id={m.id} earned={m.earned} size={40} />
                  <span className="pf-badge__name">{m.name}</span>
                  <span className="pf-muted">{m.earned ? 'Earned' : m.progress ?? 'Not yet'}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          icon={<Activity className="w-5 h-5" aria-hidden />}
          title="Recent games"
          action={matches.length > 0 ? <button type="button" className="pf-link" onClick={() => onTab('games')}>View all<ChevronRight className="w-4 h-4" aria-hidden /></button> : undefined}
        >
          {stats.form.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-1" role="img" aria-label={`Last ${stats.form.length} results, oldest first: ${stats.form.map(f => RESULT_LABEL[f]).join(', ')}`}>
              {stats.form.map((f, i) => <span key={i} className={`pf-form-chip ${RESULT_CLASS[f]}`} aria-hidden>{RESULT_LABEL[f][0]}</span>)}
            </div>
          )}
          {matches.length === 0 ? (
            <Empty title="No games yet" text="Your last games will be listed here." />
          ) : (
            <ul className="list-none p-0 m-0" data-testid="recent-games">
              {matches.slice(0, 5).map(m => (
                <li key={m.id} className="pf-row">
                  <span className="pf-initials" aria-hidden>{initialsOf(m.opponentName)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-sm" style={{ color: 'var(--ds-text)' }}>{m.opponentName}{m.opponentRating ? <span className="pf-muted"> ({m.opponentRating})</span> : null}</div>
                    <div className="pf-muted truncate">{m.timeControl}{m.date ? ` · ${m.date}` : ''}</div>
                  </div>
                  <span className={`pf-result ${RESULT_CLASS[m.result]}`}>{RESULT_LABEL[m.result]}</span>
                  <span className="pf-num shrink-0 w-10 text-right text-sm" style={{ color: (m.ratingChange ?? 0) > 0 ? 'var(--ds-c-green-text)' : (m.ratingChange ?? 0) < 0 ? 'var(--ds-c-red-text)' : 'var(--ds-text-2)' }}>
                    {m.ratingChange === null ? '—' : m.ratingChange > 0 ? `+${m.ratingChange}` : m.ratingChange}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      {streak && <StreakCard streak={streak} onPlay={onNewGame} />}
      {none && (
        <section className="pf-card">
          <Empty
            title="Your statistics will appear here"
            text="Play a game and your record, rating history and favourite openings are kept on this device and shown here."
            action={onNewGame && <button type="button" className="pf-btn pf-btn--primary" onClick={onNewGame}><Swords className="w-4 h-4" aria-hidden />Play a game</button>}
          />
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        <Section icon={<Trophy className="w-5 h-5" aria-hidden />} title="Overall performance" className="lg:col-span-3">
          <div className="flex items-end justify-between gap-3 mb-3">
            <div>
              <div className="pf-tile-label">Win rate</div>
              <div className="pf-num" style={{ fontSize: '2rem', lineHeight: 1.1 }}>{pct(stats.total)}</div>
            </div>
            <div className="text-right pf-sub">
              <div><b className="pf-num" style={{ color: 'var(--ds-text)' }}>{stats.total.games}</b> {stats.total.games === 1 ? 'game' : 'games'}</div>
              <div>Rating <b className="pf-num" style={{ color: 'var(--ds-text)' }}>{rating}</b> · Peak <b className="pf-num" style={{ color: 'var(--ds-text)' }}>{stats.peak}</b></div>
            </div>
          </div>
          <ResultBar record={stats.total} label="All games" />
        </Section>

        <div className="grid grid-cols-3 gap-3 lg:col-span-2 lg:grid-cols-1">
          <div className="pf-tile"><div className="pf-tile-label">Longest win streak</div><div className="pf-tile-value pf-num">{stats.longestWinStreak}</div></div>
          <div className="pf-tile"><div className="pf-tile-label">Best win against</div><div className="pf-tile-value pf-num">{stats.bestWinAgainst ?? '—'}</div></div>
          <div className="pf-tile"><div className="pf-tile-label">Average game</div><div className="pf-tile-value pf-num">{stats.avgMoves === null ? '—' : `${stats.avgMoves} moves`}</div></div>
        </div>
      </div>

      <Section icon={<Clock className="w-5 h-5" aria-hidden />} title="By time control">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {CATEGORY_CARDS.map(c => {
            const r = stats.byCategory[c.id];
            return (
              <div key={c.id} className="pf-tile">
                <div className="flex items-center justify-between gap-2 pf-tile-label">
                  <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--ds-text)', fontWeight: 600 }}>{c.icon}{c.title}</span>
                  <span>{c.time}</span>
                </div>
                <div className="pf-tile-value pf-num">{r.games ? pct(r) : '—'}</div>
                <div className="pf-muted mt-1">
                  {r.games ? `${r.wins}W ${r.draws}D ${r.losses}L · ${plural(r.games, 'game')}` : 'No games yet'}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      {!none && <div className="grid gap-4">
        <Section
          icon={<TrendingUp className="w-5 h-5" aria-hidden />}
          title="Rating progress"
          action={chartData.length > 1 ? <button type="button" className="pf-link" onClick={() => onTab('statistics')}>Details<ChevronRight className="w-4 h-4" aria-hidden /></button> : undefined}
        >
          {chartData.length > 1 ? <RatingChart data={chartData} compact /> : <Empty title="No rating history yet" text="Your rating graph appears after your first rated games." />}
        </Section>
      </div>}
    </div>
  );
};

/* ------------------------------------------------------------------ *
 * Games
 * ------------------------------------------------------------------ */

type Filter = 'all' | 'win' | 'loss' | 'draw';
const PAGE = 25;
const MODE_LABEL: Record<string, string> = { ai: 'AI bots', online_match: 'Online', pass_and_play: 'Pass & play' };
const CATEGORY_LABEL: Record<Category, string> = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', unlimited: 'Unlimited', other: 'Other' };
const CATEGORY_ORDER: Category[] = ['bullet', 'blitz', 'rapid', 'classical', 'unlimited', 'other'];

export const GamesTab: React.FC<{ matches: MatchItem[]; onAnalyze?: (pgn?: string, fen?: string) => void; onNewGame?: () => void }> = ({ matches, onAnalyze, onNewGame }) => {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('all');
  const [category, setCategory] = useState<'all' | Category>('all');
  const [limit, setLimit] = useState(PAGE);
  const [film, setFilm] = useState<FilmSource | null>(null);
  // Only the modes and time controls this player has games in.
  const modes = useMemo(() => [...new Set(matches.map(m => m.mode).filter(Boolean))], [matches]);
  const categories = useMemo(() => CATEGORY_ORDER.filter(c => matches.some(m => m.category === c)), [matches]);
  const shown = useMemo(() => matches.filter(m => {
    if (filter !== 'all' && m.result !== filter) return false;
    if (mode !== 'all' && m.mode !== mode) return false;
    if (category !== 'all' && m.category !== category) return false;
    const q = query.trim().toLowerCase();
    return !q || m.opponentName.toLowerCase().includes(q) || m.openingName.toLowerCase().includes(q);
  }), [matches, filter, mode, category, query]);
  const page = shown.slice(0, limit);
  // A new filter starts again from the first page.
  const refilter = <T,>(set: (v: T) => void) => (v: T) => { set(v); setLimit(PAGE); };

  if (matches.length === 0) {
    return (
      <section className="pf-card">
        <Empty title="No games yet" text="Finished games are listed here with the opponent, result and opening, ready to analyse." action={onNewGame && <button type="button" className="pf-btn pf-btn--primary" onClick={onNewGame}><Swords className="w-4 h-4" aria-hidden />Play a game</button>} />
      </section>
    );
  }

  return (
    <div className="space-y-3">
      <div className="pf-card flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
        <div className="pf-seg self-start" role="radiogroup" aria-label="Filter by result">
          {([['all', 'All'], ['win', 'Wins'], ['loss', 'Losses'], ['draw', 'Draws']] as [Filter, string][]).map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={filter === id} onClick={() => refilter(setFilter)(id)}>{label}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {modes.length > 1 && (
            <select className="pf-input pf-input--select" value={mode} onChange={e => refilter(setMode)(e.target.value)} aria-label="Filter by game mode" data-testid="games-mode">
              <option value="all">All modes</option>
              {modes.map(m => <option key={m} value={m}>{MODE_LABEL[m] || m}</option>)}
            </select>
          )}
          {categories.length > 1 && (
            <select className="pf-input pf-input--select" value={category} onChange={e => refilter(setCategory)(e.target.value as 'all' | Category)} aria-label="Filter by time control" data-testid="games-category">
              <option value="all">All time controls</option>
              {categories.map(c => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
            </select>
          )}
        </div>
        <div className="relative sm:w-72">
          <input className="pf-input" type="search" value={query} onChange={e => refilter(setQuery)(e.target.value)} placeholder="Search opponent or opening" aria-label="Search games" />
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ds-text-3)' }} aria-hidden />
        </div>
      </div>

      {shown.length === 0 ? (
        <section className="pf-card"><Empty title="No games match" text="Try a different filter or search." /></section>
      ) : (
        <ul className="list-none p-0 m-0 space-y-2" data-testid="games-list">
          {page.map(m => (
            <li key={m.id} className="pf-card !p-3 sm:!p-4">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="flex items-center gap-3 min-w-0 basis-full sm:basis-0 sm:flex-1">
                  <span className={`pf-result ${RESULT_CLASS[m.result]}`}>{RESULT_LABEL[m.result]}</span>
                  <div className="min-w-0">
                    <div className="truncate font-medium">{m.opponentName}{m.opponentRating ? <span className="pf-sub pf-num"> · {m.opponentRating}</span> : null}</div>
                    <div className="pf-muted">{m.timeControl} · {m.playerColor === 'w' ? 'White' : 'Black'} · {m.date}</div>
                    <div className="pf-muted truncate">{m.openingName}{m.moves ? ` · ${m.moves} moves` : ''}</div>
                  </div>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
                  <div className="sm:text-right">
                    <div className="pf-num" style={{ color: (m.ratingChange ?? 0) > 0 ? 'var(--ds-c-green-text)' : (m.ratingChange ?? 0) < 0 ? 'var(--ds-c-red-text)' : 'var(--ds-text-2)' }}>
                      {m.ratingChange === null ? '—' : m.ratingChange > 0 ? `+${m.ratingChange}` : m.ratingChange}
                    </div>
                    <div className="pf-muted">{m.accuracy === null ? 'Not analysed' : `${m.accuracy}% accuracy`}</div>
                  </div>
                  {filmOf(m) && (
                    <button type="button" className="pf-btn pf-btn--quiet" onClick={() => setFilm(filmOf(m))} aria-label={`Watch the film of your game against ${m.opponentName}`}>
                      <Clapperboard className="w-4 h-4" aria-hidden />Film
                    </button>
                  )}
                  {onAnalyze && m.pgn && (
                    <button type="button" className="pf-btn pf-btn--quiet" onClick={() => onAnalyze(m.pgn, m.fen)}>
                      <BarChart3 className="w-4 h-4" aria-hidden />Analyse
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {shown.length > 0 && (
        <div className="flex flex-col items-center gap-2 pt-1">
          <p className="pf-muted m-0" aria-live="polite" data-testid="games-count">Showing {page.length} of {shown.length} games</p>
          {page.length < shown.length && (
            <button type="button" className="pf-btn" onClick={() => setLimit(l => l + PAGE)} data-testid="games-more">Show more</button>
          )}
        </div>
      )}
      {film && <Suspense fallback={null}><FilmPlayer {...film} onClose={() => setFilm(null)} /></Suspense>}
    </div>
  );
};

/* ------------------------------------------------------------------ *
 * Statistics
 * ------------------------------------------------------------------ */

type Range = '1W' | '1M' | '1Y' | 'ALL';

/** Games against the computer: their own rating, kept apart from the main (online) rating. */
export interface PracticeRecord { rating: number | null; games: number; wins: number; losses: number; draws: number }

export const StatisticsTab: React.FC<{
  stats: ProfileStats;
  rating: number;
  chartFor: (range: Range) => ChartPoint[];
  practice?: PracticeRecord;
}> = ({ stats, rating, chartFor, practice }) => {
  const [range, setRange] = useState<Range>('ALL');
  const data = chartFor(range);
  const trend = data.length > 1 ? data[data.length - 1].rating - data[0].rating : 0;
  const maxDay = Math.max(1, ...stats.activity.map(a => a.games));
  const activeDays = stats.activity.filter(a => a.games > 0).length;
  const gamesLast14 = stats.activity.reduce((n, a) => n + a.games, 0);

  return (
    <div className="space-y-4">
      <Section
        icon={<TrendingUp className="w-5 h-5" aria-hidden />}
        title="Rating progression"
        action={
          <div className="pf-seg" role="radiogroup" aria-label="Time range">
            {(['1W', '1M', '1Y', 'ALL'] as Range[]).map(r => <button key={r} type="button" role="radio" aria-checked={range === r} onClick={() => setRange(r)}>{r === 'ALL' ? 'All' : r}</button>)}
          </div>
        }
      >
        {data.length > 1 ? (
          <>
            <RatingChart data={data} />
            <p className="pf-sub mt-2 mb-0">
              Current <b className="pf-num" style={{ color: 'var(--ds-text)' }}>{rating}</b> · Peak <b className="pf-num" style={{ color: 'var(--ds-text)' }}>{stats.peak}</b> ·{' '}
              <span style={{ color: trend >= 0 ? 'var(--ds-c-green-text)' : 'var(--ds-c-red-text)' }} className="pf-num">{trend >= 0 ? '+' : ''}{trend}</span> in this range
            </p>
          </>
        ) : (
          <Empty title="Not enough rated games" text={stats.total.games === 0 ? 'Your rating graph appears after your first rated games.' : 'Play more rated games in this range to draw the graph.'} />
        )}
      </Section>

      {practice && (
        <Section icon={<Bot className="w-5 h-5" aria-hidden />} title="Practice rating">
          <div data-testid="practice-rating">
            {practice.games > 0 && practice.rating !== null ? (
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-center">
                <div className="grid grid-cols-2 gap-3">
                  <div className="pf-tile"><div className="pf-tile-label">Practice rating</div><div className="pf-tile-value pf-num">{practice.rating}</div></div>
                  <div className="pf-tile"><div className="pf-tile-label">Games</div><div className="pf-tile-value pf-num">{practice.games}</div></div>
                </div>
                <ResultBar record={{ games: practice.games, wins: practice.wins, losses: practice.losses, draws: practice.draws, winRate: Math.round((practice.wins / practice.games) * 100) }} label="Against the computer" />
              </div>
            ) : (
              <Empty title="No practice games yet" text="Games against the computer have their own rating, kept apart from your main rating." />
            )}
            <p className="pf-sub mt-3 mb-0 text-sm">Your main rating comes only from online games and is saved by the game server.</p>
          </div>
        </Section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Section icon={<Trophy className="w-5 h-5" aria-hidden />} title="Results">
          {stats.total.games ? <ResultBar record={stats.total} label="All games" /> : <Empty title="No games yet" text="Wins, draws and losses are counted from your games." />}
        </Section>

        <Section icon={<Swords className="w-5 h-5" aria-hidden />} title="By colour">
          {stats.total.games ? (
            <div className="space-y-4">
              {([['w', 'As White'], ['b', 'As Black']] as const).map(([c, label]) => (
                <div key={c}>
                  <div className="flex items-center justify-between mb-1.5 text-sm">
                    <span className="font-medium">{label}</span>
                    <span className="pf-sub pf-num">{stats.byColor[c].games ? `${pct(stats.byColor[c])} wins · ${plural(stats.byColor[c].games, 'game')}` : 'No games'}</span>
                  </div>
                  <ResultBar record={stats.byColor[c]} label={label} />
                </div>
              ))}
            </div>
          ) : <Empty title="No games yet" text="Your results as White and as Black are shown here." />}
        </Section>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Section icon={<Layers className="w-5 h-5" aria-hidden />} title="Openings you play">
          {stats.openings.length ? (
            <ul className="list-none p-0 m-0 space-y-3">
              {stats.openings.map(o => {
                const rate = Math.round((o.wins / o.games) * 100);
                return (
                  <li key={o.name}>
                    <div className="flex items-center justify-between gap-3 text-sm mb-1.5">
                      <span className="font-medium truncate">{o.name}</span>
                      <span className="pf-sub pf-num shrink-0">{rate}% wins · {plural(o.games, 'game')}</span>
                    </div>
                    <div className="pf-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={rate} aria-label={`${o.name} win rate`}><span style={{ width: `${rate}%` }} /></div>
                  </li>
                );
              })}
            </ul>
          ) : <Empty title="No openings yet" text="Openings are named from the moves you play." />}
        </Section>

        <Section icon={<Sparkles className="w-5 h-5" aria-hidden />} title="Accuracy">
          {stats.accuracy.average !== null ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="pf-tile"><div className="pf-tile-label">Average accuracy</div><div className="pf-tile-value pf-num">{stats.accuracy.average}%</div></div>
              <div className="pf-tile"><div className="pf-tile-label">Games analysed</div><div className="pf-tile-value pf-num">{stats.accuracy.games}</div></div>
            </div>
          ) : <Empty title="No analysed games" text="Accuracy is measured when you review a game in Analysis, so nothing is shown until you do." />}
        </Section>
      </div>

      <Section icon={<Activity className="w-5 h-5" aria-hidden />} title="Activity, last 14 days">
        <div className="flex items-end gap-1.5 h-24" role="img" aria-label={`${plural(gamesLast14, 'game')} on ${plural(activeDays, 'day')} in the last 14 days`}>
          {stats.activity.map(a => (
            <div key={a.date} className="flex-1 flex flex-col justify-end h-full" title={`${a.date}: ${plural(a.games, 'game')}`}>
              <div style={{ height: a.games ? `${Math.max(12, (a.games / maxDay) * 100)}%` : 3, background: a.games ? 'var(--ds-accent)' : 'var(--ds-fill-hover)', borderRadius: 4 }} />
            </div>
          ))}
        </div>
        <div className="flex gap-1.5 mt-1.5" aria-hidden>
          {stats.activity.map(a => <span key={a.date} className="flex-1 text-center pf-muted" style={{ fontSize: 11 }}>{Number(a.date.slice(8))}</span>)}
        </div>
        <p className="pf-sub mt-2 mb-0">{gamesLast14 ? `${plural(gamesLast14, 'game')} on ${plural(activeDays, 'day')}.` : 'No games in the last 14 days.'}</p>
      </Section>
    </div>
  );
};

/* ------------------------------------------------------------------ *
 * Achievements
 * ------------------------------------------------------------------ */

const CATEGORY_ICON: Record<MilestoneCategory, React.ReactNode> = {
  competitive: <Trophy className="w-5 h-5" aria-hidden />,
  tactics: <Zap className="w-5 h-5" aria-hidden />,
  learning: <Sparkles className="w-5 h-5" aria-hidden />,
  consistency: <Flame className="w-5 h-5" aria-hidden />,
  community: <Users className="w-5 h-5" aria-hidden />,
};
const earnedOn = (at?: string) => {
  if (!at) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(at) ? `${at}T12:00:00` : at);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

export const AchievementsTab: React.FC<{ achievements: Milestone[] }> = ({ achievements }) => (
  <div className="space-y-4">
    <p className="pf-sub m-0" data-testid="milestones-note">Milestones are worked out from your own records each time you open this page. Nothing here is awarded or stored, and a date is shown only when a record says when it happened. Tiers (Common to Legendary) show how hard a milestone is.</p>
    {MILESTONE_CATEGORIES.map(cat => {
      const items = achievements.filter(a => a.category === cat.id);
      if (!items.length) return null;
      const done = items.filter(a => a.earned).length;
      return (
        <Section key={cat.id} icon={CATEGORY_ICON[cat.id]} title={cat.label} action={<span className="pf-muted pf-num">{done} / {items.length}</span>}>
          <p className="pf-muted mt-0 mb-3">{cat.source}</p>
          <ul className="list-none p-0 m-0 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid={`milestones-${cat.id}`}>
            {items.map(a => {
              const have = a.current ?? 0;
              const need = a.target ?? 1;
              const on = earnedOn(a.earnedAt);
              return (
                <li key={a.id} className="pf-tile" data-milestone={a.id} data-earned={a.earned ? 'true' : 'false'}>
                  <div className="flex items-start gap-3">
                    <MilestoneBadge id={a.id} earned={a.earned} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="m-0 text-base font-semibold" style={{ color: 'var(--ds-text)' }}>{a.name}</h3>
                        {a.earned
                          ? <span className="pf-result w inline-flex gap-1"><Check className="w-3.5 h-3.5" aria-hidden />Earned</span>
                          : <span className="pf-result d inline-flex gap-1"><Lock className="w-3.5 h-3.5" aria-hidden />Locked</span>}
                      </div>
                      <p className="pf-sub mt-0.5 mb-2">{a.desc}</p>
                      <div className="mb-2"><TierChip id={a.id} /></div>
                      {a.earned && on && <div className="pf-muted" data-testid="milestone-date">Earned {on}</div>}
                      {!a.earned && a.target !== undefined && (
                        <>
                          <div className="pf-progress" role="progressbar" aria-valuemin={0} aria-valuemax={need} aria-valuenow={have} aria-label={`${a.name} progress`}><span style={{ width: `${Math.min(100, (have / need) * 100)}%` }} /></div>
                          <div className="pf-muted mt-1 pf-num">{a.progress}</div>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      );
    })}
  </div>
);

/* ------------------------------------------------------------------ *
 * Friends
 * ------------------------------------------------------------------ */

export const FriendsTab: React.FC<{ friends: FriendRow[]; signedIn: boolean; onOpenFriends?: () => void }> = ({ friends, signedIn, onOpenFriends }) => (
  <Section
    icon={<Users className="w-5 h-5" aria-hidden />}
    title={`Friends (${friends.length})`}
    action={onOpenFriends && <button type="button" className="pf-link" onClick={onOpenFriends}>Find players</button>}
  >
    {friends.length === 0 ? (
      <Empty
        title={signedIn ? 'No friends yet' : 'Sign in to add friends'}
        text={signedIn ? 'Open Friends to find players and send requests.' : 'Friends, chat and the leaderboard are for signed-in players.'}
        action={onOpenFriends && <button type="button" className="pf-btn pf-btn--primary" onClick={onOpenFriends}><Users className="w-4 h-4" aria-hidden />Open Friends</button>}
      />
    ) : (
      <ul className="list-none p-0 m-0 space-y-2">
        {friends.map(f => (
          <li key={f.id} className="pf-tile flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {f.avatar
                ? <img src={f.avatar} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0" referrerPolicy="no-referrer" />
                : <span aria-hidden className="w-10 h-10 rounded-xl shrink-0 inline-flex items-center justify-center font-semibold" style={{ background: 'var(--ds-fill-hover)', color: 'var(--ds-text)' }}>{f.name.trim().charAt(0).toUpperCase() || '♚'}</span>}
              <div className="min-w-0">
                <div className="truncate font-medium">{f.name} <EmojiText text={f.badge} /></div>
                <div className="pf-muted pf-num">{f.rating} Elo</div>
              </div>
            </div>
            <span className="pf-status shrink-0">
              <span className="pf-dot" style={{ background: f.online ? 'var(--ds-c-green)' : 'var(--ds-text-3)' }} aria-hidden />
              {f.online ? 'Online' : 'Offline'}
            </span>
          </li>
        ))}
      </ul>
    )}
  </Section>
);
