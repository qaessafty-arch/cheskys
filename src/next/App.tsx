import { Suspense, lazy, useEffect, useRef } from 'react';
import { DESTINATIONS, useRoute } from './router';
import { Notice } from './design/states';
import { InstallApp } from './pwa/notices';
import { Shell } from './shell/Shell';
import { NotFound } from './pages/NotFound';
import { Identity } from './pages/Identity';
import { Command } from './pages/Command';
import { Competition } from './pages/Competition';
import { Match } from './pages/Match';
import { Play } from './pages/Play';
import { Watch } from './pages/Watch';
import { useSession } from './adapters/session';
import { useConnection } from './adapters/socket';

// Loaded when opened: the engine and the game review are not needed to play.
const Analysis = lazy(() => import('./pages/Analysis'));
const Academy = lazy(() => import('./pages/Academy'));

export function App() {
  const { page, id, watch, visit } = useRoute();
  const session = useSession();
  const connection = useConnection(session.uid);
  const title = page === 'match' ? (watch ? 'Watching' : 'Game') : DESTINATIONS.find(d => d.id === page)?.title ?? 'Page not found';
  const content = useRef<HTMLElement>(null);
  const shown = useRef(title);

  useEffect(() => {
    document.title = `${title} · Cheskys`;
    // After a navigation, keyboard and screen-reader users start at the new page.
    if (shown.current !== title) content.current?.focus();
    shown.current = title;
  }, [title]);

  return (
    <Shell page={page === 'match' ? (watch ? 'watch' : 'play') : page} inGame={page === 'match'} title={title} session={session} connection={connection} contentRef={content}>
      {page === 'command' ? <Command session={session} />
        : page === 'identity' ? <><Identity session={session} /><InstallApp /></>
        : page === 'play' ? <Play />
        : page === 'watch' ? <Watch />
        : page === 'analysis' ? <Suspense fallback={<Notice title="Opening the board…" />}><Analysis key={visit} /></Suspense>
        : page === 'academy' ? <Suspense fallback={<Notice title="Opening the Academy…" />}><Academy key={visit} session={session} /></Suspense>
        : page === 'competition' ? <Competition session={session} tournamentId={id} />
        : page === 'match' ? <Match key={id} matchId={id} watching={watch} ready={!session.loading} />
        : <NotFound />}
    </Shell>
  );
}
