import React, { useEffect, useRef } from 'react';
import { TabId } from './types';

export interface TabDef {
  id: TabId;
  label: string;
  icon: React.ReactNode;
  count?: string | number;
}

interface ProfileTabsProps {
  tabs: TabDef[];
  active: TabId;
  onChange: (id: TabId) => void;
}

/**
 * The profile's section tabs. A scrolling row (never clipped labels), edge
 * fades where it overflows, the active tab scrolled into view, and the
 * keyboard pattern for tabs: arrows move, Home and End jump.
 */
export const ProfileTabs: React.FC<ProfileTabsProps> = ({ tabs, active, onChange }) => {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [active]);

  const onKey = (e: React.KeyboardEvent) => {
    const i = tabs.findIndex(t => t.id === active);
    let next = i;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    else return;
    e.preventDefault();
    onChange(tabs[next].id);
    listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div className="pf-tabs-wrap">
      <div ref={listRef} className="pf-tabs" role="tablist" aria-label="Profile sections" onKeyDown={onKey}>
        {tabs.map(t => (
          <button
            key={t.id}
            id={`pf-tab-${t.id}`}
            type="button"
            role="tab"
            aria-label={t.label}
            aria-selected={active === t.id}
            aria-controls={`pf-panel-${t.id}`}
            tabIndex={active === t.id ? 0 : -1}
            className="pf-tab"
            onClick={() => onChange(t.id)}
          >
            <span aria-hidden className="inline-flex">{t.icon}</span>
            <span className="pf-tab-label">{t.label}</span>
            {t.count !== undefined && <span className="pf-tab-count">{t.count}</span>}
          </button>
        ))}
      </div>
    </div>
  );
};
