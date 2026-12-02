/**
 * Every full-screen system state in one place: what it is called, what it says,
 * how it looks and what the player can do next. Pages render from this registry
 * so a 404 never looks like a ban and an outage never looks like a restriction.
 */
export type SystemStateId =
  | 'not-found'
  | 'forbidden'
  | 'server-error'
  | 'unavailable'
  | 'maintenance'
  | 'banned'
  | 'suspended'
  | 'session-expired'
  | 'offline'
  | 'update-required'
  | 'unsupported-browser'
  | 'appeal-submitted';

export type Illustration =
  | 'fallen-king'      // 404
  | 'guarded-castle'   // 403
  | 'battlefield'      // 500
  | 'rebuilding'       // 503, maintenance, update
  | 'chained-king'     // banned, suspended
  | 'warning-rook'     // warnings
  | 'searching-knight' // offline
  | 'knight-tour';     // loading, session, appeal

/** danger: enforcement; warning: the player should act; info: nothing is wrong with the account. */
export type Tone = 'info' | 'warning' | 'danger';

export type ActionId = 'home' | 'back' | 'retry' | 'reload' | 'report' | 'sign-in' | 'sign-out' | 'appeal' | 'support';

export interface SystemStateDef {
  id: SystemStateId;
  /** Large label shown above the title (an HTTP-style code where it helps). */
  code?: string;
  title: string;
  description: string;
  illustration: Illustration;
  tone: Tone;
  primary: ActionId;
  secondary?: ActionId[];
  /** Browser tab title. */
  documentTitle: string;
}

export const SYSTEM_STATES: Record<SystemStateId, SystemStateDef> = {
  'not-found': {
    id: 'not-found', code: '404', title: 'Lost in the kingdom',
    description: "This square is empty. The page you were looking for doesn't exist or has moved.",
    illustration: 'fallen-king', tone: 'info', primary: 'home', secondary: ['back'],
    documentTitle: 'Page not found · Cheskys',
  },
  forbidden: {
    id: 'forbidden', code: '403', title: 'Forbidden territory',
    description: "Your account doesn't have permission to open this. If you think it should, sign in with the right account or ask the team.",
    illustration: 'guarded-castle', tone: 'warning', primary: 'home', secondary: ['back'],
    documentTitle: 'Access denied · Cheskys',
  },
  'server-error': {
    id: 'server-error', code: '500', title: 'The kingdom has fallen',
    description: 'Something went wrong on our side. Your games and account are safe. Try again, or tell us what happened.',
    illustration: 'battlefield', tone: 'warning', primary: 'retry', secondary: ['home', 'report'],
    documentTitle: 'Something went wrong · Cheskys',
  },
  unavailable: {
    id: 'unavailable', code: '503', title: 'The gates are closed for now',
    description: "We can't reach the Cheskys service at the moment. It's usually back within minutes.",
    illustration: 'rebuilding', tone: 'info', primary: 'retry', secondary: ['home'],
    documentTitle: 'Service unavailable · Cheskys',
  },
  maintenance: {
    id: 'maintenance', title: 'Rebuilding the castle',
    description: "Cheskys is down for planned maintenance. We'll be back shortly.",
    illustration: 'rebuilding', tone: 'info', primary: 'retry',
    documentTitle: 'Maintenance · Cheskys',
  },
  banned: {
    id: 'banned', title: 'Account banned',
    description: 'This account can no longer play, chat or send requests on Cheskys.',
    illustration: 'chained-king', tone: 'danger', primary: 'appeal', secondary: ['sign-out'],
    documentTitle: 'Account banned · Cheskys',
  },
  suspended: {
    id: 'suspended', title: 'Account suspended',
    description: "Online play, chat and friend requests are paused for this account until the suspension ends. You can still play the bots.",
    illustration: 'chained-king', tone: 'danger', primary: 'home', secondary: ['appeal'],
    documentTitle: 'Account suspended · Cheskys',
  },
  'session-expired': {
    id: 'session-expired', title: 'Your session ended',
    description: 'You were signed out, so online features are paused. Sign in again to continue. Games against the bots still work.',
    illustration: 'knight-tour', tone: 'warning', primary: 'sign-in', secondary: ['home'],
    documentTitle: 'Session expired · Cheskys',
  },
  offline: {
    id: 'offline', title: 'No connection',
    description: "You're offline. Bot games and analysis keep working; online play returns when you reconnect.",
    illustration: 'searching-knight', tone: 'info', primary: 'retry', secondary: ['home'],
    documentTitle: 'Offline · Cheskys',
  },
  'update-required': {
    id: 'update-required', title: 'A new version is ready',
    description: 'Cheskys was updated while this tab was open. Reload to get the new version; your settings are kept.',
    illustration: 'rebuilding', tone: 'info', primary: 'reload',
    documentTitle: 'Update available · Cheskys',
  },
  'unsupported-browser': {
    id: 'unsupported-browser', title: 'This browser is too old',
    description: 'Cheskys needs a recent version of Chrome, Edge, Firefox or Safari. Please update your browser and open Cheskys again.',
    illustration: 'guarded-castle', tone: 'info', primary: 'reload',
    documentTitle: 'Browser not supported · Cheskys',
  },
  'appeal-submitted': {
    id: 'appeal-submitted', title: 'Appeal received',
    description: 'Thank you. The team will review your appeal; the result will appear on your account.',
    illustration: 'knight-tour', tone: 'info', primary: 'home',
    documentTitle: 'Appeal submitted · Cheskys',
  },
};

export const ACTION_LABELS: Record<ActionId, string> = {
  home: 'Go home',
  back: 'Go back',
  retry: 'Try again',
  reload: 'Reload',
  report: 'Report issue',
  'sign-in': 'Sign in again',
  'sign-out': 'Sign out',
  appeal: 'Appeal',
  support: 'Contact support',
};
