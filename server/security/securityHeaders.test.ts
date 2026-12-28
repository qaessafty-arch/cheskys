// Run with: npx tsx server/security/securityHeaders.test.ts
import express from 'express';
import type { AddressInfo } from 'node:net';
import {
  securityHeaders, cspDirectives, cspString, cspModeFrom, hstsMaxAgeFrom, parseCspReports, CspReportLog, cspReportRouter,
  CSP_REPORT_PATH, DEFAULT_HSTS_MAX_AGE,
} from './securityHeaders';
import { createRateLimiter, rateLimitStores, trustProxySetting, addressChainShape, DEFAULT_TRUST_PROXY } from './httpRateLimit';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

const AUTH_DOMAIN = 'example-project.firebaseapp.com';

async function serve(app: express.Express) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

/** The same order server.ts uses. */
function makeApp(production: boolean, cspMode = cspModeFrom(undefined)) {
  const app = express();
  app.set('trust proxy', trustProxySetting(undefined));
  app.disable('x-powered-by');
  app.use(securityHeaders({ production, cspMode, hstsMaxAge: hstsMaxAgeFrom(undefined), firebaseAuthDomain: AUTH_DOMAIN }));
  const log: string[] = [];
  const reports = new CspReportLog(500, l => log.push(l));
  app.post(CSP_REPORT_PATH, ...cspReportRouter(reports, createRateLimiter('csp', 30, 60_000),
    express.json({ type: ['application/csp-report', 'application/reports+json', 'application/json'], limit: '16kb' })));
  app.get('/api/thing', (_req, res) => res.json({ ok: true }));
  app.get('/shape', (req, res) => {
    const fn = express().set('trust proxy', DEFAULT_TRUST_PROXY).get('trust proxy fn');
    res.json(addressChainShape(req, a => fn(a, 0) === true));
  });
  app.get('*', (_req, res) => res.type('html').send('<!doctype html><title>x</title>'));
  return { app, log, reports };
}

async function main() {
  // --- The policy itself ---
  const d = cspDirectives({ firebaseAuthDomain: AUTH_DOMAIN });
  const all = Object.values(d).flat();
  check('no bare wildcard source', !all.includes('*'));
  check('no scheme-wide https:/http:/wss:/ws: source', !all.some(s => /^(https?|wss?):$/.test(s)));
  check('no host wildcard (*.domain)', !all.some(s => s.includes('*')));
  check("no 'unsafe-eval' or 'unsafe-inline' in script-src", !d['script-src'].some(s => s === "'unsafe-eval'" || s === "'unsafe-inline'"));
  check("object-src 'none'", d['object-src'].join() === "'none'");
  check("frame-ancestors 'none'", d['frame-ancestors'].join() === "'none'");
  check("base-uri and form-action 'self'", d['base-uri'].join() === "'self'" && d['form-action'].join() === "'self'");
  check('Firebase sign-in frame is the project auth domain only', d['frame-src'].includes(`https://${AUTH_DOMAIN}`) && !d['frame-src'].some(s => s.includes('*')));
  check('Google sign-in script allowed', d['script-src'].includes('https://apis.google.com'));
  check('Google account frame allowed', d['frame-src'].includes('https://accounts.google.com'));
  check('Firestore and Firebase Auth endpoints allowed', ['https://firestore.googleapis.com', 'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com'].every(h => d['connect-src'].includes(h)));
  check('Socket.IO game server allowed (https and wss)', d['connect-src'].includes('https://cheskys.onrender.com') && d['connect-src'].includes('wss://cheskys.onrender.com'));
  check('reports go to the report endpoint', d['report-uri'].join() === CSP_REPORT_PATH);
  check('a malformed auth domain is dropped', !cspDirectives({ firebaseAuthDomain: 'x" onerror=1' })['frame-src'].some(s => s.includes('onerror')));
  check('extra connect origins must be exact https/wss origins',
    cspDirectives({ extraConnectOrigins: ['https://api.example.com', 'https:', '*', 'https://*.example.com'] })['connect-src'].filter(s => s.includes('example')).join() === 'https://api.example.com');
  check('CSP_MODE defaults to report-only', cspModeFrom(undefined) === 'report-only' && cspModeFrom('nonsense') === 'report-only');
  check('CSP_MODE=enforce / off', cspModeFrom('enforce') === 'enforce' && cspModeFrom('OFF') === 'off');
  check('HSTS max-age defaults to 30 days', hstsMaxAgeFrom(undefined) === DEFAULT_HSTS_MAX_AGE && DEFAULT_HSTS_MAX_AGE === 2_592_000);
  check('HSTS max-age rejects junk', hstsMaxAgeFrom('-5') === DEFAULT_HSTS_MAX_AGE && hstsMaxAgeFrom('abc') === DEFAULT_HSTS_MAX_AGE && hstsMaxAgeFrom('31536000') === 31_536_000);

  // --- Production responses ---
  const prod = makeApp(true);
  const { server, base } = await serve(prod.app);
  const page = await fetch(base + '/play');
  const h = page.headers;
  check('X-Powered-By removed', !h.has('x-powered-by'));
  check('nosniff', h.get('x-content-type-options') === 'nosniff');
  check('framing refused (X-Frame-Options DENY)', h.get('x-frame-options') === 'DENY');
  check('Referrer-Policy', h.get('referrer-policy') === 'strict-origin-when-cross-origin');
  check('Permissions-Policy', (h.get('permissions-policy') ?? '').includes('camera=()'));
  check('COOP keeps sign-in popups working', h.get('cross-origin-opener-policy') === 'same-origin-allow-popups');
  check('page CSP is report-only', h.has('content-security-policy-report-only') && !h.has('content-security-policy'));
  check('page CSP is the tested policy', h.get('content-security-policy-report-only') === cspString(cspDirectives({ firebaseAuthDomain: AUTH_DOMAIN })));
  check('Reporting-Endpoints names the report path', h.get('reporting-endpoints') === `csp="${CSP_REPORT_PATH}"`);
  check('no HSTS over plain HTTP', !h.has('strict-transport-security'));
  const secure = await fetch(base + '/play', { headers: { 'X-Forwarded-Proto': 'https' } });
  const hsts = secure.headers.get('strict-transport-security') ?? '';
  check('HSTS on HTTPS responses', hsts === `max-age=${DEFAULT_HSTS_MAX_AGE}`, hsts);
  check('HSTS has no includeSubDomains or preload', !/includesubdomains|preload/i.test(hsts));
  const api = await fetch(base + '/api/thing');
  check('API responses get the plain headers', api.headers.get('x-frame-options') === 'DENY' && !api.headers.has('x-powered-by'));
  check('API responses carry no page CSP', !api.headers.has('content-security-policy-report-only'));

  // --- Report endpoint ---
  const legacy = { 'csp-report': { 'document-uri': 'https://cheskys.online/play?token=secret', 'violated-directive': 'connect-src', 'effective-directive': 'connect-src', 'blocked-uri': 'https://tracker.example/path?q=1', disposition: 'report' } };
  const r1 = await fetch(base + CSP_REPORT_PATH, { method: 'POST', headers: { 'Content-Type': 'application/csp-report' }, body: JSON.stringify(legacy) });
  check('report-uri format accepted (204)', r1.status === 204);
  const modern = [{ type: 'csp-violation', body: { documentURL: 'https://cheskys.online/shop', effectiveDirective: 'img-src', blockedURL: 'https://img.example/a.png', disposition: 'report' } }, { type: 'deprecation', body: {} }];
  const r2 = await fetch(base + CSP_REPORT_PATH, { method: 'POST', headers: { 'Content-Type': 'application/reports+json' }, body: JSON.stringify(modern) });
  check('Reporting API format accepted (204)', r2.status === 204);
  await fetch(base + CSP_REPORT_PATH, { method: 'POST', headers: { 'Content-Type': 'application/csp-report' }, body: JSON.stringify(legacy) });
  check('each kind logged once, then counted', prod.log.length === 2 && prod.reports.summary().find(s => s.key === 'connect-src https://tracker.example')?.count === 2, prod.log.join(' / '));
  check('logs carry no query strings or paths of blocked URLs', !prod.log.join(' ').includes('secret') && !prod.log.join(' ').includes('?q=') && prod.log[0].includes('page=/play'));
  const big = await fetch(base + CSP_REPORT_PATH, { method: 'POST', headers: { 'Content-Type': 'application/csp-report' }, body: JSON.stringify({ 'csp-report': { x: 'a'.repeat(20_000) } }) });
  check('oversized report refused', big.status === 413, String(big.status));
  rateLimitStores.csp.clear();
  const codes: number[] = [];
  for (let i = 0; i < 32; i++) codes.push((await fetch(base + CSP_REPORT_PATH, { method: 'POST', headers: { 'Content-Type': 'application/csp-report' }, body: '{}' })).status);
  check('report endpoint is rate-limited', codes.slice(0, 30).every(c => c === 204) && codes[30] === 429, codes.slice(28).join(','));
  const badJson = await fetch(base + CSP_REPORT_PATH, { method: 'POST', headers: { 'Content-Type': 'application/csp-report' }, body: '{not json' });
  check('malformed JSON answered 400 quietly', badJson.status === 400 || badJson.status === 429, String(badJson.status));
  check('junk bodies are ignored', parseCspReports('nope').length === 0 && parseCspReports([{ type: 'csp-violation', body: null }]).length === 0);
  {
    const lines: string[] = [];
    const bounded = new CspReportLog(2, l => lines.push(l));
    for (let i = 0; i < 10; i++) bounded.record({ directive: 'img-src', blocked: `https://h${i}.example`, page: '/', disposition: 'report' });
    check('report log is bounded', bounded.summary().length === 2 && lines.length === 2);
  }

  // --- Address chain diagnostic (LOG_CLIENT_IP_SHAPE) carries no address ---
  const shape = await (await fetch(base + '/shape', { headers: { 'X-Forwarded-For': '1.2.3.4, 203.0.113.50' } })).json();
  check('chain shape: entries counted, peer private, visitor public', shape.xffEntries === 2 && shape.peerPrivate === true && shape.resolvedPrivate === false && shape.resolvedIsPeer === false, JSON.stringify(shape));
  check('chain shape holds no address', !JSON.stringify(shape).includes('203.0.113') && !JSON.stringify(shape).includes('1.2.3.4'));
  server.close();

  // --- Enforce mode and development ---
  const enf = await serve(makeApp(true, 'enforce').app);
  const e = await fetch(enf.base + '/');
  check('CSP_MODE=enforce sends the enforcing header', e.headers.has('content-security-policy') && !e.headers.has('content-security-policy-report-only'));
  enf.server.close();
  const dev = await serve(makeApp(false).app);
  const dv = await fetch(dev.base + '/', { headers: { 'X-Forwarded-Proto': 'https' } });
  check('development: no CSP (Vite injects inline scripts)', !dv.headers.has('content-security-policy-report-only') && !dv.headers.has('content-security-policy'));
  check('development: no HSTS', !dv.headers.has('strict-transport-security'));
  check('development: framing still refused', dv.headers.get('x-frame-options') === 'DENY');
  dev.server.close();

  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  if (failed) process.exit(1);
}

main().catch(e => { console.error(e); process.exit(1); });
