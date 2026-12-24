import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { fetchCloudGameLogs } from '../../services/loggingService';
import type { MatchLogRecord } from '../../types/chess';
import type { Session } from '../adapters/session';
import { Button } from '../design/Button';
import { Panel } from '../design/Panel';
import { pathFor } from '../router';
import { Link } from '../shell/Link';
import { readGame, toParams } from '../analysis/line';
import { gameLine, gamesOf, winRate } from './gameLine';

const link = 'inline-flex min-h-11 items-center font-semibold text-accent-text';
const FIRST = 10;

export function Account({ session, busy, onSignOut }: { session: Session; busy: boolean; onSignOut: () => void }) {
  const { user, profile } = useAuth();
  const signOut = <Button look="secondary" disabled={busy} onClick={onSignOut}>Sign out</Button>;

  if (session.isGuest || !user) {
    return (
      <Panel>
        <h2 className="display break-words text-3xl text-text-primary lg:text-4xl">{session.name ?? 'Guest'}</h2>
        <p>You are playing as a guest. Ratings and game history are kept only for accounts.</p>
        <p>To make an account, sign out and sign in with Google or email.</p>
        <p>{signOut}</p>
      </Panel>
    );
  }
  const wins = Number(profile?.wins) || 0, losses = Number(profile?.losses) || 0, draws = Number(profile?.draws) || 0;
  const played = Math.max(Number(profile?.gamesPlayed) || 0, wins + losses + draws);
  const rate = winRate(wins, played);
  const numbers = [
    ['Rating', String(profile?.elo ?? 800)],
    ['Rated games', String(played)],
    ['Won, lost, drawn', `${wins}, ${losses}, ${draws}`],
    ['Win rate', rate === null ? 'No games yet' : `${rate}%`],
    ['Respect', String(profile?.respectPoints ?? 0)],
  ];
  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <section aria-label="Your account" className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="truncate display text-4xl">{session.name}</h2>
          {profile?.username && <p dir="ltr" className="text-sm text-text-secondary">@{profile.username}</p>}
        </div>
        {signOut}
      </section>
      <dl aria-label="Your numbers" className="slab grid grid-cols-2 gap-x-6 gap-y-6 p-6 sm:grid-cols-3 lg:grid-cols-5 lg:p-8">
        {numbers.map(([name, value]) => (
          <div key={name}><dt className="text-sm text-text-secondary">{name}</dt><dd className="display mt-1 text-2xl tabular-nums lg:text-3xl">{value}</dd></div>
        ))}
      </dl>
      <Games uid={user.uid} />
      <p className="text-sm text-text-secondary">Your photo, name, privacy, friends and sign-in methods are in <a href="/profile" className={link}>your profile in the current app</a>.</p>
    </div>
  );
}

function analyse(g: MatchLogRecord) {
  const game = g.pgn ? readGame(g.pgn) : null;
  return game?.uci.length ? <Link href={`${pathFor('analysis')}?${toParams(game, g.playerColor)}`} className={link} aria-label={`Analyse the game with ${g.opponentName}`}>Analyse</Link> : null;
}

/** Newest first. With `first` it is a short list that leads to the whole one. */
export function Games({ uid, first }: { uid: string; first?: number }) {
  const [games, setGames] = useState<MatchLogRecord[] | 'failed' | null>(null);
  const [all, setAll] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let here = true;
    setGames(null);
    fetchCloudGameLogs(uid).then(l => here && setGames(gamesOf(l)), () => here && setGames('failed'));
    return () => { here = false; };
  }, [uid, tries]);

  return (
    <section aria-label="Your games" className="space-y-3">
      <h2 className="display text-2xl">Your games</h2>
      {games === null ? <p role="status" className="text-sm text-text-secondary">Loading your games…</p>
        : games === 'failed' ? <div role="alert" className="space-y-3 text-sm"><p>Your games could not be loaded.</p><Button look="secondary" onClick={() => setTries(n => n + 1)}>Try again</Button></div>
        : !games.length ? <p className="text-sm text-text-secondary">No finished games yet. <Link href={pathFor('play')} className={link}>Play your first game</Link></p>
        : <>
          <ul className="divide-y divide-border slab">
            {games.slice(0, all ? undefined : first ?? FIRST).map(g => {
              const line = gameLine(g);
              return (
                <li key={g.id} className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 px-4 py-3 text-sm">
                  <span className={`font-semibold ${line.result === 'Won' ? 'text-success' : line.result === 'Lost' ? 'text-danger' : 'text-text-secondary'}`}>{line.result}</span>
                  <span className="min-w-0"><span className="block truncate font-semibold">{g.opponentName}{g.opponentElo ? <span className="font-normal text-text-secondary"> {g.opponentElo}</span> : null}</span>
                    <span className="block text-text-secondary">{line.details}</span>{analyse(g)}</span>
                  <span className="text-end tabular-nums"><span dir="ltr" className="block font-semibold">{line.change}</span>
                    <time dateTime={g.date} className="block text-text-secondary">{new Date(g.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</time></span>
                </li>
              );
            })}
          </ul>
          {first && games.length > first ? <Link href={pathFor('identity')} className={link}>All your games</Link>
            : games.length > FIRST && !all && <Button look="secondary" onClick={() => setAll(true)}>Show all {games.length}</Button>}
        </>}
    </section>
  );
}
