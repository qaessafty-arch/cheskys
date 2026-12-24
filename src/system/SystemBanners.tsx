import React, { useEffect, useRef, useState } from 'react';
import '../styles/system-shared.css';
import { useAuth, privilegedAccountForEmail } from '../context/AuthContext';
import { sendEmailVerification } from 'firebase/auth';
import { usePlatform } from './PlatformProvider';
import { SWITCHES } from '../admin/platformConfig';

type Tone = 'info' | 'success' | 'warning' | 'danger';

/** Small fixed notice; announced to screen readers without stealing focus. */
export const SystemBanner: React.FC<{ tone: Tone; title: string; children?: React.ReactNode; actions?: React.ReactNode; top?: boolean; id?: string }> = ({ tone, title, children, actions, top, id }) => (
  <div className={`sys-banner${top ? ' sys-banner-top' : ''}`} data-tone={tone} role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'} aria-live={tone === 'danger' ? 'assertive' : 'polite'} id={id}>
    <span className="sys-dot" aria-hidden="true" />
    <div className="sys-banner-body">
      <strong>{title}</strong>
      {children}
      {actions && <div className="sys-banner-actions">{actions}</div>}
    </div>
  </div>
);

/** Online/offline, measured by the browser; "back online" is confirmed briefly. */
export function useOnlineStatus() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  return online;
}

export const ConnectionStatus: React.FC = () => {
  const online = useOnlineStatus();
  const [showBack, setShowBack] = useState(false);
  const wasOffline = useRef(false);
  useEffect(() => {
    if (!online) { wasOffline.current = true; setShowBack(false); return; }
    if (!wasOffline.current) return;
    wasOffline.current = false;
    setShowBack(true);
    const t = window.setTimeout(() => setShowBack(false), 3000);
    return () => window.clearTimeout(t);
  }, [online]);

  if (!online) {
    return (
      <SystemBanner tone="info" title="You're offline" id="sys-offline">
        Bot games and analysis keep working. Online play, chat and saving to your account resume when you reconnect.
      </SystemBanner>
    );
  }
  if (showBack) return <SystemBanner tone="success" title="Back online" id="sys-online" />;
  return null;
};

/**
 * After a deploy, this tab's lazily loaded pieces may no longer exist on the server.
 * Vite reports that as vite:preloadError; offer a reload instead of failing silently.
 */
export const UpdateAvailable: React.FC = () => {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const onPreloadError = () => setStale(true);
    window.addEventListener('vite:preloadError', onPreloadError);
    return () => window.removeEventListener('vite:preloadError', onPreloadError);
  }, []);
  if (!stale) return null;
  return (
    <SystemBanner tone="info" title="A new version of Cheskys is ready" top id="sys-update"
      actions={<button type="button" onClick={() => window.location.reload()}>Reload</button>}>
      Reload to get it. Your settings are kept.
    </SystemBanner>
  );
};

/** Shown after an involuntary sign-out; the current screen and any game stay as they are. */
export const SessionExpiredNotice: React.FC<{ onSignIn: () => void }> = ({ onSignIn }) => {
  const { sessionExpired, dismissSessionExpired, user } = useAuth();
  if (!sessionExpired || user) return null;
  return (
    <SystemBanner tone="warning" title="You were signed out" id="sys-session"
      actions={<>
        <button type="button" onClick={() => { dismissSessionExpired(); onSignIn(); }}>Sign in again</button>
        <button type="button" onClick={dismissSessionExpired}>Dismiss</button>
      </>}>
      Your session ended, so online features are paused. Games against the bots still work.
    </SystemBanner>
  );
};

/**
 * Owner and Sky powers need a verified email (the database rules require it). Shown when
 * a founder or Sky address signed in with a password before verifying it.
 */
export const VerifyOwnerEmailNotice: React.FC = () => {
  const { user } = useAuth();
  const [state, setState] = useState<'idle' | 'sent' | 'checking' | 'still'>('idle');
  if (!user || user.emailVerified || !privilegedAccountForEmail(user.email)) return null;
  const who = privilegedAccountForEmail(user.email) === 'sky' ? 'Sky' : 'owner';
  return (
    <SystemBanner tone="warning" title={`Verify your email to unlock the ${who} account`} id="sys-verify-owner"
      actions={<>
        <button type="button" onClick={async () => {
          setState('checking');
          try {
            await user.reload();
            if (user.emailVerified) { await user.getIdToken(true); window.location.reload(); return; }
          } catch { /* offline: say it is not verified yet */ }
          setState('still');
        }}>I verified it</button>
        <button type="button" onClick={() => { sendEmailVerification(user).then(() => setState('sent')).catch(() => setState('sent')); }}>Send the link again</button>
      </>}>
      {state === 'still' ? `${user.email} is not verified yet. Open the link in the email first.`
        : state === 'sent' ? `A new link was sent to ${user.email}.`
        : `We sent a verification link to ${user.email}. Open it, then press "I verified it". Signing in with Google also works.`}
    </SystemBanner>
  );
};

/** All always-on system notices, mounted once by the app. */
export const SystemBanners: React.FC<{ onSignIn: () => void; atBoard: boolean }> = ({ onSignIn, atBoard }) => (
  <>
    <ConnectionStatus />
    <UpdateAvailable />
    <SessionExpiredNotice onSignIn={onSignIn} />
    <VerifyOwnerEmailNotice />
    <AnnouncementBanner atBoard={atBoard} />
    <PausedServicesNotice />
  </>
);

const seen = (key: string) => { try { return localStorage.getItem(key) === '1'; } catch { return false; } };
const remember = (key: string) => { try { localStorage.setItem(key, '1'); } catch { /* private mode */ } };

/** The team's announcement, shown until the player closes it (per text). Plain news waits while the player is at a board; warnings do not. */
export const AnnouncementBanner: React.FC<{ atBoard: boolean }> = ({ atBoard }) => {
  const { announcement } = usePlatform();
  const key = `chesskys_ann_${announcement.text.length}_${announcement.text.slice(0, 40)}`;
  const [closed, setClosed] = useState(false);
  useEffect(() => { setClosed(seen(key)); }, [key]);
  if (!announcement.active || closed || (atBoard && announcement.tone === 'info')) return null;
  const tone = announcement.tone === 'critical' ? 'danger' : announcement.tone === 'warning' ? 'warning' : 'info';
  return (
    <SystemBanner tone={tone} title="From the Cheskys team" top id="sys-announcement"
      actions={announcement.tone === 'critical' ? undefined : <button type="button" onClick={() => { remember(key); setClosed(true); }}>Close</button>}>
      {announcement.text}
    </SystemBanner>
  );
};

/** Lists online services the team has paused, so a refused action is not a mystery. */
export const PausedServicesNotice: React.FC = () => {
  const config = usePlatform();
  const off = SWITCHES.filter(s => !config.switches[s.id]);
  const key = `chesskys_paused_v${config.version}`;
  const [closed, setClosed] = useState(false);
  useEffect(() => { setClosed(seen(key)); }, [key]);
  if (!off.length || closed || config.emergency.active) return null;
  return (
    <SystemBanner tone="info" title="Paused right now" id="sys-paused"
      actions={<button type="button" onClick={() => { remember(key); setClosed(true); }}>OK</button>}>
      {off.map(s => s.label).join(', ')}. Everything else works as usual.
    </SystemBanner>
  );
};
