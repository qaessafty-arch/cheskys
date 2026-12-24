import { DESTINATIONS, pathFor, type PageId } from '../router';
import { ICONS } from './icons';
import { Link } from './Link';

export function Wordmark({ className = '' }: { className?: string }) {
  return <span className={`flex items-center gap-3 ${className}`}><img src="/next/icons/icon-192.png" alt="" width="36" height="36" className="size-9 rounded-md" /><span className="display text-xl">Cheskys</span></span>;
}

/** Desktop navigation. */
export function Rail({ page }: { page: PageId | null }) {
  return (
    <nav aria-label="Main" className="sticky top-0 hidden h-dvh w-60 shrink-0 overflow-y-auto bg-surface py-5 lg:block">
      <Wordmark className="mb-6 px-6" />
      <ul>
        {DESTINATIONS.map(d => {
          const Icon = ICONS[d.id];
          return (
            <li key={d.id}>
              <Link href={pathFor(d.id)} aria-current={d.id === page ? 'page' : undefined}
                className="group flex min-h-12 items-center gap-4 border-s-4 border-transparent px-5 text-base font-medium text-text-secondary hover:bg-surface-raised hover:text-text-primary aria-[current=page]:border-accent aria-[current=page]:bg-surface-raised aria-[current=page]:font-semibold aria-[current=page]:text-text-primary">
                <Icon aria-hidden className="size-5 group-aria-[current=page]:text-accent-text" />{d.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
