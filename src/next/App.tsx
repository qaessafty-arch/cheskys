import { useEffect, useRef } from 'react';
import { DESTINATIONS, usePage } from './router';
import { Shell } from './shell/Shell';
import { Placeholder } from './pages/Placeholder';
import { Identity } from './pages/Identity';
import { useSession } from './adapters/session';
import { useConnection } from './adapters/socket';

export function App() {
  const page = usePage();
  const session = useSession();
  const connection = useConnection(session.uid);
  const title = DESTINATIONS.find(d => d.id === page)?.title ?? 'Page not found';
  const content = useRef<HTMLElement>(null);
  const shown = useRef(title);

  useEffect(() => {
    document.title = `${title} · Cheskys`;
    // After a navigation, keyboard and screen-reader users start at the new page.
    if (shown.current !== title) content.current?.focus();
    shown.current = title;
  }, [title]);

  return (
    <Shell page={page} title={title} session={session} connection={connection} contentRef={content}>
      {page === 'identity' ? <Identity session={session} /> : <Placeholder page={page} />}
    </Shell>
  );
}
