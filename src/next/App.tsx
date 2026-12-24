import { Suspense, lazy, useEffect, useRef } from 'react';
import { DESTINATIONS, useRoute } from './router';
import { Notice } from './design/states';
import { InstallApp } from './pwa/notices';
import { Shell } from './shell/Shell';
import { NotFound } from './pages/NotFound';
import { Command } from './pages/Command';
import { useSession } from './adapters/session';
import { useConnection } from './adapters/socket';
import { worn } from './look/look';

/**
 * Every page but the first is a file of its own. The rest are fetched once the open page is idle,
 * so moving around stays immediate and the first page does not wait for them.
 */
const pages = {
  play: () => import('./pages/Play'),
  match: () => import('./pages/Match'),
  bot: () => import('./pages/Bot'),
  watch: () => import('./pages/Watch'),
  analysis: () => import('./pages/Analysis'),
  academy: () => import('./pages/Academy'),
  competition: () => import('./pages/Competition'),
  identity: () => import('./pages/Identity'),
};
const Play = lazy(() => pages.play().then(m => ({ default: m.Play })));
const Match = lazy(() => pages.match().then(m => ({ default: m.Match })));
const BotGame = lazy(pages.bot);
const Watch = lazy(() => pages.watch().then(m => ({ default: m.Watch })));
const Analysis = lazy(pages.analysis);
const Academy = lazy(pages.academy);
const Competition = lazy(() => pages.competition().then(m => ({ default: m.Competition })));
const Look = lazy(() => import('./look/Look'));
const Kept = lazy(() => import('./look/Kept'));
const Identity = lazy(() => pages.identity().then(m => ({ default: m.Identity })));

function useOtherPages() {
  useEffect(() => {
    const later = setTimeout(() => {
      // The Academy's question bank is large; it is fetched when opened.
      for (const [name, load] of Object.entries(pages)) if (name !== 'academy') load().catch(() => { /* asked for again when opened */ });
    }, 4000);
    return () => clearTimeout(later);
  }, []);
}

export function App() {
  useOtherPages();
  const { page, id, watch, visit } = useRoute();
  const session = useSession();
  const connection = useConnection(session.uid);
  const title = page === 'match' ? (watch ? 'Watching' : 'Game') : page === 'bot' ? 'Bot game' : DESTINATIONS.find(d => d.id === page)?.title ?? 'Page not found';
  const content = useRef<HTMLElement>(null);
  const shown = useRef(title);

  useEffect(() => {
    document.title = `${title} · Cheskys`;
    // After a navigation, keyboard and screen-reader users start at the new page.
    if (shown.current !== title) content.current?.focus();
    shown.current = title;
  }, [title]);

  return (
    <Shell page={page === 'match' ? (watch ? 'watch' : 'play') : page === 'bot' ? 'play' : page} inGame={page === 'match' || page === 'bot'} title={title} session={session} connection={connection} contentRef={content}>
      {session.uid && worn() && <Suspense><Kept /></Suspense>}
      <Suspense fallback={<Notice title={`Opening ${title}…`} />}>
      {page === 'command' ? <Command session={session} />
        : page === 'identity' ? <><Identity session={session} /><Look /><InstallApp /></>
        : page === 'play' ? <Play />
        : page === 'watch' ? <Watch />
        : page === 'analysis' ? <Analysis key={visit} />
        : page === 'academy' ? <Academy key={visit} session={session} />
        : page === 'competition' ? <Competition session={session} tournamentId={id} />
        : page === 'match' ? <Match key={id} matchId={id} watching={watch} ready={!session.loading} />
        : page === 'bot' ? <BotGame key={visit} />
        : <NotFound />}
      </Suspense>
    </Shell>
  );
}
