import { useEffect } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../utils/firebase';
import { apiV2, ensureMe, pgSocialEnabled } from '../services/pgApi';

// Every check-in is a write, and a read for each friend watching this profile
const HEARTBEAT_MS = 180_000;

/**
 * Tells friends you are online: the profile's presence.lastSeen is refreshed every three minutes
 * while the app is open and visible. A player whose last check-in is older than the online
 * window (seven minutes) shows as offline, so closing the tab needs no cleanup.
 * With friends in Postgres (pgSocialEnabled) the check-in goes there, where friends read it.
 */
export function usePresence(uid: string | undefined, enabled: boolean) {
  useEffect(() => {
    if (!uid || !enabled) return;
    const pg = pgSocialEnabled();
    const ref = doc(db, 'users', uid);
    const write = (status: 'online' | 'offline') => {
      if (pg) {
        if (status === 'offline') {
          // The page is closing: a beacon outlives it where a fetch may not.
          try {
            const sent = navigator.sendBeacon?.('/api/v2/me/presence-offline');
            if (sent) return;
          } catch { /* fall through */ }
        }
        ensureMe().then(() => apiV2('PUT', '/me/presence', { status })).catch(() => {});
        return;
      }
      updateDoc(ref, { presence: { status, lastSeen: new Date().toISOString(), currentMatchId: null } }).catch(() => {});
    };

    let timer: ReturnType<typeof setInterval> | null = null;
    const startBeat = () => {
      if (timer) return;
      write('online');
      timer = setInterval(() => write('online'), HEARTBEAT_MS);
    };
    const stopBeat = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const onVisibility = () => (document.hidden ? stopBeat() : startBeat());
    const onLeave = () => write('offline');

    if (!document.hidden) startBeat();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onLeave);
    return () => {
      stopBeat();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onLeave);
    };
  }, [uid, enabled]);
}
