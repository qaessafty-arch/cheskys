import React, { useEffect, useMemo, useState } from 'react';
import type { DocumentSnapshot } from 'firebase/firestore';
import { listAudit, matchesAuditText, type AuditCategory, type AuditEntry } from '../../audit';
import { downloadFile, redact, toCSV } from '../../exports';
import { can } from '../../roles';
import { useCC } from '../context';
import { Bars, Empty, ErrorNote, fmtTime, Json, SkeletonRows } from '../kit';

const CATS: AuditCategory[] = ['config', 'moderation', 'session', 'export', 'emergency', 'staff', 'security', 'backup', 'incident'];

const AuditLogs: React.FC = () => {
  const { role, actor } = useCC();
  const all = can(role, 'audit_all');
  const [category, setCategory] = useState<AuditCategory | ''>('');
  const [actorUid, setActorUid] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [text, setText] = useState('');
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [cursor, setCursor] = useState<DocumentSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [open, setOpen] = useState<string | null>(null);

  const filter = useMemo(() => ({
    category, actorUid: all ? actorUid.trim() : '', mine: all ? undefined : actor.uid,
    from: from ? new Date(from) : null, to: to ? new Date(`${to}T23:59:59.999`) : null,
  }), [category, actorUid, from, to, all, actor.uid]);

  const load = async (more = false) => {
    setLoading(true); setError(null);
    try {
      const page = await listAudit(filter, 50, more ? cursor : null);
      setEntries(e => (more ? [...e, ...page.entries] : page.entries));
      setCursor(page.cursor);
    } catch (e) { setError(e); } finally { setLoading(false); }
  };
  useEffect(() => { void load(false); }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = entries.filter(e => matchesAuditText(e, text));
  const perDay = useMemo(() => {
    const days: string[] = []; const counts: number[] = [];
    for (let i = 13; i >= 0; i--) { const d = new Date(Date.now() - i * 86400e3); days.push(d.toISOString().slice(5, 10)); counts.push(0); }
    for (const e of entries) { if (!e.at) continue; const k = e.at.toISOString().slice(5, 10); const i = days.indexOf(k); if (i >= 0) counts[i]++; }
    return { days, counts };
  }, [entries]);

  return (
    <>
      <div className="cc-head">
        <div><h2 tabIndex={-1}>Audit logs</h2><p>Every privileged action, written in the same transaction as the action itself. Entries cannot be edited or deleted through Chesskys (the rules refuse it for every role).{!all && ' Your role shows your own entries only.'}</p></div>
        <button type="button" className="cc-btn" disabled={!shown.length} onClick={() => {
          const rows = shown.map(e => redact({ at: e.at?.toISOString() ?? null, actorEmail: e.actorEmail, actorUid: e.actorUid, actorRole: e.actorRole, action: e.action, category: e.category, target: e.target, targetLabel: e.targetLabel, reason: e.reason, result: e.result, correlationId: e.correlationId, before: e.before, after: e.after }) as Record<string, unknown>);
          downloadFile(`chesskys-audit-report-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(rows), 'text/csv');
        }}>Download report (CSV)</button>
      </div>
      <section className="cc-panel" aria-label="Filters">
        <div className="cc-grid cc-grid-4">
          <label className="cc-label">Category<select className="cc-select" value={category} onChange={e => setCategory(e.target.value as AuditCategory | '')}><option value="">All</option>{CATS.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
          <label className="cc-label">Actor (user id)<input className="cc-input" value={actorUid} onChange={e => setActorUid(e.target.value)} disabled={!all} placeholder={all ? 'Any' : 'You'} /></label>
          <label className="cc-label">From<input className="cc-input" type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label className="cc-label">To<input className="cc-input" type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
        </div>
        <label className="cc-label" style={{ marginTop: 10 }}>Search loaded entries<input className="cc-input" value={text} onChange={e => setText(e.target.value)} placeholder="Action, target, reason, email…" /></label>
      </section>
      {entries.length > 0 && <section className="cc-panel" aria-label="Activity"><div className="cc-panel-title">Activity, last 14 days (loaded entries)</div><Bars values={perDay.counts} labels={perDay.days} title="Audit entries per day" /></section>}
      {error ? <ErrorNote error={error} retry={() => void load(false)} /> : null}
      <section className="cc-panel" aria-label="Entries">
        {loading && !entries.length ? <SkeletonRows rows={8} /> : !shown.length ? <Empty>No audit entries match.</Empty> : (
          <div className="cc-table-wrap"><table className="cc-table">
            <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Reason</th><th>Result</th></tr></thead>
            <tbody>{shown.map(e => (
              <React.Fragment key={e.id}>
                <tr data-click="true" tabIndex={0} aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)} onKeyDown={k => { if (k.key === 'Enter') setOpen(open === e.id ? null : e.id); }}>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtTime(e.at)}</td>
                  <td>{e.actorEmail || e.actorUid}<div className="faint">{e.actorRole}</div></td>
                  <td className="mono">{e.action}<div className="faint">{e.category}</div></td>
                  <td>{e.targetLabel || e.target}<div className="faint mono">{e.target}</div></td>
                  <td>{e.reason}</td>
                  <td><span className="cc-badge" data-tone="ok">{e.result}</span></td>
                </tr>
                {open === e.id && <tr><td colSpan={6}><div className="cc-grid cc-grid-2"><div><div className="faint">Before</div><Json value={e.before} /></div><div><div className="faint">After</div><Json value={e.after} /></div></div>
                  {e.details ? <div style={{ marginTop: 8 }}><div className="faint">Details</div><Json value={e.details} /></div> : null}
                  <div className="faint mono" style={{ marginTop: 6 }}>Correlation id {e.correlationId}</div></td></tr>}
              </React.Fragment>
            ))}</tbody>
          </table></div>
        )}
        {cursor && <div className="cc-row" style={{ marginTop: 10, justifyContent: 'center' }}><button type="button" className="cc-btn" onClick={() => void load(true)} disabled={loading}>{loading ? 'Loading…' : 'Load more'}</button></div>}
      </section>
    </>
  );
};

export default AuditLogs;
