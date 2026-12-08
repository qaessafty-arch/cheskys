import { isIP } from 'node:net';

/**
 * Who may reach the game server, and how a player is identified, once the site on
 * Vercel (cheskys.online) talks to the server on Render.
 *
 * - REST calls go through a Vercel rewrite, so they arrive from Vercel's network.
 *   Vercel puts the player's own address in `x-vercel-forwarded-for`; without it,
 *   every player would share Vercel's address and its rate limits.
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

/**
 * The request header that carries the player's address when the server sits behind
 * another proxy. CLIENT_IP_HEADER names it ("none" turns it off). On Render (which
 * sets RENDER) it defaults to Vercel's `x-vercel-forwarded-for`; elsewhere it is off
 * and Express's `trust proxy` setting decides.
 */
export function clientIpHeader(env: Env = process.env): string | null {
  const configured = env.CLIENT_IP_HEADER?.trim().toLowerCase();
  if (configured === 'none' || configured === 'off' || configured === 'false') return null;
  if (configured) return configured;
  return env.RENDER ? 'x-vercel-forwarded-for' : null;
}

/**
 * The first address in the header, only when it is a real IP address. Anything else
 * (empty, a name, junk) is ignored so the caller falls back to the connection's
 * address.
 */
export function forwardedClientIp(
  headers: Record<string, string | string[] | undefined>,
  headerName: string | null,
): string | null {
  if (!headerName) return null;
  const raw = headers[headerName];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return null;
  const first = value.split(',')[0].trim();
  return isIP(first) ? first : null;
}

/** Firebase Identity Toolkit endpoint for checking an ID token (the Auth emulator when one is set). */
export function accountLookupUrl(apiKey: string, env: Env = process.env): string {
  const emulator = env.FIREBASE_AUTH_EMULATOR_HOST?.trim();
  const base = emulator ? `http://${emulator}/identitytoolkit.googleapis.com` : 'https://identitytoolkit.googleapis.com';
  return `${base}/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`;
}
