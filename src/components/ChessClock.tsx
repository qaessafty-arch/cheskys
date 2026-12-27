import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ComponentErrorBoundary } from "./ComponentErrorBoundary";

interface ChessClockProps {
  timeSeconds: number;
  totalTimeSeconds?: number;
  isActive: boolean;
  isWhite: boolean;
  playerName: string;
  playerTitle?: string;
  avatar?: string;
  elo?: number;
  isUnlimited?: boolean;
  aotVariant?: 'scout' | 'titan';
  countryCode?: string;
  wins?: number;
  losses?: number;
  draws?: number;
  /** Shows a verified tick; only pass it when the account really is verified. */
  isVerified?: boolean;
  /** Shows a presence dot; leave it out when presence is unknown (bots, local games). */
  isOnline?: boolean;
  /** Extra content on the second line, after the rating: captured pieces, a status. */
  detail?: React.ReactNode;
}

const TITLE_STYLES: Record<string, string> = {
  GM: 'text-[var(--ds-danger,#f87171)]',
  IM: 'text-[var(--ds-warning,#fbbf24)]',
  FM: 'text-[var(--ds-accent-ink,var(--ds-accent,#60a5fa))]',
  NM: 'text-[var(--ds-success,#34d399)]',
};

/**
 * A player row: avatar, name, rating and record on the left, the clock on the
 * right. The active side's clock is drawn inverted so whose move it is reads at
 * a glance; under 30 s the digits turn orange and under 10 s the clock turns red.
 */
const ChessClockInner = React.memo<ChessClockProps>(({
  timeSeconds,
  totalTimeSeconds,
  isActive,
  isWhite,
  playerName,
  playerTitle,
  avatar,
  elo,
  isUnlimited = false,
  wins,
  losses,
  draws,
  isVerified = false,
  isOnline,
  detail
}) => {
  const safeTime = isNaN(timeSeconds) ? 0 : Math.max(0, timeSeconds);
  const minutes = Math.floor(safeTime / 60);
  const seconds = Math.floor(safeTime % 60);
  const isLowTime = !isUnlimited && safeTime < 30;
  const isCritical = !isUnlimited && safeTime <= 10;
  // Tenths in the last ten seconds, as tournament clocks do, when the time has them
  const formattedTime = isUnlimited
    ? '∞'
    : isCritical && isActive && !Number.isInteger(safeTime)
      ? `${seconds}.${Math.floor((safeTime * 10) % 10)}`
      : `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

  const percentage = totalTimeSeconds && totalTimeSeconds > 0
    ? Math.min(100, Math.max(0, (safeTime / totalTimeSeconds) * 100))
    : 100;

  const rating = isNaN(Number(elo)) ? 800 : elo;
  const isImage = !!avatar && /^(https?:|data:|\/)/.test(avatar);

  const clockClass = isCritical && isActive
    ? 'bg-[var(--ds-danger,#ef4444)] text-[var(--ds-on-accent,#fff)]'
    : isActive
      ? 'bg-[var(--ds-text,#f5f5f7)] text-[var(--ds-bg,#08090b)]'
      : `bg-[var(--ds-fill,rgba(255,255,255,0.06))] ${isLowTime ? 'text-[var(--ds-warning,#f59e0b)]' : 'text-[var(--ds-text-2,rgba(255,255,255,0.6))]'}`;

  return (
    <div
      data-ds-keep
      aria-label={`${playerName}, ${isWhite ? 'white' : 'black'}, ${isUnlimited ? 'no time limit' : `${minutes} minutes ${seconds} seconds left`}${isActive ? ', to move' : ''}`}
      className="flex items-center gap-3 min-w-0 px-1 py-1 short-land:flex-wrap short-land:gap-x-2 short-land:gap-y-1.5"
    >
      <div className="relative shrink-0">
        <div
          className={`w-10 h-10 rounded-[12px] flex items-center justify-center text-xl font-semibold overflow-hidden [font-family:var(--ds-font-display,inherit)] transition-colors duration-200 bg-[var(--ds-surface-2,rgba(255,255,255,0.06))] ${
            isActive ? 'text-[var(--ds-text,#fff)]' : 'text-[var(--ds-text-2,rgba(255,255,255,0.6))]'
          }`}
        >
          {isImage ? <img src={avatar} alt="" className="w-full h-full object-cover" /> : (avatar || (isWhite ? '♔' : '♚'))}
        </div>
        {isOnline !== undefined && (
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-[var(--ds-bg,#000)] ${isOnline ? 'bg-[var(--ds-success,#22c55e)]' : 'bg-[var(--ds-text-3,#6b7280)]'}`}
            title={isOnline ? 'Online' : 'Offline'}
          />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="min-w-0 truncate text-[15px] font-semibold leading-tight text-[var(--ds-text,#f8fafc)]">
            {playerName}
          </span>
          {isVerified && <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[var(--ds-accent-ink,var(--ds-accent,#38bdf8))]" aria-label="Verified" />}
          {playerTitle && TITLE_STYLES[playerTitle] && (
            <span className={`text-[11px] font-semibold ${TITLE_STYLES[playerTitle]}`}>{playerTitle}</span>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5 text-[12px] text-[var(--ds-text-2,rgba(255,255,255,0.55))]">
          <span className="tabular-nums">{rating}</span>
          {wins !== undefined && !detail && (
            <span className="hidden sm:inline tabular-nums text-[var(--ds-text-3,rgba(255,255,255,0.4))]">
              {wins}W · {losses ?? 0}L · {draws ?? 0}D
            </span>
          )}
          {detail && <div className="min-w-0 flex items-center gap-2 overflow-hidden">{detail}</div>}
        </div>
      </div>

      <div className="relative shrink-0 short-land:w-full">
        <div
          className={`min-w-[84px] short-land:w-full text-center px-3 py-1.5 rounded-[10px] text-xl font-semibold leading-none tabular-nums transition-colors duration-200 ${clockClass}`}
          style={{ fontFamily: 'var(--ds-font-mono, ui-monospace, monospace)' }}
        >
          {formattedTime}
        </div>
        {isActive && !isUnlimited && totalTimeSeconds ? (
          <div className="absolute -bottom-1.5 left-1.5 right-1.5 h-[2px] rounded-full bg-[var(--ds-fill,rgba(255,255,255,0.08))] overflow-hidden">
            <div
              className={`h-full w-full origin-left rounded-full transition-transform duration-1000 ease-linear will-change-transform ${
                isCritical ? 'bg-[var(--ds-danger,#ef4444)]' : isLowTime ? 'bg-[var(--ds-warning,#f59e0b)]' : 'bg-[var(--ds-accent,#3b82f6)]'
              }`}
              style={{ transform: `scaleX(${percentage / 100})` }}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
});

export const ChessClock: React.FC<ChessClockProps> = (props) => {
  return (
    <ComponentErrorBoundary componentName="ChessClock">
      <ChessClockInner {...props} />
    </ComponentErrorBoundary>
  );
};
