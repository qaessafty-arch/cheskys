// Run with: npx tsx server/security/httpRateLimit.test.ts
import express from 'express';
import type { AddressInfo } from 'node:net';
import { createRateLimiter, rateLimitStores, sweepRateLimits, trustProxySetting, clientKey, DEFAULT_TRUST_PROXY } from './httpRateLimit';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

async function main() {
  // A real Express app with the same trust-proxy default as server.ts.
  let clock = 1_000_000;
  const app = express();
  app.set('trust proxy', trustProxySetting(undefined));
  app.get('/limited', createRateLimiter('ai', 3, 60_000, () => clock), (_req, res) => res.json({ ok: true }));
  app.get('/ip', (req, res) => res.json({ ip: req.ip }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const get = (path: string, headers: Record<string, string> = {}) => fetch(base + path, { headers });

  const codes: number[] = [];
  for (let i = 0; i < 4; i++) codes.push((await get('/limited')).status);
  check('allows the limit then answers 429', codes.join(',') === '200,200,200,429', codes.join(','));

  const limited = await get('/limited');
  check('429 carries Retry-After', limited.status === 429 && limited.headers.get('retry-after') === '60');

  // From a loopback peer (a local reverse proxy), X-Forwarded-For names the client.
  const viaProxy = await (await get('/ip', { 'X-Forwarded-For': '203.0.113.7' })).json();
  check('trusted proxy: client address comes from X-Forwarded-For', viaProxy.ip === '203.0.113.7', viaProxy.ip);

  clock += 60_001;
  check('window resets after it ends', (await get('/limited')).status === 200);

  // Feedback is open to guests: its own bucket, ten a minute, as wired in server.ts.
  const fb = express();
  fb.set('trust proxy', trustProxySetting(undefined));
  fb.post('/feedback', createRateLimiter('feedback', 10, 60_000, () => clock), (_req, res) => res.status(201).json({ ok: true }));
  const fbServer = fb.listen(0, '127.0.0.1');
  await new Promise(r => fbServer.once('listening', r));
  const fbBase = `http://127.0.0.1:${(fbServer.address() as AddressInfo).port}`;
  const feedbackCodes: number[] = [];
  for (let i = 0; i < 11; i++) feedbackCodes.push((await fetch(fbBase + '/feedback', { method: 'POST' })).status);
  check('feedback: ten a minute, then 429', feedbackCodes.slice(0, 10).every(c => c === 201) && feedbackCodes[10] === 429, feedbackCodes.join(','));
  fbServer.close();

  server.close();

  // Public peers are not trusted: Express ignores X-Forwarded-For from them.
  const tp = trustProxySetting(undefined);
  const trustFn = (express() as any).set('trust proxy', tp).get('trust proxy fn');
  check('public peer is not trusted', trustFn('198.51.100.20', 0) === false);
  check('loopback peer is trusted', trustFn('127.0.0.1', 0) === true);
  check('private network peer (docker) is trusted', trustFn('172.18.0.5', 0) === true);

  check('TRUST_PROXY=1 means one hop', trustProxySetting('1') === 1);
  {
    const warnings: string[] = [];
    check('TRUST_PROXY=true (trust everyone) is refused', trustProxySetting('true', m => warnings.push(m)) === DEFAULT_TRUST_PROXY && warnings.length === 1);
  }
  check('TRUST_PROXY=false disables', trustProxySetting('false') === false);
  check('TRUST_PROXY list passes through', trustProxySetting('10.0.0.1') === '10.0.0.1');

  await spoofingSuite();

  // Sweep removes only ended windows.
  rateLimitStores.chat.set('a', { count: 1, resetTime: 100 });
  rateLimitStores.chat.set('b', { count: 1, resetTime: 10_000 });
  const removed = sweepRateLimits(5_000);
  check('sweep removes ended windows', removed >= 1 && !rateLimitStores.chat.has('a'));
  check('sweep keeps live windows', rateLimitStores.chat.has('b'));

  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  if (failed) process.exit(1);
}

/**
 * Forged address headers. The test server's peer is loopback, standing in for Render's own
 * proxy (a private address) that appends the visitor's real address to X-Forwarded-For.
 * Everything a client writes sits to the left of that appended value, or in other headers.
 */
async function spoofingSuite() {
  let clock = 5_000_000;
  const app = express();
  app.set('trust proxy', trustProxySetting(undefined));
  // Guests by address, signed-in players by account, the same shape as the shop limiter.
  app.get('/auth', createRateLimiter('auth', 5, 60_000, () => clock), (_req, res) => res.json({ ok: true }));
  app.get('/acct', createRateLimiter('shop', 4, 60_000, () => clock, req => {
    const uid = req.headers['x-test-session-uid'];
    return typeof uid === 'string' ? `uid:${uid}` : `ip:${clientKey(req)}`;
  }), (_req, res) => res.json({ ok: true }));
  app.get('/ip', (req, res) => res.json({ ip: clientKey(req) }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const get = (path: string, headers: Record<string, string> = {}) => fetch(base + path, { headers });
  const VISITOR = '203.0.113.50';
  // What Render passes on: the client's own (forged) value, then the address Render saw.
  const viaRender = (forged: string | null, visitor = VISITOR) => ({ 'X-Forwarded-For': forged ? `${forged}, ${visitor}` : visitor });

  // 1. Forged x-vercel-forwarded-for, a new value on every request.
  rateLimitStores.auth.clear();
  const vercelCodes: number[] = [];
  for (let i = 0; i < 7; i++) vercelCodes.push((await get('/auth', { ...viaRender(null), 'x-vercel-forwarded-for': `198.51.100.${i + 1}` })).status);
  check('forged x-vercel-forwarded-for cannot reset the limit', vercelCodes.join(',') === '200,200,200,200,200,429,429', vercelCodes.join(','));

  // 2. Forged X-Forwarded-For entries, a new value on every request.
  rateLimitStores.auth.clear();
  const xffCodes: number[] = [];
  for (let i = 0; i < 7; i++) xffCodes.push((await get('/auth', viaRender(`198.51.100.${i + 1}`))).status);
  check('forged X-Forwarded-For cannot reset the limit', xffCodes.join(',') === '200,200,200,200,200,429,429', xffCodes.join(','));
  const forgedIp = await (await get('/ip', viaRender('1.2.3.4, 10.9.9.9'))).json();
  check('forged entries (public or private) never become the address', forgedIp.ip === VISITOR, forgedIp.ip);

  // 3. Every alternative header at once, changing each time.
  rateLimitStores.auth.clear();
  const altCodes: number[] = [];
  for (let i = 0; i < 7; i++) {
    altCodes.push((await get('/auth', {
      ...viaRender(`192.0.2.${i + 1}`),
      'x-vercel-forwarded-for': `198.51.100.${i + 1}`, 'x-real-ip': `198.51.100.${i + 50}`,
      'true-client-ip': `198.51.100.${i + 100}`, 'cf-connecting-ip': `198.51.100.${i + 150}`,
      forwarded: `for=198.51.100.${i + 200}`, 'x-client-ip': `198.51.100.${i + 210}`,
    })).status);
  }
  check('changing every forwarding header cannot reset the limit', altCodes.join(',') === '200,200,200,200,200,429,429', altCodes.join(','));

  // 4. Legitimate visitors through Render's proxy keep their own buckets.
  rateLimitStores.auth.clear();
  for (let i = 0; i < 5; i++) await get('/auth', viaRender(null, '203.0.113.60'));
  const blocked = (await get('/auth', viaRender(null, '203.0.113.60'))).status;
  const other = (await get('/auth', viaRender(null, '203.0.113.61'))).status;
  check('one visitor at the limit does not block another', blocked === 429 && other === 200, `${blocked},${other}`);
  const ipv6 = await (await get('/ip', viaRender(null, '2001:db8::7'))).json();
  check('an IPv6 visitor is resolved', ipv6.ip === '2001:db8::7', ipv6.ip);

  // 5. A public peer is never trusted, so its X-Forwarded-For is ignored entirely.
  const trustFn = (express() as any).set('trust proxy', trustProxySetting(undefined)).get('trust proxy fn');
  check('a public peer is not a trusted proxy', trustFn('203.0.113.50', 0) === false);

  // 6. Account-based limits hold whatever address headers say.
  rateLimitStores.shop.clear();
  const acctCodes: number[] = [];
  for (let i = 0; i < 6; i++) acctCodes.push((await get('/acct', { ...viaRender(null, `203.0.113.${70 + i}`), 'x-test-session-uid': 'player-a' })).status);
  check('account limit holds across changing addresses', acctCodes.join(',') === '200,200,200,200,429,429', acctCodes.join(','));
  check('another account is not affected', (await get('/acct', { ...viaRender(null), 'x-test-session-uid': 'player-b' })).status === 200);
  // Guests are still served, limited by their address.
  const guestCodes: number[] = [];
  for (let i = 0; i < 5; i++) guestCodes.push((await get('/acct', viaRender(`192.0.2.${i}`, '203.0.113.90'))).status);
  check('guests are served and limited by address', guestCodes.join(',') === '200,200,200,200,429', guestCodes.join(','));

  clock += 60_001;
  check('limits reset after the window', (await get('/auth', viaRender(null))).status === 200);
  server.close();
}

main().catch(e => { console.error(e); process.exit(1); });
