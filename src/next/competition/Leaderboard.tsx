import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { fetchRankForScore, fetchRankedPlayers, type LeaderboardSort, type RankedPlayer } from '../../services/leaderboardService';
import type { Session } from '../adapters/session';
import { Button } from '../design/Button';
import { pathFor } from '../router';
import { Link } from '../shell/Link';
import { realPlayers } from './rules';

const link = 'inline-flex min-h-11 items-center font-semibold text-accent-text';
const TOP = 50;

export function Leaderboard({ session }: { session: Session }) {
  const { user, profile } = useAuth();
  const [sort, setSort] = useState<LeaderboardSort>('elo');
  const [rows, setRows] = useState<RankedPlayer[] | 'failed' | null>(null);
  const [mine, setMine] = useState<number | null>(null);
  const [tries, setTries] = useState(0);
  const uid = user?.uid;
  const played = Number(profile?.gamesPlayed) || 0;
  const score = Number(sort === 'elo' ? profile?.elo : profile?.respectPoints);

  useEffect(() => {
    if (!uid) return;
    let here = true;
    setRows(null);
    fetchRankedPlayers(sort, TOP + 3, uid).then(r => here && setRows(realPlayers(r).slice(0, TOP)), () => here && setRows('failed'));
    return () => { here = false; };
  }, [uid, sort, tries]);
  const listed = Array.isArray(rows) && rows.some(r => r.uid === uid);
  useEffect(() => {
    setMine(null);
    if (!uid || !Array.isArray(rows) || listed || !played || !Number.isFinite(score)) return;
    let here = true;
    void fetchRankForScore(sort, score).then(r => here && setMine(r));
    return () => { here = false; };
  }, [uid, rows, listed, played, score, sort]);

  return (
    <section aria-labelledby="board" className="slab space-y-4 p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="board" className="display text-3xl lg:text-4xl">Leaderboard</h2>
        <div role="group" aria-label="Order by" className="flex gap-2">
          {([['elo', 'Rating'], ['respect', 'Respect']] as const).map(([id, name]) => (
            <Button key={id} look="secondary" aria-pressed={sort === id} onClick={() => setSort(id)} className="aria-pressed:bg-accent-strong aria-pressed:text-white">{name}</Button>
          ))}
        </div>
      </div>
      {session.loading ? null : !uid ? <p className="text-text-secondary">The leaderboard is for players with an account. <Link href={pathFor('identity')} className={link}>Sign in</Link></p>
        : rows === null ? <p role="status" className="text-sm text-text-secondary">Loading the leaderboard…</p>
        : rows === 'failed' ? <div role="alert" className="space-y-3 text-sm"><p>The leaderboard could not be loaded.</p><Button look="secondary" onClick={() => setTries(n => n + 1)}>Try again</Button></div>
        : !rows.length ? <p className="text-sm text-text-secondary">No one has finished a rated game yet.</p>
        : <>
          {!listed && <p className="text-sm">{!played ? 'Finish a rated game to get your place.' : mine ? `Your place: ${mine}` : ''}</p>}
          <table className="w-full table-fixed text-base">
            <thead className="text-sm text-text-secondary"><tr>
              <th scope="col" className="w-14 px-3 py-2 text-start font-normal">Place</th>
              <th scope="col" className="px-3 py-2 text-start font-normal">Player</th>
              <th scope="col" className="w-20 px-3 py-2 text-end font-normal">{sort === 'elo' ? 'Rating' : 'Respect'}</th>
              <th scope="col" className="hidden w-40 px-3 py-2 text-end font-normal sm:table-cell">Won, lost, drawn</th>
            </tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.uid} aria-current={r.uid === uid || undefined} className="border-t border-border aria-[current]:bg-surface-raised">
                <td className={`px-3 py-3 display text-xl tabular-nums ${r.rank <= 3 ? 'text-reward' : 'text-text-muted'}`}>{r.rank}</td>
                <th scope="row" className="truncate px-3 py-3 text-start font-semibold">{r.displayName}{r.uid === uid && ' (you)'}</th>
                <td className="px-3 py-3 text-end font-semibold tabular-nums">{sort === 'elo' ? r.elo : r.respectPoints}</td>
                <td className="hidden px-3 py-3 text-end tabular-nums text-text-secondary sm:table-cell">{r.wins}, {r.losses}, {r.draws}</td>
              </tr>
            ))}</tbody>
          </table>
        </>}
    </section>
  );
}
