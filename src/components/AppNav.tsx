import React from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { Home, Swords, Puzzle, LineChart, GraduationCap, Trophy, Users, User, Eye, Settings, Palette, ShoppingBag, Menu, MoreHorizontal, Lock, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { GameMode } from '../types/chess';
import type { LockView } from '../admin/chainLocks';
import { ChainOverlay } from './locks/ChainLock';

export type NavId = 'home' | 'play' | 'puzzles' | 'analysis' | 'learn' | 'shop' | 'watch' | 'tournaments' | 'friends' | 'profile';

interface NavItem {
  id: NavId;
  labelKey: string;
  fallback: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const ITEMS: NavItem[] = [
  { id: 'home', labelKey: 'nav.home', fallback: 'Home', icon: Home },
  { id: 'play', labelKey: 'nav.play', fallback: 'Play', icon: Swords },
  { id: 'puzzles', labelKey: 'sidebar.puzzles', fallback: 'Puzzles', icon: Puzzle },
  { id: 'analysis', labelKey: 'sidebar.analysis', fallback: 'Analysis', icon: LineChart },
  { id: 'learn', labelKey: 'sidebar.academy', fallback: 'Academy', icon: GraduationCap },
  { id: 'shop', labelKey: 'nav.shop', fallback: 'Shop', icon: ShoppingBag },
  { id: 'watch', labelKey: 'nav.watch', fallback: 'Watch', icon: Eye },
  { id: 'tournaments', labelKey: 'nav.tournaments', fallback: 'Tournaments', icon: Trophy },
  { id: 'friends', labelKey: 'sidebar.friends', fallback: 'Friends', icon: Users },
  { id: 'profile', labelKey: 'sidebar.profile', fallback: 'Profile', icon: User },
];

/**
 * The phone tab bar holds these four and More, which opens the full menu (profile, tournaments,
 * leaderboard, friends, themes, settings and the rest).
 */
export const TAB_BAR_IDS: NavId[] = ['home', 'play', 'puzzles', 'learn'];

/** Which navigation item a game mode belongs to; null when none does. */
export function navIdForMode(mode: GameMode, spectating = false): NavId | null {
  switch (mode) {
    case 'home':
      return 'home';
    case 'watch':
      return 'watch';
    case 'online_match':
      return spectating ? 'watch' : 'play';
    case 'ai':
    case 'pass_and_play':
    case 'multiplayer':
    case 'private_room':
      return 'play';
    case 'tournament':
      return 'tournaments';
    case 'puzzle':
    case 'puzzle_practice':
    case 'puzzle_race':
    case 'daily_puzzle':
      return 'puzzles';
    case 'analysis':
      return 'analysis';
    case 'coach':
    case 'academy':
      return 'learn';
    case 'shop':
      return 'shop';
    case 'profile_page':
      return 'profile';
    default:
      return null;
  }
}

interface AppNavProps {
  active: NavId | null;
  onSelect: (id: NavId) => void;
  /** Sections the team switched off (platform panels). */
  hidden?: NavId[];
  /** How each section's chain lock looks to this viewer (Home is never locked). */
  lockOf?: (id: NavId) => LockView;
}

const viewOf = (lockOf: AppNavProps['lockOf'], id: NavId): LockView => (id === 'home' || !lockOf ? 'open' : lockOf(id));
/** Read out after a locked item's name. */
const LockedNote: React.FC<{ view: LockView }> = ({ view }) => {
  const { t } = useTranslation();
  if (view === 'open') return null;
  return <span className="sr-only">{view === 'locked' ? ` (${t('locks.locked', 'locked')})` : ` (${t('locks.lockedForOthers', 'locked for others')})`}</span>;
};

/** Inline navigation for the header on wide screens. */
export const AppNavBar: React.FC<AppNavProps> = ({ active, onSelect, hidden = [], lockOf }) => {
  const { t } = useTranslation();
  return (
    <nav aria-label="Main" className="app-nav-bar hidden lg:flex items-center gap-0.5 p-0.5 rounded-full bg-[var(--ds-fill,rgba(255,255,255,0.05))]">
      {ITEMS.filter(item => !hidden.includes(item.id)).map(item => {
        const isActive = active === item.id;
        const lock = viewOf(lockOf, item.id);
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            aria-current={isActive ? 'page' : undefined}
            data-locked={lock === 'open' ? undefined : lock}
            className={`chain-locked relative px-3 xl:px-3.5 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap transition-colors duration-200 ${
              isActive ? 'text-[var(--ds-text,#fff)]' : 'text-[var(--ds-text-2,rgba(255,255,255,0.6))] hover:text-[var(--ds-text,#fff)]'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId="app-nav-active"
                layoutDependency={active}
                className="absolute inset-0 rounded-full bg-[var(--ds-elevated,rgba(255,255,255,0.12))] shadow-[0_1px_3px_rgba(0,0,0,0.2)]"
                transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
              />
            )}
            <span className="relative">{t(item.labelKey, item.fallback)}</span>
            <LockedNote view={lock} />
            <ChainOverlay view={lock} size="sm" corner zone="icon" angle={-30} />
          </button>
        );
      })}
    </nav>
  );
};

/** Bottom tab bar for phones and tablets. */
export const AppTabBar: React.FC<AppNavProps & { onOpenMore: () => void; moreOpen: boolean }> = ({ active, onSelect, hidden = [], lockOf, onOpenMore, moreOpen }) => {
  const { t } = useTranslation();
  const tabItems = ITEMS.filter(item => TAB_BAR_IDS.includes(item.id) && !hidden.includes(item.id));
  // Watching lives inside the Play lobby, so Play stays lit there.
  const current = active === 'watch' && !hidden.includes('play') ? 'play' : active;
  const inMore = moreOpen || (current !== null && !TAB_BAR_IDS.includes(current));
  const tab = (on: boolean) => `app-tab chain-locked relative flex flex-col items-center justify-center gap-0.5 h-14 text-[11px] font-medium transition-colors duration-150 ${on ? 'is-active text-[var(--ds-accent-ink,var(--ds-accent,var(--secondary-accent)))]' : 'text-[var(--ds-text-3,rgba(255,255,255,0.5))]'}`;
  return (
    <nav
      aria-label="Main"
      data-ds-material
      className="app-tab-bar lg:hidden short-land:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--ds-border,rgba(255,255,255,0.1))] bg-[var(--glass-panel)] backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
    >
      <div className="max-w-xl mx-auto grid" style={{ gridTemplateColumns: `repeat(${tabItems.length + 1}, minmax(0, 1fr))` }}>
        {tabItems.map(item => {
          const isActive = current === item.id;
          const Icon = item.icon;
          const lock = viewOf(lockOf, item.id);
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`tab-${item.id}`}
              onClick={() => onSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              data-locked={lock === 'open' ? undefined : lock}
              className={tab(isActive)}
            >
              <Icon className="w-[22px] h-[22px]" strokeWidth={isActive ? 2.2 : 1.8} />
              <span>{t(item.labelKey, item.fallback)}</span>
              <LockedNote view={lock} />
              <ChainOverlay view={lock} size="sm" corner zone="icon" angle={-30} />
            </button>
          );
        })}
        <button type="button" data-testid="tab-more" onClick={onOpenMore} aria-haspopup="dialog" aria-expanded={moreOpen} className={tab(inMore)}>
          <MoreHorizontal className="w-[22px] h-[22px]" strokeWidth={inMore ? 2.2 : 1.8} />
          <span>{t('nav.more', 'More')}</span>
        </button>
      </div>
    </nav>
  );
};

/** Screens inside each section, shown under it in the rail while that section is open. */
const SUB_ITEMS: Partial<Record<NavId, { mode: GameMode; labelKey: string; fallback: string }[]>> = {
  play: [
    { mode: 'multiplayer', labelKey: 'sidebar.celestialRealm', fallback: 'Play Online' },
    { mode: 'ai', labelKey: 'sidebar.playAI', fallback: 'Play AI' },
    { mode: 'pass_and_play', labelKey: 'nav.passAndPlay', fallback: 'Pass and play' },
    { mode: 'private_room', labelKey: 'sidebar.astralSanctum', fallback: 'Private Room' },
  ],
  puzzles: [
    { mode: 'puzzle', labelKey: 'sidebar.puzzles', fallback: 'Puzzles' },
    { mode: 'daily_puzzle', labelKey: 'nav.dailyPuzzle', fallback: 'Daily puzzle' },
    { mode: 'puzzle_race', labelKey: 'race.title', fallback: 'Puzzle race' },
    { mode: 'puzzle_practice', labelKey: 'sidebar.tacticsTrainer', fallback: 'Tactics Trainer' },
  ],
  learn: [
    { mode: 'academy', labelKey: 'nav.lessons', fallback: 'Lessons and quizzes' },
    { mode: 'coach', labelKey: 'nav.coach', fallback: 'Coach' },
  ],
};

/** Screens where the board needs the room: the rail shows icons only there. */
export const RAIL_COMPACT_MODES: GameMode[] = ['ai', 'pass_and_play', 'online_match', 'analysis'];

const RAIL_KEY = 'cheskys_rail_collapsed';
/** The person's own choice for the rail; null while they have not chosen. */
export function readRailPreference(): boolean | null {
  try {
    const v = localStorage.getItem(RAIL_KEY);
    return v === '1' ? true : v === '0' ? false : null;
  } catch {
    return null;
  }
}
export function writeRailPreference(collapsed: boolean) {
  try { localStorage.setItem(RAIL_KEY, collapsed ? '1' : '0'); } catch { /* storage off: the choice lasts this visit */ }
}

interface AppRailProps extends AppNavProps {
  /** Icons only (labels stay for screen readers and as tooltips). */
  compact: boolean;
  onToggleCompact: () => void;
  mode: GameMode;
  onSelectMode: (mode: GameMode) => void;
  onOpenSettings: () => void;
  onOpenThemes: () => void;
  /** A game is being played: the look cannot be changed until it is over. */
  themesLocked?: boolean;
  /** Opens the full side menu, which keeps every other destination. */
  onOpenMore: () => void;
  /** How a section screen's chain lock looks to this viewer. */
  modeLock?: (mode: GameMode) => LockView;
}

/**
 * The left navigation rail on wide screens. It holds every main section, the screens of the
 * section that is open, and Settings, Themes and the full menu. Between 1024 and 1280 pixels,
 * and on game screens, it shows icons only so the board keeps its room.
 */
export const AppRail: React.FC<AppRailProps> = ({
  active, onSelect, hidden = [], compact, onToggleCompact, mode, onSelectMode, onOpenSettings, onOpenThemes, themesLocked, onOpenMore, lockOf, modeLock,
}) => {
  const { t } = useTranslation();
  // Labels show only when the rail is wide: from 1280 pixels and when not compact.
  const label = compact ? 'sr-only' : 'sr-only xl:not-sr-only xl:truncate';
  const row = `group relative flex items-center gap-3 h-10 rounded-[var(--ds-radius-sm,10px)] text-[13px] font-medium transition-colors duration-150 w-full px-0 justify-center ${compact ? '' : 'xl:px-3 xl:justify-start'}`;
  const idle = 'text-[var(--ds-text-2,rgba(255,255,255,0.65))] hover:text-[var(--ds-text,#fff)] hover:bg-[var(--ds-fill,rgba(255,255,255,0.06))]';
  const on = 'text-[var(--ds-text,#fff)] bg-[var(--ds-elevated,rgba(255,255,255,0.12))]';
  const sub = SUB_ITEMS[active ?? 'home'];
  const tip = (text: string) => (compact ? text : undefined);
  return (
    <aside
      data-testid="app-rail"
      data-compact={compact ? 'true' : 'false'}
      data-ds-material
      className={`app-rail hidden lg:flex short-land:flex flex-col fixed left-0 top-14 bottom-0 z-20 w-[68px] ${compact ? '' : 'xl:w-[232px]'} border-r border-[var(--ds-border,rgba(255,255,255,0.1))] bg-[var(--glass-panel)] backdrop-blur-xl transition-[width] duration-200 rtl:left-auto rtl:right-0 rtl:border-r-0 rtl:border-l`}
    >
      <nav aria-label="Main" className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-2.5 py-3 short-land:py-2 flex flex-col gap-0.5">
        {ITEMS.filter(item => !hidden.includes(item.id)).map(item => {
          const isActive = active === item.id;
          const Icon = item.icon;
          const text = t(item.labelKey, item.fallback);
          const lock = viewOf(lockOf, item.id);
          return (
            <React.Fragment key={item.id}>
              <button
                type="button"
                data-testid={`rail-${item.id}`}
                onClick={() => onSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                data-locked={lock === 'open' ? undefined : lock}
                title={tip(text) ?? text}
                className={`chain-locked ${row} ${isActive ? on : idle} ${TAB_BAR_IDS.includes(item.id) ? '' : 'short-land:hidden'}`}
              >
                {isActive && <span aria-hidden className="absolute left-0 rtl:left-auto rtl:right-0 top-2 bottom-2 w-[3px] rounded-full bg-[var(--ds-accent,var(--secondary-accent))]" />}
                <Icon className="w-5 h-5 shrink-0" strokeWidth={isActive ? 2.2 : 1.8} />
                <span className={label}>{text}</span>
                <LockedNote view={lock} />
                <ChainOverlay view={lock} size="sm" corner zone="icon" angle={-30} />
              </button>
              {isActive && sub && !compact && (
                <ul className="hidden xl:flex flex-col gap-0.5 mb-1 ml-8 rtl:ml-0 rtl:mr-8" aria-label={text}>
                  {sub.map(s => {
                    const here = mode === s.mode;
                    const subLock = modeLock ? modeLock(s.mode) : 'open';
                    return (
                      <li key={s.mode}>
                        <button
                          type="button"
                          data-testid={`rail-sub-${s.mode}`}
                          onClick={() => onSelectMode(s.mode)}
                          aria-current={here ? 'page' : undefined}
                          data-locked={subLock === 'open' ? undefined : subLock}
                          className={`chain-locked relative w-full text-left rtl:text-right h-8 px-3 rounded-[var(--ds-radius-sm,8px)] text-[12.5px] truncate transition-colors ${here ? 'text-[var(--ds-accent-ink,var(--ds-accent,var(--secondary-accent)))] font-semibold' : 'text-[var(--ds-text-3,rgba(255,255,255,0.55))] hover:text-[var(--ds-text,#fff)]'}`}
                        >
                          {t(s.labelKey, s.fallback)}
                          <LockedNote view={subLock} />
                          <ChainOverlay view={subLock} size="sm" corner zone="end" angle={-30} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </React.Fragment>
          );
        })}
      </nav>
      <div className="px-2.5 py-3 short-land:py-1.5 flex flex-col gap-0.5 border-t border-[var(--ds-border,rgba(255,255,255,0.1))]">
        <button type="button" data-testid="rail-settings" onClick={onOpenSettings} title={tip(t('sidebar.settings', 'Settings'))} className={`${row} ${idle} short-land:hidden`}>
          <Settings className="w-5 h-5 shrink-0" strokeWidth={1.8} />
          <span className={label}>{t('sidebar.settings', 'Settings')}</span>
        </button>
        <button type="button" data-testid="rail-themes" onClick={onOpenThemes} aria-current={mode === 'themes' ? 'page' : undefined} title={tip(t('sidebar.astralCores', 'Themes'))} className={`${row} ${mode === 'themes' ? on : idle} short-land:hidden`}>
          {mode === 'themes' && <span aria-hidden className="absolute left-0 rtl:left-auto rtl:right-0 top-2 bottom-2 w-[3px] rounded-full bg-[var(--ds-accent,var(--secondary-accent))]" />}
          <Palette className="w-5 h-5 shrink-0" strokeWidth={mode === 'themes' ? 2.2 : 1.8} />
          <span className={label}>{t('sidebar.astralCores', 'Themes')}</span>
          {themesLocked && !compact && <Lock className="w-3.5 h-3.5 shrink-0 ms-auto" role="img" aria-label={t('look.lockedShort', 'locked during a game')} />}
        </button>
        <button type="button" data-testid="rail-more" onClick={onOpenMore} title={tip(t('nav.more', 'More')) ?? t('nav.more', 'More')} aria-haspopup="dialog" className={`${row} ${idle}`}>
          <Menu className="w-5 h-5 shrink-0" strokeWidth={1.8} />
          <span className={label}>{t('nav.more', 'More')}</span>
        </button>
        <button
          type="button"
          data-testid="rail-toggle"
          onClick={onToggleCompact}
          aria-pressed={compact}
          title={compact ? t('nav.expandRail', 'Show labels') : t('nav.collapseRail', 'Icons only')}
          className={`${row.replace('group relative flex', 'group relative')} ${idle} hidden xl:flex`}
        >
          {compact ? <PanelLeftOpen className="w-5 h-5 shrink-0 rtl:-scale-x-100" strokeWidth={1.8} /> : <PanelLeftClose className="w-5 h-5 shrink-0 rtl:-scale-x-100" strokeWidth={1.8} />}
          <span className={label}>{compact ? t('nav.expandRail', 'Show labels') : t('nav.collapseRail', 'Icons only')}</span>
        </button>
      </div>
    </aside>
  );
};
