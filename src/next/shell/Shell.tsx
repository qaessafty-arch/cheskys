import type { ReactNode, Ref } from 'react';
import type { PageId } from '../router';
import type { Connection } from '../adapters/socket';
import type { Session } from '../adapters/session';
import { BottomNav } from './BottomNav';
import { UpdateNotice } from '../pwa/notices';
import { OfflineNotice } from './OfflineNotice';
import { PageHeader } from './PageHeader';
import { Rail } from './Rail';

export function Shell({ page, inGame, title, session, connection, contentRef, children }: {
  page: PageId | null; inGame: boolean; title: string; session: Session; connection: Connection; contentRef: Ref<HTMLElement>; children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh">
      <a href="#content" className="sr-only rounded-md bg-accent-strong px-4 py-3 text-white focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-10"
        onClick={e => { e.preventDefault(); document.getElementById('content')?.focus(); }}>
        Skip to content
      </a>
      <Rail page={page} />
      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineNotice />
        {/* Never during a game: updating reloads the page. */}
        {!inGame && <UpdateNotice />}
        <PageHeader title={title} session={session} connection={connection} />
        <main id="content" ref={contentRef} tabIndex={-1} className={`flex-1 ${inGame ? 'p-2 lg:px-10 lg:pb-6 lg:pt-0' : 'px-4 pb-8 pt-1 lg:px-10 lg:pb-12 lg:pt-2'}`}>{children}</main>
        {/* On a phone the board needs the room; the game screen has its own way back. */}
        {!inGame && <BottomNav page={page} />}
      </div>
    </div>
  );
}
