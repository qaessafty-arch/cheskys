import React, { useEffect, useRef } from 'react';
import '../styles/system.css';
import { ChessArt } from './ChessArt';
import { ACTION_LABELS, SYSTEM_STATES, type ActionId, type SystemStateDef, type SystemStateId } from './states';

export type ActionHandlers = Partial<Record<ActionId, () => void>>;

interface SystemPageProps {
  state: SystemStateId | SystemStateDef;
  /** Overrides for the registry text (e.g. a real maintenance message). */
  title?: string;
  description?: React.ReactNode;
  /** Extra content under the description: restriction details, forms... */
  children?: React.ReactNode;
  /** What each action does. Actions without a handler are not shown. */
  actions: ActionHandlers;
  /** Overrides which actions are shown, in order. */
  actionOrder?: ActionId[];
  busy?: ActionId | null;
  /** Use as a section inside the app instead of a full page (no document title). */
  embedded?: boolean;
}

/** Pauses scene animations while the tab is hidden (CSS reads data-sys-paused). */
export function usePauseWhenHidden() {
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => { if (document.hidden) root.setAttribute('data-sys-paused', ''); else root.removeAttribute('data-sys-paused'); };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => { document.removeEventListener('visibilitychange', sync); root.removeAttribute('data-sys-paused'); };
  }, []);
}

export const SystemPage: React.FC<SystemPageProps> = ({ state, title, description, children, actions, actionOrder, busy, embedded }) => {
  const def = typeof state === 'string' ? SYSTEM_STATES[state] : state;
  const headingRef = useRef<HTMLHeadingElement>(null);
  usePauseWhenHidden();

  // Announce the page to screen readers and keyboard users, and name the tab.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    if (embedded) return;
    const previous = document.title;
    document.title = def.documentTitle;
    return () => { document.title = previous; };
  }, [def.id, def.documentTitle, embedded]);

  const order = (actionOrder ?? [def.primary, ...(def.secondary ?? [])]).filter((a, i, all) => actions[a] && all.indexOf(a) === i);
  const headingId = `sys-title-${def.id}`;

  return (
    <main className="sys-root" data-tone={def.tone} data-state={def.id} aria-labelledby={headingId} style={embedded ? { minHeight: 'auto' } : undefined}>
      <div className="sys-layout">
        <ChessArt illustration={def.illustration} />
        <div className="sys-copy">
          {def.code ? <div className="sys-code" aria-hidden="true">{def.code}</div> : <div className="sys-eyebrow">Chesskys</div>}
          <h1 id={headingId} ref={headingRef} tabIndex={-1} className="sys-title">
            {def.code && <span className="sr-only">Error {def.code}: </span>}
            {title ?? def.title}
          </h1>
          <div className="sys-desc">{description ?? def.description}</div>
          {children}
          {order.length > 0 && (
            <div className="sys-actions">
              {order.map((id, i) => (
                <button
                  key={id}
                  type="button"
                  className={`sys-btn${i === 0 ? ' sys-btn-primary' : ''}`}
                  onClick={actions[id]}
                  disabled={busy === id}
                  aria-busy={busy === id || undefined}
                >
                  {busy === id ? 'Working…' : ACTION_LABELS[id]}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
};
