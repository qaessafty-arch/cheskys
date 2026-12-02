import React, { useState } from 'react';
import { useStaffActor } from '../../admin/useStaffActor';
import { applySanction, decideAppeal, liftRestriction, toPlayer } from '../../admin/moderation';
import { CATEGORY_LABELS, restrictionStatus, type AccountRestriction, type RestrictionCategory, type RestrictionType } from '../restrictions';
import { classifyError, ERROR_MESSAGES } from '../errors';

const DURATIONS: { label: string; ms: number | null }[] = [
  { label: '1 day', ms: 86400e3 },
  { label: '3 days', ms: 3 * 86400e3 },
  { label: '7 days', ms: 7 * 86400e3 },
  { label: '30 days', ms: 30 * 86400e3 },
  { label: 'No end date', ms: null },
];

interface Target {
  uid: string;
  displayName?: string;
  restriction?: AccountRestriction | null;
  restrictionAppeal?: { submittedAt: string; message: string } | null;
}

/**
 * Staff control for warnings, suspensions and bans. Writes users/{uid}.restriction,
 * which firestore.rules lets only staff change and enforces on the server.
 */
export const RestrictionEditor: React.FC<{ target: Target; onDone: (message: string) => void }> = ({ target, onDone }) => {
  const current = restrictionStatus(target.restriction);
  const [type, setType] = useState<RestrictionType>('warning');
  const [category, setCategory] = useState<RestrictionCategory>('fair-play');
  const [reason, setReason] = useState('');
  const [duration, setDuration] = useState(1);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { actor } = useStaffActor();
  const player = toPlayer(target.uid, target as Record<string, any>);

  // Same audited actions as the command center; the rules refuse them without an audit entry.
  const run = async (action: () => Promise<void>, message: string) => {
    setBusy(true); setError('');
    try {
      if (!actor) throw Object.assign(new Error('Sign in with a staff account to moderate.'), { code: 'permission-denied' });
      await action();
      onDone(message);
    } catch (err: any) {
      setError(err?.code === 'invalid' ? err.message : ERROR_MESSAGES[classifyError(err)]);
    } finally { setBusy(false); }
  };

  const apply = () => {
    if (type === 'limit') return;
    void run(() => applySanction(actor!, player, { type, category, reason, durationMs: type === 'warning' ? null : DURATIONS[duration].ms }),
      `${type} applied to ${target.displayName || target.uid}`);
  };

  const decide = (status: 'accepted' | 'rejected') => {
    if (!target.restriction) return;
    void run(() => decideAppeal(actor!, player, status, note), `Appeal ${status} for ${target.displayName || target.uid}`);
  };

  const appealPending = !!target.restrictionAppeal && current.kind !== 'none' && !target.restriction?.appeal;
  const field = 'w-full px-3 py-2 rounded-xl bg-[#0B0F19] border border-[#1F293D] text-white text-xs';

  return (
    <section aria-label="Account restriction" className="mt-4 p-4 rounded-2xl border border-red-500/30 bg-red-500/5 space-y-3">
      <h4 className="text-xs font-black uppercase tracking-wider text-red-300">Account restriction</h4>
      <p className="text-xs text-slate-300">
        Current: {current.kind === 'none' ? 'none' : `${current.kind}${current.permanent ? ' (no end date)' : current.expiresAt ? ` until ${new Date(current.expiresAt).toLocaleString()}` : ''}: ${target.restriction?.reason}`}
      </p>
      {appealPending && (
        <div className="p-3 rounded-xl bg-black/30 border border-amber-500/30 space-y-2">
          <p className="text-xs text-amber-200">Appeal ({new Date(target.restrictionAppeal!.submittedAt).toLocaleString()}): {target.restrictionAppeal!.message}</p>
          <input className={field} placeholder="Note to the player (optional)" value={note} onChange={e => setNote(e.target.value)} maxLength={300} aria-label="Appeal decision note" />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => decide('accepted')} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold">Accept appeal (lift)</button>
            <button type="button" disabled={busy} onClick={() => decide('rejected')} className="px-3 py-1.5 rounded-xl bg-white/10 text-white text-xs font-bold">Reject appeal</button>
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <select className={field} value={type} onChange={e => setType(e.target.value as RestrictionType)} aria-label="Restriction type">
          <option value="warning">Warning</option>
          <option value="suspension">Suspension</option>
          <option value="ban">Ban</option>
        </select>
        <select className={field} value={category} onChange={e => setCategory(e.target.value as RestrictionCategory)} aria-label="Category">
          {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className={field} value={duration} onChange={e => setDuration(Number(e.target.value))} disabled={type === 'warning'} aria-label="Duration">
          {DURATIONS.map((d, i) => <option key={d.label} value={i}>{d.label}</option>)}
        </select>
      </div>
      <textarea className={field} rows={2} placeholder="Reason shown to the player" value={reason} onChange={e => setReason(e.target.value)} maxLength={300} aria-label="Reason shown to the player" />
      {error && <p className="text-xs text-red-300" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || reason.trim().length < 5} onClick={apply} className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold disabled:opacity-50">Apply {type}</button>
        {current.kind !== 'none' && (
          <button type="button" disabled={busy} onClick={() => void run(() => liftRestriction(actor!, player, 'Lifted in the developer console'), `Restriction lifted for ${target.displayName || target.uid}`)} className="px-3 py-1.5 rounded-xl bg-white/10 text-white text-xs font-bold">Lift restriction</button>
        )}
      </div>
    </section>
  );
};
