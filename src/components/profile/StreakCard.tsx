import React from 'react';
import { Flame, ShieldCheck } from 'lucide-react';
import { ActivityStreak } from '../../utils/activityStreak';

/**
 * The activity streak: days in a row with a game, a daily puzzle or a review.
 * It says plainly what counts, when the streak is at risk, and whether this
 * week's grace day is still there, so nothing about it is hidden.
 */
export const StreakCard: React.FC<{ streak: ActivityStreak; onPlay?: () => void }> = ({ streak, onPlay }) => {
  const n = streak.length;
  const title = n === 0 ? 'Start a streak today' : `${n}-day streak`;
  const text = n === 0
    ? 'Finish a game or solve today’s puzzle to start one.'
    : streak.activeToday
      ? 'You have kept it going today.'
      : 'Play a game or solve today’s puzzle before midnight to keep it.';
  return (
    <section className="pf-card" aria-label="Activity streak">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span aria-hidden className="inline-flex items-center justify-center w-11 h-11 rounded-xl shrink-0" style={{ background: 'var(--ds-c-orange, #ff9f0a)', color: 'var(--ds-c-orange-on, #000)' }}>
            <Flame className="w-6 h-6" />
          </span>
          <div className="min-w-0">
            <h2 className="pf-title m-0">{title}</h2>
            <p className="pf-sub m-0 mt-0.5">{text}</p>
          </div>
        </div>
        {onPlay && !streak.activeToday && (
          <button type="button" className="pf-btn pf-btn--primary self-start sm:self-auto" onClick={onPlay}>Keep it going</button>
        )}
      </div>
      <p className="pf-muted m-0 mt-3 flex items-start gap-1.5">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-px" aria-hidden />
        <span>
          {streak.graceAvailable
            ? 'One missed day in any seven is forgiven. Your grace day is available.'
            : `One missed day in any seven is forgiven. You used your grace day on ${streak.graceDay}.`}
        </span>
      </p>
    </section>
  );
};
