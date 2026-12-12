
/**
 * Who may reach the game server, and how a player is identified, once the site on
 * Vercel (cheskys.online) talks to the server on Render.
 *
 * - A player's address for rate limits is `req.ip` only (see httpRateLimit.clientKey):
 *   no header a client can write, such as `x-vercel-forwarded-for`, is read.
 * - Socket.IO cannot go through the rewrite (Vercel does not pass WebSocket
 *   upgrades), so the browser connects to Render directly. Only the site's own
 *   origins may open that connection, and a signed-in player proves who they are
 *   with a Firebase ID token, since the session cookie belongs to cheskys.online.
 */

/** Origins that serve the web app in production. */
export const PRODUCTION_ORIGINS = [
  'https://cheskys.online',
  'https://www.cheskys.online',
  'https://cheskys.vercel.app',
  'https://cheskys.onrender.com',
];

/** Local development and preview servers. Allowed only outside production. */
export const DEVELOPMENT_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];

type Env = Record<string, string | undefined>;

/**
 * Origins allowed to open a Socket.IO connection. ALLOWED_ORIGINS (comma-separated)
 * replaces the defaults; otherwise production allows the site's own origins and
 * development also allows local servers.
 */
export function allowedSocketOrigins(env: Env = process.env): Set<string> {
  const configured = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(o => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (configured.length) return new Set(configured);
  const origins = [...PRODUCTION_ORIGINS];
  if (env.NODE_ENV !== 'production') origins.push(...DEVELOPMENT_ORIGINS);
  return new Set(origins);
}

/**
 * Browsers always send Origin on a cross-site Socket.IO request, so a request from
 * another site is refused. A request with no Origin is not from a web page (a
 * native client, a health probe or a test) and is allowed: Origin checks only
 * protect browser users, and such a client still has to prove who it is.
 */
export function isAllowedSocketOrigin(origin: string | undefined, allowed: Set<string>): boolean {
  if (!origin) return true;
  return allowed.has(origin.replace(/\/+$/, ''));
}

/** Firebase Identity Toolkit endpoint for checking an ID token (the Auth emulator when one is set). */
export function accountLookupUrl(apiKey: string, env: Env = process.env): string {
  const emulator = env.FIREBASE_AUTH_EMULATOR_HOST?.trim();
  const base = emulator ? `http://${emulator}/identitytoolkit.googleapis.com` : 'https://identitytoolkit.googleapis.com';
  return `${base}/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`;
}
