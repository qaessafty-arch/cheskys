import React, { useState } from 'react';
import { Siren, Undo2 } from 'lucide-react';
import { diffConfig, lockdownBody, stripMeta } from '../../platformConfig';
import { savePlatformConfig } from '../../platformConfigWrite';
import { listIncidents, saveIncident, type Incident, type IncidentStatus } from '../../incidents';
import { ensureRecentSignIn } from '../../reauth';
import { can } from '../../roles';
import type { Severity } from '../../detectors';
import { useCC } from '../context';
import { Dot, Empty, ErrorNote, fmtTime, SkeletonRows, Unavailable, useAsync, useConfirm } from '../kit';

const Emergency: React.FC = () => {
  const { platform, actor, role, go } = useCC();
  const confirm = useConfirm();
  const incidents = useAsync(() => listIncidents(), []);
  const [message, setMessage] = useState('');
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState<Severity>('high');
  const canAct = can(role, 'emergency');
  const em = platform.emergency;

  const lockdown = () => {
    const next = lockdownBody(platform, message);
    confirm({
      title: 'Activate emergency lockdown?', danger: true, typeToConfirm: 'LOCKDOWN', confirmLabel: 'Activate lockdown', requireReason: true,
      impact: <>Online play, matchmaking, tournaments, chat, friend requests, registration, guest access and notifications stop for players at once, enforced by the database rules. A critical banner explains it. Games already running finish; bot games, puzzles and analysis keep working. <b>No data is deleted.</b> The current settings are saved as the restore point.</>,
      changes: diffConfig(stripMeta(platform), next),
      note: 'Needs a sign-in within the last 15 minutes; you may be asked to confirm your Google account.',
      run: async reason => {
        await ensureRecentSignIn();
        await savePlatformConfig(actor, platform, next, {
          reason, action: 'emergency.lockdown', category: 'emergency',
          emergency: { active: true, since: new Date().toISOString(), restore: stripMeta(platform) },
        });
      },
      done: 'Lockdown active. Recovery steps are shown on this page.',
    });
  };

  const restore = () => {
    const target = em.restore ?? stripMeta({ ...platform, switches: Object.fromEntries(Object.keys(platform.switches).map(k => [k, true])) as any, announcement: { ...platform.announcement, active: false } });
    confirm({
      title: 'End the lockdown and restore services?', confirmLabel: 'Restore', requireReason: true,
      impact: em.restore ? 'Puts back the exact settings saved when the lockdown started.' : 'No restore point was saved, so every service switch is turned back on and the banner is removed.',
      changes: diffConfig(stripMeta(platform), target),
      note: 'Needs a sign-in within the last 15 minutes.',
      run: async reason => {
        await ensureRecentSignIn();
        await savePlatformConfig(actor, platform, target, { reason, action: 'emergency.restore', category: 'emergency', emergency: { active: false, since: null, restore: null } });
      },
      done: 'Services restored.',
    });
  };

  const updateIncident = (inc: Incident | null, status: IncidentStatus, ttl?: string) => confirm({
    title: inc ? `Mark incident ${status}?` : 'Open an incident?', confirmLabel: inc ? 'Update' : 'Open incident', requireReason: true,
    impact: 'Adds an entry to the incident timeline. The reason is the timeline text.',
    run: async r => { await saveIncident(actor, inc, { status, note: r, title: ttl, severity: inc ? undefined : severity }); incidents.reload(); setTitle(''); },
    done: 'Incident updated.',
  });

  return (
    <>
      <div className="cc-head">
        <div><h2 tabIndex={-1}>Emergency response</h2><p>Stops online services in one step without deleting anything, and records the incident. Everything here is reversible.</p></div>
      </div>

      <section className="cc-panel" data-tone={em.active ? 'danger' : undefined} aria-labelledby="em-state">
        <h3 id="em-state"><Dot s={em.active ? 'critical' : 'on'} live={em.active} /> {em.active ? 'Lockdown is active' : 'Normal operation'}</h3>
        {em.active ? (
          <>
            <p className="muted" style={{ marginTop: 0 }}>Active since {em.since ? fmtTime(new Date(em.since)) : 'unknown'}. Players see: “{platform.announcement.text}”.</p>
            <div className="cc-note" data-tone="warning">
              <b>Recovery</b>
              <ol style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                <li>Find and fix the cause (Security center, Threat detection, Audit logs).</li>
                <li>End sessions of any compromised account from Users, and ban abusive accounts.</li>
                <li>Restore services below. Restoration is gradual if you prefer: use Global Controls to turn on one service at a time.</li>
                <li>Close the incident with a summary.</li>
              </ol>
            </div>
            <div className="cc-row" style={{ marginTop: 12 }}>
              <button type="button" className="cc-btn" data-v="primary" disabled={!canAct} onClick={restore}><Undo2 size={14} /> Restore services…</button>
              <button type="button" className="cc-btn" onClick={() => go('controls')}>Restore one service at a time</button>
            </div>
          </>
        ) : (
          <>
            <label className="cc-label">Message players will see (optional)
              <input className="cc-input" value={message} onChange={e => setMessage(e.target.value)} maxLength={300} placeholder="Some online features are paused while we fix a problem." disabled={!canAct} />
            </label>
            <div className="cc-row" style={{ marginTop: 12 }}>
              <button type="button" className="cc-btn" data-v="danger" disabled={!canAct} onClick={lockdown}><Siren size={14} /> Emergency lockdown…</button>
              <button type="button" className="cc-btn" disabled={!canAct} onClick={() => go('controls', { focus: 'maintenance' })}>Full maintenance mode (disable public access)…</button>
            </div>
            {!canAct && <p className="faint" style={{ fontSize: 12 }}>Only developers can activate emergency controls.</p>}
          </>
        )}
      </section>

      <section className="cc-panel" aria-labelledby="em-inc">
        <h3 id="em-inc">Incidents</h3>
        {can(role, 'investigate') && (
          <div className="cc-row" style={{ marginBottom: 12 }}>
            <input className="cc-input" style={{ flex: 1, minWidth: 200 }} value={title} onChange={e => setTitle(e.target.value)} placeholder="Incident title, e.g. Spam wave in chat" aria-label="Incident title" maxLength={200} />
            <select className="cc-select" style={{ width: 140 }} value={severity} onChange={e => setSeverity(e.target.value as Severity)} aria-label="Severity">
              <option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
            </select>
            <button type="button" className="cc-btn" data-v="primary" disabled={title.trim().length < 3} onClick={() => updateIncident(null, 'open', title.trim())}>Open incident…</button>
          </div>
        )}
        {incidents.error ? <ErrorNote error={incidents.error} retry={incidents.reload} /> : incidents.loading && !incidents.data ? <SkeletonRows /> : !incidents.data?.length ? <Empty>No incidents recorded.</Empty> : (
          <div className="cc-stack">{incidents.data.map(inc => (
            <article key={inc.id} className="cc-panel" style={{ background: 'var(--cc-panel-2)' }}>
              <div className="cc-row"><span className="cc-badge" data-sev={inc.severity}>{inc.severity}</span><b>{inc.title}</b>
                <span className="cc-badge" data-tone={inc.status === 'resolved' ? 'ok' : 'off'}>{inc.status}</span><span style={{ flex: 1 }} />
                {can(role, 'investigate') && inc.status !== 'resolved' && <>
                  {inc.status === 'open' && <button type="button" className="cc-btn" data-size="sm" onClick={() => updateIncident(inc, 'mitigating')}>Mitigating</button>}
                  <button type="button" className="cc-btn" data-size="sm" onClick={() => updateIncident(inc, inc.status, undefined)}>Add update</button>
                  <button type="button" className="cc-btn" data-size="sm" onClick={() => updateIncident(inc, 'resolved')}>Resolve</button>
                </>}
              </div>
              <ol className="muted" style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13 }}>
                {inc.timeline.map((t, i) => <li key={i}><span className="faint">{fmtTime(new Date(t.at))} · {t.by}:</span> {t.text}</li>)}
              </ol>
            </article>
          ))}</div>
        )}
      </section>

      <div className="cc-grid cc-grid-2">
        <Unavailable title="Block malicious request patterns, stricter rate limits" needs="These act on HTTP traffic before it reaches the app. On Vercel, use Firewall → Custom rules and Attack Challenge Mode. Chesskys' own rate limits live in server.ts, which runs only in the Docker deployment." />
        <Unavailable title="Disable individual API endpoints" needs="Static hosting has no API endpoints to disable. Database access is controlled per collection by the rules and by the service switches above." />
      </div>
    </>
  );
};

export default Emergency;
