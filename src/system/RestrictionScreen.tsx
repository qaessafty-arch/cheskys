import React, { useEffect, useState } from 'react';
import { applyThemeToDOM, getActiveTheme } from '../utils/themePresets';
import { SystemPage } from './SystemPage';
import { CATEGORY_LABELS, formatRemaining, type RestrictionStatus } from './restrictions';
import { APPEAL_MAX, APPEAL_MIN, appealIsPending, submitAppeal } from './appeals';
import { classifyError, ERROR_MESSAGES } from './errors';

const fmtDate = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** The facts of a restriction, as recorded by staff. No guesses, no invented countdowns. */
export const RestrictionDetails: React.FC<{ status: RestrictionStatus; appealSubmittedAt?: string | null }> = ({ status, appealSubmittedAt }) => {
  const r = status.restriction!;
  const kindLabel = r.type === 'ban' ? 'Ban' : r.type === 'suspension' ? 'Suspension' : 'Warning';
  const decided = r.appeal?.status === 'rejected';
  return (
    <dl className="sys-details">
      <div className="sys-row"><dt>Type</dt><dd>{status.permanent ? `Permanent ${kindLabel.toLowerCase()}` : `Temporary ${kindLabel.toLowerCase()}`}</dd></div>
      <div className="sys-row"><dt>Reason</dt><dd>{r.reason || CATEGORY_LABELS[r.category]}</dd></div>
      <div className="sys-row"><dt>Category</dt><dd>{CATEGORY_LABELS[r.category] ?? 'Account notice'}</dd></div>
      {status.issuedAt !== null && <div className="sys-row"><dt>Since</dt><dd>{fmtDate(status.issuedAt)}</dd></div>}
      {status.expiresAt !== null && (
        <div className="sys-row"><dt>Ends</dt><dd>{fmtDate(status.expiresAt)} (in {formatRemaining(status.expiresAt - Date.now())})</dd></div>
      )}
      {appealSubmittedAt && !decided && <div className="sys-row"><dt>Appeal</dt><dd>Submitted {fmtDate(Date.parse(appealSubmittedAt))}, under review</dd></div>}
      {decided && <div className="sys-row"><dt>Appeal</dt><dd>Reviewed and upheld{r.appeal?.note ? `: ${r.appeal.note}` : ''}</dd></div>}
    </dl>
  );
};

export const AppealForm: React.FC<{ status: RestrictionStatus; onSubmitted: (at: string) => void; onCancel: () => void }> = ({ status, onSubmitted, onCancel }) => {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      onSubmitted(await submitAppeal(status.restriction!, text));
    } catch (err: any) {
      setError(err?.message?.startsWith('Please write') ? err.message : ERROR_MESSAGES[classifyError(err)]);
      setBusy(false);
    }
  };
  return (
    <form className="sys-field" onSubmit={send} aria-label="Appeal this decision">
      <label htmlFor="sys-appeal" className="sys-note">Tell the team why this decision should be reviewed ({APPEAL_MIN}–{APPEAL_MAX} characters).</label>
      <textarea id="sys-appeal" required minLength={APPEAL_MIN} maxLength={APPEAL_MAX} value={text} onChange={e => setText(e.target.value)} />
      {error && <p className="sys-note" role="alert">{error}</p>}
      <div className="sys-actions">
        <button type="submit" className="sys-btn sys-btn-primary" disabled={busy || text.trim().length < APPEAL_MIN} aria-busy={busy || undefined}>{busy ? 'Sending…' : 'Send appeal'}</button>
        <button type="button" className="sys-btn" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
};

/** Full-page screen for a banned account (and the appeal-received confirmation). */
const RestrictionScreen: React.FC<{ status: RestrictionStatus; appealSubmittedAt?: string | null; onSignOut: () => void; onClose?: () => void }> = ({ status, appealSubmittedAt, onSignOut, onClose }) => {
  const [appealing, setAppealing] = useState(false);
  const [submittedAt, setSubmittedAt] = useState<string | null>(appealSubmittedAt ?? null);
  const [justSubmitted, setJustSubmitted] = useState(false);
  useEffect(() => { try { applyThemeToDOM(getActiveTheme()); } catch { /* fallback colours */ } }, []);

  if (justSubmitted) {
    return <SystemPage state="appeal-submitted" actions={{ home: onClose ?? (() => setJustSubmitted(false)) }} actionOrder={['home']} />;
  }
  const pending = appealIsPending(status.restriction, submittedAt ? { submittedAt } : null);
  const canAppeal = !pending && status.restriction?.appeal?.status !== 'rejected';
  return (
    <SystemPage
      state={status.kind === 'banned' ? 'banned' : 'suspended'}
      actions={{ appeal: canAppeal && !appealing ? () => setAppealing(true) : undefined, home: onClose, 'sign-out': onSignOut }}
      actionOrder={onClose ? ['home', 'appeal'] : ['appeal', 'sign-out']}
    >
      <RestrictionDetails status={status} appealSubmittedAt={submittedAt} />
      {appealing && (
        <AppealForm status={status} onCancel={() => setAppealing(false)} onSubmitted={at => { setSubmittedAt(at); setAppealing(false); setJustSubmitted(true); }} />
      )}
    </SystemPage>
  );
};

export default RestrictionScreen;
