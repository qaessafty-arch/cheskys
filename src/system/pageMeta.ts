/**
 * What search engines and link previews are told about each address.
 *
 * The server writes this into the page it sends (server/system/pageHtml.ts) and the app keeps the
 * tab title in step as the player moves around. Without it every address called itself the home
 * page, so only the home page could be found in search.
 */
export const SITE = 'https://www.cheskys.online';

export interface PageMeta {
  title: string;
  description: string;
  /** Absolute address search engines should list. */
  canonical: string;
  /** False for screens that are personal, private or empty without an account. */
  index: boolean;
}

const HOME = {
  title: 'Cheskys: play chess online, solve puzzles and learn',
  description: 'Play chess online with friends or players around the world, take on computer opponents, race through puzzles and learn with lessons. In English, Kurdish and Arabic.',
};

/** Public screens, by the first part of their address (see screenRoutes.ts). */
const PUBLIC: Record<string, { title: string; description: string }> = {
  play: { title: 'Play chess online · Cheskys', description: 'Find an opponent for a bullet, blitz or rapid game, or invite a friend to a private room.' },
  ai: { title: 'Play chess against the computer · Cheskys', description: 'Choose a computer opponent at your level and play a full game of chess, in 2D or 3D.' },
  local: { title: 'Two players on one board · Cheskys', description: 'Play chess with someone next to you on the same phone, tablet or computer.' },
  watch: { title: 'Watch live chess games · Cheskys', description: 'Follow games that are being played on Cheskys right now.' },
  puzzles: { title: 'Chess puzzles · Cheskys', description: 'Find the best move in positions chosen for your level.' },
  race: { title: 'Puzzle race: three minutes of chess puzzles · Cheskys', description: 'Solve as many chess puzzles as you can in three minutes. Three misses end the race.' },
  daily: { title: 'Daily chess puzzle · Cheskys', description: 'One new chess puzzle every day.' },
  practice: { title: 'Chess tactics trainer · Cheskys', description: 'Practise forks, pins, mates and other chess tactics.' },
  analysis: { title: 'Chess analysis board · Cheskys', description: 'Set up a position or paste a game and see what the engine thinks.' },
  learn: { title: 'Chess coach · Cheskys', description: 'Exercises and advice that help you find and fix your mistakes.' },
  academy: { title: 'Chess lessons · Cheskys', description: 'Learn chess step by step, from how the pieces move to winning endgames.' },
  themes: { title: 'Boards, pieces and themes · Cheskys', description: 'Choose how your chess board, pieces and app look.' },
  tournaments: { title: 'Chess tournaments · Cheskys', description: 'Join chess tournaments and follow the brackets.' },
  leaderboard: { title: 'Chess leaderboard · Cheskys', description: 'The highest rated players on Cheskys.' },
};

/** Titles of the screens that stay out of search. */
const PRIVATE: Record<string, string> = {
  shop: 'Shop', profile: 'Profile', login: 'Sign in', room: 'Private room', match: 'Online game',
  authoring: 'Create a puzzle', history: 'My games', database: 'Opening database',
};

/** The public addresses, for the sitemap check. */
export const PUBLIC_SEGMENTS = Object.keys(PUBLIC);

export function pageMeta(pathname: string): PageMeta {
  const seg = pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (seg === '' || seg === 'index.html') return { ...HOME, canonical: `${SITE}/`, index: true };
  if (Object.prototype.hasOwnProperty.call(PUBLIC, seg)) return { ...PUBLIC[seg], canonical: `${SITE}/${seg}`, index: true };
  const known = Object.prototype.hasOwnProperty.call(PRIVATE, seg) ? PRIVATE[seg] : null;
  return { title: known ? `${known} · Cheskys` : 'Cheskys', description: HOME.description, canonical: `${SITE}/`, index: false };
}
