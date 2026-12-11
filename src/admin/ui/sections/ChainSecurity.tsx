import React, { useEffect, useMemo, useState } from 'react';
import { Lock, LockOpen, Search, UserPlus } from 'lucide-react';
import {
  EMPTY_LOCKS, LOCK_ROLES, LOCK_TARGETS, NOTE_MAX, diffLocks, lockTarget, subscribeLocks,
  type LockConfig, type LockKind, type TargetLock,
} from '../../chainLocks';
import { listLockAudit, readGrant, saveGrant, saveLocks } from '../../chainLocksWrite';
import { searchPlayers, type PlayerSummary } from '../../moderation';
import { ROLE_LABELS } from '../../roles';
import { useCC } from '../context';
import { Dot, Empty, ErrorNote, SkeletonRows, Toggle, ago, describeError, fmtTime, useAsync, useConfirm } from '../kit';
import { ChainOverlay } from '../../../components/locks/ChainLock';
import '../../../styles/chain-locks.css';

const KIND_TITLES: Record<LockKind, string> = { section: 'Sections', screen: 'Screens', panel: 'Panels' };
const blank = (): TargetLock => ({ locked: false, roles: [], note: '', lockedAt: null, lockedBy: null });

/**
 * Chain Security Manager: lock parts of the app so only chosen people can open them. Only
 * super admins can save (firestore.rules); others see the current state. Every change is
 * versioned and goes to the audit log with a reason.
 */
const ChainSecurity: React.FC = () => {
  const { actor, role } = useCC();
  const confirm = useConfirm();
  const editable = role === 'super_admin';
  const [cfg, setCfg] = useState<LockConfig>(EMPTY_LOCKS);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<Record<string, TargetLock>>({});
  useEffect(() => subscribeLocks(c => { setCfg(c); setLoaded(true); }), []);
  // A new saved version replaces the draft (it may come from another super admin).
  useEffect(() => { setDraft(structuredClone(cfg.targets)); }, [cfg.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const changes = useMemo(() => diffLocks(cfg.targets, draft), [cfg.targets, draft]);
  const edit = (id: string, patch: Partial<TargetLock>) => setDraft(d => ({ ...d, [id]: { ...(d[id] ?? blank()), ...patch } }));
  const audit = useAsync(listLockAudit, [cfg.version]);
  const lockedCount = Object.values(cfg.targets).filter(t => t.locked).length;

  const save = () => {
    const lockingSection = LOCK_TARGETS.some(t => t.kind === 'section' && draft[t.id]?.locked && !cfg.targets[t.id]?.locked);
    confirm({
      title: 'Save chain locks?',
      impact: 'Players without access see chains on these parts of the app and cannot open them. The game server refuses their requests to the Academy and the leaderboard while those are locked.',
      changes,
      danger: lockingSection,
      typeToConfirm: lockingSection ? 'LOCK' : undefined,
      confirmLabel: 'Save locks',
      requireReason: true,
      run: reason => saveLocks(actor, cfg, draft, reason),
      done: 'Saved. Players see the change within seconds.',
    });
  };

  return (
    <>
      <div className="cc-head">
        <div>
          <h2 tabIndex={-1}>Chain Security Manager</h2>
          <p>Lock a section, screen or panel. Locked items stay in the menus with chains on them. Only super admins, the staff roles you allow, and people you give access can open them. Home, Settings and sign-in can never be locked.</p>
        </div>
        <span className="cc-badge" data-tone={lockedCount ? 'warning' : 'ok'}>
          {lockedCount ? `${lockedCount} locked` : 'Nothing locked'} · version {cfg.version}{cfg.updatedAt ? ` · ${ago(cfg.updatedAt)}` : ''}
        </span>
      </div>
      {!editable && <div className="cc-note" data-tone="warning">You can see the locks; only super admins can change them.</div>}
      <div className="cc-note" data-tone="info">
        The game server enforces locks on the Academy (KÛRO, the shop) and the leaderboard. Screens that run entirely in the browser (bot games, analysis, puzzles) are closed by the app.
      </div>

      {(['section', 'screen', 'panel'] as LockKind[]).map(kind => (
        <section key={kind} className="cc-panel" aria-labelledby={`cl-${kind}`}>
          <h3 id={`cl-${kind}`}>{KIND_TITLES[kind]}</h3>
          {!loaded ? <SkeletonRows rows={4} /> : LOCK_TARGETS.filter(t => t.kind === kind).map(target => {
            const d = draft[target.id] ?? blank();
            const saved = cfg.targets[target.id];
            const dirty = changes.some(c => c.startsWith(`${target.label}:`));
            return (
              <div key={target.id} className="cc-switch-row" data-testid={`lock-row-${target.id}`} data-locked={d.locked ? 'true' : 'false'}>
                <span className="chain-locked" style={{ width: 34, height: 34, borderRadius: 8, display: 'inline-block', background: 'var(--cc-surface-2, rgba(255,255,255,0.05))' }} aria-hidden>
                  {d.locked ? <ChainOverlay view="locked" size="sm" animate={false} /> : <Dot s="on" />}
                </span>
                <div style={{ minWidth: 0 }}>
                  <b>
                    {target.label}{' '}
                    {target.parent && <span className="faint" style={{ fontWeight: 400 }}>in {lockTarget(target.parent)?.label}</span>}{' '}
                    <span className="cc-badge" data-tone={d.locked ? 'off' : 'ok'}>{d.locked ? 'Locked' : 'Open'}</span>
                    {dirty && <span className="cc-badge" data-tone="info">Not saved</span>}
                  </b>
                  <p>{target.impact}</p>
                  {saved?.locked && saved.lockedAt && (
                    <p className="faint" style={{ fontSize: 12 }}>Locked {fmtTime(saved.lockedAt)}{saved.lockedBy ? ` by ${saved.lockedBy === actor.uid ? 'you' : saved.lockedBy}` : ''}</p>
                  )}
                  {d.locked && (
                    <div className="cc-grid" style={{ gap: 8, marginTop: 8 }}>
                      <fieldset className="cc-row" style={{ border: 0, padding: 0, margin: 0, gap: 14 }} disabled={!editable}>
                        <legend className="faint" style={{ fontSize: 12, marginBottom: 4 }}>Staff who can still open it (super admins always can)</legend>
                        {LOCK_ROLES.map(r => (
                          <label key={r} className="cc-row" style={{ gap: 6, fontSize: 13 }}>
                            <input
                              type="checkbox"
                              data-testid={`lock-role-${target.id}-${r}`}
                              checked={d.roles.includes(r)}
                              onChange={e => edit(target.id, { roles: e.target.checked ? [...d.roles, r] : d.roles.filter(x => x !== r) })}
                            />
                            {ROLE_LABELS[r]}
                          </label>
                        ))}
                      </fieldset>
                      <label className="cc-label">Message for players (optional)
                        <input
                          className="cc-input"
                          data-testid={`lock-note-${target.id}`}
                          value={d.note}
                          maxLength={NOTE_MAX}
                          disabled={!editable}
                          placeholder="Back after the update on Friday."
                          onChange={e => edit(target.id, { note: e.target.value })}
                        />
                      </label>
                    </div>
                  )}
                </div>
                <Toggle
                  on={d.locked}
                  label={`${d.locked ? 'Unlock' : 'Lock'} ${target.label}`}
                  disabled={!editable}
                  onChange={next => edit(target.id, next ? { locked: true } : { locked: false })}
                />
              </div>
            );
          })}
        </section>
      ))}

      <div className="cc-row" style={{ position: 'sticky', bottom: 0, padding: '10px 0', background: 'var(--cc-bg, transparent)', zIndex: 1 }}>
        <button type="button" className="cc-btn" data-v="primary" data-testid="locks-save" disabled={!editable || !changes.length} onClick={save}>
          <Lock size={14} /> Review and save{changes.length ? ` (${changes.length})` : ''}
        </button>
        <button type="button" className="cc-btn" data-v="ghost" disabled={!changes.length} onClick={() => setDraft(structuredClone(cfg.targets))}>Discard changes</button>
      </div>

      <Grants editable={editable} />

      <section className="cc-panel" aria-labelledby="cl-audit">
        <h3 id="cl-audit">Recent lock changes</h3>
        {audit.loading && !audit.data ? <SkeletonRows rows={3} /> : audit.error ? <ErrorNote error={audit.error} retry={audit.reload} /> : !audit.data?.length ? (
          <Empty>No lock changes yet.</Empty>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {audit.data.slice(0, 30).map(e => {
              const lines = (e.details as { changes?: string[]; added?: string[]; removed?: string[] } | null) ?? {};
              return (
                <li key={e.id} className="cc-note" data-tone="info" style={{ margin: 0 }}>
                  <b>{e.targetLabel}</b> · {e.actorEmail || e.actorUid} · {fmtTime(e.at)}
                  <div className="faint" style={{ fontSize: 12 }}>Reason: {e.reason || '—'}</div>
                  {lines.changes?.map((c, i) => <div key={i} className="mono" style={{ fontSize: 12 }}>{c}</div>)}
                  {!!lines.added?.length && <div className="mono" style={{ fontSize: 12 }}>Access given: {lines.added.join(', ')}</div>}
                  {!!lines.removed?.length && <div className="mono" style={{ fontSize: 12 }}>Access removed: {lines.removed.join(', ')}</div>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
};

/** Per-person access: find a player and choose which locked targets they may open. */
const Grants: React.FC<{ editable: boolean }> = ({ editable }) => {
  const { actor } = useCC();
  const confirm = useConfirm();
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<PlayerSummary[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [picked, setPicked] = useState<PlayerSummary | null>(null);
  const [before, setBefore] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [loadingGrant, setLoadingGrant] = useState(false);

  const search = async () => {
    setSearching(true); setSearchError('');
    try { setResults(await searchPlayers(term)); } catch (e) { setSearchError(describeError(e)); } finally { setSearching(false); }
  };
  const pick = async (p: PlayerSummary) => {
    setPicked(p); setLoadingGrant(true);
    try { const g = await readGrant(p.uid); setBefore(g); setChosen(g); } catch (e) { setSearchError(describeError(e)); } finally { setLoadingGrant(false); }
  };
  const dirty = picked && (chosen.length !== before.length || chosen.some(c => !before.includes(c)));

  return (
    <section className="cc-panel" aria-labelledby="cl-grants">
      <h3 id="cl-grants"><UserPlus size={16} /> Give one person access</h3>
      <p className="muted" style={{ marginTop: 0 }}>People you give access can open the chosen items while they are locked. Access is kept if you unlock and lock again.</p>
      <form className="cc-row" onSubmit={e => { e.preventDefault(); if (term.trim()) search(); }}>
        <input className="cc-input" value={term} onChange={e => setTerm(e.target.value)} placeholder="Name, email or user id" aria-label="Find a player" data-testid="grant-search" style={{ flex: 1 }} />
        <button type="submit" className="cc-btn" disabled={!term.trim() || searching}><Search size={14} /> {searching ? 'Searching…' : 'Find'}</button>
      </form>
      {searchError && <div className="cc-note" data-tone="danger" role="alert">{searchError}</div>}
      {results && !picked && (
        results.length === 0 ? <Empty>No players found.</Empty> : (
          <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'grid', gap: 6 }}>
            {results.slice(0, 10).map(p => (
              <li key={p.uid}>
                <button type="button" className="cc-btn" data-v="ghost" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={() => pick(p)} data-testid={`grant-pick-${p.uid}`}>
                  <b>{p.displayName}</b>&nbsp;<span className="faint mono" style={{ fontSize: 12 }}>{p.email || p.uid}</span>
                </button>
              </li>
            ))}
          </ul>
        )
      )}
      {picked && (
        <div style={{ marginTop: 12 }}>
          <div className="cc-row" style={{ justifyContent: 'space-between' }}>
            <b>{picked.displayName} <span className="faint mono" style={{ fontSize: 12 }}>{picked.uid}</span></b>
            <button type="button" className="cc-btn" data-v="ghost" onClick={() => { setPicked(null); setBefore([]); setChosen([]); }}>Choose someone else</button>
          </div>
          {loadingGrant ? <SkeletonRows rows={3} /> : (
            <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: '8px 0', display: 'grid', gap: 6, gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
              <legend className="sr-only">Items {picked.displayName} may open while locked</legend>
              {LOCK_TARGETS.map(t => (
                <label key={t.id} className="cc-row" style={{ gap: 6, fontSize: 13 }}>
                  <input type="checkbox" data-testid={`grant-target-${t.id}`} checked={chosen.includes(t.id)}
                    onChange={e => setChosen(c => (e.target.checked ? [...c, t.id] : c.filter(x => x !== t.id)))} />
                  {chosen.includes(t.id) ? <LockOpen size={13} /> : <Lock size={13} />} {t.label}
                </label>
              ))}
            </fieldset>
          )}
          <button type="button" className="cc-btn" data-v="primary" data-testid="grant-save" disabled={!editable || !dirty} onClick={() => confirm({
            title: `Change access for ${picked.displayName}?`,
            impact: chosen.length ? `${picked.displayName} can open these items while they are locked.` : `${picked.displayName} loses all locked-item access.`,
            changes: [
              ...chosen.filter(c => !before.includes(c)).map(c => `+ ${lockTarget(c)?.label ?? c}`),
              ...before.filter(c => !chosen.includes(c)).map(c => `− ${lockTarget(c)?.label ?? c}`),
            ],
            confirmLabel: 'Save access',
            requireReason: true,
            run: async reason => { await saveGrant(actor, picked.uid, picked.displayName, before, chosen, reason); setBefore(chosen); },
            done: 'Access saved.',
          })}>Save access</button>
        </div>
      )}
    </section>
  );
};

export default ChainSecurity;
