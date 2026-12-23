import { useEffect, useRef } from 'react';
import { logCompletedGame } from '../services/loggingService';
import { isDecided, onlineLog, onlineLogId, type SavedRatings } from '../services/onlineHistory';
import type { OnlineMatchSession, PieceColor } from '../types/chess';

/** The server saves ratings just after the result. An unrated game never sends them. */
const RATING_WAIT_MS = 8000;

/**
 * Adds a finished online game to this player's own history, once, whoever won and however it ended.
 * Only games seen being played here are added, so opening an old game adds nothing.
 */
export function useOnlineHistory(matchId: string | undefined, session: OnlineMatchSession | null, seat: PieceColor | null, saved: SavedRatings | null, userId: string | undefined) {
  const playing = useRef(false);
  /** Rating numbers already on the page while the game ran belong to the game before it. */
  const old = useRef<SavedRatings | null>(null);
  const pending = useRef<{ id: string; save: () => void; timer: ReturnType<typeof setTimeout> } | null>(null);
  const flush = () => { const p = pending.current; if (!p) return; clearTimeout(p.timer); pending.current = null; p.save(); };

  const decided = isDecided(session);
  useEffect(() => {
    if (!matchId || !session || !seat) return;
    if (session.status === 'in_progress' || session.status === 'active' || session.status === 'awaiting_fate') {
      flush();
      if (!playing.current) old.current = saved;
      playing.current = true;
      return;
    }
    if (!decided) return;
    const fresh = saved && saved !== old.current ? saved : null;
    if (!playing.current && !pending.current) return;
    playing.current = false;
    if (pending.current) clearTimeout(pending.current.timer);
    const save = () => { void logCompletedGame({ ...onlineLog(matchId, session, seat, fresh), userId }); };
    pending.current = { id: onlineLogId(matchId, session, seat), save, timer: setTimeout(flush, fresh ? 0 : RATING_WAIT_MS) };
  }, [matchId, session, seat, saved, userId, decided]);

  // Leaving the page must not lose the game.
  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, []);
}
