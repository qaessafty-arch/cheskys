import React, { Suspense, lazy, useEffect, useState } from 'react';
import '../../styles/command-center.css';
import { useAuth, DEVELOPER_EMAILS, SKY_EMAILS, ADMIN_EMAILS } from '../../context/AuthContext';
import { resolveStaffRole, type StaffRole } from '../roles';
import { getStaffDocRole } from '../staff';
import { reportSecurityEvent } from '../securityEvents';
import { SystemPage } from '../../system/SystemPage';
import { homeHref } from '../../system/routes';

const CommandCenter = lazy(() => import('./CommandCenter'));

/**
 * /developer/command-center. The browser only decides what to show: every read
 * and write the sections make is checked again by firestore.rules, so a forged
 * role here gets nothing but refusals.
 */
export const CommandCenterRoute: React.FC<{ base: string }> = ({ base }) => {
  const { user, loading, signInWithGoogle, signOut } = useAuth();
  const [role, setRole] = useState<StaffRole | null | 'checking'>('checking');
  const [signInError, setSignInError] = useState('');

  // The console has its own dark palette. The player's app theme (light themes,
  // Brutalist…) styles headings, headers and buttons globally, which made text
  // unreadable here, so it is switched off while the console is open.
  useEffect(() => {
    const root = document.documentElement;
    const attrs = ['data-ui-style', 'data-color-mode', 'data-theme'];
    const saved = attrs.map(a => [a, root.getAttribute(a)] as const);
    attrs.forEach(a => root.removeAttribute(a));
    const prevScheme = root.style.colorScheme;
    const prevBg = document.body.style.background;
    root.style.colorScheme = 'dark';
    document.body.style.background = '#07090d';
    return () => {
      saved.forEach(([a, v]) => { if (v !== null) root.setAttribute(a, v); });
      root.style.colorScheme = prevScheme;
      document.body.style.background = prevBg;
    };
  }, []);
  useEffect(() => { document.title = 'Command Center · Cheskys'; }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) { setRole(null); return; }
    let alive = true;
    setRole('checking');
    getStaffDocRole(user.uid).then(staffDocRole => {
      if (!alive) return;
      const r = resolveStaffRole({ email: user.email, emailVerified: user.emailVerified, staffDocRole, founderEmails: [...DEVELOPER_EMAILS, ...SKY_EMAILS], adminEmails: ADMIN_EMAILS });
      setRole(r);
      if (!r) void reportSecurityEvent('admin_route_denied', 'Opened the developer command center without a staff role');
    });
    return () => { alive = false; };
  }, [user?.uid, loading]);

  if (loading || (user && role === 'checking')) {
    return <div className="cc-gate" role="status" aria-busy="true"><span className="cc-sk" style={{ width: 220, display: 'block' }} /><span className="sr-only">Checking access…</span></div>;
  }

  if (!user) {
    return (
      <div className="cc-gate">
        <div className="cc-dialog" role="region" aria-labelledby="cc-signin-title" style={{ maxWidth: 440 }}>
          <h1 id="cc-signin-title" style={{ fontSize: 20, margin: 0 }}>Cheskys Command Center</h1>
          <p className="muted" style={{ margin: 0, color: '#a1aabb' }}>Staff only. Sign in with the Google account that has a staff role.</p>
          {signInError && <div className="cc-note" data-tone="danger" role="alert">{signInError}</div>}
          <button type="button" className="cc-btn" data-v="primary" onClick={async () => {
            setSignInError('');
            try { await signInWithGoogle(); } catch (e: any) { setSignInError(e?.message || 'Sign-in failed.'); }
          }}>Sign in with Google</button>
          <a href={homeHref(base)} style={{ color: '#4d8dff', fontSize: 13 }}>Back to Cheskys</a>
        </div>
      </div>
    );
  }

  if (!role || role === 'checking') {
    return (
      <SystemPage state="forbidden" title="Staff only"
        description="This area is for the Cheskys team. Your account does not have a staff role. The attempt has been recorded."
        actions={{ home: () => window.location.assign(homeHref(base)), 'sign-out': () => { void signOut(); } }}
        actionOrder={['home', 'sign-out']} />
    );
  }

  return (
    <Suspense fallback={<div className="cc-gate" role="status" aria-busy="true"><span className="sr-only">Loading…</span></div>}>
      <CommandCenter role={role} base={base} />
    </Suspense>
  );
};

export default CommandCenterRoute;
