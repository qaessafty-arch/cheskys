/**
 * HTTP security headers for every response the Express server sends (Stage D1, H1).
 *
 * - X-Powered-By is turned off in server.ts.
 * - Framing is refused with X-Frame-Options: DENY (enforced in every browser) and
 *   frame-ancestors 'none' in the CSP.
 * - The Content-Security-Policy header starts in report-only mode: browsers report what it
 *   would block to /api/security/csp-report and block nothing, so sign-in, Stripe and
 *   Socket.IO keep working while the reports are reviewed. CSP_MODE=enforce switches it on.
 *   The broader policy in index.html's meta tag stays enforced as before.
 * - HSTS is sent only on HTTPS responses in production, without includeSubDomains or preload,
 *   and with a short max-age to begin with (HSTS_MAX_AGE raises it).
 *
 * Every allowed host is named; there is no `https:`, `wss:` or `*` source.
 */
import type express from 'express';

export type CspMode = 'report-only' | 'enforce' | 'off';

export interface SecurityHeaderOptions {
  production: boolean;
  cspMode: CspMode;
  /** Seconds. */
  hstsMaxAge: number;
  /** The Firebase auth domain (its sign-in frame), from firebase-applet-config.json. */
  firebaseAuthDomain?: string;
  /** Extra origins the browser connects to (for example the game server on Render). */
  extraConnectOrigins?: string[];
  reportPath?: string;
}

export const CSP_REPORT_PATH = '/api/security/csp-report';
export const DEFAULT_HSTS_MAX_AGE = 86_400; // one day to start; raise once every host is known to serve HTTPS

const GAME_SERVER = 'https://cheskys.onrender.com';

export function cspModeFrom(value: string | undefined): CspMode {
  const v = value?.trim().toLowerCase();
  if (v === 'enforce') return 'enforce';
  if (v === 'off') return 'off';
  return 'report-only';
}

export function hstsMaxAgeFrom(value: string | undefined): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 63_072_000 ? n : DEFAULT_HSTS_MAX_AGE;
}

/** The policy as a directive map, so tests can check each part. */
export function cspDirectives(opts: Pick<SecurityHeaderOptions, 'firebaseAuthDomain' | 'extraConnectOrigins' | 'reportPath'>): Record<string, string[]> {
  const authFrame = opts.firebaseAuthDomain && /^[a-z0-9.-]+$/i.test(opts.firebaseAuthDomain) ? `https://${opts.firebaseAuthDomain}` : null;
  const gameWs = GAME_SERVER.replace(/^https:/, 'wss:');
  const extra = (opts.extraConnectOrigins ?? []).filter(o => /^(https|wss):\/\/[a-z0-9.-]+(:\d+)?$/i.test(o));
  return {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'wasm-unsafe-eval'", 'https://apis.google.com', 'https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/'],
    // Inline style attributes are used throughout the React app and the boot screen.
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'https://fonts.gstatic.com'],
    'img-src': [
      "'self'", 'data:', 'blob:',
      'https://lh3.googleusercontent.com', // Google profile photos
      'https://firebasestorage.googleapis.com',
      'https://api.dicebear.com', 'https://images.unsplash.com', 'https://i.pinimg.com', 'https://www.transparenttextures.com',
      'https://www.gstatic.com', 'https://www.google.com',
    ],
    'connect-src': [
      "'self'", 'blob:', // the app fetches blob: URLs it made itself (board images, exports)
      GAME_SERVER, gameWs, // Socket.IO (cross-site from cheskys.online) and its polling fallback
      'https://firestore.googleapis.com',
      'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com',
      'https://firebaseinstallations.googleapis.com', 'https://firebasestorage.googleapis.com',
      'https://content-firebaseappcheck.googleapis.com',
      'https://www.google.com', // reCAPTCHA (phone sign-in, App Check)
      'https://lichess.org', // daily puzzle
      ...extra,
    ],
    'frame-src': [
      "'self'",
      ...(authFrame ? [authFrame] : []),
      'https://accounts.google.com', 'https://appleid.apple.com',
      'https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/',
    ],
    'worker-src': ["'self'", 'blob:'],
    'media-src': ["'self'", 'data:', 'blob:'],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
    'report-uri': [opts.reportPath ?? CSP_REPORT_PATH],
    'report-to': ['csp'],
  };
}

export function cspString(directives: Record<string, string[]>): string {
  return Object.entries(directives).map(([k, v]) => `${k} ${v.join(' ')}`).join('; ');
}

export function securityHeaders(opts: SecurityHeaderOptions): express.RequestHandler {
  const csp = cspString(cspDirectives(opts));
  const cspHeader = opts.cspMode === 'enforce' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';
  const reportPath = opts.reportPath ?? CSP_REPORT_PATH;
  return (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)');
    // Keeps window.opener away from other sites while letting Firebase's sign-in popup report back.
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (opts.production && req.secure && opts.hstsMaxAge > 0) {
      res.setHeader('Strict-Transport-Security', `max-age=${opts.hstsMaxAge}`);
    }
    // The CSP is for pages. In development Vite injects its own inline scripts, so it is left off there.
    if (opts.production && opts.cspMode !== 'off' && !req.path.startsWith('/api/')) {
      res.setHeader(cspHeader, csp);
      res.setHeader('Reporting-Endpoints', `csp="${reportPath}"`);
    }
    next();
  };
}

/** One violation reduced to what is needed to tune the policy: no query strings, no user data. */
export interface CspViolation {
  directive: string;
  blocked: string;
  page: string;
  disposition: string;
}

function originOrKeyword(raw: unknown): string {
  if (typeof raw !== 'string' || !raw) return '';
  if (/^(inline|eval|wasm-eval|trusted-types-policy|trusted-types-sink|data|blob)$/i.test(raw)) return raw.toLowerCase();
  try {
    const u = new URL(raw);
    if (u.protocol === 'data:' || u.protocol === 'blob:') return u.protocol.slice(0, -1);
    return u.origin;
  } catch {
    return raw.slice(0, 40).replace(/[^\w:./-]/g, '');
  }
}

function pathOnly(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  try { return new URL(raw).pathname.slice(0, 120); } catch { return ''; }
}

/** Reads both report formats: report-uri (`{ "csp-report": {...} }`) and Reporting API (`[{ type, body }]`). */
export function parseCspReports(body: unknown): CspViolation[] {
  const out: CspViolation[] = [];
  const add = (r: any) => {
    if (!r || typeof r !== 'object') return;
    const directive = String(r['effective-directive'] ?? r.effectiveDirective ?? r['violated-directive'] ?? r.violatedDirective ?? '').split(' ')[0].slice(0, 40);
    if (!directive) return;
    out.push({
      directive,
      blocked: originOrKeyword(r['blocked-uri'] ?? r.blockedURL ?? r.blockedUri),
      page: pathOnly(r['document-uri'] ?? r.documentURL ?? r.documentUri),
      disposition: String(r.disposition ?? 'report').slice(0, 10),
    });
  };
  if (Array.isArray(body)) {
    for (const item of body.slice(0, 20)) if (item?.type === 'csp-violation') add(item.body);
  } else if (body && typeof body === 'object' && 'csp-report' in (body as any)) {
    add((body as any)['csp-report']);
  }
  return out;
}

/** Counts each distinct violation and logs the first time it is seen. Bounded so it cannot grow without limit. */
export class CspReportLog {
  private seen = new Map<string, number>();
  constructor(private readonly max = 500, private readonly log: (line: string) => void = console.warn) {}
  record(v: CspViolation): void {
    const key = `${v.directive} ${v.blocked}`;
    const n = this.seen.get(key);
    if (n !== undefined) { this.seen.set(key, n + 1); return; }
    if (this.seen.size >= this.max) return;
    this.seen.set(key, 1);
    this.log(`[csp] ${v.disposition} ${v.directive} blocked=${v.blocked || '(none)'} page=${v.page || '/'}`);
  }
  summary(): Array<{ key: string; count: number }> {
    return [...this.seen].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
  }
}

/**
 * The report endpoint: small JSON bodies only, a limit per address, every outcome answered
 * quietly (a bad or oversized body is the sender's problem, not a server error to log).
 */
export function cspReportRouter(reports: CspReportLog, limiter: express.RequestHandler, json: express.RequestHandler): express.RequestHandler[] {
  const handler: express.RequestHandler = (req, res) => {
    for (const v of parseCspReports(req.body)) reports.record(v);
    res.status(204).end();
  };
  const quietErrors: express.ErrorRequestHandler = (err, _req, res, _next) => {
    res.status(err?.status === 413 ? 413 : 400).end();
  };
  return [limiter, json, handler, quietErrors as unknown as express.RequestHandler];
}
