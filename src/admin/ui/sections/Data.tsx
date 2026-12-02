import React, { useRef, useState } from 'react';
import { Download, FileCheck2, Upload } from 'lucide-react';
import {
  countRecords, downloadFile, EXPORT_READ_CAP, EXPORTS, listExportJobs, runExport, verifyExportFile,
  type ExportCategory, type ExportFormat, type ExportResult,
} from '../../exports';
import { diffConfig, parsePlatformConfig, stripMeta, validateConfigBody, type ConfigBody } from '../../platformConfig';
import { listConfigHistory, savePlatformConfig } from '../../platformConfigWrite';
import { useCC } from '../context';
import { Empty, ErrorNote, fmtBytes, fmtTime, SkeletonRows, Unavailable, useAsync, useConfirm, describeError } from '../kit';

export const DataExports: React.FC = () => {
  const { actor } = useCC();
  const confirm = useConfirm();
  const [cat, setCat] = useState<ExportCategory>('matches');
  const [format, setFormat] = useState<ExportFormat>('csv');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [progress, setProgress] = useState<{ scanned: number; total: number } | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const jobs = useAsync(() => listExportJobs(30), []);
  const abort = useRef<AbortController | null>(null);
  const def = EXPORTS.find(e => e.id === cat)!;

  const start = async () => {
    setError(null); setResult(null);
    let total = 0;
    try { total = await countRecords(def); } catch (e) { setError(e); return; }
    confirm({
      title: `Export ${def.label.toLowerCase()}?`, confirmLabel: 'Start export', requireReason: true,
      impact: <>Reads {Math.min(total, EXPORT_READ_CAP).toLocaleString()} of {total.toLocaleString()} records{total > EXPORT_READ_CAP ? ` (capped at ${EXPORT_READ_CAP.toLocaleString()})` : ''} with your access, about {Math.ceil(Math.min(total, EXPORT_READ_CAP) / 100000 * 6) / 100} USD of Firestore reads. {def.description} The file is created in this browser; only its checksum and size are recorded.</>,
      changes: [`Format: ${format.toUpperCase()}`, `Dates: ${from || 'any'} → ${to || 'any'}${def.dateField ? ` (field ${def.dateField})` : ''}`],
      run: async reason => {
        abort.current = new AbortController();
        setProgress({ scanned: 0, total: Math.min(total, EXPORT_READ_CAP) });
        try {
          const r = await runExport(actor, def, { format, from: from ? new Date(from) : null, to: to ? new Date(`${to}T23:59:59.999`) : null, reason },
            scanned => setProgress({ scanned, total: Math.min(total, EXPORT_READ_CAP) }), abort.current.signal);
          setResult(r);
          downloadFile(r.fileName, r.content, r.mime);
          jobs.reload();
        } finally { setProgress(null); }
      },
      done: 'Export ready. The download started.',
    });
  };

  return (
    <>
      <div className="cc-head">
        <div><h2 tabIndex={-1}>Data & exports</h2><p>Exports run with your own access, which the rules check. Secrets are removed and emails masked before the file is written. Every export is recorded with its SHA-256 checksum.</p></div>
      </div>
      <section className="cc-panel" aria-labelledby="ex-new">
        <h3 id="ex-new">New export</h3>
        <div className="cc-grid cc-grid-4">
          <label className="cc-label">Data<select className="cc-select" value={cat} onChange={e => setCat(e.target.value as ExportCategory)}>{EXPORTS.map(e => <option key={e.id} value={e.id}>{e.label}</option>)}</select></label>
          <label className="cc-label">Format<select className="cc-select" value={format} onChange={e => setFormat(e.target.value as ExportFormat)}><option value="csv">CSV</option><option value="json">JSON</option></select></label>
          <label className="cc-label">From<input className="cc-input" type="date" value={from} onChange={e => setFrom(e.target.value)} disabled={!def.dateField} /></label>
          <label className="cc-label">To<input className="cc-input" type="date" value={to} onChange={e => setTo(e.target.value)} disabled={!def.dateField} /></label>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>{def.description}</p>
        {progress && (
          <div className="cc-stack" aria-live="polite">
            <div className="cc-progress" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.scanned}><i style={{ transform: `scaleX(${progress.total ? progress.scanned / progress.total : 0})` }} /></div>
            <div className="cc-row"><span className="muted">{progress.scanned.toLocaleString()} of {progress.total.toLocaleString()} read</span><button type="button" className="cc-btn" data-size="sm" onClick={() => abort.current?.abort()}>Cancel</button></div>
          </div>
        )}
        {error ? <ErrorNote error={error} /> : null}
        {result && <div className="cc-note" data-tone="info"><b>{result.fileName}</b> · {result.rows.toLocaleString()} rows · {fmtBytes(result.bytes)} · SHA-256 <span className="mono">{result.sha256}</span>
          <button type="button" className="cc-btn" data-size="sm" style={{ marginLeft: 8 }} onClick={() => downloadFile(result.fileName, result.content, result.mime)}>Download again</button></div>}
        <div className="cc-row" style={{ marginTop: 10 }}><button type="button" className="cc-btn" data-v="primary" onClick={start} disabled={!!progress}><Download size={14} /> Export…</button></div>
      </section>
      <VerifyFile />
      <section className="cc-panel" aria-labelledby="ex-hist">
        <h3 id="ex-hist">Export history</h3>
        {jobs.error ? <ErrorNote error={jobs.error} retry={jobs.reload} /> : jobs.loading && !jobs.data ? <SkeletonRows /> : !jobs.data?.length ? <Empty>No exports yet.</Empty> : (
          <div className="cc-table-wrap"><table className="cc-table"><thead><tr><th>When</th><th>Data</th><th>Rows</th><th>Size</th><th>By</th><th>Checksum</th></tr></thead><tbody>
            {jobs.data.map(j => <tr key={j.id}><td>{fmtTime(j.createdAt)}</td><td>{EXPORTS.find(e => e.id === j.category)?.label ?? j.category} ({j.format}){j.truncated ? ' · capped' : ''}</td><td>{j.rows.toLocaleString()}</td><td>{fmtBytes(j.bytes)}</td><td>{j.createdByEmail}</td><td className="mono" title={j.sha256}>{j.sha256.slice(0, 16)}…</td></tr>)}
          </tbody></table></div>
        )}
        <p className="faint" style={{ fontSize: 12, marginBottom: 0 }}>Download links: files are generated in your browser and are not stored on a server, so there is nothing to expire. Keep exported files somewhere safe; they contain player data.</p>
      </section>
      <Unavailable title="SQL backup format" needs="Chesskys uses Firestore, not a SQL database, so there is no SQL dump. JSON exports carry the same records." />
    </>
  );
};

const VerifyFile: React.FC = () => {
  const [state, setState] = useState<{ name: string; sha: string; ok: boolean; info: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <section className="cc-panel" aria-labelledby="ex-verify">
      <h3 id="ex-verify"><FileCheck2 size={14} /> Verify an export file</h3>
      <p className="muted" style={{ marginTop: 0 }}>Checks that a file is exactly as exported (its SHA-256 matches a recorded export).</p>
      <input type="file" accept=".csv,.json,text/csv,application/json" aria-label="File to verify" onChange={async e => {
        const f = e.target.files?.[0]; if (!f) return;
        setBusy(true);
        try {
          const text = await f.text();
          const { sha256, job } = await verifyExportFile(text);
          setState({ name: f.name, sha: sha256, ok: !!job, info: job ? `Matches the export of ${fmtTime(job.createdAt)} by ${job.createdByEmail} (${job.rows} rows).` : 'No recorded export has this checksum: the file was changed or did not come from here.' });
        } catch (err) { setState({ name: f.name, sha: '', ok: false, info: describeError(err) }); } finally { setBusy(false); }
      }} />
      {busy && <SkeletonRows rows={1} />}
      {state && <div className="cc-note" data-tone={state.ok ? 'info' : 'danger'} style={{ marginTop: 10 }} role="status"><b>{state.ok ? 'Verified' : 'Not verified'}</b>: {state.name}. {state.info} {state.sha && <div className="mono">{state.sha}</div>}</div>}
    </section>
  );
};

/** Backups: configuration restore points and verified restore from an export file. */
export const Backups: React.FC = () => {
  const { actor, platform, go } = useCC();
  const confirm = useConfirm();
  const history = useAsync(() => listConfigHistory(10), [platform.version]);
  const [candidate, setCandidate] = useState<{ file: string; sha: string; verified: string | null; versions: { version: number; body: ConfigBody }[] } | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [error, setError] = useState('');

  const load = async (f: File) => {
    setError(''); setCandidate(null); setPick(null);
    try {
      const text = await f.text();
      const json = JSON.parse(text);
      if (json?.category !== 'config' || !Array.isArray(json.rows)) throw new Error('This is not a configuration backup. Export "Configuration history (backup)" as JSON first.');
      const { sha256, job } = await verifyExportFile(text);
      const versions = json.rows.map((r: any) => ({ version: Number(r.version), body: stripMeta(parsePlatformConfig({ ...r.config, version: Number(r.version) })) }))
        .filter((v: any) => Number.isFinite(v.version)).sort((a: any, b: any) => b.version - a.version);
      setCandidate({ file: f.name, sha: sha256, verified: job ? `exported ${fmtTime(job.createdAt)} by ${job.createdByEmail}` : null, versions });
    } catch (e: any) { setError(e?.message || describeError(e)); }
  };

  const chosen = candidate?.versions.find(v => v.version === pick) ?? null;
  const problems = chosen ? validateConfigBody(chosen.body) : [];

  return (
    <>
      <div className="cc-head">
        <div><h2 tabIndex={-1}>Backups</h2><p>Platform configuration is versioned on every save; any version is a restore point. Backup files can be restored only if their checksum matches a recorded export, and a restore never touches player data.</p></div>
      </div>
      <div className="cc-grid cc-grid-2">
        <section className="cc-panel" aria-labelledby="bk-points">
          <h3 id="bk-points">Restore points</h3>
          {history.error ? <ErrorNote error={history.error} /> : history.loading && !history.data ? <SkeletonRows /> : !history.data?.length ? <Empty>No versions saved yet.</Empty> : (
            <ul style={{ margin: 0, paddingLeft: 18 }}>{history.data.map(v => <li key={v.version}>v{v.version} · {fmtTime(v.savedAt)} · {v.savedByEmail || v.savedBy}</li>)}</ul>
          )}
          <div className="cc-row" style={{ marginTop: 10 }}>
            <button type="button" className="cc-btn" onClick={() => go('configuration')}>Roll back to a version…</button>
            <button type="button" className="cc-btn" onClick={() => go('data')}>Create a backup file (export)…</button>
          </div>
        </section>
        <section className="cc-panel" aria-labelledby="bk-restore">
          <h3 id="bk-restore"><Upload size={14} /> Restore from a backup file</h3>
          <input type="file" accept=".json,application/json" aria-label="Backup file" onChange={e => { const f = e.target.files?.[0]; if (f) void load(f); }} />
          {error && <div className="cc-note" data-tone="danger" role="alert" style={{ marginTop: 8 }}>{error}</div>}
          {candidate && (
            <div className="cc-stack" style={{ marginTop: 10 }}>
              <div className="cc-note" data-tone={candidate.verified ? 'info' : 'danger'}>
                {candidate.verified ? <>Verified: {candidate.file} ({candidate.verified}).</> : <>Not verified: {candidate.file} does not match any recorded export, so it cannot be restored.</>}
                <div className="mono">{candidate.sha}</div>
              </div>
              {candidate.verified && (
                <>
                  <label className="cc-label">Version to restore
                    <select className="cc-select" value={pick ?? ''} onChange={e => setPick(Number(e.target.value))}>
                      <option value="" disabled>Choose…</option>
                      {candidate.versions.map(v => <option key={v.version} value={v.version}>v{v.version}</option>)}
                    </select>
                  </label>
                  {chosen && (problems.length ? <div className="cc-note" data-tone="danger">{problems.join(' ')}</div> : (
                    <button type="button" className="cc-btn" data-v="primary" onClick={() => confirm({
                      title: `Restore configuration v${chosen.version} from the backup?`, confirmLabel: 'Restore', requireReason: true,
                      changes: diffConfig(stripMeta(platform), chosen.body),
                      impact: `Saves it as version ${platform.version + 1}. Only platform settings change; no player data is touched.`,
                      run: r => savePlatformConfig(actor, platform, chosen.body, { reason: r, action: `backup.restore.v${chosen.version}`, category: 'backup' }),
                      done: 'Configuration restored from backup.',
                    })}>Review and restore…</button>
                  ))}
                </>
              )}
            </div>
          )}
          {!candidate && <p className="faint" style={{ fontSize: 12 }}>Recovery testing: export, then restore the same file here and compare the shown changes (none expected).</p>}
        </section>
      </div>
      <Unavailable title="Scheduled full database backups" needs="Firestore managed exports (all collections, on a schedule, restorable into a separate database) need the Blaze plan, a Cloud Storage bucket and a scheduled job. Steps are in docs/developer-command-center.md. Restores should always go to a test database first, never straight over production." />
    </>
  );
};
