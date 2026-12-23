import React, { useEffect, useMemo, useState } from 'react';
import { History, RotateCcw } from 'lucide-react';
import {
  diffConfig, MODES, PANELS, stripMeta, SWITCHES, validateConfigBody,
  type AnnouncementTone, type ConfigBody,
} from '../../platformConfig';
import { listConfigHistory, savePlatformConfig, type ConfigVersion } from '../../platformConfigWrite';
import type { Actor } from '../../audit';
import { MAINTENANCE_OFF, setMaintenance, subscribeMaintenance, type MaintenanceInfo } from '../../../system/maintenance';
import { can } from '../../roles';
import { useCC } from '../context';
import { Dot, Empty, ErrorNote, fmtTime, Json, SkeletonRows, Toggle, Unavailable, useAsync, useConfirm, ago } from '../kit';

export const saveMaintenance = (actor: Actor, before: MaintenanceInfo, next: { enabled: boolean; message: string; endsAt: string | null }, reason: string) =>
  setMaintenance(next, actor, reason, before);

const Controls: React.FC = () => {
  const { platform, actor, role, platformLoaded, params } = useCC();
  const confirm = useConfirm();
  const editable = can(role, 'platform');
  const body = stripMeta(platform);
  const [maint, setMaint] = useState<MaintenanceInfo>(MAINTENANCE_OFF);
  const [maintMsg, setMaintMsg] = useState('');
  const [maintEnd, setMaintEnd] = useState('');
  const [ann, setAnn] = useState({ text: platform.announcement.text, tone: platform.announcement.tone as AnnouncementTone });
  useEffect(() => subscribeMaintenance(setMaint), []);
  // Only when the announcement itself changes: any other save used to wipe the text being typed.
  useEffect(() => { setAnn({ text: platform.announcement.text, tone: platform.announcement.tone }); }, [platform.announcement.text, platform.announcement.tone]);
  useEffect(() => { if (params.focus === 'maintenance') document.getElementById('cc-maint')?.scrollIntoView({ behavior: 'smooth' }); }, [params.focus]);

  const change = (next: ConfigBody, title: string, impact: React.ReactNode, critical: boolean, action: string) => {
    const changes = diffConfig(body, next);
    confirm({
      title, impact, changes, danger: critical, confirmLabel: 'Apply change', requireReason: true,
      typeToConfirm: critical ? 'CONFIRM' : undefined,
      run: reason => savePlatformConfig(actor, platform, next, { reason, action }),
      done: 'Saved. Players see the change within seconds.',
    });
  };

  return (
    <>
      <div className="cc-head">
        <div>
          <h2 tabIndex={-1}>Global controls</h2>
          <p>Server switches are enforced by the database rules, so they also stop modified or old app versions. Panels and modes hide parts of the app; their data is kept. Every change is versioned and can be rolled back in Configuration.</p>
        </div>
        <span className="cc-badge" data-tone="info">Version {platform.version}{platform.updatedAt ? ` · ${ago(platform.updatedAt)}` : ''}</span>
      </div>
      {!editable && <div className="cc-note" data-tone="warning">You can see these settings; only developers can change them.</div>}

      <section className="cc-panel" aria-labelledby="gc-switches">
        <h3 id="gc-switches">Services (enforced on the server)</h3>
        {!platformLoaded ? <SkeletonRows rows={6} /> : SWITCHES.map(s => {
          const on = platform.switches[s.id];
          return (
            <div key={s.id} className="cc-switch-row">
              <Dot s={on ? 'on' : 'off'} />
              <div>
                <b>{s.label} {s.critical && <span className="cc-badge" data-sev="high">Critical</span>} <span className="cc-badge" data-tone={on ? 'ok' : 'off'}>{on ? 'On' : 'Off'}</span></b>
                <p>{s.impact}</p>
                <p className="faint" style={{ fontSize: 12 }}>Last configuration change: {platform.updatedAt ? `${fmtTime(platform.updatedAt)} by ${platform.updatedBy === actor.uid ? 'you' : platform.updatedBy}` : 'never (defaults)'}</p>
              </div>
              <Toggle on={on} label={`${s.label} ${on ? 'on' : 'off'}`} disabled={!editable}
                onChange={next => change({ ...body, switches: { ...body.switches, [s.id]: next } }, `${next ? 'Turn on' : 'Turn off'} ${s.label.toLowerCase()}?`,
                  next ? 'Players can use it again as soon as this is saved.' : s.impact, s.critical && !next, `switch.${s.id}.${next ? 'on' : 'off'}`)} />
            </div>
          );
        })}
      </section>

      <section id="cc-maint" className="cc-panel" aria-labelledby="gc-maint" data-tone={maint.enabled ? 'warning' : undefined}>
        <h3 id="gc-maint"><Dot s={maint.enabled ? 'warning' : 'on'} live={maint.enabled} /> Maintenance mode <span className="cc-badge" data-tone={maint.enabled ? 'off' : 'ok'}>{maint.enabled ? 'On' : 'Off'}</span></h3>
        <p className="muted" style={{ marginTop: 0 }}>Players see the maintenance screen instead of the app. Staff keep full access. The end time is shown only if you set one.</p>
        {maint.enabled && maint.message && <div className="cc-note" data-tone="warning">Current message: {maint.message}</div>}
        <div className="cc-grid cc-grid-2" style={{ marginTop: 10 }}>
          <label className="cc-label">Message for players
            <input className="cc-input" value={maintMsg} onChange={e => setMaintMsg(e.target.value)} maxLength={500} placeholder="We are upgrading the servers." disabled={!editable} />
          </label>
          <label className="cc-label">Expected end (optional)
            <input className="cc-input" type="datetime-local" value={maintEnd} onChange={e => setMaintEnd(e.target.value)} disabled={!editable} />
          </label>
        </div>
        <div className="cc-row" style={{ marginTop: 12 }}>
          <button type="button" className="cc-btn" data-v="danger" disabled={!editable} onClick={() => {
            const end = maintEnd ? new Date(maintEnd) : null;
            confirm({
              title: 'Turn on maintenance mode?', danger: true, confirmLabel: 'Turn on', requireReason: true, typeToConfirm: 'MAINTENANCE',
              impact: 'Every player who is not staff immediately sees the maintenance screen. Games in progress are interrupted on their screens (their data is kept).',
              run: async reason => {
                if (end && !(end.getTime() > Date.now())) throw Object.assign(new Error('The end time must be in the future.'), { code: 'invalid' });
                await saveMaintenance(actor, maint, { enabled: true, message: maintMsg, endsAt: end ? end.toISOString() : null }, reason);
              },
              done: 'Maintenance mode is on.',
            });
          }}>Turn on…</button>
          <button type="button" className="cc-btn" disabled={!editable || !maint.enabled} onClick={() => confirm({
            title: 'Turn off maintenance mode?', confirmLabel: 'Turn off', requireReason: true, impact: 'Players get the app back immediately.',
            run: reason => saveMaintenance(actor, maint, { enabled: false, message: '', endsAt: null }, reason), done: 'Maintenance mode is off.',
          })}>Turn off…</button>
        </div>
      </section>

      <section className="cc-panel" aria-labelledby="gc-ann">
        <h3 id="gc-ann">Global announcement {platform.announcement.active && <span className="cc-badge" data-tone="info">Showing</span>}</h3>
        <p className="muted" style={{ marginTop: 0 }}>A banner at the top of the app for every visitor.</p>
        <div className="cc-grid cc-stack-sm" style={{ gridTemplateColumns: 'minmax(0,1fr) 160px' }}>
          <input className="cc-input" value={ann.text} maxLength={500} onChange={e => setAnn(a => ({ ...a, text: e.target.value }))} placeholder="Tournament starts Saturday 18:00 UTC" disabled={!editable} aria-label="Announcement text" />
          <select className="cc-select" value={ann.tone} onChange={e => setAnn(a => ({ ...a, tone: e.target.value as AnnouncementTone }))} disabled={!editable} aria-label="Announcement style">
            <option value="info">Information</option><option value="warning">Warning</option><option value="critical">Critical</option>
          </select>
        </div>
        <div className="cc-row" style={{ marginTop: 10 }}>
          <button type="button" className="cc-btn" data-v="primary" disabled={!editable || ann.text.trim().length < 3}
            onClick={() => change({ ...body, announcement: { text: ann.text.trim(), tone: ann.tone, active: true } }, 'Publish announcement?', 'Every visitor sees this banner until you remove it.', false, 'announcement.publish')}>Publish</button>
          <button type="button" className="cc-btn" disabled={!editable || !platform.announcement.active}
            onClick={() => change({ ...body, announcement: { ...body.announcement, active: false } }, 'Remove the announcement?', 'The banner disappears for everyone.', false, 'announcement.remove')}>Remove</button>
        </div>
      </section>

      <div className="cc-grid cc-grid-2">
        <section className="cc-panel" aria-labelledby="gc-panels">
          <h3 id="gc-panels">Panels</h3>
          {PANELS.map(p => (
            <div key={p.id} className="cc-switch-row">
              <Dot s={platform.panels[p.id] ? 'on' : 'off'} />
              <div><b>{p.label}</b><p>{p.impact}</p></div>
              <Toggle on={platform.panels[p.id]} label={`${p.label} panel`} disabled={!editable}
                onChange={next => change({ ...body, panels: { ...body.panels, [p.id]: next } }, `${next ? 'Show' : 'Hide'} ${p.label}?`, p.impact, false, `panel.${p.id}.${next ? 'on' : 'off'}`)} />
            </div>
          ))}
        </section>
        <section className="cc-panel" aria-labelledby="gc-modes">
          <h3 id="gc-modes">Game modes</h3>
          {MODES.map(m => (
            <div key={m.id} className="cc-switch-row">
              <Dot s={platform.modes[m.id] ? 'on' : 'off'} />
              <div><b>{m.label}</b><p>{m.impact}</p></div>
              <Toggle on={platform.modes[m.id]} label={`${m.label} mode`} disabled={!editable}
                onChange={next => change({ ...body, modes: { ...body.modes, [m.id]: next } }, `${next ? 'Turn on' : 'Turn off'} ${m.label}?`, m.impact, false, `mode.${m.id}.${next ? 'on' : 'off'}`)} />
            </div>
          ))}
          <p className="faint" style={{ fontSize: 12, marginBottom: 0 }}>Panels and modes run in the player's browser (bots, puzzles and analysis do not use the server), so hiding them is a product switch, not a security control.</p>
        </section>
      </div>

      <div className="cc-grid cc-grid-2">
        <Unavailable title="Maximum concurrent users" needs="Firestore cannot count or cap open connections from the rules. A cap needs a server in front of the database (Cloud Functions or a Vercel function issuing short-lived access) — see docs/developer-command-center.md." />
        <Unavailable title="Rating, tournament and time-control parameters" needs="These are fixed in the app code today (rating step limit ±64 per game in firestore.rules, time controls in the game screens). Making them configurable means moving them into this configuration and reading them in the game code; not done yet so nothing pretends to work." />
      </div>
    </>
  );
};

export default Controls;

/** Configuration: validated JSON, version history, diff and rollback. */
export const Configuration: React.FC = () => {
  const { platform, actor } = useCC();
  const confirm = useConfirm();
  const [text, setText] = useState(() => JSON.stringify(stripMeta(platform), null, 2));
  const [dirty, setDirty] = useState(false);
  const history = useAsync(() => listConfigHistory(50), [platform.version]);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => { if (!dirty) setText(JSON.stringify(stripMeta(platform), null, 2)); }, [platform.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const parsed = useMemo(() => { try { return { value: JSON.parse(text) as ConfigBody, error: '' }; } catch (e: any) { return { value: null, error: e.message as string }; } }, [text]);
  const problems = parsed.value ? validateConfigBody(parsed.value) : [parsed.error ? `Not valid JSON: ${parsed.error}` : ''];
  const complete = parsed.value && ['switches', 'panels', 'modes', 'announcement', 'limits', 'security'].every(k => k in (parsed.value as object));
  const changes = parsed.value && !problems.length && complete ? diffConfig(stripMeta(platform), parsed.value) : [];

  const rollback = (v: ConfigVersion) => {
    const ch = diffConfig(stripMeta(platform), v.body);
    confirm({
      title: `Roll back to version ${v.version}?`, confirmLabel: 'Roll back', requireReason: true, changes: ch.length ? ch : ['No differences from the current configuration.'],
      impact: `Saves version ${platform.version + 1} with the settings of version ${v.version}. Nothing is deleted; you can roll forward the same way.`,
      run: reason => savePlatformConfig(actor, platform, v.body, { reason, action: `config.rollback.v${v.version}` }), done: `Rolled back to version ${v.version}.`,
    });
  };

  return (
    <>
      <div className="cc-head">
        <div>
          <h2 tabIndex={-1}>Configuration</h2>
          <p>The full platform configuration as validated JSON. Saving creates a new version; every version is kept for rollback. Secrets and environment variables are never stored or shown here.</p>
        </div>
      </div>
      <div className="cc-grid cc-stack-sm" style={{ alignItems: 'start', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)' }}>
        <section className="cc-panel" aria-labelledby="cfg-edit">
          <h3 id="cfg-edit">Editor <span className="cc-spacer" /><span className="cc-badge" data-tone="info">Current v{platform.version}</span></h3>
          <textarea className="cc-textarea code" value={text} onChange={e => { setText(e.target.value); setDirty(true); }} spellCheck={false} aria-label="Configuration JSON" />
          <div style={{ marginTop: 10 }} aria-live="polite">
            {problems.filter(Boolean).length > 0
              ? <div className="cc-note" data-tone="danger"><b>Validator:</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{problems.filter(Boolean).map(p => <li key={p}>{p}</li>)}</ul></div>
              : !complete ? <div className="cc-note" data-tone="warning">Include every section (switches, panels, modes, announcement, limits, security).</div>
              : changes.length ? <div className="cc-note" data-tone="info"><b>{changes.length} change{changes.length > 1 ? 's' : ''}:</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{changes.map(c => <li key={c}>{c}</li>)}</ul></div>
              : <div className="cc-note">Valid. No changes from the current version.</div>}
          </div>
          <div className="cc-row" style={{ marginTop: 10 }}>
            <button type="button" className="cc-btn" data-v="primary" disabled={!!problems.filter(Boolean).length || !complete || !changes.length}
              onClick={() => confirm({ title: 'Save configuration?', confirmLabel: 'Save new version', requireReason: true, changes,
                impact: `Saves version ${platform.version + 1}. Players see the change within seconds.`,
                run: async reason => { await savePlatformConfig(actor, platform, parsed.value!, { reason, action: 'config.edit' }); setDirty(false); }, done: 'Configuration saved.' })}>Save…</button>
            <button type="button" className="cc-btn" data-v="ghost" onClick={() => { setText(JSON.stringify(stripMeta(platform), null, 2)); setDirty(false); }}>Reset to current</button>
          </div>
        </section>
        <section className="cc-panel" aria-labelledby="cfg-hist">
          <h3 id="cfg-hist"><History size={14} /> Version history</h3>
          {history.error ? <ErrorNote error={history.error} retry={history.reload} /> : history.loading && !history.data ? <SkeletonRows /> : !history.data?.length ? <Empty>No saved versions yet. The defaults (everything on) are in use.</Empty> : (
            <div className="cc-stack">
              {history.data.map(v => (
                <div key={v.version} style={{ borderTop: '1px solid var(--cc-line)', paddingTop: 10 }}>
                  <div className="cc-row">
                    <b>v{v.version}</b>{v.emergencyActive && <span className="cc-badge" data-sev="critical">Emergency</span>}
                    {v.version === platform.version && <span className="cc-badge" data-tone="ok">Current</span>}
                    <span className="faint" style={{ fontSize: 12 }}>{fmtTime(v.savedAt)} · {v.savedByEmail || v.savedBy}</span>
                    <span className="cc-spacer" style={{ flex: 1 }} />
                    <button type="button" className="cc-btn" data-size="sm" data-v="ghost" onClick={() => setOpen(open === v.version ? null : v.version)} aria-expanded={open === v.version}>Details</button>
                    {v.version !== platform.version && <button type="button" className="cc-btn" data-size="sm" onClick={() => rollback(v)}><RotateCcw size={12} /> Roll back</button>}
                  </div>
                  {v.reason && <div className="muted" style={{ fontSize: 13 }}>“{v.reason}”</div>}
                  {v.changes.length > 0 && <ul className="faint" style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 12 }}>{v.changes.slice(0, 4).map(c => <li key={c}>{c}</li>)}{v.changes.length > 4 && <li>…and {v.changes.length - 4} more</li>}</ul>}
                  {open === v.version && <div style={{ marginTop: 8 }}><Json value={v.body} /></div>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
};
