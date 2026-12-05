/**
 * Which theme wins when this device and the signed-in account disagree.
 *
 * Every real theme change is stamped with `uiThemeAt` (milliseconds). The newer stamp wins,
 * on every device, so two devices that changed the theme at different moments converge on
 * the later choice. A tie keeps the local value, so a device never flips because of its own
 * write echoing back. An account value with no stamp (saved before this existed) only
 * applies on a device that has never chosen a theme itself.
 */
export interface ThemeChoice {
  id?: string;
  at?: number;
}

export type ThemeWinner = 'local' | 'remote';

export function resolveTheme(local: ThemeChoice, remote: ThemeChoice): ThemeWinner {
  if (!remote.id) return 'local';
  if (!local.id) return 'remote';
  const l = typeof local.at === 'number' ? local.at : 0;
  const r = typeof remote.at === 'number' ? remote.at : 0;
  if (r > l) return 'remote';
  return 'local';
}

/** Adds the timestamp to a settings patch when it really changes the theme. */
export function stampThemeChange<T extends { uiThemeId?: string; uiThemeAt?: number }>(
  prev: { uiThemeId?: string },
  patch: T,
  now: number = Date.now()
): T {
  if (patch.uiThemeId && patch.uiThemeId !== prev.uiThemeId && patch.uiThemeAt === undefined) {
    return { ...patch, uiThemeAt: now };
  }
  return patch;
}
