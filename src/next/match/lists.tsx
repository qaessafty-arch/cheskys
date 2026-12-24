import { useEffect, useState } from 'react';
import { listenToActiveLiveMatches, listenToOnlineMatchSession } from '../../services/onlineMatchService';
import type { OnlineMatchSession } from '../../types/chess';
import { canStillBePlayed } from '../../utils/liveGames';
import { resolveSeat } from '../../utils/seat';
import { usePlayer } from '../adapters/player';
import { MiniBoard } from '../board/MiniBoard';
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

/** The board as it is now, between the two players. */
export function LiveGame({ game: m }: { game: OnlineMatchSession }) {
  const turn = m.fen.split(' ')[1];
  const player = (p: NonNullable<OnlineMatchSession['whitePlayer']>, side: 'w' | 'b') => (
    <span className="flex items-center gap-2 text-sm">
      <span aria-hidden className={`size-2.5 shrink-0 ${side === 'w' ? 'bg-text-primary' : 'bg-background ring-1 ring-text-secondary'}`} />
      <span className={`min-w-0 flex-1 truncate ${turn === side ? 'font-semibold' : 'text-text-secondary'}`}>{p.displayName}</span>
      <span className="tabular-nums text-text-secondary">{p.elo}</span>
    </span>
  );
  return (
    <Link href={matchPath(m.id, true)} className="slab block space-y-3 p-4 hover:bg-surface-raised">
      {player(m.blackPlayer!, 'b')}
      <MiniBoard fen={m.fen} />
      {player(m.whitePlayer!, 'w')}
      <span className="block text-sm text-text-secondary">{timeName(m.timeControl)}, move {Math.floor(plyOf(m.fen) / 2) + 1}</span>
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
    <section aria-label="Your game" className={`slab border-s-4 border-accent p-4 lg:p-6 ${className}`}>
      <h2 className="display text-xl">You have a game in progress</h2>
      <Link href={matchPath(game.id)} className="inline-flex min-h-11 items-center font-semibold text-accent-text">
        Return to {game.whitePlayer?.displayName ?? 'White'} against {game.blackPlayer?.displayName ?? 'Black'}
      </Link>
    </section>
  );
}
