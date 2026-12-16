import React, { useState } from 'react';
import { Search, ShieldAlert, LogOut as LogOutIcon, StickyNote, Eye } from 'lucide-react';
import {
  addNote, applySanction, decideAppeal, getInvestigation, getPlayer, liftRestriction, LIMIT_SCOPES, listModerationEvents,
  listPlayerMatches, listPlayerReports, revokeSessions, searchPlayers, setInvestigation,
  type LimitScope, type PlayerSummary, type SanctionType,
} from '../../moderation';
import { listStaff, setStaffRole, getStaffDocRole, type GrantRole } from '../../staff';
import { DEVELOPER_EMAILS, SKY_EMAILS, emailIn } from '../../../config/privilegedAccounts';
import { listAudit } from '../../audit';
import { displayRoleOf } from '../../profileRules';
import { loadPlayerProfile, savePlayerProfile, profileChanges, profileProblem, PROFILE_LIMITS, TITLE_OPTIONS, type PlayerProfileFields } from '../../playerProfile';
import { ensureRecentSignIn } from '../../reauth';
import { can } from '../../roles';
import { CATEGORY_LABELS, restrictionStatus, formatRemaining, type RestrictionCategory } from '../../../system/restrictions';
import { useCC } from '../context';
import { ago, Empty, ErrorNote, fmtNum, fmtTime, Json, SkeletonRows, useAsync, useConfirm, describeError } from '../kit';

const DURATIONS: { label: string; ms: number | null }[] = [
  { label: '1 hour', ms: 3600e3 }, { label: '24 hours', ms: 86400e3 }, { label: '3 days', ms: 3 * 86400e3 }, { label: '7 days', ms: 7 * 86400e3 },
  { label: '30 days', ms: 30 * 86400e3 }, { label: 'Custom (days)', ms: -1 }, { label: 'No end date', ms: null },
];

const STATUS_TEXT: Record<string, string> = { none: 'Good standing', warning: 'Warned', suspended: 'Suspended', banned: 'Banned', limited: 'Limited' };

const UsersSection: React.FC = () => {
  const { params, go, role } = useCC();
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<PlayerSummary[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const selected = params.uid || '';

  const run = async (t = term) => {
    if (!t.trim()) return;
    setSearching(true); setError(null);
    try { setResults(await searchPlayers(t)); } catch (e) { setError(e); } finally { setSearching(false); }
  };

  return (
    <>
      <div className="cc-head">
        <div>
          <h2 tabIndex={-1}>Users</h2>
          <p>Search by display name (starts with, case-sensitive), exact email, or user id. Passwords and sign-in tokens are never stored in Cheskys and are not shown.</p>
        </div>
      </div>
      <form className="cc-row" onSubmit={e => { e.preventDefault(); void run(); }} role="search">
        <input className="cc-input" style={{ flex: 1, minWidth: 220 }} value={term} onChange={e => setTerm(e.target.value)} placeholder="Name, email or user id" aria-label="Search players" />
        <button type="submit" className="cc-btn" data-v="primary" disabled={searching || !term.trim()}><Search size={14} /> {searching ? 'Searching…' : 'Search'}</button>
      </form>
      {error ? <ErrorNote error={error} /> : null}
      <div className="cc-grid cc-stack-sm" style={{ alignItems: 'start', gridTemplateColumns: selected ? 'minmax(0, 0.9fr) minmax(0, 1.6fr)' : 'minmax(0, 1fr)' }}>
        <section className="cc-panel" aria-label="Results">
          {searching ? <SkeletonRows /> : results === null ? <Empty>Search for a player to see their account.</Empty> : !results.length ? <Empty>No players match “{term}”.</Empty> : (
            <div className="cc-table-wrap"><table className="cc-table">
              <thead><tr><th>Player</th><th>Rating</th><th>Status</th></tr></thead>
              <tbody>{results.map(p => {
                const st = restrictionStatus(p.restriction);
                return (
                  <tr key={p.uid} data-click="true" aria-selected={p.uid === selected} tabIndex={0}
                    onClick={() => go('users', { uid: p.uid })} onKeyDown={e => { if (e.key === 'Enter') go('users', { uid: p.uid }); }}>
                    <td><b>{p.displayName}</b><div className="faint mono">{p.uid}</div></td>
                    <td>{fmtNum(p.elo)}</td>
                    <td><span className="cc-badge" data-tone={st.kind === 'none' ? 'ok' : st.kind === 'warning' ? 'info' : 'off'}>{STATUS_TEXT[st.kind]}</span></td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </section>
        {selected && <PlayerDetail uid={selected} />}
      </div>
      {can(role, 'staff') && <StaffRoles />}
    </>
  );
};

const PlayerDetail: React.FC<{ uid: string }> = ({ uid }) => {
  const { role, actor } = useCC();
  const confirm = useConfirm();
  const player = useAsync(() => getPlayer(uid), [uid]);
  const events = useAsync(() => listModerationEvents(uid), [uid]);
  const matches = useAsync(() => listPlayerMatches(uid), [uid]);
  const reports = useAsync(() => listPlayerReports(uid), [uid]);
  const investigation = useAsync(() => getInvestigation(uid), [uid]);
  const audit = useAsync(() => (can(role, 'audit_all') ? listAudit({}, 100).then(p => p.entries.filter(e => e.target === `users/${uid}`)) : Promise.resolve([])), [uid, role]);
  const [tab, setTab] = useState<'history' | 'matches' | 'reports' | 'audit'>('history');
  const [type, setType] = useState<SanctionType>('warning');
  const [category, setCategory] = useState<RestrictionCategory>('fair-play');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [dur, setDur] = useState(3);
  const [customDays, setCustomDays] = useState('14');
  const [scopes, setScopes] = useState<LimitScope[]>(['chat']);
  const [internal, setInternal] = useState('');
  const refresh = () => { player.reload(); events.reload(); investigation.reload(); audit.reload(); };

  if (player.loading && !player.data) return <section className="cc-panel"><SkeletonRows rows={8} /></section>;
  if (player.error) return <section className="cc-panel"><ErrorNote error={player.error} retry={player.reload} /></section>;
  const p = player.data;
  if (!p) return <section className="cc-panel"><Empty>No player with id {uid}.</Empty></section>;

  const st = restrictionStatus(p.restriction);
  const canSanction = can(role, 'sanction');
  const isMod = role === 'moderator';
  const allowedTypes: SanctionType[] = isMod ? ['warning', 'limit'] : ['warning', 'limit', 'suspension', 'ban'];
  const durMs = DURATIONS[dur].ms === -1 ? Math.max(1, Number(customDays) || 0) * 86400e3 : DURATIONS[dur].ms;
  const pendingAppeal = p.restrictionAppeal && p.restriction && !(p.restriction as any).appeal;

  const sanction = () => {
    const noEnd = type !== 'warning' && durMs === null;
    confirm({
      title: `${type === 'ban' ? (noEnd ? 'Permanently ban' : 'Ban') : type === 'suspension' ? 'Suspend' : type === 'limit' ? 'Limit' : 'Warn'} ${p.displayName}?`,
      danger: type === 'ban' || type === 'suspension',
      typeToConfirm: type === 'ban' ? 'BAN' : undefined,
      confirmLabel: type === 'warning' ? 'Send warning' : 'Apply',
      impact: <>
        {type === 'ban' && 'The account can no longer play online, chat or send requests, and sees the ban screen with your reason. '}
        {type === 'suspension' && 'Online play, chat and friend requests stop until the end date; the player can still use offline features. '}
        {type === 'limit' && `Only ${scopes.map(s => LIMIT_SCOPES.find(x => x.id === s)?.label.toLowerCase()).join(', ')} ${scopes.length > 1 ? 'are' : 'is'} blocked. `}
        {type === 'warning' && 'The player sees a warning banner and must acknowledge it. Nothing is blocked. '}
        {type !== 'warning' && (durMs === null ? 'No end date: it stays until lifted or appealed.' : `Ends automatically after ${formatRemaining(durMs)}.`)}
        {' '}The database rules enforce it, and the player can appeal.
      </>,
      changes: [`Reason shown to the player: “${reason.trim()}”`, `Category: ${CATEGORY_LABELS[category]}`, ...(note.trim() ? ['Internal note saved (staff only)'] : [])],
      run: async () => { await applySanction(actor, p, { type, category, reason, durationMs: type === 'warning' ? null : durMs, scopes: type === 'limit' ? scopes : undefined, note }); setReason(''); setNote(''); refresh(); },
      done: `${STATUS_TEXT[type === 'suspension' ? 'suspended' : type === 'ban' ? 'banned' : type === 'limit' ? 'limited' : 'warning']}: ${p.displayName}`,
    });
  };

  const historyRows = events.data ?? [];

  return (
    <section className="cc-panel cc-stack" aria-labelledby="pd-name">
      <div className="cc-row" style={{ alignItems: 'flex-start' }}>
        {p.photoURL ? <img src={p.photoURL} alt="" width={48} height={48} style={{ borderRadius: 10, objectFit: 'cover' }} referrerPolicy="no-referrer" /> : <div className="cc-brand-mark" style={{ width: 48, height: 48 }}>{p.displayName.slice(0, 1)}</div>}
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 id="pd-name" style={{ margin: 0, fontSize: 18 }}>{p.displayName}</h3>
          <div className="faint mono">{p.uid}</div>
          <div className="muted" style={{ fontSize: 13 }}>{p.email ? p.email.replace(/^(.).*@/, '$1***@') : 'No email on profile'} · Joined {fmtTime(p.createdAt)} · Last seen {p.lastSeen ? ago(new Date(p.lastSeen)) : '—'}</div>
        </div>
        <span className="cc-badge" data-tone={st.kind === 'none' ? 'ok' : st.kind === 'warning' ? 'info' : 'off'}>{STATUS_TEXT[st.kind]}</span>
      </div>

      <div className="cc-grid cc-grid-4">
        <div className="cc-stat"><span>Rating</span><b style={{ fontSize: 20 }}>{fmtNum(p.elo)}</b></div>
        <div className="cc-stat"><span>Games</span><b style={{ fontSize: 20 }}>{fmtNum(p.gamesPlayed)}</b></div>
        <div className="cc-stat"><span>Wins / losses</span><b style={{ fontSize: 20 }}>{fmtNum(p.wins)} / {fmtNum(p.losses)}</b></div>
        <div className="cc-stat"><span>Title</span><b style={{ fontSize: 16 }}>{p.role === 'owner' ? 'owner' : displayRoleOf(p.role)}</b></div>
      </div>

      {p.restriction && st.kind !== 'none' && (
        <div className="cc-note" data-tone={st.kind === 'warning' ? 'info' : 'danger'}>
          <b>{STATUS_TEXT[st.kind]}</b> — {p.restriction.reason} ({CATEGORY_LABELS[p.restriction.category] ?? p.restriction.category})
          {(p.restriction as any).scopes && <> · limits: {(p.restriction as any).scopes.join(', ')}</>}
          <br />Since {fmtTime(st.issuedAt)} · {st.expiresAt ? `ends ${fmtTime(st.expiresAt)} (${formatRemaining(st.expiresAt - Date.now())} left)` : 'no end date'}
          {(p.restriction as any).appeal && <> · appeal {(p.restriction as any).appeal.status}</>}
        </div>
      )}
      {p.restriction && st.kind === 'none' && <div className="cc-note">A past restriction is on record but no longer in force (expired or lifted on appeal).</div>}
      {investigation.data?.status === 'open' && <div className="cc-note" data-tone="warning"><Eye size={14} /> Under investigation: {investigation.data.note || 'no note'}</div>}
      {p.sessionsRevokedAt && <div className="cc-note">Sessions ended {fmtTime(p.sessionsRevokedAt)}. Writes from sessions started before that are refused.</div>}

      {pendingAppeal && (canSanction || isMod) && (
        <div className="cc-note" data-tone="warning">
          <b>Appeal waiting</b> ({fmtTime(new Date(p.restrictionAppeal!.submittedAt))}): “{p.restrictionAppeal!.message}”
          <div className="cc-row" style={{ marginTop: 8 }}>
            <input className="cc-input" style={{ flex: 1 }} value={internal} onChange={e => setInternal(e.target.value)} placeholder="Note to the player (optional)" aria-label="Appeal decision note" />
            <button type="button" className="cc-btn" data-v="primary" onClick={() => confirm({ title: 'Accept the appeal?', confirmLabel: 'Accept and lift', impact: 'The restriction stops immediately. The decision is kept in the history.', run: () => decideAppeal(actor, p, 'accepted', internal).then(refresh), done: 'Appeal accepted.' })}>Accept</button>
            <button type="button" className="cc-btn" onClick={() => confirm({ title: 'Reject the appeal?', confirmLabel: 'Reject', impact: 'The restriction stays as it is. The player sees that the appeal was reviewed.', run: () => decideAppeal(actor, p, 'rejected', internal).then(refresh), done: 'Appeal rejected.' })}>Reject</button>
          </div>
        </div>
      )}

      <div className="cc-panel" style={{ background: 'var(--cc-panel-2)' }}>
        <div className="cc-panel-title"><ShieldAlert size={14} /> Enforcement</div>
        <div className="cc-grid cc-grid-3">
          <label className="cc-label">Action
            <select className="cc-select" value={type} onChange={e => setType(e.target.value as SanctionType)}>
              {allowedTypes.map(t => <option key={t} value={t}>{t === 'warning' ? 'Warning' : t === 'limit' ? 'Restrict features' : t === 'suspension' ? 'Temporary suspension' : 'Ban'}</option>)}
            </select>
          </label>
          <label className="cc-label">Category
            <select className="cc-select" value={category} onChange={e => setCategory(e.target.value as RestrictionCategory)}>
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="cc-label">Duration
            <select className="cc-select" value={dur} onChange={e => setDur(Number(e.target.value))} disabled={type === 'warning'}>
              {DURATIONS.filter(d => !(isMod && d.ms === null)).map(d => <option key={d.label} value={DURATIONS.indexOf(d)}>{d.label}</option>)}
            </select>
          </label>
        </div>
        {DURATIONS[dur].ms === -1 && type !== 'warning' && (
          <label className="cc-label" style={{ marginTop: 8, maxWidth: 200 }}>Days<input className="cc-input" type="number" min={1} max={3650} value={customDays} onChange={e => setCustomDays(e.target.value)} /></label>
        )}
        {type === 'limit' && (
          <fieldset className="cc-row" style={{ border: 0, padding: 0, margin: '10px 0 0' }}>
            <legend className="faint" style={{ fontSize: 12, marginBottom: 4 }}>Block</legend>
            {LIMIT_SCOPES.filter(s => !isMod || s.id === 'chat').map(s => (
              <label key={s.id} className="cc-row" style={{ gap: 6 }}>
                <input type="checkbox" checked={scopes.includes(s.id)} onChange={e => setScopes(x => e.target.checked ? [...x, s.id] : x.filter(y => y !== s.id))} /> {s.label}
              </label>
            ))}
          </fieldset>
        )}
        <div className="cc-grid cc-grid-2" style={{ marginTop: 10 }}>
          <label className="cc-label">Reason shown to the player<textarea className="cc-textarea" rows={2} value={reason} onChange={e => setReason(e.target.value)} maxLength={300} /></label>
          <label className="cc-label">Internal note (staff only)<textarea className="cc-textarea" rows={2} value={note} onChange={e => setNote(e.target.value)} maxLength={2000} /></label>
        </div>
        <div className="cc-row" style={{ marginTop: 10 }}>
          <button type="button" className="cc-btn" data-v={type === 'ban' || type === 'suspension' ? 'danger' : 'primary'} disabled={reason.trim().length < 5 || (type === 'limit' && !scopes.length)} onClick={sanction}>Review and apply…</button>
          {st.kind !== 'none' && (!isMod || st.kind === 'warning' || st.kind === 'limited') && (
            <button type="button" className="cc-btn" onClick={() => confirm({ title: `Lift the restriction on ${p.displayName}?`, confirmLabel: 'Lift now', requireReason: true, impact: 'Everything is available to the player again immediately. The history keeps the record.', run: r => liftRestriction(actor, p, r).then(refresh), done: 'Restriction lifted.' })}>Lift restriction (unban)…</button>
          )}
        </div>
      </div>

      <div className="cc-row">
        <button type="button" className="cc-btn" onClick={() => confirm({ title: 'Add an internal note', confirmLabel: 'Save note', requireReason: true, impact: 'Visible to staff only, in this player\'s history. The note is the reason text below.', run: r => addNote(actor, p, r).then(refresh), done: 'Note saved.' })}><StickyNote size={14} /> Add note…</button>
        {can(role, 'investigate') && (
          <button type="button" className="cc-btn" onClick={() => confirm({ title: investigation.data?.status === 'open' ? 'Close the investigation?' : 'Place under investigation?', confirmLabel: investigation.data?.status === 'open' ? 'Close' : 'Open investigation', requireReason: true, impact: 'Marks the account for staff attention. Nothing changes for the player.', run: r => setInvestigation(actor, p, investigation.data?.status !== 'open', r).then(refresh), done: 'Investigation updated.' })}><Eye size={14} /> {investigation.data?.status === 'open' ? 'Close investigation…' : 'Investigate…'}</button>
        )}
        {can(role, 'sessions') && (
          <button type="button" className="cc-btn" data-v="danger" onClick={() => confirm({
            title: `End all sessions of ${p.displayName}?`, danger: true, confirmLabel: 'End sessions', requireReason: true, typeToConfirm: 'LOGOUT',
            impact: 'From now on the database refuses every write from this account\'s existing sessions, and the app signs the player out within minutes. They can sign in again (use a ban to keep them out).',
            note: 'This needs a sign-in within the last 15 minutes; you may be asked to confirm your Google account.',
            run: async r => { await ensureRecentSignIn(); await revokeSessions(actor, p, r); refresh(); }, done: 'Sessions ended.',
          })}><LogOutIcon size={14} /> Force logout / end sessions…</button>
        )}
      </div>

      {can(role, 'platform') && <ProfileCard uid={p.uid} displayName={p.displayName} onSaved={refresh} />}

      <div>
        <div className="cc-row" role="tablist" aria-label="Player records" style={{ borderBottom: '1px solid var(--cc-line)', paddingBottom: 6 }}>
          {(['history', 'matches', 'reports', ...(can(role, 'audit_all') ? ['audit'] : [])] as const).map(t => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className="cc-btn" data-size="sm" data-v={tab === t ? 'primary' : 'ghost'} onClick={() => setTab(t as any)}>
              {t === 'history' ? `Moderation history (${historyRows.length})` : t === 'matches' ? 'Match history' : t === 'reports' ? 'Reports' : 'Audit entries'}
            </button>
          ))}
        </div>
        <div role="tabpanel" style={{ marginTop: 10 }}>
          {tab === 'history' && (events.error ? <ErrorNote error={events.error} retry={events.reload} /> : events.loading && !events.data ? <SkeletonRows /> : !historyRows.length ? <Empty>No moderation history. This includes ban, unban and appeal records.</Empty> : (
            <div className="cc-table-wrap"><table className="cc-table"><thead><tr><th>When</th><th>Action</th><th>By</th><th>Details</th></tr></thead><tbody>
              {historyRows.map(ev => <tr key={ev.id}><td>{fmtTime(ev.at)}</td><td className="mono">{ev.action}</td><td>{ev.actorEmail || ev.actorUid}</td><td>{ev.reason || ''}{ev.note ? <div className="faint">Note: {ev.note}</div> : null}</td></tr>)}
            </tbody></table></div>
          ))}
          {tab === 'matches' && (matches.error ? <ErrorNote error={matches.error} /> : matches.loading && !matches.data ? <SkeletonRows /> : !matches.data?.length ? <Empty>No online games found. Bot games are stored on the player's device only.</Empty> : (
            <div className="cc-table-wrap"><table className="cc-table"><thead><tr><th>When</th><th>White</th><th>Black</th><th>Result</th></tr></thead><tbody>
              {matches.data.map(m => <tr key={m.id}><td>{fmtTime(m.createdAt)}</td><td>{m.white}</td><td>{m.black}</td><td>{m.winner === 'draw' ? 'Draw' : m.winner ? `${m.winner === m.color ? 'Won' : 'Lost'}` : m.status}</td></tr>)}
            </tbody></table></div>
          ))}
          {tab === 'reports' && (reports.loading && !reports.data ? <SkeletonRows /> : !reports.data?.length ? <Empty>No reports or feedback from this player.</Empty> : (
            <ul style={{ margin: 0, paddingLeft: 18 }}>{reports.data.map(r => <li key={r.id}>{r.title} · {r.status} · {fmtTime(r.createdAt)}</li>)}</ul>
          ))}
          {tab === 'audit' && (audit.loading && !audit.data ? <SkeletonRows /> : !audit.data?.length ? <Empty>No audit entries about this player in the latest 100.</Empty> : (
            <div className="cc-stack">{audit.data.map(a => <details key={a.id}><summary>{fmtTime(a.at)} · <span className="mono">{a.action}</span> · {a.actorEmail}</summary><Json value={{ reason: a.reason, before: a.before, after: a.after }} /></details>)}</div>
          ))}
        </div>
      </div>
    </section>
  );
};


/** Title, badge, status, rating and respect: developers and owners only, audited with a reason. */
const ProfileCard: React.FC<{ uid: string; displayName: string; onSaved: () => void }> = ({ uid, displayName, onSaved }) => {
  const { actor } = useCC();
  const confirm = useConfirm();
  const loaded = useAsync(() => loadPlayerProfile(uid), [uid]);
  const [form, setForm] = useState<PlayerProfileFields | null>(null);
  const base = loaded.data;
  const f = form ?? base;
  if (loaded.error) return <ErrorNote error={loaded.error} retry={loaded.reload} />;
  if (!base || !f) return loaded.loading ? <SkeletonRows rows={3} /> : null;
  if (base.isOwner) return <div className="cc-note" data-tone="info">Owner account: its title, badge and stats are fixed and cannot be edited here.</div>;

  const set = <K extends keyof PlayerProfileFields>(k: K, v: PlayerProfileFields[K]) => setForm({ ...f, [k]: v });
  const changes = profileChanges(base, f);
  const problem = profileProblem(f);
  const changed = Object.keys(changes).length > 0;
  const L = PROFILE_LIMITS;

  return (
    <div data-card="profile" role="group" aria-labelledby={`prof-${uid}`} style={{ borderTop: '1px solid var(--cc-line)', paddingTop: 14 }}>
      <h3 id={`prof-${uid}`} style={{ marginTop: 0 }}>Profile</h3>
      <p className="muted" style={{ marginTop: 0 }}>What other players see. A title is a badge only: staff powers are granted under Staff roles below.</p>
      {base.staleTitle && <div className="cc-note" data-tone="warning" style={{ marginBottom: 10 }}>This profile still stores an old “{base.staleTitle}” title. It gives no powers and shows as {base.role}. Saving this form resets it.</div>}
      <div className="cc-grid cc-grid-2">
        <label className="cc-label">Title
          <select className="cc-select" value={f.role} onChange={e => set('role', e.target.value as PlayerProfileFields['role'])}>
            {TITLE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="cc-label">Badge number (1–9 VIP, 10+ players)
          <input className="cc-input" type="number" inputMode="numeric" min={L.badgeMin} max={L.badgeMax} value={f.badgeNumber} onChange={e => set('badgeNumber', Number(e.target.value))} />
        </label>
        <label className="cc-label">Badge text
          <input className="cc-input" value={f.customBadge} maxLength={L.customBadge} onChange={e => set('customBadge', e.target.value)} placeholder="Optional" />
        </label>
        <label className="cc-label">Status
          <input className="cc-input" value={f.customStatus} maxLength={L.customStatus} onChange={e => set('customStatus', e.target.value)} placeholder="Optional" />
        </label>
        <label className="cc-label">Rating
          <input className="cc-input" type="number" inputMode="numeric" min={L.eloMin} max={L.eloMax} value={f.elo} onChange={e => set('elo', Number(e.target.value))} />
        </label>
        <label className="cc-label">Respect
          <input className="cc-input" type="number" inputMode="numeric" min={L.respectMin} max={L.respectMax} value={f.respectPoints} onChange={e => set('respectPoints', Number(e.target.value))} />
        </label>
      </div>
      {problem && changed && <div className="cc-note" data-tone="danger" role="alert" style={{ marginTop: 8 }}>{problem}</div>}
      <div className="cc-row" style={{ marginTop: 10 }}>
        <button type="button" className="cc-btn" data-v="primary" disabled={!changed || !!problem} onClick={() => confirm({
          title: `Save ${displayName}'s profile?`, confirmLabel: 'Save profile', requireReason: true,
          impact: ('elo' in changes || 'respectPoints' in changes) ? 'Changing rating or respect affects the leaderboard and matchmaking. Every change is in the audit log.' : 'Other players see the new title and badge right away.',
          changes: Object.entries(changes).map(([k, v]) => `${k}: ${String((base as any)[k] ?? '—')} → ${String(v === '' ? '—' : v)}`),
          run: async r => { await savePlayerProfile(actor, { uid, displayName }, base, f, r); setForm(null); loaded.reload(); onSaved(); },
          done: 'Profile saved.',
        })}>Review and save…</button>
        {changed && <button type="button" className="cc-btn" data-v="ghost" onClick={() => setForm(null)}>Undo changes</button>}
      </div>
    </div>
  );
};

const ROLE_TEXT: Record<GrantRole, string> = { developer: 'Developer (super admin)', admin: 'Administrator', moderator: 'Moderator', none: 'No role' };

const StaffRoles: React.FC = () => {
  const { actor } = useCC();
  const confirm = useConfirm();
  const staff = useAsync(listStaff, []);
  const [uid, setUid] = useState('');
  const [grant, setGrant] = useState<GrantRole>('moderator');
  const [lookupError, setLookupError] = useState('');

  // Developer is full authority, so only the founders grant or remove it (the rules
  // enforce the same). Founders are fixed and never get a staff document.
  const actorIsFounder = emailIn([...DEVELOPER_EMAILS, ...SKY_EMAILS], actor?.email);

  const change = async (target: { uid: string; displayName: string }, role: GrantRole) => {
    const previous = (await getStaffDocRole(target.uid)) as GrantRole | null;
    if ((role === 'developer' || previous === 'developer') && !actorIsFounder) {
      setLookupError('Only the owners can grant or remove the Developer role.');
      return;
    }
    confirm({
      title: role === 'none' ? `Remove ${target.displayName}'s staff role?` : `Make ${target.displayName} ${ROLE_TEXT[role].toLowerCase()}?`,
      danger: role === 'developer', typeToConfirm: role === 'developer' ? 'GRANT' : undefined, confirmLabel: 'Save role', requireReason: true,
      impact: role === 'developer' ? 'Developers have full platform authority: switches, emergency controls, exports, roles and sessions.'
        : role === 'admin' ? 'Administrators can warn, suspend, ban and lift restrictions, and decide appeals. No platform settings or exports.'
        : role === 'moderator' ? 'Moderators can read reports, warn players and limit chat.' : 'The account loses staff access immediately.',
      note: 'Changing roles needs a sign-in within the last 15 minutes; you may be asked to confirm your Google account.',
      run: async r => { await ensureRecentSignIn(); await setStaffRole(actor, target, role, r, previous); staff.reload(); },
      done: 'Role saved.',
    });
  };

  return (
    <section className="cc-panel" aria-labelledby="staff-h">
      <h3 id="staff-h">Staff roles</h3>
      <p className="muted" style={{ marginTop: 0 }}>Founders are fixed in the security rules. Everyone else gets a role here. Every change is audited.</p>
      {staff.error ? <ErrorNote error={staff.error} retry={staff.reload} /> : staff.loading && !staff.data ? <SkeletonRows rows={3} /> : !staff.data?.length ? <Empty>No staff roles granted yet.</Empty> : (
        <div className="cc-table-wrap"><table className="cc-table"><thead><tr><th>Member</th><th>Role</th><th>Since</th><th /></tr></thead><tbody>
          {staff.data.map(m => <tr key={m.uid}><td>{m.displayName}<div className="faint mono">{m.uid}</div></td><td>{ROLE_TEXT[m.role]}</td><td>{fmtTime(m.grantedAt)}</td>
            <td>{m.role === 'developer' && !actorIsFounder ? <span className="faint">Owners only</span> : <button type="button" className="cc-btn" data-size="sm" onClick={() => change({ uid: m.uid, displayName: m.displayName }, 'none')}>Remove</button>}</td></tr>)}
        </tbody></table></div>
      )}
      <form className="cc-row" style={{ marginTop: 12 }} onSubmit={async e => {
        e.preventDefault(); setLookupError('');
        try {
          const p = await getPlayer(uid.trim());
          if (!p) { setLookupError('No player with that id. Copy the id from the Users search.'); return; }
          if (p.role === 'owner') { setLookupError('That is an owner account. Owners always have full access and cannot be given a staff role.'); return; }
          await change({ uid: p.uid, displayName: p.displayName }, grant);
        } catch (err) { setLookupError(describeError(err)); }
      }}>
        <input className="cc-input" style={{ flex: 1, minWidth: 200 }} value={uid} onChange={e => setUid(e.target.value)} placeholder="User id" aria-label="User id for staff role" />
        <select className="cc-select" style={{ width: 220 }} value={grant} onChange={e => setGrant(e.target.value as GrantRole)} aria-label="Role">
          <option value="moderator">Moderator</option><option value="admin">Administrator</option>{actorIsFounder && <option value="developer">Developer (super admin)</option>}
        </select>
        <button type="submit" className="cc-btn" data-v="primary" disabled={!uid.trim()}>Grant…</button>
      </form>
      {lookupError && <div className="cc-note" data-tone="danger" role="alert" style={{ marginTop: 8 }}>{lookupError}</div>}
    </section>
  );
};

export default UsersSection;
