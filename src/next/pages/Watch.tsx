import { useEffect, useState } from 'react';
import { listenToActiveLiveMatches } from '../../services/onlineMatchService';
import type { OnlineMatchSession } from '../../types/chess';
import { usePlayer } from '../adapters/player';
import { Notice } from '../design/states';
import { plyOf } from '../match/matchState';
import { matchPath, pathFor } from '../router';
import { Link } from '../shell/Link';
import { timeName } from './Play';

/** Games being played now. Private games are never listed. */
export function Watch() {
  const { uid } = usePlayer();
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

  if (!games) return <Notice title="Looking for live games…" />;
  if (!games.length) {
    return (
      <Notice title="No one is playing right now">
        <p>Games appear here as soon as they start.</p>
        <p><Link href={pathFor('play')} className="inline-flex min-h-11 items-center font-semibold text-accent-text">Start a game yourself</Link></p>
      </Notice>
    );
  }
  return (
    <ul aria-label="Live games" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {games.map(m => (
        <li key={m.id}>
          <Link href={matchPath(m.id, true)} className="block rounded-lg border border-border bg-surface p-4 hover:border-accent">
            {[m.whitePlayer!, m.blackPlayer!].map((p, i) => (
              <span key={i} className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-semibold">{p.displayName}</span><span className="tabular-nums text-text-secondary">{p.elo}</span>
              </span>
            ))}
            <span className="mt-2 block text-sm text-text-secondary">{timeName(m.timeControl)}, move {Math.floor(plyOf(m.fen) / 2) + 1}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
