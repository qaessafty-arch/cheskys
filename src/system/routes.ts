import type { SystemStateId } from './states';
import { SCREEN_SEGMENTS } from './screenRoutes';

/**
 * The app itself lives at one URL (screens switch inside it), so routing only has
 * to tell the app apart from the dedicated system pages and from unknown paths.
 * Hosting rewrites every path to index.html, so an unknown path must render 404
 * here instead of silently showing the home screen.
 */
export const SYSTEM_PATHS: Record<string, SystemStateId> = {
  '404': 'not-found',
  '403': 'forbidden',
  '500': 'server-error',
  '503': 'unavailable',
  maintenance: 'maintenance',
};

export type Route = { kind: 'app' } | { kind: 'system'; state: SystemStateId; path: string } | { kind: 'developer'; path: string };

/** The developer command center (staff only; access is enforced by firestore.rules). */
export const DEVELOPER_PATH = 'developer/command-center';

/** Normalises a base path to start and end with "/". */
export function normaliseBase(base: string): string {
  let b = base || '/';
  if (!b.startsWith('/')) b = '/' + b;
  if (!b.endsWith('/')) b += '/';
  return b;
}

/**
 * Where the app is deployed, from the URL of boot.js (served next to index.html),
 * so the same build works at the domain root and under a sub-path.
 */
export function detectBasePath(bootScriptUrl: string | null | undefined): string {
  if (!bootScriptUrl) return '/';
  try {
    return normaliseBase(new URL('.', bootScriptUrl).pathname);
  } catch {
    return '/';
  }
}

export function resolveRoute(pathname: string, base = '/'): Route {
  const b = normaliseBase(base);
  let path = pathname || '/';
  if (!path.startsWith('/')) path = '/' + path;
  // The base without its trailing slash is the same page ("/app" vs "/app/").
  if (path + '/' === b) return { kind: 'app' };
  if (!path.startsWith(b)) return { kind: 'system', state: 'not-found', path };
  let rest: string;
  try {
    rest = decodeURIComponent(path.slice(b.length)).replace(/\/+$/, '');
  } catch {
    return { kind: 'system', state: 'not-found', path }; // malformed URL
  }
  if (rest === '' || rest === 'index.html') return { kind: 'app' };
  // App screens (/play, /ai, /match?id=...): one segment each.
  if (SCREEN_SEGMENTS.includes(rest.toLowerCase())) return { kind: 'app' };
  if (rest.toLowerCase() === DEVELOPER_PATH) return { kind: 'developer', path };
  const state = SYSTEM_PATHS[rest.toLowerCase()];
  return { kind: 'system', state: state ?? 'not-found', path };
}

/** The deployment base of the running page (from boot.js), e.g. "/" or "/cheskys/". */
export function appBase(): string {
  if (typeof document === 'undefined') return '/';
  return detectBasePath(document.querySelector<HTMLScriptElement>('script[src*="boot.js"]')?.src);
}

/** The app's home URL for "Go home" actions. */
export function homeHref(base = '/'): string {
  return normaliseBase(base);
}
