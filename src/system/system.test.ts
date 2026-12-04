// Run with: npx tsx src/system/system.test.ts
import { classifyError, friendlyOnlineError, isCloudQuotaError } from './errors';
import { detectBasePath, resolveRoute } from './routes';
import { blocksOnlineFeatures, formatRemaining, restrictionStatus } from './restrictions';
import { SYSTEM_STATES } from './states';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

// ---- cloud quota: the daily free allowance is shown in plain words, with the reset time
const QUOTA_TEXT = "Quota limit exceeded. Retry after quota limits are reset. Cause - Quota exceeded for quota metric 'Free daily read units per project (free tier database)'";
check('quota text is recognised', isCloudQuotaError(new Error(QUOTA_TEXT)));
check('quota code is recognised', isCloudQuotaError({ code: 'resource-exhausted' }));
check('other errors are not quota errors', !isCloudQuotaError(new Error('Room not found')));
check('quota error reads as paused, with reset time', /resets at midnight Pacific/.test(friendlyOnlineError(new Error(QUOTA_TEXT), 'x')));
check('other errors keep their wording', friendlyOnlineError(new Error('Room is full'), 'x') === 'Room is full');
check('empty error falls back', friendlyOnlineError(undefined, 'Not found') === 'Not found');

// ---- classifyError: network problems are never shown as server faults
check('offline device', classifyError(new Error('x'), false) === 'offline');
check('fetch never reached a server', classifyError(new TypeError('Failed to fetch')) === 'unavailable');
check('HTTP 429', classifyError({ status: 429 }) === 'rate-limited');
check('HTTP 401', classifyError({ status: 401 }) === 'unauthenticated');
check('HTTP 403', classifyError({ status: 403 }) === 'forbidden');
check('HTTP 404', classifyError({ status: 404 }) === 'not-found');
check('HTTP 503', classifyError({ status: 503 }) === 'unavailable');
check('HTTP 500', classifyError({ status: 500 }) === 'server');
check('Firestore permission-denied', classifyError({ code: 'permission-denied' }) === 'forbidden');
check('Firestore resource-exhausted (quota)', classifyError({ code: 'resource-exhausted' }) === 'rate-limited');
check('Firestore unavailable', classifyError({ code: 'unavailable' }) === 'unavailable');
check('Auth too many attempts', classifyError({ code: 'auth/too-many-requests' }) === 'rate-limited');
check('Auth token expired', classifyError({ code: 'auth/user-token-expired' }) === 'unauthenticated');
check('Auth network failure', classifyError({ code: 'auth/network-request-failed' }) === 'unavailable');
check('deploy removed a chunk (Chrome)', classifyError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/a.js')) === 'update');
check('deploy removed a chunk (Safari)', classifyError(new TypeError('Importing a module script failed.')) === 'update');
check('chunk failure wins even offline', classifyError(new Error('Importing a module script failed.'), false) === 'update');
check('plain bug is unknown', classifyError(new Error('x is undefined')) === 'unknown');

// ---- routing
check('root is the app', resolveRoute('/', '/').kind === 'app');
check('index.html is the app', resolveRoute('/index.html', '/').kind === 'app');
const r404 = resolveRoute('/nope/deeper', '/');
check('unknown path is 404', r404.kind === 'system' && r404.state === 'not-found');
const r403 = resolveRoute('/403/', '/');
check('system path with trailing slash', r403.kind === 'system' && r403.state === 'forbidden');
check('system paths are case-insensitive', (resolveRoute('/Maintenance', '/') as any).state === 'maintenance');
check('sub-path deploy root', resolveRoute('/cheskys/', '/cheskys/').kind === 'app');
check('sub-path deploy root without slash', resolveRoute('/cheskys', '/cheskys/').kind === 'app');
check('sub-path system page', (resolveRoute('/cheskys/500', '/cheskys/') as any).state === 'server-error');
check('outside the sub-path is 404', (resolveRoute('/other', '/cheskys/') as any).state === 'not-found');
check('malformed URL is 404, not a crash', (resolveRoute('/%E0%A4%A', '/') as any).state === 'not-found');
check('base from boot.js at root', detectBasePath('https://chesskys.app/boot.js') === '/');
check('base from boot.js under a path', detectBasePath('https://x.github.io/cheskys/boot.js') === '/cheskys/');
check('missing boot.js falls back to root', detectBasePath(null) === '/');

// ---- restrictions
const NOW = Date.parse('2026-12-02T12:00:00Z');
const iso = (d: number) => new Date(NOW + d).toISOString();
const base = { category: 'fair-play' as const, reason: 'Engine use detected in rated games', issuedAt: iso(-3600e3) };
check('no restriction', restrictionStatus(undefined, NOW).kind === 'none');
check('malformed restriction ignored', restrictionStatus({ type: 'nuke' }, NOW).kind === 'none');
const ban = restrictionStatus({ ...base, type: 'ban', expiresAt: null }, NOW);
check('permanent ban', ban.kind === 'banned' && ban.permanent && blocksOnlineFeatures(ban));
const susp = restrictionStatus({ ...base, type: 'suspension', expiresAt: iso(3 * 86400e3) }, NOW);
check('temporary suspension', susp.kind === 'suspended' && !susp.permanent && susp.expiresAt === NOW + 3 * 86400e3);
check('expired suspension is lifted', restrictionStatus({ ...base, type: 'suspension', expiresAt: iso(-1) }, NOW).kind === 'none');
check('future-dated restriction not yet active', restrictionStatus({ ...base, type: 'ban', issuedAt: iso(60e3), expiresAt: null }, NOW).kind === 'none');
check('unreadable end date is not guessed', restrictionStatus({ ...base, type: 'ban', expiresAt: 'soon' }, NOW).kind === 'none');
check('accepted appeal lifts it', restrictionStatus({ ...base, type: 'ban', expiresAt: null, appeal: { status: 'accepted' } }, NOW).kind === 'none');
check('pending appeal keeps it', restrictionStatus({ ...base, type: 'ban', expiresAt: null, appeal: { status: 'pending' } }, NOW).kind === 'banned');
const warn = restrictionStatus({ ...base, type: 'warning', category: 'chat', expiresAt: null }, NOW);
check('warning does not block play', warn.kind === 'warning' && !blocksOnlineFeatures(warn));
check('remaining days', formatRemaining(3 * 86400e3 + 5) === '3 days');
check('remaining hours', formatRemaining(5 * 3600e3) === '5 hours');
check('remaining one minute floor', formatRemaining(1000) === '1 minute');
check('remaining never negative', formatRemaining(-5000) === '1 minute');

// ---- registry completeness
for (const [id, s] of Object.entries(SYSTEM_STATES)) {
  check(`state ${id} is complete`, s.id === id && !!s.title && !!s.description && !!s.documentTitle && !!s.primary);
}

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
