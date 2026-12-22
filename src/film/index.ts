/** Game Film's door for the rest of the app. The player, and all it needs, loads only when a film is opened. */
import { lazy } from 'react';

export const FilmPlayer = lazy(() => import('./FilmPlayer').then(m => ({ default: m.FilmPlayer })));
export { filmOf, MIN_FILM_PLIES } from './fromRecord';
export type { FilmSource } from './fromRecord';
