import type { GameMode } from '../types/chess';

/**
 * Each app screen has its own address, so Back/Forward, deep links and refresh
 * work. Paths are one segment deep on purpose: the page loads its assets from
 * relative URLs (./assets/...), which only resolve from a top-level path.
 *
 * Home is the base path itself. An online match carries its id in the query
 * (/match?id=...), and a spectator adds &watch=1.
 */
export const SCREEN_PATHS: Record<GameMode, string> = {
  home: '',
  multiplayer: 'play',
  ai: 'ai',
  pass_and_play: 'local',
  watch: 'watch',
  puzzle: 'puzzles',
  puzzle_practice: 'practice',
  puzzle_race: 'race',
  daily_puzzle: 'daily',
  analysis: 'analysis',
  coach: 'learn',
  academy: 'academy',
  shop: 'shop',
  themes: 'themes',
  tournament: 'tournaments',
  leaderboard: 'leaderboard',
  profile_page: 'profile',
  login: 'login',
  private_room: 'room',
  online_match: 'match',
  authoring: 'authoring',
  logging: 'history',
  database: 'database',
  dev_panel: 'dev',
};

const MODE_BY_SEGMENT: Record<string, GameMode> = Object.fromEntries(
  (Object.entries(SCREEN_PATHS) as [GameMode, string][]).filter(([, seg]) => seg).map(([mode, seg]) => [seg, mode]),
);

/** Every screen segment except home, for the server rewrites and the route resolver. */
export const SCREEN_SEGMENTS: string[] = Object.keys(MODE_BY_SEGMENT);

export interface ScreenLocation {
  mode: GameMode;
  /** The online match to open (only for online_match). */
  matchId?: string;
  /** Opened as a spectator rather than a player. */
  spectate?: boolean;
  /** Another player's profile (only for profile_page): a uid or @username. */
  player?: string;
}

/** A match id as the app issues them: letters, digits, '_' and '-'. Anything else is rejected. */
const MATCH_ID = /^[A-Za-z0-9_-]{1,128}$/;
/** A profile key: a uid, or @ and a username. */
export const PLAYER_KEY = /^(@[a-z0-9_]{3,20}|[A-Za-z0-9_-]{6,128})$/;

/**
 * The screen for a path below the app base ("" for home, "play", "match", ...)
 * and its query string. Returns null for a segment that is not a screen.
 */
export function screenFromPath(segment: string, search = ''): ScreenLocation | null {
  const seg = segment.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (seg === '' || seg === 'index.html') return { mode: 'home' };
  const mode = MODE_BY_SEGMENT[seg];
  if (!mode) return null;
  if (mode === 'profile_page') {
    const player = new URLSearchParams(search).get('player') ?? '';
    return PLAYER_KEY.test(player) ? { mode, player } : { mode };
  }
  if (mode !== 'online_match') return { mode };
  const params = new URLSearchParams(search);
  const id = params.get('id') ?? '';
  // A match address without a usable id has nothing to open: the lobby is the closest screen.
  if (!MATCH_ID.test(id)) return { mode: 'multiplayer' };
  return { mode, matchId: id, spectate: params.get('watch') === '1' || undefined };
}

/** The path (relative to the app base, no leading slash) for a screen. */
export function pathForScreen(loc: ScreenLocation): string {
  const seg = SCREEN_PATHS[loc.mode] ?? '';
  if (loc.mode === 'profile_page' && loc.player && PLAYER_KEY.test(loc.player)) return `${seg}?player=${encodeURIComponent(loc.player)}`;
  if (loc.mode !== 'online_match') return seg;
  if (!loc.matchId || !MATCH_ID.test(loc.matchId)) return SCREEN_PATHS.multiplayer;
  return `${seg}?id=${encodeURIComponent(loc.matchId)}${loc.spectate ? '&watch=1' : ''}`;
}

/** The screen of the current address, given the deployment base ("/" or "/sub/"). */
export function screenFromLocation(pathname: string, search: string, base: string): ScreenLocation {
  const rest = pathname.startsWith(base) ? pathname.slice(base.length) : pathname.replace(/^\/+/, '');
  return screenFromPath(rest, search) ?? { mode: 'home' };
}

/** Whether two locations are the same address (so navigation does not stack duplicates). */
export function sameScreen(a: ScreenLocation, b: ScreenLocation): boolean {
  return pathForScreen(a) === pathForScreen(b);
}
