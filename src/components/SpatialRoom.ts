/**
 * The rooms Spatial Chess can be played in: a library, a grand hall, a
 * mountain terrace and a photo studio. Each is built from curves, cylinders
 * and a few procedural textures (only the terrace's view is a picture) and is static,
 * so it costs nothing while the board is idle. Every room has an evening and
 * a daytime look.
 */
import { buildHall } from './room/hall';
import { buildLibrary } from './room/library';
import { buildStudio } from './room/studio';
import { buildTerrace } from './room/terrace';
import { Room, RoomKind, RoomMood, RoomOptions } from './room/kit';

export type { Room, RoomKind, RoomMood, RoomOptions };
export { ROOM_KINDS } from './room/kit';

export function buildRoom(kind: RoomKind, mood: RoomMood, options: RoomOptions = {}): Room {
  switch (kind) {
    case 'hall': return buildHall(mood);
    case 'terrace': return buildTerrace(mood, options);
    case 'studio': return buildStudio(mood, options.tint);
    default: return buildLibrary(mood);
  }
}
