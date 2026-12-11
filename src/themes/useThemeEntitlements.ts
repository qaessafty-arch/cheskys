/**
 * The Pro themes this account owns, asked from the game server's KÛRO ledger. Re-asked when
 * the account changes and when the Academy shop reports a purchase (window event
 * 'cheskys:entitlements-changed').
 */
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_ENTITLEMENTS_URL, NO_ENTITLEMENTS, fetchEntitlements, type Entitlements } from './entitlements';

export const ENTITLEMENTS_CHANGED = 'cheskys:entitlements-changed';

export function useThemeEntitlements(): Entitlements {
  const { user } = useAuth();
  const [ent, setEnt] = useState<Entitlements>(NO_ENTITLEMENTS);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick(t => t + 1);
    window.addEventListener(ENTITLEMENTS_CHANGED, bump);
    return () => window.removeEventListener(ENTITLEMENTS_CHANGED, bump);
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
