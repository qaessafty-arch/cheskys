import type { Connection } from '../adapters/socket';
import type { Session } from '../adapters/session';
import { pathFor } from '../router';
import { KEY, LOOK } from '../design/Button';
import { Link } from './Link';

const CONNECTION: Record<Connection, string> = { idle: '', connecting: 'Connecting…', connected: 'Connected', lost: 'Reconnecting…' };

export function PageHeader({ title, session, connection }: { title: string; session: Session; connection: Connection }) {
  const up = connection === 'connected';
  return (
    <header className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 px-4 pt-[env(safe-area-inset-top)] lg:min-h-20 lg:px-10 short:min-h-12">
      <h1 className="display text-2xl lg:text-3xl">{title}</h1>
      <div className="flex items-center gap-3 text-sm">
        {/* A connection that works needs no words on screen, only one that does not. */}
        <span data-testid="connection" role="status" className="flex items-center gap-2 text-warning">
          {connection !== 'idle' && <span aria-hidden className={`size-2 ${up ? 'bg-success' : 'bg-warning'}`} />}
          <span className={up ? 'sr-only' : ''}>{CONNECTION[connection]}</span>
        </span>
        {!session.loading && (session.name
          ? <Link href={pathFor('identity')} className="flex min-h-11 items-center gap-3 rounded-md font-semibold hover:text-accent-text">
              <span className="max-w-56 truncate max-sm:sr-only">{session.name}</span>
              <span aria-hidden className="display grid size-9 place-items-center rounded-md bg-board-light text-lg text-background">{[...session.name][0].toUpperCase()}</span>
            </Link>
          : <Link href={pathFor('identity')} className={`${KEY} px-5 ${LOOK.secondary}`}>Sign in</Link>)}
      </div>
    </header>
  );
}
