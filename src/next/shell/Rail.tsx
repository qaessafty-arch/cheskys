import { DESTINATIONS, pathFor, type PageId } from '../router';
import { ICONS } from './icons';
import { Link } from './Link';

/** Desktop navigation. */
export function Rail({ page }: { page: PageId | null }) {
  return (
    <nav aria-label="Main" className="hidden w-56 shrink-0 border-e border-border bg-surface p-3 lg:block">
      <p className="px-3 py-3 text-xl font-bold tracking-wide">CHESKYS</p>
      <ul className="space-y-1">
        {DESTINATIONS.map(d => {
          const Icon = ICONS[d.id];
          return (
            <li key={d.id}>
              <Link href={pathFor(d.id)} aria-current={d.id === page ? 'page' : undefined}
                className="flex min-h-11 items-center gap-3 rounded-md border-s-2 border-transparent px-3 text-sm font-medium text-text-secondary hover:bg-surface-raised hover:text-text-primary aria-[current=page]:border-accent aria-[current=page]:bg-surface-raised aria-[current=page]:text-text-primary">
                <Icon aria-hidden className="size-5" />{d.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
