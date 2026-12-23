import { useEffect, useState } from 'react';
import { listenToActiveLiveMatches, listenToOnlineMatchSession } from '../../services/onlineMatchService';
import type { OnlineMatchSession } from '../../types/chess';
import { canStillBePlayed } from '../../utils/liveGames';
import { resolveSeat } from '../../utils/seat';
import { usePlayer } from '../adapters/player';
import { timeName } from '../format';
import { matchPath } from '../router';
import { useOnline } from '../shell/OfflineNotice';
import { Link } from '../shell/Link';
import { lastGame } from './lastGame';
import { isLive, plyOf } from './matchState';

/** Other people's games being played now, never private ones. Null while loading, and offline: an old list is not live. */
export function useLiveGames(): OnlineMatchSession[] | null {
  const { uid } = usePlayer();
  const online = useOnline();
  const [games, setGames] = useState<OnlineMatchSession[] | null>(null);
  useEffect(() => {
    // The service answers once with nothing before the first read, so an empty answer waits a moment.
    let settle: ReturnType<typeof setTimeout> | undefined;
    const stop = listenToActiveLiveMatches(all => {
      clearTimeout(settle);
      const list = all.filter(m => m.visibility !== 'private' && m.whitePlayer && m.blackPlayer && m.whitePlayer.uid !== uid && m.blackPlayer.uid !== uid);
      if (list.length) setGames(list);
      else settle = setTimeout(() => setGames([]), 1000);
    });
    return () => { clearTimeout(settle); stop(); };
  }, [uid]);
  return online ? games : null;
}

export function LiveGame({ game: m }: { game: OnlineMatchSession }) {
  return (
    <Link href={matchPath(m.id, true)} className="block rounded-lg border border-border bg-surface p-4 hover:border-accent">
      {[m.whitePlayer!, m.blackPlayer!].map((p, i) => (
        <span key={i} className="flex items-baseline justify-between gap-3 text-sm">
          <span className="min-w-0 truncate font-semibold">{p.displayName}</span><span className="tabular-nums text-text-secondary">{p.elo}</span>
        </span>
      ))}
      <span className="mt-2 block text-sm text-text-secondary">{timeName(m.timeControl)}, move {Math.floor(plyOf(m.fen) / 2) + 1}</span>
    </Link>
  );
}

/** The way back to a game this player left without finishing. */
export function YourGame({ className = '' }: { className?: string }) {
  const { uid } = usePlayer();
  const [game, setGame] = useState<OnlineMatchSession | null>(null);
  useEffect(() => {
    const id = lastGame.get();
    if (!id) return;
    return listenToOnlineMatchSession(id, r => setGame(r && isLive(r) && canStillBePlayed(r) && resolveSeat(r, uid) ? r : null));
  }, [uid]);
  if (!game) return null;
  return (
    <section aria-label="Your game" className={`rounded-lg border border-accent bg-surface p-4 lg:p-6 ${className}`}>
      <h2 className="text-base font-semibold">You have a game in progress</h2>
      <Link href={matchPath(game.id)} className="inline-flex min-h-11 items-center font-semibold text-accent-text">
        Return to {game.whitePlayer?.displayName ?? 'White'} against {game.blackPlayer?.displayName ?? 'Black'}
      </Link>
    </section>
  );
}
