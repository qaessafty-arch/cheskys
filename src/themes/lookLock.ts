/**
 * While a game is being played the look stays as it is: the theme, the board, the pieces and
 * the 3D room are chosen in the Themes room, before or after a game. App says when a game is
 * on; everything that could change the look asks here, and the settings refuse a change too.
 */
import { useSyncExternalStore } from 'react';
import type { AppSettings } from '../types/chess';

export const LOOK_KEYS = [
  'uiThemeId', 'uiThemeAt', 'boardTheme', 'pieceTheme', 'whitePieceTheme', 'blackPieceTheme',
  'boardView', 'spatialRoom', 'spatialSet', 'spatialLight', 'fxIntensity', 'customBackground',
] as const satisfies readonly (keyof AppSettings)[];

let locked = false;
const listeners = new Set<() => void>();

export const isLookLocked = () => locked;

export function setLookLocked(on: boolean): void {
  if (on === locked) return;
  locked = on;
  listeners.forEach(tell => tell());
}

export const useLookLocked = () => useSyncExternalStore(tell => { listeners.add(tell); return () => { listeners.delete(tell); }; }, isLookLocked, () => false);

/**
 * The settings with the look put back to what it was. One change stays allowed: leaving 3D,
 * which the board asks for when the browser cannot draw it.
 */
export function keepLook(prev: AppSettings, next: AppSettings): AppSettings {
  const kept = { ...next } as Record<string, unknown>;
  for (const key of LOOK_KEYS) {
    if (key === 'boardView' && next.boardView === '2d') continue;
    kept[key] = prev[key];
  }
  return kept as unknown as AppSettings;
}
