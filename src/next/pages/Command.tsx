import { Suspense, lazy } from 'react';
import { useAuth } from '../../context/AuthContext';
import type { Session } from '../adapters/session';
import { myGame } from '../competition/rules';
import { useTournaments } from '../competition/Tournaments';
import { Games } from '../identity/Account';
import { LiveGame, YourGame, useLiveGames } from '../match/lists';
import { academyPath, pathFor, tournamentPath } from '../router';
import { useOnline } from '../shell/OfflineNotice';
import { Link } from '../shell/Link';

const Today = lazy(() => import('../academy/Today'));
const link = 'inline-flex min-h-11 items-center font-semibold text-accent-text';
const card = 'rounded-lg border border-border bg-surface p-4 lg:p-6';

/** What needs this player now, then the shortest way into everything else. */
export function Command({ session }: { session: Session }) {
  const { user, profile } = useAuth();
  const online = useOnline();
  const live = useLiveGames();
  const account = session.signedIn && !session.isGuest && user;
  const turn = useTournaments()?.find(t => myGame(t, session.uid));
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-6">
      <YourGame className="lg:col-span-2" />
      {turn && (
        <section aria-label="Your tournament" className="rounded-lg border border-accent bg-surface p-4 lg:col-span-2 lg:p-6">
          <h2 className="text-base font-semibold">Your tournament game is ready</h2>
          <Link href={tournamentPath(turn.id)} className={link}>Go to {turn.name}</Link>
        </section>
      )}

      <section aria-label="Play" className={`${card} space-y-4`}>
        <h2 className="text-2xl font-semibold">{session.name ? `Ready, ${session.name}?` : 'Play chess'}</h2>
        <p className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href={pathFor('play')} className="inline-flex min-h-12 items-center rounded-md bg-accent-strong px-6 font-semibold text-white hover:bg-accent-hover">Play now</Link>
          <Link href={pathFor('analysis')} className={link}>Analyse a game</Link>
          <Link href={pathFor('competition')} className={link}>Tournaments</Link>
        </p>
      </section>

      <section aria-label="Your standing" className={card}>
        {/* The height is kept while the account loads, so nothing moves. */}
        <div className="min-h-24">
          {session.loading ? <p role="status" className="text-sm text-text-secondary">Checking your sign-in…</p>
            : account ? <>
              <p className="text-sm text-text-secondary">Your rating</p>
              <p className="text-3xl font-semibold tabular-nums">{profile?.elo ?? 800}</p>
              <p className="text-sm text-text-secondary">{Number(profile?.wins) || 0} won, {Number(profile?.losses) || 0} lost, {Number(profile?.draws) || 0} drawn</p>
            </> : <>
              <p className="text-sm">{session.isGuest ? 'You are a guest. ' : ''}An account keeps your rating and your games.</p>
              <Link href={pathFor('identity')} className={link}>{session.isGuest ? 'Your guest account' : 'Sign in'}</Link>
            </>}
        </div>
      </section>

      <div className="min-w-0 space-y-6">
        {account && <Games uid={user.uid} first={3} />}
        <section aria-label="Live now" className="space-y-3">
          <h2 className="text-xl font-semibold">Live now</h2>
          {!online ? <p className="text-sm text-text-secondary">Live games show when you are connected.</p>
            : !live ? <p role="status" className="text-sm text-text-secondary">Looking for live games…</p>
            : !live.length ? <p className="text-sm text-text-secondary">No one is playing right now.</p>
            : <>
              <ul className="grid gap-3 sm:grid-cols-2">{live.slice(0, 2).map(m => <li key={m.id}><LiveGame game={m} /></li>)}</ul>
              {live.length > 2 && <Link href={pathFor('watch')} className={link}>All {live.length} live games</Link>}
            </>}
        </section>
      </div>

      <section aria-label="Learn" className={`${card} space-y-2`}>
        <h2 className="text-base font-semibold">Learn</h2>
        <p className="min-h-10 text-sm text-text-secondary"><Suspense fallback="A new puzzle every day."><Today /></Suspense></p>
        <p className="flex flex-wrap gap-x-4"><Link href={academyPath('puzzle', 'daily')} className={link}>Puzzle of the day</Link><Link href={pathFor('academy')} className={link}>Lessons</Link></p>
      </section>
    </div>
  );
}
