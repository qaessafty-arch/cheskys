import { useId, useState } from 'react';
import { REPORT_REASONS, type ReportReason } from '../../../server/profile/reports';
import '../../styles/profile.css';

interface ReportPlayerFormProps {
  uid: string;
  name: string;
  className?: string;
  onCancel: () => void;
  /** The report was stored; the message says so in the player's words. */
  onSent: (message: string) => void;
}

/** Sends a report about a player to the moderators. Used on the public profile and in the game chat. */
export const ReportPlayerForm: React.FC<ReportPlayerFormProps> = ({ uid, name, className = '', onCancel, onSent }) => {
  const id = useId();
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (!reason || busy) return;
    setBusy(true); setError(null);
    try {
      const r = await fetch(`/api/profile/${encodeURIComponent(uid)}/report`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, note }),
      });
      if (r.ok) { onSent('Report sent. Our moderators will review it.'); return; }
      const json = await r.json().catch(() => ({}));
      setError(json.error || 'Could not send the report.');
    } catch { setError('Could not send the report. Check your connection and try again.'); }
    setBusy(false);
  };

  return (
    <form className={`${className} flex flex-col gap-2`} onSubmit={e => { e.preventDefault(); void send(); }} aria-label={`Report ${name}`} data-testid="public-profile-report-form">
      <label className="pf-tile-label" htmlFor={`${id}-reason`}>What is wrong?</label>
      <select id={`${id}-reason`} className="pf-input pf-input--select" value={reason} onChange={e => setReason(e.target.value as ReportReason)} required>
        <option value="" disabled>Choose a reason</option>
        {(Object.entries(REPORT_REASONS) as [ReportReason, string][]).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <label className="pf-tile-label" htmlFor={`${id}-note`}>Details (optional)</label>
      <textarea id={`${id}-note`} className="pf-input" rows={3} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="What happened, and in which game?" />
      <p className="pf-muted m-0">Moderators see your account with the report. {name} does not.</p>
      {error && <p className="m-0 text-sm text-ui-danger-text" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" className="pf-btn pf-btn--primary" disabled={!reason || busy} data-testid="public-profile-report-send">Send report</button>
        <button type="button" className="pf-btn" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
};
