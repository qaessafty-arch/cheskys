import React, { Component, ErrorInfo, ReactNode } from 'react';
import { classifyError, newErrorReference } from '../system/errors';
import type { CrashViewProps } from '../system/CrashView';

interface Props {
  children?: ReactNode;
}

interface State {
  error: Error | null;
  reference: string;
  View: React.ComponentType<CrashViewProps> | null;
  viewFailed: boolean;
}

const RELOADED_AT = 'cheskys.reloadedForUpdate';
const RELOAD_GAP_MS = 5 * 60_000;

/** Reloads the page unless that was already tried in the last minutes. Returns whether it did. */
function reloadOnce(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT) || 0) < RELOAD_GAP_MS) return false;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
  } catch {
    return false; // without storage a reload could repeat for ever
  }
  window.location.reload();
  return true;
}

/**
 * Catches render crashes anywhere in the app and shows the 500 page (or "new
 * version available" when the crash is a chunk that a deploy removed). The page
 * itself is loaded on demand; if even that fails (the usual case right after a
 * deploy) a plain built-in fallback still offers a reload. Players never see the
 * raw error: only a reference, with details sent to staff if they report it.
 */
export class ErrorBoundary extends Component<Props, State> {
  public state: State = { error: null, reference: '', View: null, viewFailed: false };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { error, reference: newErrorReference() };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(`[Cheskys] Uncaught error (reference ${this.state.reference}):`, error, errorInfo);
    // A screen file of the previous release is gone: load the new release at once. Only one try
    // in a while; if the fault comes back, the page below explains it and offers the button.
    if (classifyError(error) === 'update' && reloadOnce()) return;
    if (!this.state.View) {
      import('../system/CrashView')
        .then(m => this.setState({ View: m.default }))
        .catch(() => this.setState({ viewFailed: true }));
    }
  }

  private retry = () => this.setState({ error: null });

  public render() {
    const { error, View, viewFailed, reference } = this.state;
    if (!error) return this.props.children;
    const kind = classifyError(error) === 'update' ? 'update' : 'crash';
    if (View) {
      return <View kind={kind} reference={reference} technical={`${error.name}: ${error.message}`.slice(0, 1000)} onRetry={this.retry} />;
    }
    if (!viewFailed) return null; // the page is loading (a few milliseconds)
    return (
      <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#0b0d12', color: '#f3f4f6', fontFamily: 'system-ui, sans-serif', padding: 24, textAlign: 'center' }}>
        <div>
          <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>{kind === 'update' ? 'A new version is ready' : 'Something went wrong'}</h1>
          <p style={{ color: '#b6bcc8', margin: '0 0 16px' }}>Reload to continue. Reference: {reference}</p>
          <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 44, padding: '0 18px', borderRadius: 12, border: 0, background: '#f5c453', color: '#111318', fontWeight: 600, cursor: 'pointer' }}>
            Reload
          </button>
        </div>
      </main>
    );
  }
}
