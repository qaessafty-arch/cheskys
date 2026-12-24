import { useEffect, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { DESTINATIONS, pathFor, type PageId } from '../router';
import { ICONS } from './icons';
import { Link } from './Link';

const FIRST: PageId[] = ['command', 'play', 'watch', 'academy'];
const item = 'flex min-h-14 w-full min-w-11 flex-col items-center justify-center gap-1 border-t-[3px] border-transparent text-xs font-medium text-text-secondary aria-[current=page]:border-accent aria-[current=page]:bg-surface-raised aria-[current=page]:font-semibold aria-[current=page]:text-text-primary';

/** Phone navigation: four places and "More" for the rest. */
export function BottomNav({ page }: { page: PageId | null }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [page]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);

  const entry = (id: PageId) => {
    const d = DESTINATIONS.find(x => x.id === id)!;
    const Icon = ICONS[id];
    return (
      <Link href={pathFor(id)} aria-current={id === page ? 'page' : undefined} className={item}>
        <Icon aria-hidden className="size-5" />{d.title}
      </Link>
    );
  };

  return (
    <nav aria-label="Main" className="sticky bottom-0 z-20 bg-surface shadow-[0_-1px_0_var(--color-border),0_-16px_32px_rgb(8_13_23/0.7)] pb-[env(safe-area-inset-bottom)] lg:hidden">
      {open && (
        <ul id="more-pages" className="grid grid-cols-3 border-b border-border">
          {DESTINATIONS.filter(d => !FIRST.includes(d.id)).map(d => <li key={d.id}>{entry(d.id)}</li>)}
        </ul>
      )}
      <ul className="grid grid-cols-5">
        {FIRST.map(id => <li key={id}>{entry(id)}</li>)}
        <li>
          <button type="button" className={item} aria-expanded={open} aria-controls="more-pages" onClick={() => setOpen(o => !o)}>
            <Ellipsis aria-hidden className="size-5" />More
          </button>
        </li>
      </ul>
    </nav>
  );
}
