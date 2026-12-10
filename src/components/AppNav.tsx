import React from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { Home, Swords, Puzzle, LineChart, GraduationCap, Trophy, Users, User, Eye } from 'lucide-react';
import { GameMode } from '../types/chess';

export type NavId = 'home' | 'play' | 'puzzles' | 'analysis' | 'learn' | 'watch' | 'tournaments' | 'friends' | 'profile';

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
  { id: 'learn', labelKey: 'nav.learn', fallback: 'Learn', icon: GraduationCap },
  { id: 'watch', labelKey: 'nav.watch', fallback: 'Watch', icon: Eye },
  { id: 'tournaments', labelKey: 'nav.tournaments', fallback: 'Tournaments', icon: Trophy },
  { id: 'friends', labelKey: 'sidebar.friends', fallback: 'Friends', icon: Users },
  { id: 'profile', labelKey: 'sidebar.profile', fallback: 'Profile', icon: User },
];

/** The phone tab bar holds six items; the rest stay one tap away in the side menu. */
export const TAB_BAR_IDS: NavId[] = ['home', 'play', 'puzzles', 'learn', 'watch', 'profile'];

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
    case 'daily_puzzle':
      return 'puzzles';
    case 'analysis':
      return 'analysis';
    case 'coach':
      return 'learn';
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
}

/** Inline navigation for the header on wide screens. */
export const AppNavBar: React.FC<AppNavProps> = ({ active, onSelect, hidden = [] }) => {
  const { t } = useTranslation();
  return (
    <nav aria-label="Main" className="app-nav-bar hidden lg:flex items-center gap-0.5 p-0.5 rounded-full bg-[var(--ds-fill,rgba(255,255,255,0.05))]">
      {ITEMS.filter(item => !hidden.includes(item.id)).map(item => {
        const isActive = active === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            aria-current={isActive ? 'page' : undefined}
            className={`relative px-3 xl:px-3.5 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap transition-colors duration-200 ${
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
          </button>
        );
      })}
    </nav>
  );
};

/** Bottom tab bar for phones and tablets. */
export const AppTabBar: React.FC<AppNavProps> = ({ active, onSelect, hidden = [] }) => {
  const { t } = useTranslation();
  const tabItems = ITEMS.filter(item => TAB_BAR_IDS.includes(item.id) && !hidden.includes(item.id));
  return (
    <nav
      aria-label="Main"
      data-ds-material
      className="app-tab-bar lg:hidden short-land:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--ds-border,rgba(255,255,255,0.1))] bg-[var(--glass-panel)] backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
    >
      <div className="max-w-xl mx-auto grid" style={{ gridTemplateColumns: `repeat(${tabItems.length}, minmax(0, 1fr))` }}>
        {tabItems.map(item => {
          const isActive = active === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 h-14 text-[10px] font-medium transition-colors duration-200 ${
                isActive ? 'text-[var(--ds-accent,var(--secondary-accent))]' : 'text-[var(--ds-text-3,rgba(255,255,255,0.5))]'
              }`}
            >
              <Icon className="w-[22px] h-[22px]" strokeWidth={isActive ? 2.2 : 1.8} />
              <span>{t(item.labelKey, item.fallback)}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
