import React, { useEffect, useState } from 'react';
import { useStaffActor } from '../../admin/useStaffActor';
import { MAINTENANCE_OFF, setMaintenance, subscribeMaintenance, type MaintenanceInfo } from '../maintenance';
import { classifyError, ERROR_MESSAGES } from '../errors';

/** Staff switch for the maintenance screen (system_configs/maintenance). */
export const MaintenanceControl: React.FC = () => {
  const { actor, loading } = useStaffActor();
  const [live, setLive] = useState<MaintenanceInfo>(MAINTENANCE_OFF);
  const [message, setMessage] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => subscribeMaintenance(setLive), []);

  const save = async (enabled: boolean) => {
    setBusy(true); setStatus('');
    try {
      const end = endsAt ? new Date(endsAt) : null;
      if (end && !(end.getTime() > Date.now())) throw Object.assign(new Error('End time must be in the future.'), { code: 'invalid' });
      if (!actor || actor.role !== 'super_admin') throw Object.assign(new Error('Only developers (super admins) can switch maintenance mode.'), { code: 'invalid' });
      await setMaintenance({ enabled, message, endsAt: end ? end.toISOString() : null }, actor, 'Developer console', live);
      setStatus(enabled ? 'Maintenance mode is on. Players now see the maintenance screen.' : 'Maintenance mode is off.');
    } catch (err: any) {
      setStatus(err?.code === 'invalid' ? err.message : ERROR_MESSAGES[classifyError(err)]);
    } finally { setBusy(false); }
  };

  const field = 'w-full px-3 py-2 rounded-xl bg-[#0B0F19] border border-[#1F293D] text-white text-xs';
  return (
    <section aria-label="Site status" className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 space-y-3">
      <h4 className="text-xs font-black uppercase tracking-wider text-amber-300">Maintenance mode</h4>
      {!loading && actor?.role !== 'super_admin' && <p className="text-xs text-amber-200">Only developers (super admins) can change this. Changes are recorded in the audit log.</p>}
      <p className="text-xs text-slate-300">Now: <strong>{live.enabled ? 'ON' : 'off'}</strong>{live.enabled && live.message ? ` — ${live.message}` : ''}. Staff keep full access while it is on.</p>
      <textarea className={field} rows={2} maxLength={500} placeholder="Message for players (optional)" value={message} onChange={e => setMessage(e.target.value)} aria-label="Message for players" />
      <label className="block text-xs text-slate-400">Expected end (optional; only shown if set)
        <input type="datetime-local" className={`${field} mt-1`} value={endsAt} onChange={e => setEndsAt(e.target.value)} />
      </label>
      {status && <p className="text-xs text-slate-200" role="status">{status}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => save(true)} className="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-bold disabled:opacity-50">Turn on</button>
        <button type="button" disabled={busy || !live.enabled} onClick={() => save(false)} className="px-3 py-1.5 rounded-xl bg-white/10 text-white text-xs font-bold disabled:opacity-50">Turn off</button>
      </div>
    </section>
  );
};
