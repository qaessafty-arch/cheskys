import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Home } from 'lucide-react';
import type { LockTarget, LockView } from '../../admin/chainLocks';

/** A silver padlock, shut or (for people who may still enter) open. */
export const Padlock: React.FC<{ size?: number; open?: boolean; className?: string }> = ({ size = 28, open = false, className = '' }) => {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={`padlock ${className}`} width={size} height={size * 1.15} viewBox="0 0 40 46" aria-hidden focusable="false">
      <defs>
        <linearGradient id={`b${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6f8fa" />
          <stop offset=".45" stopColor="#bcc4cd" />
          <stop offset=".75" stopColor="#7d8691" />
          <stop offset="1" stopColor="#c9d0d7" />
        </linearGradient>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8a939e" />
          <stop offset=".5" stopColor="#eef1f4" />
          <stop offset="1" stopColor="#7a838e" />
        </linearGradient>
      </defs>
      <path
        d={open ? 'M11 21 V13 a9 9 0 0 1 17.6 -2.6' : 'M11 21 V13 a9 9 0 0 1 18 0 V21'}
        fill="none" stroke="#4a525c" strokeWidth="6.4" strokeLinecap="round"
      />
      <path
        d={open ? 'M11 21 V13 a9 9 0 0 1 17.6 -2.6' : 'M11 21 V13 a9 9 0 0 1 18 0 V21'}
        fill="none" stroke={`url(#s${id})`} strokeWidth="4" strokeLinecap="round"
      />
      <rect x="4" y="19" width="32" height="25" rx="5" fill="#4a525c" />
      <rect x="5" y="20" width="30" height="23" rx="4.2" fill={`url(#b${id})`} />
      <rect x="7" y="21.5" width="26" height="3" rx="1.5" fill="#ffffff" opacity=".45" />
      <circle cx="20" cy="30" r="3.4" fill="#2c3238" />
      <path d="M18.6 31.5 h2.8 l.8 6 h-4.4 z" fill="#2c3238" />
    </svg>
  );
};

type ChainSize = 'sm' | 'md' | 'lg';

/**
 * Chains across whatever it sits in (the parent needs position: relative; add the class
 * "chain-locked"). `view` 'locked' draws two crossed chains, a veil and a shut padlock;
 * 'unlocked-for-you' one faint chain and an open padlock, so staff and people with access see
 * that it is closed to everyone else. 'open' draws nothing.
 */
export const ChainOverlay: React.FC<{
  view: LockView;
  size?: ChainSize;
  /** Small padlock in the corner (nav items) instead of the centre. */
  corner?: boolean;
  /** Show "Locked by admin": at the bottom, or at the top where a title sits at the bottom. */
  label?: boolean | 'top';
  /** Menu items: chain only the icon ('icon') or the end of the row ('end'), so the name stays readable. */
  zone?: 'icon' | 'end';
  /** Angle of the chains, steeper for tall boxes. */
  angle?: number;
  animate?: boolean;
}> = ({ view, size = 'md', corner = false, label = false, zone, angle, animate = true }) => {
  const { t } = useTranslation();
  if (view === 'open') return null;
  const shut = view === 'locked';
  const padSize = size === 'sm' ? 13 : size === 'md' ? 26 : 44;
  return (
    <span
      aria-hidden
      data-chain={view}
      className={`chain-layer chain-layer--${size} ${shut && !corner ? 'chain-layer--veil' : ''} ${shut ? '' : 'chain-layer--yours'} ${animate ? 'chain-layer--animate' : ''} ${zone ? `chain-layer--${zone}` : ''}`}
      style={angle !== undefined ? ({ '--chain-angle': `${angle}deg` } as React.CSSProperties) : undefined}
    >
      <span className={`chain ${shut ? 'chain--a' : 'chain--flat'}`} />
      {shut && <span className="chain chain--b" />}
      <Padlock size={padSize} open={!shut} className={corner ? 'padlock--corner' : ''} />
      {label && shut && <span className={`chain-label ${label === 'top' ? 'chain-label--top' : ''}`}>{t('locks.lockedByAdmin', 'Locked by admin')}</span>}
    </span>
  );
};

/** Shown in place of a screen the viewer may not open. */
export const LockedScreen: React.FC<{ target: LockTarget; note?: string; onHome: () => void }> = ({ target, note, onHome }) => {
  const { t } = useTranslation();
  return (
    <section className="locked-screen" data-testid="locked-screen" data-target={target.id} aria-labelledby="locked-screen-title">
      <div className="flex flex-col items-center text-center gap-5 max-w-md">
        <div className="locked-screen__art chain-locked">
          <ChainOverlay view="locked" size="lg" angle={-22} />
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-[11px] font-extrabold tracking-[0.18em] uppercase text-[var(--ds-text-3,rgba(255,255,255,0.55))]">
            {t('locks.lockedByAdmin', 'Locked by admin')}
          </p>
          <h1 id="locked-screen-title" className="text-xl font-bold text-[var(--ds-text,#fff)]">
            {t('locks.isLocked', { defaultValue: '{{name}} is locked', name: target.label })}
          </h1>
          <p className="text-sm text-[var(--ds-text-2,rgba(255,255,255,0.7))]">
            {note?.trim() || t('locks.noAccess', 'Only people the owner has given access can open this right now.')}
          </p>
        </div>
        <button
          type="button"
          data-testid="locked-go-home"
          onClick={onHome}
          className="inline-flex items-center gap-2 h-10 px-4 rounded-full text-sm font-semibold bg-[var(--ds-elevated,rgba(255,255,255,0.12))] text-[var(--ds-text,#fff)] hover:bg-[var(--ds-fill,rgba(255,255,255,0.18))] transition-colors"
        >
          <Home className="w-4 h-4" /> {t('locks.goHome', 'Go home')}
        </button>
      </div>
    </section>
  );
};
