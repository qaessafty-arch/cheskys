import React from 'react';
import { RefreshCw } from 'lucide-react';
import { useCC } from '../context';
import { Empty, ErrorNote, SkeletonRows, ago, fmtTime, useAsync } from '../kit';

interface FlaggedGame {
  matchId: string; uid: string; color: 'w' | 'b'; rating: number; at: number; reasons: string[];
  stats: { analysed: number; engineEquivalentRate: number; acpl: number };
}
interface Queue { games: FlaggedGame[]; names: Record<string, string>; storage: 'database' | 'file' }

async function loadQueue(): Promise<Queue> {
  const res = await fetch('/api/fairplay/review?limit=100', { credentials: 'same-origin', headers: { accept: 'application/json' } })
    .catch(() => { throw new Error('No connection. Check your internet and try again.'); });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  // A host without the game server answers with the app page instead of JSON.
  if (!Array.isArray(data?.games)) throw new Error('The game server is not reachable.');
  return data as Queue;
}

/** Rated games the game server marked for a person to look at. Nothing here bans anyone. */
const FairPlay: React.FC = () => {
  const { go } = useCC();
  const queue = useAsync(loadQueue, []);
  const q = queue.data;
  return (
    <>
      <div className="cc-head">
        <div>
          <h2 tabIndex={-1}>Fair Play</h2>
          <p>Rated games where a player’s moves match a chess engine far more than their rating explains. This is evidence, not proof: look at the games before acting. Nobody is banned automatically.</p>
        </div>
        <button type="button" className="cc-btn" data-size="sm" onClick={queue.reload} disabled={queue.loading}><RefreshCw size={14} /> Refresh</button>
      </div>
      {q?.storage === 'file' && (
        <div className="cc-note" data-tone="warning" role="status">The server has no database connected, so these results are erased at the next release or restart.</div>
      )}
      {queue.error ? <ErrorNote error={queue.error} retry={queue.reload} /> : !q ? <SkeletonRows rows={5} /> : !q.games.length ? (
        <Empty>No games are waiting for review.</Empty>
      ) : (
        <section className="cc-panel" aria-label="Games to review">
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 12 }}>
            {q.games.map(g => (
              <li key={`${g.matchId}-${g.uid}-${g.at}`} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  <b>{q.names[g.uid] || g.uid}</b> <span className="muted">rated {g.rating}, played {g.color === 'w' ? 'White' : 'Black'}, <time title={fmtTime(g.at)}>{ago(g.at)}</time></span>
                  <div>{Math.round(g.stats.engineEquivalentRate * 100)}% of {g.stats.analysed} checked moves match the engine, average loss {Math.round(g.stats.acpl)} centipawns.</div>
                  <div className="muted">{g.reasons.join('; ')}</div>
                  <div className="muted">Game {g.matchId}</div>
                </div>
                <button type="button" className="cc-btn" data-size="sm" onClick={() => go('users', { uid: g.uid })}>Open account</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
};

export default FairPlay;
