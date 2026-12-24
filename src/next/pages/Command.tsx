import { Suspense, lazy } from 'react';
import { useAuth } from '../../context/AuthContext';
import type { Session } from '../adapters/session';
import { myGame } from '../competition/rules';
import { useTournaments } from '../competition/Tournaments';
import { BIG } from '../design/Button';
import { Games } from '../identity/Account';
import { LiveGame, YourGame, useLiveGames } from '../match/lists';
import { academyPath, pathFor, tournamentPath } from '../router';
import { useOnline } from '../shell/OfflineNotice';
import { Link } from '../shell/Link';

const Today = lazy(() => import('../academy/Today'));
const link = 'inline-flex min-h-11 items-center font-semibold text-accent-text';
const quiet = 'inline-flex min-h-11 items-center font-semibold text-text-primary underline decoration-border-strong underline-offset-4 hover:decoration-accent-text';

/** What needs this player now, then the shortest way into everything else. */
export function Command({ session }: { session: Session }) {
  const { user, profile } = useAuth();
  const online = useOnline();
  const live = useLiveGames();
  const account = session.signedIn && !session.isGuest && user;
  const shown = account ? 2 : 3;
  const turn = useTournaments()?.find(t => myGame(t, session.uid));
  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-4 lg:grid-cols-3 lg:gap-5">
      <YourGame className="lg:col-span-3" />
      {turn && (
        <section aria-label="Your tournament" className="slab border-s-4 border-reward p-5 lg:col-span-3 lg:p-6">
          <h2 className="display text-xl">Your tournament game is ready</h2>
          <Link href={tournamentPath(turn.id)} className={link}>Go to {turn.name}</Link>
        </section>
      )}

      <section aria-label="Play" className="slab relative isolate flex min-h-80 flex-col justify-end overflow-hidden p-6 sm:min-h-96 lg:col-span-2 lg:h-full lg:min-h-[30rem] lg:p-10 short:min-h-60">
        {/* Black disappears into the block, so only the pieces are left. */}
        <img src="/home/hero-king-960.webp" srcSet="/home/hero-king-560.webp 560w, /home/hero-king-960.webp 960w" sizes="(min-width: 1024px) 480px, 60vw" alt="" fetchPriority="high"
          className="absolute inset-y-0 end-0 -z-10 h-full w-3/4 object-cover object-[50%_22%] opacity-90 mix-blend-screen [mask-image:linear-gradient(to_right,transparent,#000_45%)] sm:w-3/5" />
        <h2 className="display max-w-[10ch] break-words text-4xl sm:text-5xl">{session.name ? `Ready, ${session.name}?` : 'Play chess'}</h2>
        <p className="mt-6"><Link href={pathFor('play')} className={BIG}>Play now</Link></p>
        <p className="mt-3 flex flex-wrap gap-x-6"><Link href={pathFor('analysis')} className={quiet}>Analyse a game</Link><Link href={pathFor('competition')} className={quiet}>Tournaments</Link></p>
      </section>

      <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:h-full lg:grid-cols-1 lg:grid-rows-[1fr_auto] lg:gap-5">
        <section aria-label="Your standing" className="slab flex min-h-44 flex-col justify-center p-6">
          {session.loading ? <p role="status" className="text-sm text-text-secondary">Checking your sign-in…</p>
            : account ? <>
              <p className="text-sm text-text-secondary">Your rating</p>
              <p className="display text-6xl tabular-nums">{profile?.elo ?? 800}</p>
              <p className="mt-2 text-sm text-text-secondary">{Number(profile?.wins) || 0} won, {Number(profile?.losses) || 0} lost, {Number(profile?.draws) || 0} drawn</p>
            </> : <>
              <p className="display text-2xl">{session.isGuest ? 'You are a guest.' : 'Get a rating.'}</p>
              <p className="mt-2 text-text-secondary">An account keeps your rating and your games.</p>
              <p><Link href={pathFor('identity')} className={link}>{session.isGuest ? 'Your guest account' : 'Sign in'}</Link></p>
            </>}
        </section>
        <section aria-label="Learn" className="slab space-y-4 p-6">
          <h2 className="display text-xl">Puzzle of the day</h2>
          <div className="min-h-32 sm:min-h-40"><Suspense fallback={<p className="text-sm text-text-secondary">A new puzzle every day.</p>}><Today /></Suspense></div>
          <p className="flex flex-wrap gap-x-6"><Link href={academyPath('puzzle', 'daily')} className={link}>Solve today's puzzle</Link><Link href={pathFor('academy')} className={link}>Lessons</Link></p>
        </section>
      </div>

      <section aria-label="Live now" className={`min-w-0 space-y-4 pt-4 ${account ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-6">
          <h2 className="display text-2xl">Live now</h2>
          {live && live.length > shown && <Link href={pathFor('watch')} className={link}>All {live.length} live games</Link>}
        </div>
        {!online ? <p className="text-text-secondary">Live games show when you are connected.</p>
          : !live ? <p role="status" className="text-text-secondary">Looking for live games…</p>
          : !live.length ? <p className="text-text-secondary">No one is playing right now.</p>
          : <ul className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5 ${account ? '' : 'lg:grid-cols-3'}`}>{live.slice(0, shown).map(m => <li key={m.id} className="min-w-0"><LiveGame game={m} /></li>)}</ul>}
      </section>
      {account && <div className="min-w-0 pt-4"><Games uid={user.uid} first={3} /></div>}
    </div>
  );
}
