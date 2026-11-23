import React, { useMemo } from 'react';
import { UITheme } from '../types/theme';
import { deriveTokens, tokensToStyle } from '../utils/themeTokens';

/**
 * A miniature of the interface in a given theme. It is rendered with that
 * theme's own derived tokens (the same ones the app applies), using the same
 * variables the real components read, so what it shows is what you get.
 */
export const ThemePreview: React.FC<{ theme: UITheme; className?: string }> = ({ theme, className = '' }) => {
  const tokens = useMemo(() => deriveTokens(theme), [theme]);
  const c = theme.colors;
  return (
    <div
      aria-hidden
      className={`flex gap-2 p-2 rounded-xl overflow-hidden ${className}`}
      style={{ ...tokensToStyle(tokens), background: 'var(--ds-bg)', color: 'var(--ds-text)', border: '1px solid var(--ds-border-strong)' }}
    >
      <div className="flex-1 min-w-0 rounded-lg p-2" style={{ background: 'var(--ds-surface)', border: '1px solid var(--ds-border)' }}>
        <div className="text-[12px] font-semibold leading-tight truncate" style={{ color: 'var(--ds-text)' }}>Your move</div>
        <div className="text-[11px] leading-tight truncate mt-0.5" style={{ color: 'var(--ds-text-2)' }}>Secondary text</div>
        <div className="flex items-center gap-1.5 mt-2">
          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium" style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>Play</span>
          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium" style={{ border: '1px solid var(--ds-control-border)', color: 'var(--ds-text)' }}>Hint</span>
          <span className="text-[11px] font-medium" style={{ color: 'var(--ds-accent-text)' }}>Link</span>
        </div>
      </div>
      <div className="grid grid-cols-4 grid-rows-3 w-[52px] shrink-0 rounded-md overflow-hidden self-center" style={{ border: `1px solid ${c.boardBorder || 'var(--ds-border-strong)'}` }}>
        {Array.from({ length: 12 }, (_, i) => {
          const dark = (Math.floor(i / 4) + (i % 4)) % 2 === 1;
          return <span key={i} style={{ background: dark ? c.boardDark || '#769656' : c.boardLight || '#eeeed2', aspectRatio: '1' }} />;
        })}
      </div>
    </div>
  );
};
