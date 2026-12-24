import { WORLDS, type World } from '../arena/worlds';
import { OWNED_WORLDS } from './owned';

const known = (id: string | null | undefined): World | undefined => WORLDS.find(w => w.id === id) ?? OWNED_WORLDS.find(w => w.id === id);
export const isWorld = (id: string | null | undefined) => !!known(id);
export const worldById = (id: string | null | undefined): World => known(id) ?? WORLDS[0];
