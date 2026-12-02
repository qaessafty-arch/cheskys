import React, { useState } from 'react';
import { SystemPage } from './SystemPage';
import { ReportIssueForm } from './ReportIssueForm';
import { appBase, homeHref } from './routes';

export interface CrashViewProps {
  kind: 'crash' | 'update';
  reference: string;
  /** Sent with a report to staff only; never shown on screen. */
  technical: string;
  onRetry: () => void;
}

/** Shown by the root ErrorBoundary. Loaded only when something has crashed. */
const CrashView: React.FC<CrashViewProps> = ({ kind, reference, technical, onRetry }) => {
  const [reporting, setReporting] = useState(false);
  const home = () => window.location.assign(homeHref(appBase()));
  const reload = () => window.location.reload();

  if (kind === 'update') {
    return <SystemPage state="update-required" actions={{ reload }} />;
  }

  // The old recovery path: corrupted local settings can crash the app on every load.
  const resetAndReload = () => {
    try {
      localStorage.removeItem('chess_active_account');
      localStorage.removeItem('chess_guest_profile');
      localStorage.removeItem('chess_app_settings');
    } catch { /* storage unavailable */ }
    reload();
  };

  return (
    <SystemPage state="server-error" actions={{ retry: onRetry, home, report: () => setReporting(true) }}>
      <p className="sys-note">Reference: <code>{reference}</code></p>
      {reporting && <ReportIssueForm stateId="server-error" reference={reference} technical={technical} />}
      <p className="sys-note">
        Still happening after a retry?{' '}
        <button type="button" className="sys-btn" style={{ minHeight: 36, padding: '0 12px', fontSize: 13 }} onClick={resetAndReload}>
          Reset local settings and reload
        </button>
      </p>
    </SystemPage>
  );
};

export default CrashView;
