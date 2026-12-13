import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
// Counts follow each collection: games, queue and rooms may be kept in Postgres (MATCH_STORE).
import { collection, getCountFromServer, isLivePath } from '../../../services/liveDb';
import { db } from '../../../utils/firebase';
import { BUILD_INFO, loadCounts, probeApi, probeAuth, probeFirestore, probeStatic, runProbes, type ProbeResult } from '../../probes';
import { validateConfigBody, stripMeta } from '../../platformConfig';
import { useCC } from '../context';
import { Dot, ErrorNote, fmtNum, fmtTime, SkeletonRows, Sparkline, Unavailable, useAsync, useVisibleInterval } from '../kit';
import { statusLabel } from './Overview';

/** Keeps the last N probe results per service for the trend lines (this session only). */
function useProbeHistory(run: () => Promise<ProbeResult[]>, every: number) {
  const [history, setHistory] = useState<Record<string, ProbeResult[]>>({});
  const [latest, setLatest] = useState<ProbeResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const tick = async () => {
    setBusy(true);
    try {
      const r = await run();
      if (!alive.current) return;
      setLatest(r);
      setHistory(h => { const n = { ...h }; for (const p of r) n[p.id] = [...(n[p.id] ?? []), p].slice(-40); return n; });
    } finally { if (alive.current) setBusy(false); }
  };
  useEffect(() => { alive.current = true; void tick(); return () => { alive.current = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useVisibleInterval(() => { void tick(); }, every);
  return { latest, history, busy, tick };
}

const ProbeTable: React.FC<{ latest: ProbeResult[] | null; history: Record<string, ProbeResult[]> }> = ({ latest, history }) => (
  !latest ? <SkeletonRows rows={4} /> : (
    <div className="cc-table-wrap"><table className="cc-table">
      <thead><tr><th>Service</th><th>Status</th><th>Latency</th><th style={{ width: '30%' }}>Trend (this session)</th><th>Detail</th></tr></thead>
      <tbody>{latest.map(p => {
        const h = history[p.id] ?? [];
        const vals = h.map(x => x.latencyMs).filter((x): x is number => x !== null);
        const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
        return (
          <tr key={p.id}>
            <td><Dot s={p.status === 'not_deployed' ? 'na' : p.status} live={p.status === 'healthy'} /> {p.label}</td>
            <td><span className="cc-badge" data-tone={p.status === 'healthy' ? 'ok' : p.status === 'not_deployed' ? 'na' : 'off'}>{statusLabel[p.status]}</span></td>
            <td className="mono">{p.latencyMs !== null ? `${p.latencyMs} ms` : '—'}{avg !== null && <div className="faint">avg {avg} ms</div>}</td>
            <td>{vals.length > 1 ? <Sparkline values={vals} label={`${p.label} latency trend`} /> : <span className="faint">collecting…</span>}</td>
            <td className="muted">{p.detail}</td>
          </tr>
        );
      })}</tbody>
    </table></div>
  )
);

export const Infrastructure: React.FC = () => {
  const { latest, history, busy, tick } = useProbeHistory(runProbes, 30_000);
  const counts = useAsync(loadCounts, []);
  return (
    <>
      <div className="cc-head">
        <div><h2 tabIndex={-1}>Infrastructure</h2><p>Real round trips from this browser to each service every 30 seconds while this tab is visible. Slow above 800 ms. Trends cover this session only.</p></div>
        <button type="button" className="cc-btn" onClick={() => void tick()} disabled={busy}><RefreshCw size={14} /> Check now</button>
      </div>
      <ProbeTable latest={latest} history={history} />
      <div className="cc-grid cc-grid-4">
        <div className="cc-panel cc-stat"><span>Online now</span><b>{counts.data ? fmtNum(counts.data.onlineNow) : '—'}</b><small>Presence in the last 2 min</small></div>
        <div className="cc-panel cc-stat"><span>Concurrent online games</span><b>{counts.data ? fmtNum(counts.data.activeMatches) : '—'}</b></div>
        <div className="cc-panel cc-stat"><span>Matchmaking queue</span><b>{counts.data ? fmtNum(counts.data.waitingInQueue) : '—'}</b><small>Players waiting</small></div>
        <div className="cc-panel cc-stat"><span>Deployed version</span><b className="mono" style={{ fontSize: 14 }}>{BUILD_INFO.commit}</b><small>{BUILD_INFO.builtAt ? `Built ${fmtTime(new Date(BUILD_INFO.builtAt))}` : BUILD_INFO.mode}</small></div>
      </div>
      {counts.error ? <ErrorNote error={counts.error} retry={counts.reload} /> : null}
      <section className="cc-panel" aria-labelledby="inf-map">
        <h3 id="inf-map">Service dependency map</h3>
        <pre className="cc-pre" aria-label="Service dependencies">{`Player's browser
 ├─ Static hosting (Vercel) ── index.html, app code, boot.js
 ├─ Firebase Auth ──────────── Google sign-in, ID tokens
 ├─ Firestore ──────────────── profiles, games, chat, configuration
 │    └─ firestore.rules ──── every permission, switch and restriction
 ├─ Game API (server.ts) ───── Docker deployment only: fair-play review, rate limits, AI coach
 └─ Bots, puzzles, analysis ─ run inside the browser (no server)`}</pre>
      </section>
      <div className="cc-grid cc-grid-2">
        <Unavailable title="CPU, memory and storage" needs="Static hosting and Firestore are managed services, so there is no server of ours to measure. Vercel Observability (hosting) and Google Cloud Monitoring (Firestore, Blaze plan) provide these." />
        <Unavailable title="WebSocket connections and background jobs" needs="Cheskys has no WebSocket server or job queue: realtime updates use Firestore listeners, and there are no background workers to monitor. Listener counts are visible in Cloud Monitoring." />
      </div>
    </>
  );
};

const ENDPOINTS = [
  ['GET', '/api/health', 'Server health'], ['POST', '/api/chess/validate-move', 'Move validation'], ['POST', '/api/auth/session-login', 'Session cookie'],
  ['GET', '/api/leaderboard', 'Leaderboard'], ['GET', '/api/fairplay/review', 'Fair-play review queue'], ['POST', '/api/chat/sanitize', 'Chat filter'],
  ['POST', '/api/ai/coach', 'AI coach'], ['POST', '/api/gemini/recap', 'Game recap'],
];

export const ApiMonitor: React.FC = () => {
  const run = async () => Promise.all([probeApi(), probeFirestore(), probeAuth(), probeStatic()]);
  const { latest, history, busy, tick } = useProbeHistory(run, 30_000);
  const api = latest?.find(p => p.id === 'api');
  return (
    <>
      <div className="cc-head">
        <div><h2 tabIndex={-1}>API monitor</h2><p>Response time and errors of the services the app calls, measured from this browser.</p></div>
        <button type="button" className="cc-btn" onClick={() => void tick()} disabled={busy}><RefreshCw size={14} /> Check now</button>
      </div>
      <ProbeTable latest={latest} history={history} />
      <section className="cc-panel" aria-labelledby="api-ep">
        <h3 id="api-ep">Game API endpoints (server.ts)</h3>
        {api?.status === 'not_deployed' && <div className="cc-note" data-tone="warning" style={{ marginBottom: 10 }}>No API server answers on this host. These endpoints exist only when Cheskys runs with the Docker deployment; on static hosting, features that call them fall back or are unavailable.</div>}
        <div className="cc-table-wrap"><table className="cc-table"><thead><tr><th>Method</th><th>Path</th><th>Purpose</th></tr></thead><tbody>
          {ENDPOINTS.map(([m, p, d]) => <tr key={p}><td className="mono">{m}</td><td className="mono">{p}</td><td>{d}</td></tr>)}
        </tbody></table></div>
      </section>
      <Unavailable title="Per-endpoint error rates and latency percentiles" needs="Needs request logs from the server. With the Docker deployment, ship its logs to a monitoring service; on Vercel, use Observability." />
    </>
  );
};

const COLLECTIONS = ['users', 'online_matches', 'matchmaking_queue', 'rooms', 'tournaments', 'feedbacks', 'admin_audit', 'moderation_events', 'security_events', 'config_history', 'export_jobs', 'incidents', 'staff'];

export const DatabaseSection: React.FC = () => {
  const { platform } = useCC();
  const [counts, setCounts] = useState<Record<string, number | null> | null>(null);
  const [busy, setBusy] = useState(false);
  const { latest, history, tick } = useProbeHistory(async () => [await probeFirestore()], 30_000);
  const load = async () => {
    setBusy(true);
    const entries = await Promise.all(COLLECTIONS.map(async c => { try { return [c, (await getCountFromServer(collection(db, c))).data().count] as const; } catch { return [c, null] as const; } }));
    setCounts(Object.fromEntries(entries)); setBusy(false);
  };
  const problems = validateConfigBody(stripMeta(platform));
  return (
    <>
      <div className="cc-head">
        <div><h2 tabIndex={-1}>Database</h2><p>Firestore health and size. Counts are aggregation queries (one read per 1,000 documents), loaded on request.</p></div>
        <button type="button" className="cc-btn" onClick={() => { void tick(); void load(); }} disabled={busy}><RefreshCw size={14} /> {counts ? 'Refresh' : 'Count documents'}</button>
      </div>
      <ProbeTable latest={latest} history={history} />
      <section className="cc-panel" aria-labelledby="db-col">
        <h3 id="db-col">Collections</h3>
        {busy && !counts ? <SkeletonRows rows={6} /> : !counts ? <p className="muted" style={{ margin: 0 }}>Press “Count documents” to load sizes.</p> : (
          <div className="cc-table-wrap"><table className="cc-table"><thead><tr><th>Collection</th><th>Documents</th></tr></thead><tbody>
            {COLLECTIONS.map(c => <tr key={c}><td className="mono">{c}{isLivePath(c) && <span className="faint"> · Postgres</span>}</td><td>{counts[c] === null ? <span className="faint">not readable with your role</span> : fmtNum(counts[c])}</td></tr>)}
          </tbody></table></div>
        )}
      </section>
      <div className="cc-grid cc-grid-2">
        <section className="cc-panel" aria-labelledby="db-val">
          <h3 id="db-val">Configuration validator</h3>
          {problems.length ? <div className="cc-note" data-tone="danger">{problems.join(' ')}</div> : <p style={{ margin: 0 }}><Dot s="on" /> &nbsp;Live configuration v{platform.version} is valid.</p>}
        </section>
        <section className="cc-panel" aria-labelledby="db-mig">
          <h3 id="db-mig">Schema and migrations</h3>
          <p className="muted" style={{ margin: 0 }}>Firestore has no schema migrations. Structure is enforced by firestore.rules and indexes by firestore.indexes.json, both deployed by the “Deploy Firestore rules” workflow on every merge to main. Configuration schema version: v{platform.version}.</p>
        </section>
      </div>
      <Unavailable title="Connection counts, cache statistics, slow queries" needs="Firestore does not expose these to clients. Google Cloud Monitoring and Query Insights (Blaze plan) show them." />
    </>
  );
};
