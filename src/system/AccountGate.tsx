import React, { Suspense, lazy, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../utils/firebase';
import { useAuth } from '../context/AuthContext';
import { SystemBanner } from './SystemBanners';
import { MAINTENANCE_OFF, subscribeMaintenance, type MaintenanceInfo } from './maintenance';
import { CATEGORY_LABELS, formatRemaining, restrictionStatus, type AccountRestriction } from './restrictions';
import { acknowledgeWarning, appealIsPending } from './appeals';
import { classifyError, ERROR_MESSAGES } from './errors';

const RestrictionScreen = lazy(() => import('./RestrictionScreen'));
const MaintenanceScreen = lazy(() => import('./MaintenanceScreen'));

const RECHECK_MS = 10 * 60 * 1000;

/** Ends text with exactly one full stop (reasons are typed by staff, with or without one). */
const sentence = (text: string) => text.trim().replace(/[.\s]+$/, '') + '.';

interface RestrictionFields {
  sessionsRevokedAt?: { toMillis?: () => number } | string | null;
  restriction?: AccountRestriction | null;
  restrictionAck?: string | null;
  restrictionAppeal?: { submittedAt: string; message: string } | null;
}

/**
 * Sits around the app: shows maintenance to players (staff keep working), the ban
 * screen for banned accounts, and banners for suspensions and warnings. The rules
 * enforce the same restrictions on the server; this is what the player sees.
 */
export const AccountGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, profile, isDeveloper, isAdmin, signOut } = useAuth();
  const staff = isDeveloper || isAdmin;
  const [maintenance, setMaintenance] = useState<MaintenanceInfo>(MAINTENANCE_OFF);
  const [fresh, setFresh] = useState<RestrictionFields | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [details, setDetails] = useState(false);
  const [suspendedFolded, setSuspendedFolded] = useState(false);
  const [ackBusy, setAckBusy] = useState(false);
  const [ackError, setAckError] = useState('');
  const [acked, setAcked] = useState<string | null>(null);

  useEffect(() => subscribeMaintenance(setMaintenance), []);

  // The profile is read once at sign-in; re-read the restriction fields now and then
  // so a decision made while the player is online shows up without a reload.
  useEffect(() => {
    setFresh(null);
    if (!user) return;
    let alive = true;
    let lastAt = 0;
    const load = () => {
      if (document.hidden) return;
      // Returning to the tab often (phones) would read the profile each time: at most every 2 min.
      if (Date.now() - lastAt < 120_000) return;
      lastAt = Date.now();
      getDoc(doc(db, 'users', user.uid)).then(snap => {
        if (!alive || !snap.exists()) return;
        const d = snap.data() as RestrictionFields;
        setFresh({ restriction: d.restriction ?? null, restrictionAck: d.restrictionAck ?? null, restrictionAppeal: d.restrictionAppeal ?? null, sessionsRevokedAt: d.sessionsRevokedAt ?? null });
      }).catch(() => { /* keep what we have */ });
    };
    const timer = window.setInterval(load, RECHECK_MS);
    // Also check when the player comes back to the tab, so an ended session or a
    // new restriction shows up promptly (one read per return).
    const onVisible = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [user?.uid]);

  // Re-evaluate expiry every minute so a suspension lifts on time.
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(t); }, []);

  const data: RestrictionFields | null = fresh ?? (profile as RestrictionFields | null);

  // Staff ended this account's sessions after it signed in: the rules already refuse
  // its writes, so sign out and say why.
  const [sessionEnded, setSessionEnded] = useState(false);
  const revokedAt = data?.sessionsRevokedAt;
  const revokedMs = revokedAt && typeof revokedAt === 'object' && typeof revokedAt.toMillis === 'function' ? revokedAt.toMillis()
    : typeof revokedAt === 'string' ? Date.parse(revokedAt) : null;
  useEffect(() => {
    if (!user || !revokedMs) return;
    let alive = true;
    user.getIdTokenResult().then(t => {
      const signedInAt = Number(t.claims.auth_time) * 1000;
      if (alive && Number.isFinite(signedInAt) && signedInAt < revokedMs) { setSessionEnded(true); void signOut(); }
    }).catch(() => {});
    return () => { alive = false; };
  }, [user?.uid, revokedMs]); // eslint-disable-line react-hooks/exhaustive-deps
  const status = user ? restrictionStatus(data?.restriction, now) : restrictionStatus(null);
  const r = status.restriction;

  if (maintenance.enabled && !staff) {
    return <Suspense fallback={null}><MaintenanceScreen info={maintenance} /></Suspense>;
  }
  if (status.kind === 'banned' || (status.kind === 'suspended' && details)) {
    return (
      <Suspense fallback={null}>
        <RestrictionScreen status={status} appealSubmittedAt={data?.restrictionAppeal?.submittedAt ?? null}
          onSignOut={() => { void signOut(); }} onClose={status.kind === 'suspended' ? () => setDetails(false) : undefined} />
      </Suspense>
    );
  }

  const warningAcked = r?.type === 'warning' && (data?.restrictionAck === r.issuedAt || acked === r.issuedAt);
  const ack = async () => {
    if (!user || !r) return;
    setAckBusy(true); setAckError('');
    try { await acknowledgeWarning(user.uid, r.issuedAt); setAcked(r.issuedAt); }
    catch (err) { setAckError(ERROR_MESSAGES[classifyError(err)]); }
    finally { setAckBusy(false); }
  };

  return (
    <>
      {children}
      {maintenance.enabled && staff && (
        <SystemBanner tone="warning" title="Maintenance mode is on" top id="sys-maint-staff">
          Players see the maintenance screen. You can still use Cheskys because you are staff.
        </SystemBanner>
      )}
      {status.kind === 'suspended' && r && (suspendedFolded ? (
        // Folded to a chip so it does not sit over the board; the restriction itself stays in force.
        <button type="button" className="sys-banner-chip" data-tone="danger" onClick={() => setSuspendedFolded(false)} aria-expanded="false">
          <span className="sys-dot" aria-hidden="true" /> Account suspended{status.expiresAt ? ` · ${formatRemaining(status.expiresAt - now)}` : ''}
        </button>
      ) : (
        <SystemBanner tone="danger" title="Account suspended" top id="sys-suspended"
          actions={<>
            <button type="button" onClick={() => setDetails(true)}>Details{appealIsPending(r, data?.restrictionAppeal) ? '' : ' and appeal'}</button>
            <button type="button" onClick={() => setSuspendedFolded(true)}>Hide</button>
          </>}>
          Online play, chat and friend requests are paused{status.expiresAt ? ` for ${formatRemaining(status.expiresAt - now)}` : ''}. Reason: {sentence(r.reason || CATEGORY_LABELS[r.category])}
        </SystemBanner>
      ))}
      {sessionEnded && !user && (
        <SystemBanner tone="warning" title="Your session was ended" top id="sys-session-ended"
          actions={<button type="button" onClick={() => setSessionEnded(false)}>OK</button>}>
          The Cheskys team signed this account out on all devices. Sign in again to continue.
        </SystemBanner>
      )}
      {status.kind === 'limited' && r && (
        <SystemBanner tone="warning" title="Some features are limited on your account" id="sys-limited">
          {(r.scopes ?? []).map(s => ({ chat: 'Chat', matchmaking: 'Online games', tournaments: 'Tournaments', friends: 'Friend requests' }[s])).join(', ')} {(r.scopes ?? []).length > 1 ? 'are' : 'is'} unavailable{status.expiresAt ? ` for ${formatRemaining(status.expiresAt - now)}` : ''}. Reason: {r.reason || CATEGORY_LABELS[r.category]}
        </SystemBanner>
      )}
      {status.kind === 'warning' && r && !warningAcked && (
        <SystemBanner tone="warning" title={`Warning: ${CATEGORY_LABELS[r.category] ?? 'Account notice'}`} id="sys-warning"
          actions={<button type="button" onClick={ack} disabled={ackBusy} aria-busy={ackBusy || undefined}>{ackBusy ? 'Saving…' : 'I understand'}</button>}>
          {r.reason}
          {ackError && <span role="alert"> {ackError}</span>}
        </SystemBanner>
      )}
    </>
  );
};
