import React, { useEffect, useState } from 'react';
import { ScanSearch } from 'lucide-react';
import { listClientEvents, subscribeClientEvents, loadReviews, loadScanData, reviewFinding, runDetections, type Finding, type Review, type ReviewStatus } from '../../detectors';
import { listStaff } from '../../staff';
import { useCC } from '../context';
import { Dot, Empty, ErrorNote, fmtTime, SkeletonRows, Unavailable, useAsync, useConfirm, ago } from '../kit';

const REVIEW_LABEL: Record<ReviewStatus, string> = { open: 'Open', investigating: 'Investigating', false_positive: 'False positive', resolved: 'Resolved' };

export const SecurityCenter: React.FC = () => {
  const { platform, actor, go, params } = useCC();
  const confirm = useConfirm();
  const [findings, setFindings] = useState<Finding[] | null>(null);
  const [reviews, setReviews] = useState<Map<string, Review>>(new Map());
  const [scan, setScan] = useState<{ at: Date; reads: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [filter, setFilter] = useState<'active' | 'all'>('active');

  const run = async () => {
    setBusy(true); setError(null);
    try {
      const [data, rev, staff] = await Promise.all([loadScanData(), loadReviews().catch(() => new Map<string, Review>()), listStaff().catch(() => [])]);
      setFindings(runDetections(data, platform.security, new Set(staff.map(s => s.uid))));
      setReviews(rev);
      setScan({ at: data.scannedAt, reads: data.reads });
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  useEffect(() => { if (params.scan === '1') void run(); }, [params.scan]); // eslint-disable-line react-hooks/exhaustive-deps

  const review = (f: Finding, status: ReviewStatus) => confirm({
    title: `Mark “${f.title}” as ${REVIEW_LABEL[status].toLowerCase()}?`, confirmLabel: 'Save review', requireReason: true,
    impact: status === 'false_positive' ? 'The finding stays in the record but is hidden from the active list. Nothing happens to the account.' : 'Records your review. No action is taken on the account; use Users for that.',
    run: async r => { await reviewFinding(actor, f, status, r); setReviews(await loadReviews()); }, done: 'Review saved.',
  });

  const shown = (findings ?? []).filter(f => filter === 'all' || !['false_positive', 'resolved'].includes(reviews.get(f.id)?.status || 'open'));

  return (
    <>
      <div className="cc-head">
        <div>
          <h2 tabIndex={-1}>Security center</h2>
          <p>Integrity checks over Cheskys' own data: win trading, impossible ratings, sign-up bursts and repeated refused actions. Findings are suggestions for a person to review; nothing is banned automatically. Thresholds are in Configuration → security.</p>
        </div>
        <button type="button" className="cc-btn" data-v="primary" onClick={run} disabled={busy} aria-busy={busy || undefined}><ScanSearch size={14} /> {busy ? 'Scanning…' : 'Run scan'}</button>
      </div>
      <div className="cc-note" data-tone="info">A scan reads up to about 2,000 recent records (matches, players, app reports). {scan && `Last scan ${ago(scan.at)} read ${scan.reads.toLocaleString()} documents.`}</div>
      {error ? <ErrorNote error={error} retry={run} /> : null}
      <div className="cc-grid cc-grid-4">
        {(['critical', 'high', 'medium', 'low'] as const).map(sev => (
          <div key={sev} className="cc-panel cc-stat"><span>{sev[0].toUpperCase() + sev.slice(1)}</span><b>{findings ? (findings.filter(f => f.severity === sev && !['false_positive', 'resolved'].includes(reviews.get(f.id)?.status || 'open')).length) : '—'}</b></div>
        ))}
      </div>
      <section className="cc-panel" aria-labelledby="sec-find">
        <h3 id="sec-find">Findings <span className="cc-spacer" />
          <select className="cc-select" style={{ width: 'auto' }} value={filter} onChange={e => setFilter(e.target.value as 'active' | 'all')} aria-label="Which findings">
            <option value="active">Needs review</option><option value="all">All, including closed</option>
          </select>
        </h3>
        {busy && !findings ? <SkeletonRows rows={6} /> : findings === null ? <Empty>Run a scan to check recent activity.</Empty> : !shown.length ? <Empty>No findings need review. {findings.length ? `${findings.length} closed.` : 'Nothing suspicious in the scanned data.'}</Empty> : (
          <div className="cc-stack">{shown.map(f => {
            const rv = reviews.get(f.id);
            return (
              <article key={f.id} className="cc-panel" style={{ background: 'var(--cc-panel-2)' }}>
                <div className="cc-row">
                  <span className="cc-badge" data-sev={f.severity}>{f.severity}</span>
                  <b>{f.title}</b><span className="muted">· {f.subject}</span>
                  <span style={{ flex: 1 }} />
                  <span className="faint" style={{ fontSize: 12 }}>confidence {Math.round(f.confidence * 100)}% · {fmtTime(f.detectedAt)}</span>
                  <span className="cc-badge" data-tone={rv?.status === 'resolved' || rv?.status === 'false_positive' ? 'ok' : 'info'}>{REVIEW_LABEL[rv?.status || 'open']}</span>
                </div>
                <p style={{ margin: '8px 0' }}>{f.explanation}</p>
                <details><summary className="muted">Evidence ({f.evidence.length})</summary><ul className="mono" style={{ margin: '6px 0', paddingLeft: 18 }}>{f.evidence.map(e => <li key={e}>{e}</li>)}</ul></details>
                <p className="muted" style={{ margin: '6px 0' }}><b>Recommended:</b> {f.recommendation}</p>
                {rv?.note && <p className="faint" style={{ margin: '6px 0', fontSize: 12 }}>Review note: {rv.note} ({fmtTime(rv.updatedAt)})</p>}
                <div className="cc-row">
                  {f.subjectUid && <button type="button" className="cc-btn" data-size="sm" onClick={() => go('users', { uid: f.subjectUid! })}>Open account</button>}
                  <button type="button" className="cc-btn" data-size="sm" onClick={() => review(f, 'investigating')}>Investigating</button>
                  <button type="button" className="cc-btn" data-size="sm" onClick={() => review(f, 'false_positive')}>False positive</button>
                  <button type="button" className="cc-btn" data-size="sm" onClick={() => review(f, 'resolved')}>Resolved</button>
                </div>
              </article>
            );
          })}</div>
        )}
      </section>
    </>
  );
};

interface Coverage { area: string; signal: string; status: 'active' | 'partial' | 'needs' ; how: string }

const COVERAGE: Coverage[] = [
  { area: 'Platform integrity', signal: 'Win trading / rating farming', status: 'active', how: 'Security center scan of finished online games.' },
  { area: 'Platform integrity', signal: 'Rating manipulation', status: 'active', how: 'Ratings above what games played allow. The rules also cap every self-written change at ±64 per game.' },
  { area: 'Platform integrity', signal: 'Automated account creation', status: 'active', how: 'Sign-up bursts per hour. Registration can be switched off in Global Controls.' },
  { area: 'Application security', signal: 'Privilege escalation attempts', status: 'partial', how: 'Command-center visits without a role are reported (low trust). The rules refuse the actions themselves.' },
  { area: 'Application security', signal: 'Unauthorized database writes', status: 'partial', how: 'The rules refuse them; Firestore does not log refusals to the database. Visible in Google Cloud Logging (Blaze plan).' },
  { area: 'Platform integrity', signal: 'Engine assistance in games', status: 'partial', how: 'The game server checks finished rated games against an engine. Strong results are listed under Fair Play for a person to judge; nobody is banned automatically.' },
  { area: 'Account security', signal: 'Brute force, credential stuffing, failed sign-ins', status: 'needs', how: 'Handled and rate-limited by Google sign-in. The failure log is in Cloud Logging, not readable from the app.' },
  { area: 'Account security', signal: 'Suspicious login locations, takeover indicators', status: 'needs', how: 'Needs IP addresses at sign-in, available only to a server (Cloud Functions blocking functions).' },
  { area: 'Application security', signal: 'SQL injection, XSS, path traversal, CSRF', status: 'needs', how: 'No SQL is used. Request-level attacks are seen by the host: turn on Vercel Firewall/WAF and route its logs here.' },
  { area: 'Application security', signal: 'Rate-limit violations, unusual API traffic', status: 'needs', how: 'The rate limits live in server.ts (Docker only). Static hosting has no API to limit.' },
  { area: 'Infrastructure', signal: 'Traffic spikes, latency anomalies, error rates', status: 'partial', how: 'Health checks from this browser in Infrastructure. Server-side metrics need Vercel Observability or Cloud Monitoring.' },
];

export const ThreatDetection: React.FC = () => {
  // Live: one listener (50 reads once, then one per new event). Paused: one read of the list.
  const [live, setLive] = useState(true);
  const [feed, setFeed] = useState<{ data: any[] | null; error: unknown; loading: boolean }>({ data: null, error: null, loading: true });
  const loadOnce = () => {
    setFeed(f => ({ ...f, loading: true, error: null }));
    listClientEvents(50).then(data => setFeed({ data, error: null, loading: false }), error => setFeed(f => ({ ...f, error, loading: false })));
  };
  useEffect(() => {
    if (!live) return;
    return subscribeClientEvents(50, data => setFeed({ data, error: null, loading: false }), error => setFeed(f => ({ ...f, error, loading: false })));
  }, [live]);
  const events = { ...feed, reload: loadOnce };
  const kindSev = (k: string) => (k === 'admin_route_denied' ? 'high' : k === 'permission_denied' ? 'medium' : 'low');
  return (
    <>
      <div className="cc-head">
        <div><h2 tabIndex={-1}>Threat detection</h2><p>Live feed of security events and an honest map of which threats Cheskys can see today and what each blind spot needs.</p></div>
        <label className="cc-row muted" style={{ gap: 6 }}><input type="checkbox" checked={live} onChange={e => setLive(e.target.checked)} /> Live updates</label>
      </div>
      <section className="cc-panel" aria-labelledby="thr-feed">
        <h3 id="thr-feed"><Dot s={live ? 'on' : 'na'} live={live} /> Event feed <span className="faint" style={{ fontWeight: 400 }}>(reported by the app, low trust)</span></h3>
        {events.error ? <ErrorNote error={events.error} retry={events.reload} /> : events.loading && !events.data ? <SkeletonRows rows={6} /> : !events.data?.length ? <Empty>No security events reported.</Empty> : (
          <div className="cc-table-wrap"><table className="cc-table"><thead><tr><th>When</th><th>Severity</th><th>Event</th><th>Account</th><th>Page</th><th>Detail</th></tr></thead><tbody>
            {events.data.map((e: any) => <tr key={e.id}><td>{fmtTime(e.at)}</td><td><span className="cc-badge" data-sev={kindSev(e.kind)}>{kindSev(e.kind)}</span></td><td className="mono">{e.kind}</td><td className="mono">{String(e.reporterUid).slice(0, 12)}</td><td className="mono">{e.page}</td><td>{e.detail}</td></tr>)}
          </tbody></table></div>
        )}
      </section>
      <section className="cc-panel" aria-labelledby="thr-cov">
        <h3 id="thr-cov">Detection coverage</h3>
        <div className="cc-table-wrap"><table className="cc-table"><thead><tr><th>Area</th><th>Signal</th><th>Status</th><th>How / what it needs</th></tr></thead><tbody>
          {COVERAGE.map(c => <tr key={c.signal}><td>{c.area}</td><td>{c.signal}</td><td><span className="cc-badge" data-tone={c.status === 'active' ? 'ok' : c.status === 'partial' ? 'info' : 'na'}>{c.status === 'active' ? 'Active' : c.status === 'partial' ? 'Partial' : 'Not connected'}</span></td><td className="muted">{c.how}</td></tr>)}
        </tbody></table></div>
      </section>
      <Unavailable title="Automatic alerting (email or chat)" needs="Alerts need a server process to watch events and send messages. Until then, check this page and the Security center scan." />
    </>
  );
};
