/**
 * The signed-in player's KÛRO balance, read from the game server (never kept in the browser).
 * Read again when the account changes, when the window regains focus, and when the Shop or
 * the Academy announces a change ('cheskys:kuro-changed'). Null for guests and when the
 * server cannot be reached.
 */
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';

export const KURO_CHANGED = 'cheskys:kuro-changed';
/** Tells every balance on the page to read the server again. */
export const announceKuroChange = () => window.dispatchEvent(new Event(KURO_CHANGED));

export function useKuroBalance(): number | null {
  const { user } = useAuth();
  const [kuro, setKuro] = useState<number | null>(null);
  useEffect(() => {
    if (!user) { setKuro(null); return; }
    let alive = true;
    const read = () => {
      fetch('/api/academy/me', { credentials: 'same-origin', headers: { accept: 'application/json' } })
        .then(r => (r.ok ? r.json() : null))
        .then(d => { if (alive) setKuro(d && typeof d.kuro === 'number' ? d.kuro : null); })
        .catch(() => { if (alive) setKuro(null); });
    };
    read();
    window.addEventListener(KURO_CHANGED, read);
    window.addEventListener('focus', read);
    return () => { alive = false; window.removeEventListener(KURO_CHANGED, read); window.removeEventListener('focus', read); };
  }, [user?.uid]);
  return kuro;
}
