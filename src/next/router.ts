import { useEffect, useState } from 'react';

/** The seven destinations of the navigation, and the game screen that Play and Watch open. */
export type RouteId = PageId | 'match';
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

/** An online game, to play or (`watch`) to look at. */
export const matchPath = (id: string, watch = false): string => `${BASE}/match?id=${encodeURIComponent(id)}${watch ? '&watch=1' : ''}`;

export const tournamentPath = (id: string): string => `${pathFor('competition')}?id=${encodeURIComponent(id)}`;

/** A lesson, the quiz of a level, or puzzles (`daily`, `practice`). */
export const academyPath = (kind: 'lesson' | 'quiz' | 'puzzle', id: string): string => `${pathFor('academy')}?${kind}=${encodeURIComponent(id)}`;

export function pageFromPath(pathname: string): RouteId | null {
  const path = pathname.toLowerCase().replace(/\/index\.html$/, '').replace(/\/+$/, '');
  if (path === BASE) return 'command';
  if (path === `${BASE}/match`) return 'match';
  return DESTINATIONS.find(d => d.id !== 'command' && path === `${BASE}/${d.id}`)?.id ?? null;
}

const CHANGE = 'cheskys:next-navigate';

export function navigate(path: string): void {
  if (path === window.location.pathname + window.location.search) return;
  window.history.pushState(null, '', path);
  window.dispatchEvent(new Event(CHANGE));
}

/** `id` is the game or tournament in the address; `visit` changes with every navigation. */
export interface Route { page: RouteId | null; id: string; watch: boolean; visit: number }

let visits = 0;
function readRoute(): Route {
  const params = new URLSearchParams(window.location.search);
  return { page: pageFromPath(window.location.pathname), id: params.get('id') ?? '', watch: params.get('watch') === '1', visit: ++visits };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const read = () => setRoute(readRoute());
    window.addEventListener('popstate', read);
    window.addEventListener(CHANGE, read);
    return () => { window.removeEventListener('popstate', read); window.removeEventListener(CHANGE, read); };
  }, []);
  return route;
}
