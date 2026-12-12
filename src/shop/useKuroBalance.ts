/**
 * The signed-in player's KÛRO balance, read from the game server (never kept in the browser).
 * Read again when the account changes, when the window regains focus (at most once a minute),
 * and when the Shop or the Academy announces a change ('cheskys:kuro-changed'). Null for guests,
 * while `enabled` is false, and when the server cannot be reached. Each read is one Firestore
 * document on the server, so it is only made where the balance is shown.
 */
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';

export const KURO_CHANGED = 'cheskys:kuro-changed';
/** Tells every balance on the page to read the server again. */
export const announceKuroChange = () => window.dispatchEvent(new Event(KURO_CHANGED));

const FOCUS_REREAD_MS = 60_000;

export function useKuroBalance(enabled = true): number | null {
  const { user } = useAuth();
  const [kuro, setKuro] = useState<number | null>(null);
  useEffect(() => {
    if (!user || !enabled) { setKuro(null); return; }
    let alive = true;
    let lastRead = 0;
    const read = () => {
      lastRead = Date.now();
      fetch('/api/academy/balance', { credentials: 'same-origin', headers: { accept: 'application/json' } })
        .then(r => (r.ok ? r.json() : null))
        .then(d => { if (alive) setKuro(d && typeof d.kuro === 'number' ? d.kuro : null); })
        .catch(() => { if (alive) setKuro(null); });
    };
    const onFocus = () => { if (Date.now() - lastRead >= FOCUS_REREAD_MS) read(); };
    read();
    window.addEventListener(KURO_CHANGED, read);
    window.addEventListener('focus', onFocus);
    return () => { alive = false; window.removeEventListener(KURO_CHANGED, read); window.removeEventListener('focus', onFocus); };
  }, [user?.uid, enabled]);
  return kuro;
}
