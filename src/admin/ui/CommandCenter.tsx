import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AlertOctagon, Archive, Database, FileClock, Gauge, LayoutDashboard, Radar, Search, Server, Settings2,
  Shield, SlidersHorizontal, UserCog, Users, Download, LogOut, Link2, ShoppingBag, FileText, Scale,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { can, ROLE_LABELS, type StaffRole } from '../roles';
import { DEFAULT_PLATFORM, subscribePlatform, type PlatformConfig } from '../platformConfig';
import { searchPlayers, type PlayerSummary } from '../moderation';
import { homeHref } from '../../system/routes';
import { CCContext, SECTIONS, type SectionId } from './context';
import { brandUrl } from '../../brand/Brand';
import { ConfirmProvider, ToastProvider, Dot } from './kit';

const Overview = lazy(() => import('./sections/Overview'));
const Controls = lazy(() => import('./sections/Controls'));
const UsersSection = lazy(() => import('./sections/Users'));
const Moderation = lazy(() => import('./sections/Moderation'));
const SecurityCenter = lazy(() => import('./sections/Security').then(m => ({ default: m.SecurityCenter })));
const Threats = lazy(() => import('./sections/Security').then(m => ({ default: m.ThreatDetection })));
const Emergency = lazy(() => import('./sections/Emergency'));
const DataExports = lazy(() => import('./sections/Data').then(m => ({ default: m.DataExports })));
const Backups = lazy(() => import('./sections/Data').then(m => ({ default: m.Backups })));
const Infrastructure = lazy(() => import('./sections/Systems').then(m => ({ default: m.Infrastructure })));
const ApiMonitor = lazy(() => import('./sections/Systems').then(m => ({ default: m.ApiMonitor })));
const DatabaseSection = lazy(() => import('./sections/Systems').then(m => ({ default: m.DatabaseSection })));
const Configuration = lazy(() => import('./sections/Controls').then(m => ({ default: m.Configuration })));
const AuditLogs = lazy(() => import('./sections/Audit'));
const ChainSecurity = lazy(() => import('./sections/ChainSecurity'));
const ShopAdmin = lazy(() => import('./sections/ShopAdmin'));
const Content = lazy(() => import('./sections/Content'));
const FairPlay = lazy(() => import('./sections/FairPlay'));

const ICONS: Record<SectionId, React.ComponentType<{ size?: number }>> = {
  overview: LayoutDashboard, controls: SlidersHorizontal, users: Users, moderation: UserCog, security: Shield,
  threats: Radar, emergency: AlertOctagon, data: Download, backups: Archive, infrastructure: Server, api: Activity,
  database: Database, configuration: Settings2, audit: FileClock, locks: Link2, shop: ShoppingBag, content: FileText, fairplay: Scale,
};

const VIEWS: Record<SectionId, React.LazyExoticComponent<React.ComponentType>> = {
  overview: Overview, controls: Controls, users: UsersSection, moderation: Moderation, security: SecurityCenter,
  threats: Threats, emergency: Emergency, data: DataExports, backups: Backups, infrastructure: Infrastructure,
  api: ApiMonitor, database: DatabaseSection, configuration: Configuration, audit: AuditLogs, locks: ChainSecurity, shop: ShopAdmin, content: Content, fairplay: FairPlay,
};

function readHash(): { section: SectionId; params: Record<string, string> } {
  const raw = window.location.hash.replace(/^#/, '');
  const [id, qs] = raw.split('?');
  const section = (SECTIONS.find(s => s.id === id)?.id ?? 'overview') as SectionId;
  return { section, params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

const CommandCenter: React.FC<{ role: StaffRole; base: string }> = ({ role, base }) => {
  const { user, signOut } = useAuth();
  const [{ section, params }, setNav] = useState(readHash);
  const [platform, setPlatform] = useState<PlatformConfig>(DEFAULT_PLATFORM);
  const [platformLoaded, setPlatformLoaded] = useState(false);
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => subscribePlatform(c => { setPlatform(c); setPlatformLoaded(true); }), []);
  useEffect(() => {
    const onHash = () => setNav(readHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = useCallback((id: SectionId, p: Record<string, string> = {}) => {
    const qs = new URLSearchParams(p).toString();
    const hash = `#${id}${qs ? `?${qs}` : ''}`;
    if (window.location.hash !== hash) window.history.pushState(null, '', hash);
    setNav({ section: id, params: p });
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => mainRef.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true }));
  }, []);

  const visible = SECTIONS;
  const index = visible.findIndex(s => s.id === section);

  // Keyboard: Ctrl/Cmd+K palette, "/" palette, [ and ] previous/next section, ? help.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName) || (e.target as HTMLElement)?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(p => !p); return; }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '/') { e.preventDefault(); setPalette(true); }
      else if (e.key === '?') { e.preventDefault(); setHelp(true); }
      else if (e.key === ']') go(visible[(index + 1) % visible.length].id);
      else if (e.key === '[') go(visible[(index - 1 + visible.length) % visible.length].id);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [go, index, visible]);

  const actor = useMemo(() => ({ uid: user!.uid, email: user!.email || '', role, displayName: user!.displayName || undefined }), [user, role]);
  const ctx = useMemo(() => ({ role, actor, platform, platformLoaded, go, params }), [role, actor, platform, platformLoaded, go, params]);
  const current = SECTIONS.find(s => s.id === section)!;
  const allowed = can(role, current.needs);
  const View = VIEWS[section];
  const offCount = Object.values(platform.switches).filter(v => !v).length;
  let lastGroup = '';

  return (
    <CCContext.Provider value={ctx}>
      <ToastProvider>
        <ConfirmProvider>
          <div className="cc">
            <aside className="cc-side" aria-label="Command center">
              <div className="cc-brand">
                <img src={brandUrl('logo-128.webp')} width={32} height={32} alt="" style={{ borderRadius: 8 }} />
                <div><b>Command Center</b><span>Cheskys</span></div>
              </div>
              <nav className="cc-nav" aria-label="Sections">
                {visible.map((s, i) => {
                  const Icon = ICONS[s.id];
                  const showGroup = s.group !== lastGroup;
                  lastGroup = s.group;
                  return (
                    <React.Fragment key={s.id}>
                      {showGroup && <div className="cc-nav-group">{s.group}</div>}
                      <button type="button" onClick={() => go(s.id)} aria-current={s.id === section ? 'page' : undefined}
                        aria-disabled={!can(role, s.needs) || undefined} title={can(role, s.needs) ? undefined : 'Developer only'}>
                        <Icon size={16} /><span>{s.label}</span>{i < 9 && <span className="cc-kbd" aria-hidden="true">{i + 1}</span>}
                      </button>
                    </React.Fragment>
                  );
                })}
              </nav>
              <div className="cc-side-foot">
                <a href={homeHref(base)}>← Back to Cheskys</a>
                <div style={{ marginTop: 6 }}>Press <span className="cc-kbd">?</span> for shortcuts</div>
              </div>
            </aside>

            <div className="cc-main">
              {platform.emergency.active && (
                <div className="cc-emergency-banner" role="alert">
                  <Dot s="critical" live /> Emergency lockdown is active{platform.emergency.since ? ` since ${new Date(platform.emergency.since).toLocaleString()}` : ''}.
                  <button type="button" className="cc-btn" data-size="sm" data-v="danger" onClick={() => go('emergency')} style={{ marginLeft: 'auto' }}>Open emergency panel</button>
                </div>
              )}
              <header className="cc-top">
                <h1>{current.label}</h1>
                <span className="cc-badge" data-tone={offCount ? 'off' : 'ok'} title="Platform switches">
                  <Dot s={offCount ? 'warning' : 'on'} live={platformLoaded} /> {platformLoaded ? (offCount ? `${offCount} service${offCount > 1 ? 's' : ''} off` : 'All services on') : 'Connecting…'}
                </span>
                <span className="cc-spacer" />
                <button type="button" className="cc-search-btn" onClick={() => setPalette(true)} aria-label="Search and commands (Ctrl+K)">
                  <Search size={14} /><span className="cc-search-label">Search players, jump to…</span><span className="cc-kbd" style={{ marginLeft: 'auto' }}>Ctrl K</span>
                </button>
                <div className="cc-who">
                  <span className="cc-role" data-role={role}>{ROLE_LABELS[role]}</span>
                  <span className="cc-who-email">{user?.email}</span>
                  <button type="button" className="cc-btn" data-v="ghost" data-size="sm" onClick={() => { void signOut(); }} aria-label="Sign out"><LogOut size={14} /></button>
                </div>
              </header>
              <main ref={mainRef} className="cc-content" key={section}>
                {allowed ? (
                  <Suspense fallback={<div className="cc-stack" role="status" aria-busy="true"><div className="cc-sk" style={{ width: '40%', height: 24 }} /><div className="cc-sk" style={{ height: 120 }} /><div className="cc-sk" style={{ height: 120 }} /></div>}>
                    <View />
                  </Suspense>
                ) : (
                  <div className="cc-panel" data-tone="warning">
                    <h2 tabIndex={-1} style={{ marginTop: 0 }}>{current.label}</h2>
                    <p className="muted">This section is for developers (super admins). Your role, {ROLE_LABELS[role]}, does not include it, and the security rules refuse its data for your account.</p>
                  </div>
                )}
              </main>
            </div>
          </div>
          {palette && <Palette role={role} onClose={() => setPalette(false)} onGo={(id, p) => { setPalette(false); go(id, p); }} />}
          {help && <ShortcutHelp onClose={() => setHelp(false)} />}
          <NumberKeys go={go} />
        </ConfirmProvider>
      </ToastProvider>
    </CCContext.Provider>
  );
};

/** 1–9 jump to the first nine sections (outside text fields). */
const NumberKeys: React.FC<{ go: (id: SectionId) => void }> = ({ go }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('.cc-overlay')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 9) go(SECTIONS[n - 1].id);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [go]);
  return null;
};

interface PaletteItem { key: string; label: string; hint: string; run: () => void }

const Palette: React.FC<{ role: StaffRole; onClose: () => void; onGo: (id: SectionId, p?: Record<string, string>) => void }> = ({ role, onClose, onGo }) => {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [players, setPlayers] = useState<PlayerSummary[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setPlayers([]); return; }
    const timer = window.setTimeout(() => { searchPlayers(t).then(setPlayers).catch(() => setPlayers([])); }, 300);
    return () => window.clearTimeout(timer);
  }, [q]);
  const items: PaletteItem[] = useMemo(() => {
    const t = q.trim().toLowerCase();
    const sections = SECTIONS.filter(s => can(role, s.needs) && (!t || `${s.label} ${s.keywords}`.toLowerCase().includes(t)))
      .map(s => ({ key: s.id, label: s.label, hint: 'Section', run: () => onGo(s.id) }));
    const actions: PaletteItem[] = [
      ...(can(role, 'platform') ? [{ key: 'a-maint', label: 'Maintenance mode…', hint: 'Action', run: () => onGo('controls', { focus: 'maintenance' }) }] : []),
      ...(can(role, 'emergency') ? [{ key: 'a-lock', label: 'Emergency lockdown…', hint: 'Action', run: () => onGo('emergency') }] : []),
      ...(can(role, 'export') ? [{ key: 'a-exp', label: 'Export data…', hint: 'Action', run: () => onGo('data') }] : []),
      { key: 'a-scan', label: 'Run security scan', hint: 'Action', run: () => onGo('security', { scan: '1' }) },
    ].filter(a => !t || a.label.toLowerCase().includes(t));
    const people = players.map(p => ({ key: `u-${p.uid}`, label: `${p.displayName}`, hint: p.email ? 'Player · ' + p.email.replace(/^(.).*@/, '$1***@') : `Player · ${p.uid.slice(0, 8)}`, run: () => onGo('users', { uid: p.uid }) }));
    return [...people, ...sections, ...actions];
  }, [q, players, role, onGo]);
  useEffect(() => { setSel(0); }, [q, players.length]);
  return (
    <div className="cc-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cc-palette" role="dialog" aria-modal="true" aria-label="Search and commands">
        <input ref={inputRef} value={q} onChange={e => setQ(e.target.value)} placeholder="Search players by name, email or id, or jump to a section…"
          role="combobox" aria-expanded="true" aria-controls="cc-palette-list" aria-activedescendant={items[sel] ? `cc-pi-${items[sel].key}` : undefined}
          onKeyDown={e => {
            if (e.key === 'Escape') { e.preventDefault(); onClose(); }
            else if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(items.length - 1, s + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)); }
            else if (e.key === 'Enter') { e.preventDefault(); items[sel]?.run(); }
          }} />
        <ul id="cc-palette-list" role="listbox">
          {items.length === 0 && <li className="cc-empty">Nothing matches.</li>}
          {items.map((it, i) => (
            <li key={it.key} role="presentation">
              <button type="button" id={`cc-pi-${it.key}`} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={it.run}>
                {it.label}<small>{it.hint}</small>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

const ShortcutHelp: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const rows: [string, string][] = [['Ctrl K or /', 'Search players and commands'], ['1 – 9', 'Jump to section'], ['[ and ]', 'Previous / next section'], ['?', 'This help'], ['Esc', 'Close a dialog']];
  return (
    <div className="cc-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cc-dialog" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <h2>Keyboard shortcuts</h2>
        <table className="cc-table"><tbody>{rows.map(([k, v]) => <tr key={k}><td><span className="cc-kbd">{k}</span></td><td>{v}</td></tr>)}</tbody></table>
        <div className="cc-row" style={{ justifyContent: 'flex-end' }}><button type="button" className="cc-btn" onClick={onClose} autoFocus>Close</button></div>
      </div>
    </div>
  );
};

export default CommandCenter;
