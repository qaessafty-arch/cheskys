/**
 * The Pro themes this account owns, asked from the game server's KÛRO ledger. Re-asked when
 * the account changes, when its server session is ready (the server answers for the session's account) and when the Academy shop reports a purchase (window event
 * 'cheskys:entitlements-changed').
 */
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { SESSION_READY } from '../utils/security';
import { DEFAULT_ENTITLEMENTS_URL, NO_ENTITLEMENTS, fetchEntitlements, type Entitlements } from './entitlements';

export const ENTITLEMENTS_CHANGED = 'cheskys:entitlements-changed';

export function useThemeEntitlements(): Entitlements {
  const { user } = useAuth();
  const [ent, setEnt] = useState<Entitlements>(NO_ENTITLEMENTS);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick(t => t + 1);
    const events = [ENTITLEMENTS_CHANGED, SESSION_READY];
    events.forEach(e => window.addEventListener(e, bump));
    return () => events.forEach(e => window.removeEventListener(e, bump));
  }, []);
  useEffect(() => {
    let alive = true;
    const url = ((import.meta as any).env?.VITE_ENTITLEMENTS_URL as string | undefined) || DEFAULT_ENTITLEMENTS_URL;
    fetchEntitlements({ url, getToken: async () => (user ? (user as any).getIdToken?.() ?? null : null) })
      .then(e => { if (alive) setEnt(e); });
    return () => { alive = false; };
  }, [user?.uid, tick]);
  return ent;
}
