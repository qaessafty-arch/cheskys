import { useEffect, useState } from 'react';

export type PageId = 'command' | 'play' | 'watch' | 'analysis' | 'academy' | 'competition' | 'identity';

export const BASE = '/next';

/** The seven destinations. `current` is the same job in the app players use today. */
export const DESTINATIONS: { id: PageId; title: string; current: string }[] = [
  { id: 'command', title: 'Command', current: '/' },
  { id: 'play', title: 'Play', current: '/play' },
  { id: 'watch', title: 'Watch', current: '/watch' },
  { id: 'analysis', title: 'Analysis', current: '/analysis' },
  { id: 'academy', title: 'Academy', current: '/academy' },
  { id: 'competition', title: 'Competition', current: '/leaderboard' },
  { id: 'identity', title: 'Identity', current: '/profile' },
];

export const pathFor = (id: PageId): string => (id === 'command' ? `${BASE}/` : `${BASE}/${id}`);

export function pageFromPath(pathname: string): PageId | null {
  const path = pathname.toLowerCase().replace(/\/index\.html$/, '').replace(/\/+$/, '');
  if (path === BASE) return 'command';
  return DESTINATIONS.find(d => d.id !== 'command' && path === `${BASE}/${d.id}`)?.id ?? null;
}

const CHANGE = 'cheskys:next-navigate';

export function navigate(path: string): void {
  if (path === window.location.pathname) return;
  window.history.pushState(null, '', path);
  window.dispatchEvent(new Event(CHANGE));
}

export function usePage(): PageId | null {
  const [page, setPage] = useState(() => pageFromPath(window.location.pathname));
  useEffect(() => {
    const read = () => setPage(pageFromPath(window.location.pathname));
    window.addEventListener('popstate', read);
    window.addEventListener(CHANGE, read);
    return () => { window.removeEventListener('popstate', read); window.removeEventListener(CHANGE, read); };
  }, []);
  return page;
}
