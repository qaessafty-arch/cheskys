import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { classifyError, ERROR_MESSAGES } from '../../system/errors';

/* Small building blocks shared by the command center sections. */

export const fmtTime = (d: Date | number | null | undefined) => {
  if (d === null || d === undefined) return '—';
  const date = typeof d === 'number' ? new Date(d) : d;
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};
export const fmtNum = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString());
export const fmtBytes = (b: number) => (b < 1024 ? `${b} B` : b < 1024 ** 2 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1024 ** 2).toFixed(2)} MB`);
export const ago = (d: Date | number | null | undefined) => {
  if (d === null || d === undefined) return '—';
  const ms = Date.now() - (typeof d === 'number' ? d : d.getTime());
  if (ms < 60e3) return 'just now';
  if (ms < 3600e3) return `${Math.floor(ms / 60e3)} min ago`;
  if (ms < 86400e3) return `${Math.floor(ms / 3600e3)} h ago`;
  return `${Math.floor(ms / 86400e3)} d ago`;
};

/** A message for staff: rules refusals and network problems in plain words, plus the raw code. */
export function describeError(err: unknown): string {
  const code = (err as any)?.code as string | undefined;
  if (code === 'invalid' || code === 'cancelled') return (err as Error).message;
  if (code === 'permission-denied') return 'The security rules refused this. Your role may not allow it, or a critical action needs a fresh sign-in.';
  if (code === 'failed-precondition' && /index/i.test(String((err as any)?.message))) return 'Firestore needs an index for this query. Deploy firestore.indexes.json (see docs).';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'Sign-in confirmation was cancelled.';
  const kind = classifyError(err);
  return `${ERROR_MESSAGES[kind]}${code ? ` (${code})` : ''}`;
}

/* ---- toasts ---- */
interface Toast { id: number; text: string; tone: 'ok' | 'error' | 'info' }
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t.slice(-3), { id, text, tone }]);
    window.setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), tone === 'error' ? 8000 : 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="cc-toasts" role="status" aria-live="polite">
        {toasts.map(t => <div key={t.id} className="cc-toast" data-tone={t.tone}>{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
};

/* ---- async helper ---- */
export function useAsync<T>(load: () => Promise<T>, deps: React.DependencyList) {
  const [state, setState] = useState<{ data: T | null; error: unknown; loading: boolean }>({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const run = useCallback(() => {
    const n = ++seq.current;
    setState(s => ({ ...s, loading: true, error: null }));
    load().then(
      data => { if (n === seq.current) setState({ data, error: null, loading: false }); },
      error => { if (n === seq.current) setState(s => ({ data: s.data, error, loading: false })); },
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { run(); }, [run]);
  return { ...state, reload: run };
}

/* ---- dialog ---- */
export const Dialog: React.FC<{ title: string; tone?: 'danger'; onClose: () => void; children: React.ReactNode }> = ({ title, tone, onClose, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, textarea, select, button:not([data-close])')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      if (e.key === 'Tab' && ref.current) {
        const f = Array.from(ref.current.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href]')).filter(el => !el.hasAttribute('disabled'));
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="cc-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className="cc-dialog" data-tone={tone} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </div>
  );
};

export interface ConfirmSpec {
  title: string;
  /** What will happen, in plain words. */
  impact: React.ReactNode;
  /** Lines listing the exact changes. */
  changes?: string[];
  confirmLabel: string;
  danger?: boolean;
  /** When set, the user must type this word to confirm (critical actions). */
  typeToConfirm?: string;
  /** Ask for a reason, stored in the audit log. */
  requireReason?: boolean;
  /** Extra note under the impact, e.g. "You will be asked to sign in again". */
  note?: string;
  run: (reason: string) => Promise<unknown>;
  done?: string;
}

const ConfirmCtx = createContext<(spec: ConfirmSpec) => void>(() => {});
export const useConfirm = () => useContext(ConfirmCtx);

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [spec, setSpec] = useState<ConfirmSpec | null>(null);
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const open = useCallback((s: ConfirmSpec) => { setSpec(s); setReason(''); setTyped(''); setError(''); setBusy(false); }, []);
  const close = useCallback(() => { if (!busy) setSpec(null); }, [busy]);
  const ready = !!spec && (!spec.requireReason || reason.trim().length >= 3) && (!spec.typeToConfirm || typed.trim() === spec.typeToConfirm);
  const go = async () => {
    if (!spec || !ready) return;
    setBusy(true); setError('');
    try {
      await spec.run(reason.trim());
      toast(spec.done || 'Done.', 'ok');
      setSpec(null);
    } catch (err) {
      setError(describeError(err));
    } finally { setBusy(false); }
  };
  return (
    <ConfirmCtx.Provider value={open}>
      {children}
      {spec && (
        <Dialog title={spec.title} tone={spec.danger ? 'danger' : undefined} onClose={close}>
          <div className="muted">{spec.impact}</div>
          {spec.changes && spec.changes.length > 0 && (
            <ul className="cc-pre" style={{ listStyle: 'none', margin: 0 }}>{spec.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
          )}
          {spec.note && <div className="cc-note" data-tone="info">{spec.note}</div>}
          {spec.requireReason && (
            <label className="cc-label">Reason (kept in the audit log)
              <input className="cc-input" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} placeholder="Why are you doing this?" />
            </label>
          )}
          {spec.typeToConfirm && (
            <label className="cc-label"><span>Type <b className="mono" style={{ color: 'var(--cc-text)' }}>{spec.typeToConfirm}</b> to confirm</span>
              <input className="cc-input mono" value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
            </label>
          )}
          {error && <div className="cc-note" data-tone="danger" role="alert">{error}</div>}
          <div className="cc-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="cc-btn" data-v="ghost" data-close onClick={close} disabled={busy}>Cancel</button>
            <button type="button" className="cc-btn" data-v={spec.danger ? 'danger' : 'primary'} onClick={go} disabled={!ready || busy} aria-busy={busy || undefined}>
              {busy ? 'Working…' : spec.confirmLabel}
            </button>
          </div>
        </Dialog>
      )}
    </ConfirmCtx.Provider>
  );
};

/* ---- display bits ---- */
export const Dot: React.FC<{ s: string; live?: boolean; label?: string }> = ({ s, live, label }) => (
  <span className="cc-dot" data-s={s} data-live={live ? 'true' : undefined} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
);

export const Toggle: React.FC<{ on: boolean; label: string; disabled?: boolean; onChange: (next: boolean) => void }> = ({ on, label, disabled, onChange }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} className="cc-toggle" disabled={disabled} onClick={() => onChange(!on)} />
);

export const SkeletonRows: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="cc-stack" role="status" aria-busy="true" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => <div key={i} className="cc-sk" style={{ width: `${90 - (i % 3) * 15}%` }} />)}
  </div>
);

export const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="cc-empty">{children}</div>;

export const ErrorNote: React.FC<{ error: unknown; retry?: () => void }> = ({ error, retry }) => (
  <div className="cc-note" data-tone="danger" role="alert">
    {describeError(error)} {retry && <button type="button" className="cc-btn" data-size="sm" onClick={retry} style={{ marginLeft: 8 }}>Try again</button>}
  </div>
);

/** Something the specification asks for that needs infrastructure this project does not have yet. */
export const Unavailable: React.FC<{ title: string; needs: string; children?: React.ReactNode }> = ({ title, needs, children }) => (
  <div className="cc-panel" style={{ borderStyle: 'dashed' }}>
    <div className="cc-panel-title"><span className="cc-badge" data-tone="na">Not connected</span>{title}</div>
    <p className="muted" style={{ margin: 0 }}>{needs}</p>
    {children}
  </div>
);

export const Sparkline: React.FC<{ values: (number | null)[]; max?: number; label: string }> = ({ values, max, label }) => {
  const v = values.map(x => x ?? 0);
  const top = Math.max(1, max ?? Math.max(...v, 1));
  const w = 200, h = 40;
  const pts = v.map((x, i) => `${(i / Math.max(1, v.length - 1)) * w},${h - (x / top) * (h - 4) - 2}`).join(' ');
  return (
    <svg className="cc-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <polyline points={pts} fill="none" stroke="var(--cc-blue)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

export const Bars: React.FC<{ values: number[]; labels: string[]; title: string }> = ({ values, labels, title }) => {
  const top = Math.max(1, ...values);
  return (
    <div>
      <div className="cc-bars" role="img" aria-label={`${title}: ${values.map((v, i) => `${labels[i]} ${v}`).join(', ')}`}>
        {values.map((v, i) => <i key={i} title={`${labels[i]}: ${v}`} style={{ height: `${Math.max(2, (v / top) * 100)}%`, animationDelay: `${i * 12}ms` }} />)}
      </div>
      <div className="cc-row faint" style={{ justifyContent: 'space-between', fontSize: 11, marginTop: 4 }}><span>{labels[0]}</span><span>{labels[labels.length - 1]}</span></div>
    </div>
  );
};

export const Json: React.FC<{ value: unknown }> = ({ value }) => <pre className="cc-pre">{JSON.stringify(value, null, 2)}</pre>;

/** Re-runs a callback on an interval while the tab is visible (no polling in background tabs). */
export function useVisibleInterval(fn: () => void, ms: number, enabled = true) {
  const saved = useRef(fn);
  saved.current = fn;
  useEffect(() => {
    if (!enabled) return;
    const t = window.setInterval(() => { if (!document.hidden) saved.current(); }, ms);
    return () => window.clearInterval(t);
  }, [ms, enabled]);
}
