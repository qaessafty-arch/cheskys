/**
 * One vocabulary for "what went wrong", so a dropped connection is never shown
 * as a server fault and a permission problem never looks like a crash.
 */
export type ErrorKind =
  | 'offline'          // this device has no network
  | 'unavailable'      // we have network but cannot reach the service
  | 'rate-limited'     // too many requests
  | 'unauthenticated'  // the sign-in is missing or expired
  | 'forbidden'        // signed in, but not allowed
  | 'not-found'
  | 'update'           // a new version was deployed; this tab has old code
  | 'server'           // the service failed
  | 'unknown';

const CHUNK_LOAD = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk [\w-]+ failed|Unable to preload CSS/i;
const NETWORK = /^(Failed to fetch|NetworkError when attempting to fetch resource\.?|Load failed|Network request failed)$/i;

function statusOf(err: any): number | undefined {
  const s = err?.status ?? err?.statusCode ?? err?.response?.status;
  return typeof s === 'number' ? s : undefined;
}

function codeOf(err: any): string {
  const c = typeof err?.code === 'string' ? err.code : '';
  return c.replace(/^(firestore|functions|storage)\//, '');
}

export function classifyError(err: unknown, online: boolean = typeof navigator === 'undefined' ? true : navigator.onLine !== false): ErrorKind {
  const e = err as any;
  const message = String(e?.message ?? e ?? '');

  if (CHUNK_LOAD.test(message) || e?.name === 'ChunkLoadError') return 'update';
  if (!online) return 'offline';

  const status = statusOf(e);
  if (status !== undefined) {
    if (status === 429) return 'rate-limited';
    if (status === 401) return 'unauthenticated';
    if (status === 403) return 'forbidden';
    if (status === 404) return 'not-found';
    if (status === 503 || status === 502 || status === 504) return 'unavailable';
    if (status >= 500) return 'server';
  }

  switch (codeOf(e)) {
    case 'permission-denied':
    case 'auth/user-disabled':
      return 'forbidden';
    case 'unauthenticated':
    case 'auth/user-token-expired':
    case 'auth/requires-recent-login':
    case 'auth/invalid-user-token':
      return 'unauthenticated';
    case 'resource-exhausted':
    case 'auth/too-many-requests':
      return 'rate-limited';
    case 'unavailable':
    case 'deadline-exceeded':
      return 'unavailable';
    case 'auth/network-request-failed':
      return 'unavailable';
    case 'not-found':
      return 'not-found';
    case 'internal':
    case 'data-loss':
      return 'server';
  }

  // fetch() rejects with a bare TypeError when the request never reached a server.
  if (e instanceof TypeError && NETWORK.test(message)) return 'unavailable';
  return 'unknown';
}

/** Short, player-facing wording for each kind. Never includes internal details. */
export const ERROR_MESSAGES: Record<ErrorKind, string> = {
  offline: "You're offline. Check your connection; we'll pick up where you left off.",
  unavailable: "We can't reach Cheskys right now. Please try again in a moment.",
  'rate-limited': "That's a lot of requests in a short time. Wait a moment and try again.",
  unauthenticated: 'Your sign-in has expired. Please sign in again.',
  forbidden: "Your account can't do that.",
  'not-found': "That doesn't exist any more.",
  update: 'A new version of Cheskys is available. Reload to continue.',
  server: 'Something went wrong on our side. Please try again.',
  unknown: 'Something went wrong. Please try again.',
};

/** A short reference the player can quote; the full error stays in the console and staff report. */
export function newErrorReference(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
}

const CLOUD_QUOTA = /Quota limit exceeded|quota metric|Free daily (read|write) units|resource-exhausted/i;

/** True when the free daily allowance of the cloud database is used up. */
export function isCloudQuotaError(err: unknown): boolean {
  const e = err as any;
  const message = String(e?.message ?? e ?? '');
  return CLOUD_QUOTA.test(message) || codeOf(e) === 'resource-exhausted';
}

/**
 * Player-facing text for an online action that failed. A used-up daily allowance says when it
 * resets and what still works; anything else keeps the caller's own wording.
 */
export function friendlyOnlineError(err: unknown, fallback: string): string {
  if (isCloudQuotaError(err)) {
    return "Online play is paused: today's free cloud allowance is used up. It resets at midnight Pacific time. You can still play the bot, solve puzzles and use Analysis.";
  }
  return (err as any)?.message || fallback;
}
