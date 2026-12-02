import React, { useState } from 'react';
import { classifyError, ERROR_MESSAGES } from './errors';
import { reportIssue } from './reportIssue';

/** Inline "Report issue" form for error pages. */
export const ReportIssueForm: React.FC<{ stateId: string; reference?: string; technical?: string; onDone?: () => void }> = ({ stateId, reference, technical, onDone }) => {
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('sending');
    try {
      await reportIssue({ stateId, reference, note, technical });
      setStatus('sent');
      onDone?.();
    } catch (err) {
      setError(ERROR_MESSAGES[classifyError(err)]);
      setStatus('error');
    }
  };

  if (status === 'sent') {
    return <p className="sys-note" role="status">Thanks, your report was sent{reference ? ` (reference ${reference})` : ''}.</p>;
  }
  return (
    <form className="sys-field" onSubmit={send} aria-label="Report this problem">
      <label htmlFor="sys-report-note" className="sys-note">What were you doing when this happened? (optional)</label>
      <textarea id="sys-report-note" value={note} maxLength={2000} onChange={e => setNote(e.target.value)} />
      {status === 'error' && <p className="sys-note" role="alert">{error}</p>}
      <div className="sys-actions">
        <button type="submit" className="sys-btn sys-btn-primary" disabled={status === 'sending'} aria-busy={status === 'sending' || undefined}>
          {status === 'sending' ? 'Sending…' : 'Send report'}
        </button>
      </div>
    </form>
  );
};
