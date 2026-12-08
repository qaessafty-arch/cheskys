/**
 * Where the browser finds the game server's live connection (Socket.IO).
 *
 * The site is served by Vercel, which forwards /api/* to the game server on Render
 * but cannot carry the WebSocket connection. On the live site the socket therefore
 * connects to Render directly. Everywhere else (local development, the server
 * serving the app itself) it stays on the page's own origin.
 */
export const RENDER_GAME_SERVER = 'https://cheskys.onrender.com';

/** Hosts served by Vercel that use the game server on Render. */
export const VERCEL_SITE_HOSTS = new Set(['cheskys.online', 'www.cheskys.online', 'cheskys.vercel.app']);

export function gameServerOrigin(
  location: { origin: string; hostname: string } | undefined,
  configured?: string,
): string | undefined {
  const override = configured?.trim().replace(/\/+$/, '');
  if (override) return override;
  if (!location) return undefined;
  if (VERCEL_SITE_HOSTS.has(location.hostname)) return RENDER_GAME_SERVER;
  return location.origin;
}

/** The socket origin for this page. VITE_GAME_SERVER_URL overrides it at build time. */
export function currentGameServerOrigin(): string | undefined {
  const configured = import.meta.env?.VITE_GAME_SERVER_URL as string | undefined;
  return gameServerOrigin(typeof window !== 'undefined' ? window.location : undefined, configured);
}
