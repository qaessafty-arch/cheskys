import type { Connection } from '../adapters/socket';
import type { Session } from '../adapters/session';
import { pathFor } from '../router';
import { Link } from './Link';

const CONNECTION: Record<Connection, string> = { idle: '', connecting: 'Connecting…', connected: 'Connected', lost: 'Reconnecting…' };

export function PageHeader({ title, session, connection }: { title: string; session: Session; connection: Connection }) {
  return (
    <header className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 border-b border-border px-4 pt-[env(safe-area-inset-top)]">
      <h1 className="text-xl font-semibold">{title}</h1>
      <div className="flex items-center gap-4 text-sm">
        <span data-testid="connection" role="status" className={connection === 'connected' ? 'text-success' : 'text-warning'}>{CONNECTION[connection]}</span>
        {!session.loading && (
          <Link href={pathFor('identity')} className="flex min-h-11 items-center font-medium text-accent-text">
            <span className="max-w-32 truncate">{session.name ?? 'Sign in'}</span>
          </Link>
        )}
      </div>
    </header>
  );
}
