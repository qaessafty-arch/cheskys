import React from 'react';
import { useTranslation } from 'react-i18next';
import { Swords } from 'lucide-react';

interface ReturnToGamePillProps {
  onReturn: () => void;
}

/**
 * Shown on every other screen after the player steps away from an online game that is still
 * being played, so the way back is always one tap away. It sits above the phone tab bar.
 */
export const ReturnToGamePill: React.FC<ReturnToGamePillProps> = ({ onReturn }) => {
  const { t } = useTranslation();
  return (
    <div
      data-testid="return-to-game"
      role="region"
      aria-label={t('returnToGame.region', 'Game in progress')}
      className="fixed z-[45] end-3 bottom-[calc(56px+env(safe-area-inset-bottom)+12px)] lg:bottom-6 lg:end-6 short-land:bottom-3"
    >
      <button
        type="button"
        onClick={onReturn}
        className="flex items-center gap-2.5 h-11 ps-3 pe-4 rounded-full border border-[var(--ds-border,rgba(255,255,255,0.15))] bg-[var(--ds-accent,#0a84ff)] text-white text-sm font-semibold shadow-[0_8px_24px_rgba(0,0,0,0.35)] hover:brightness-110 transition"
      >
        <span className="relative flex w-2.5 h-2.5" aria-hidden>
          <span className="absolute inline-flex w-full h-full rounded-full bg-white/70 motion-safe:animate-ping" />
          <span className="relative inline-flex w-2.5 h-2.5 rounded-full bg-white" />
        </span>
        <Swords className="w-4 h-4" aria-hidden />
        <span>{t('returnToGame.label', 'Your game is still on · Return')}</span>
      </button>
    </div>
  );
};
