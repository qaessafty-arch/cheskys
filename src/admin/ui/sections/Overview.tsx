import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { loadCounts, runProbes, type ProbeResult } from '../../probes';
import { listAudit } from '../../audit';
import { SWITCHES } from '../../platformConfig';
import { can } from '../../roles';
import { useCC } from '../context';
import { ago, Dot, Empty, ErrorNote, fmtNum, fmtTime, SkeletonRows, useAsync, useVisibleInterval } from '../kit';

const Stat: React.FC<{ label: string; value: number | null | undefined; hint?: string; onClick?: () => void }> = ({ label, value, hint, onClick }) => (
  <div className="cc-panel cc-stat" style={onClick ? { cursor: 'pointer' } : undefined} onClick={onClick}>
    <span>{label}</span>
    <b>{value === undefined ? <span className="cc-sk" style={{ display: 'block', width: 60, height: 26 }} /> : fmtNum(value)}</b>
    {hint && <small>{hint}</small>}
  </div>
);

export const statusLabel: Record<ProbeResult['status'], string> = { healthy: 'Healthy', degraded: 'Slow', down: 'Down', not_deployed: 'Not deployed' };

const Overview: React.FC = () => {
  const { platform, go, role, actor } = useCC();
  const counts = useAsync(loadCounts, []);
  const probes = useAsync(runProbes, []);
  const recent = useAsync(() => listAudit(can(role, 'audit_all') ? {} : { mine: actor.uid }, 6), [role, actor.uid]);
  const [refreshing, setRefreshing] = useState(false);
  // Counts every 2 minutes and health every 30 seconds, only while this tab is visible.
  useVisibleInterval(counts.reload, 120_000);
  useVisibleInterval(probes.reload, 30_000);
  const c = counts.data;
  const off = SWITCHES.filter(s => !platform.switches[s.id]);

  return (
    <>
      <div className="cc-head">
        <div>
          <h2 tabIndex={-1}>System overview</h2>
          <p>Live state of Chesskys. Counts are real Firestore aggregation queries; health checks are round trips from this browser.</p>
        </div>
        <button type="button" className="cc-btn" onClick={async () => { setRefreshing(true); await Promise.all([counts.reload(), probes.reload()]); setRefreshing(false); }} disabled={refreshing}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {counts.error ? <ErrorNote error={counts.error} retry={counts.reload} /> : null}
      <div className="cc-grid cc-grid-4">
        <Stat label="Registered players" value={counts.loading && !c ? undefined : c?.users} onClick={() => go('users')} />
        <Stat label="Online now" value={counts.loading && !c ? undefined : c?.onlineNow} hint="Presence heartbeat in the last 2 minutes" />
        <Stat label="Online games in progress" value={counts.loading && !c ? undefined : c?.activeMatches} />
        <Stat label="Waiting for a match" value={counts.loading && !c ? undefined : c?.waitingInQueue} />
        <Stat label="Tournaments" value={counts.loading && !c ? undefined : c?.tournaments} />
        <Stat label="Open reports" value={counts.loading && !c ? undefined : c?.openReports} onClick={() => go('moderation')} />
        <Stat label="Accounts restricted" value={counts.loading && !c ? undefined : c?.activeRestrictions} hint="Suspensions, bans and limits on record" onClick={() => go('moderation')} />
        <div className="cc-panel cc-stat"><span>Last updated</span><b style={{ fontSize: 16 }}>{c ? ago(c.at) : '—'}</b><small>Refreshes every 2 minutes while open</small></div>
      </div>

      <div className="cc-grid cc-grid-2">
        <section className="cc-panel" aria-labelledby="ov-health">
          <h3 id="ov-health">Service health <span className="cc-spacer" /><button type="button" className="cc-btn" data-size="sm" data-v="ghost" onClick={() => go('infrastructure')}>Details</button></h3>
          {probes.loading && !probes.data ? <SkeletonRows rows={4} /> : probes.data?.map(p => (
            <div key={p.id} className="cc-row" style={{ padding: '6px 0', borderTop: '1px solid var(--cc-line)' }}>
              <Dot s={p.status === 'not_deployed' ? 'na' : p.status} live={p.status === 'healthy'} />
              <span style={{ flex: 1 }}>{p.label}</span>
              <span className="faint mono">{p.latencyMs !== null ? `${p.latencyMs} ms` : ''}</span>
              <span className="cc-badge" data-tone={p.status === 'healthy' ? 'ok' : p.status === 'not_deployed' ? 'na' : 'off'}>{statusLabel[p.status]}</span>
            </div>
          ))}
        </section>

        <section className="cc-panel" aria-labelledby="ov-switches">
          <h3 id="ov-switches">Platform switches <span className="cc-spacer" /><button type="button" className="cc-btn" data-size="sm" data-v="ghost" onClick={() => go('controls')}>Manage</button></h3>
          {off.length === 0 ? <p className="muted" style={{ margin: 0 }}><Dot s="on" /> &nbsp;All services are on.</p> : (
            <ul style={{ margin: 0, paddingLeft: 18 }}>{off.map(s => <li key={s.id}><b>{s.label}</b> is off</li>)}</ul>
          )}
          <p className="faint" style={{ margin: '10px 0 0', fontSize: 12 }}>Configuration v{platform.version}{platform.updatedAt ? `, saved ${fmtTime(platform.updatedAt)}` : ''}.</p>
          {platform.announcement.active && <div className="cc-note" data-tone="info" style={{ marginTop: 10 }}>Announcement: “{platform.announcement.text}”</div>}
        </section>
      </div>

      <section className="cc-panel" aria-labelledby="ov-audit">
        <h3 id="ov-audit">Recent administrative activity <span className="cc-spacer" /><button type="button" className="cc-btn" data-size="sm" data-v="ghost" onClick={() => go('audit')}>Audit log</button></h3>
        {recent.error ? <ErrorNote error={recent.error} retry={recent.reload} /> : recent.loading && !recent.data ? <SkeletonRows /> : !recent.data?.entries.length ? <Empty>No administrative actions recorded yet.</Empty> : (
          <div className="cc-table-wrap"><table className="cc-table">
            <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th></tr></thead>
            <tbody>{recent.data.entries.map(e => (
              <tr key={e.id}><td>{ago(e.at)}</td><td>{e.actorEmail || e.actorUid}</td><td className="mono">{e.action}</td><td>{e.targetLabel || e.target}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
};

export default Overview;
