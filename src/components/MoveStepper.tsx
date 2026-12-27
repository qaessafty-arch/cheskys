import React, { useEffect } from 'react';
import { ChevronFirst, ChevronLeft, ChevronRight, ChevronLast } from 'lucide-react';

interface MoveStepperProps {
  /** Position shown, in moves played: 0 is the start, `total` is the live position. */
  ply: number;
  total: number;
  onChange: (ply: number) => void;
  /** Arrow keys step through the game while this is on (off while typing in chat). */
  keyboard?: boolean;
}

/**
 * Steps back and forward through the game to look at earlier positions. Looking
 * back only changes what is shown: the game itself and its clock carry on, and
 * the board takes no moves until the player returns to the live position.
 */
export const MoveStepper: React.FC<MoveStepperProps> = ({ ply, total, onChange, keyboard = true }) => {
  const at = Math.max(0, Math.min(ply, total));
  const go = (next: number) => onChange(Math.max(0, Math.min(total, next)));
  const isLive = at === total;

  useEffect(() => {
    if (!keyboard) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      // Keys something else already used (the 3D board turns its camera with them).
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1); }
      else if (e.key === 'Home') { e.preventDefault(); go(0); }
      else if (e.key === 'End') { e.preventDefault(); go(total); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const btn = 'h-9 flex-1 min-w-0 flex items-center justify-center rounded-[10px] bg-[var(--ds-fill,rgba(255,255,255,0.06))] text-[var(--ds-text,#f5f5f7)] hover:bg-[var(--ds-fill-2,rgba(255,255,255,0.1))] disabled:opacity-35 disabled:cursor-default transition-colors';

  return (
    <div className="flex flex-col gap-1.5" dir="ltr">
      <div className="move-steps flex items-center gap-1.5" role="group" aria-label="Look through the moves">
        <button type="button" className={btn} onClick={() => go(0)} disabled={at === 0} aria-label="First position" title="First position (Home)">
          <ChevronFirst className="w-4 h-4" />
        </button>
        <button type="button" className={btn} onClick={() => go(at - 1)} disabled={at === 0} aria-label="Previous move" title="Previous move (←)">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button type="button" className={btn} onClick={() => go(at + 1)} disabled={isLive} aria-label="Next move" title="Next move (→)">
          <ChevronRight className="w-5 h-5" />
        </button>
        <button type="button" className={btn} onClick={() => go(total)} disabled={isLive} aria-label="Live position" title="Live position (End)">
          <ChevronLast className="w-4 h-4" />
        </button>
      </div>
      {!isLive && (
        <button
          type="button"
          onClick={() => go(total)}
          className="w-full h-8 rounded-[10px] text-[12px] font-semibold bg-[var(--ds-accent,#3b82f6)] text-[var(--ds-on-accent,#fff)] hover:brightness-110"
          aria-live="polite"
        >
          Viewing move {at} of {total} · Back to live
        </button>
      )}
    </div>
  );
};
