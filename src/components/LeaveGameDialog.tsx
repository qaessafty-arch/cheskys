import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

interface LeaveGameDialogProps {
  onStay: () => void;
  onLeave: () => void;
}

/**
 * Asked before a navigation takes the player away from an online game that is under way.
 * Staying is the default: it has the focus, and Escape or a click outside chooses it.
 */
export const LeaveGameDialog: React.FC<LeaveGameDialogProps> = ({ onStay, onLeave }) => {
  const { t } = useTranslation();
  const stayRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    stayRef.current?.focus();
    return () => { before?.focus?.(); };
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      onStay();
      return;
    }
    if (e.key === 'Tab') {
      const items = boxRef.current?.querySelectorAll<HTMLElement>('button');
      if (!items || items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" onKeyDown={onKeyDown}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onStay} aria-hidden />
      <div
        ref={boxRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="leave-game-title"
        aria-describedby="leave-game-desc"
        data-testid="leave-game-dialog"
        data-ds-material
        className="relative w-full max-w-sm rounded-[var(--ds-radius-lg,16px)] border border-[var(--ds-border,rgba(255,255,255,0.12))] bg-[var(--app-bg)] [background-image:linear-gradient(var(--glass-panel),var(--glass-panel))] p-5 shadow-2xl"
      >
        <h2 id="leave-game-title" className="text-base font-semibold text-[var(--ds-text,#fff)]">
          {t('leaveGame.title', 'Leave this game?')}
        </h2>
        <p id="leave-game-desc" className="mt-2 text-sm text-[var(--ds-text-2,rgba(255,255,255,0.7))]">
          {t('leaveGame.body', 'The game keeps going and your clock keeps running while you are away. If you stay away too long, you can lose the game.')}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            data-testid="leave-game-leave"
            onClick={onLeave}
            className="h-9 px-4 rounded-[var(--ds-radius-sm,10px)] text-sm font-medium text-[var(--ds-text-2,rgba(255,255,255,0.75))] hover:text-[var(--ds-text,#fff)] hover:bg-[var(--ds-fill,rgba(255,255,255,0.08))]"
          >
            {t('leaveGame.leave', 'Leave')}
          </button>
          <button
            ref={stayRef}
            type="button"
            data-testid="leave-game-stay"
            onClick={onStay}
            className="h-9 px-4 rounded-[var(--ds-radius-sm,10px)] text-sm font-semibold text-white bg-[var(--ds-accent,#0a84ff)]"
          >
            {t('leaveGame.stay', 'Stay in game')}
          </button>
        </div>
      </div>
    </div>
  );
};
