import React from 'react';
import {
  Award, BookOpen, CalendarCheck, CalendarDays, Castle, Crown, Flag, Flame, GraduationCap, Handshake,
  Mountain, Puzzle, Shield, Sprout, Sun, Sword, Swords, Target, Users,
} from 'lucide-react';
import { tierOf, TIER_LABEL } from '../../utils/milestoneTiers';

const GLYPH: Record<string, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  first_win: Flag, games_10: Swords, games_50: Castle, streak_5: Flame, giant_slayer: Sword,
  rating_1600: Shield, rating_2000: Crown, respect_150: Sun,
  puzzles_1: Puzzle, puzzles_7: CalendarDays, puzzles_30: Target,
  coach_1: BookOpen, coach_25: GraduationCap,
  days_3: Sprout, days_7: CalendarCheck, days_30: Mountain,
  friends_1: Handshake, friends_5: Users,
};

/**
 * A milestone's badge: a faceted shield in its tier's colour, with the milestone's glyph.
 * Locked milestones are drawn in outline only. Decorative: the name and state are in the text.
 */
export const MilestoneBadge: React.FC<{ id: string; earned: boolean; size?: number }> = ({ id, earned, size = 48 }) => {
  const Glyph = GLYPH[id] ?? Award;
  const tier = tierOf(id);
  const gid = `mb-${id}-${earned ? 'on' : 'off'}`;
  return (
    <span className="pf-medal" data-tier={tier} data-earned={earned ? 'true' : 'false'} style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 48 48" width={size} height={size} className="pf-medal__shape">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--pf-tier)" stopOpacity={earned ? 0.95 : 0.12} />
            <stop offset="1" stopColor="var(--pf-tier)" stopOpacity={earned ? 0.55 : 0.04} />
          </linearGradient>
        </defs>
        <path d="M24 2.5 42 11v14.5c0 10.2-7.6 17.5-18 20-10.4-2.5-18-9.8-18-20V11z" fill={`url(#${gid})`} stroke="var(--pf-tier)" strokeOpacity={earned ? 1 : 0.45} strokeWidth="1.5" />
        <path d="M24 7 37.5 13.5v11.8c0 7.7-5.6 13.4-13.5 15.6-7.9-2.2-13.5-7.9-13.5-15.6V13.5z" fill="none" stroke="var(--pf-tier)" strokeOpacity={earned ? 0.5 : 0.2} strokeWidth="1" />
      </svg>
      <Glyph className="pf-medal__glyph" strokeWidth={2} />
    </span>
  );
};

export const TierChip: React.FC<{ id: string }> = ({ id }) => {
  const tier = tierOf(id);
  return <span className="pf-tier" data-tier={tier}>{TIER_LABEL[tier]}</span>;
};
