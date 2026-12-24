import React from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../context/SettingsContext';
import { useLookLocked } from '../themes/lookLock';

/** Loads the 3D board's code ahead of time, e.g. when the pointer nears the switch. */
export const preloadSpatialBoard = () => import('./SpatialBoard');

interface BoardViewToggleProps {
  /** Shows the "Board view" label beside the switch. */
  showLabel?: boolean;
  className?: string;
}

/**
 * The 2D / 3D switch, in the Themes room and on boards that are not a game. Every board in the
 * app follows the same setting, so choosing 3D in one section shows 3D in all of them.
 */
export const BoardViewToggle: React.FC<BoardViewToggleProps> = ({ showLabel = true, className = '' }) => {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();
  const locked = useLookLocked();
  const current = settings.boardView ?? '2d';
  // A game keeps the board it started with.
  if (locked) return null;
  return (
    <div className={`flex items-center justify-between gap-3 ${className}`}>
      {showLabel && <span className="text-[13px] text-[var(--ds-text-2,var(--text-muted))]">{t('board.view', 'Board view')}</span>}
      <div role="radiogroup" aria-label={t('board.view', 'Board view')} className="flex items-center gap-0.5 p-0.5 rounded-[9px] bg-[var(--ds-fill,rgba(255,255,255,0.06))]">
        {([['2d', t('board.view2d', '2D')], ['3d', t('board.view3d', '3D')]] as const).map(([value, label]) => {
          const on = current === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => updateSettings({ boardView: value })}
              onMouseEnter={value === '3d' ? () => void preloadSpatialBoard() : undefined}
              onFocus={value === '3d' ? () => void preloadSpatialBoard() : undefined}
              className={`px-3 py-1 rounded-[7px] text-[13px] font-medium transition-colors ${on ? 'bg-[var(--ds-elevated,rgba(255,255,255,0.14))] text-[var(--ds-text,#fff)] shadow-[0_1px_3px_rgba(0,0,0,0.2)]' : 'text-[var(--ds-text-2,rgba(255,255,255,0.6))] hover:text-[var(--ds-text,#fff)]'}`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
