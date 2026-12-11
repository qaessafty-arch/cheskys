import React from 'react';
import { Check, Copy, Lock, ShieldCheck } from 'lucide-react';
import { UITheme } from '../types/theme';
import { ThemePreview } from './ThemePreview';
import { deriveTokens } from '../utils/themeTokens';

interface ThemeCardProps {
  theme: UITheme;
  selected: boolean;
  onSelect: () => void;
  onCopy: () => void;
  protectedLabel?: string;
  presetLabel: string;
  copyLabel: string;
  copyHint: string;
  selectedLabel: string;
  /** Sold in the KÛRO shop and not owned: shows the price instead of applying, and no copy. */
  lockedPrice?: number;
  currency?: string;
}

/**
 * One theme in the picker: a live preview rendered with the theme's own
 * tokens, its colours as swatches, its name and description, and a clear
 * selected state (a check and the word, not only a ring).
 */
export const ThemeCard: React.FC<ThemeCardProps> = ({ theme, selected, onSelect, onCopy, protectedLabel, presetLabel, copyLabel, copyHint, selectedLabel, lockedPrice, currency = 'KÛRO' }) => {
  const locked = lockedPrice !== undefined;
  const tokens = React.useMemo(() => deriveTokens(theme), [theme]);
  const readable = tokens.checks.every(c => c.pass);
  const swatch = (color: string) => <span className="w-4 h-4 rounded-full shrink-0" style={{ background: color, border: '1px solid var(--ds-control-border)' }} />;
  return (
    <div
      role="radio"
      aria-checked={selected}
      aria-label={locked ? `${theme.name}, locked: ${lockedPrice} ${currency} in the Academy shop` : undefined}
      data-locked={locked || undefined}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } }}
      className="rounded-2xl p-3 cursor-pointer flex flex-col gap-2.5 min-w-0"
      style={{
        background: 'var(--ds-surface)',
        color: 'var(--ds-text)',
        border: selected ? '2px solid var(--ds-accent)' : '1px solid var(--ds-border-strong)',
        boxShadow: selected ? '0 0 0 3px var(--ds-accent-soft)' : 'none',
      }}
    >
      <ThemePreview theme={theme} />
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex -space-x-1.5 shrink-0">{swatch(tokens.vars['--ds-accent'])}{swatch(tokens.vars['--ds-accent-2'])}{swatch(theme.colors.appBg)}</span>
          <span className="text-sm font-semibold leading-tight truncate">{theme.name}</span>
        </div>
        {selected && (
          <span className="inline-flex items-center gap-1 shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
            <Check className="w-3 h-3" aria-hidden />{selectedLabel}
          </span>
        )}
      </div>
      <p className="text-xs leading-snug m-0 line-clamp-2" style={{ color: 'var(--ds-text-2)' }}>{theme.description}</p>
      <div className="flex items-center justify-between gap-2 pt-2 mt-auto" style={{ borderTop: '1px solid var(--ds-border)' }}>
        <span className="inline-flex items-center gap-1 flex-wrap">
          {locked ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full" style={{ background: 'var(--ds-fill-hover)', color: 'var(--ds-text)' }}>
              <Lock className="w-3 h-3" aria-hidden />{lockedPrice} {currency}
            </span>
          ) : (
            <span className="text-xs font-medium px-2 py-0.5 rounded-full" style={{ background: 'var(--ds-fill-hover)', color: 'var(--ds-text)' }}>
              {protectedLabel ?? presetLabel}
            </span>
          )}
          {readable && (
            <span className="inline-flex items-center gap-1 text-xs" style={{ color: 'var(--ds-text-2)' }} title="Text, buttons and controls meet WCAG AA contrast">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden />AA
            </span>
          )}
        </span>
        {!locked && <button
          type="button"
          onClick={e => { e.stopPropagation(); onCopy(); }}
          title={copyHint}
          className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-xs font-medium px-2.5 min-h-[36px] rounded-lg cursor-pointer"
          style={{ background: 'var(--ds-fill)', color: 'var(--ds-text)', border: '1px solid var(--ds-control-border)' }}
        >
          <Copy className="w-3.5 h-3.5" aria-hidden />{copyLabel}
        </button>}
      </div>
    </div>
  );
};
