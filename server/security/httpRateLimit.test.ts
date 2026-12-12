// Run with: npx tsx server/security/httpRateLimit.test.ts
import express from 'express';
import type { AddressInfo } from 'node:net';
import { createRateLimiter, rateLimitStores, sweepRateLimits, trustProxySetting } from './httpRateLimit';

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
  check('TRUST_PROXY=false disables', trustProxySetting('false') === false);
  check('TRUST_PROXY list passes through', trustProxySetting('10.0.0.1') === '10.0.0.1');

  // Sweep removes only ended windows.
  rateLimitStores.chat.set('a', { count: 1, resetTime: 100 });
  rateLimitStores.chat.set('b', { count: 1, resetTime: 10_000 });
  const removed = sweepRateLimits(5_000);
  check('sweep removes ended windows', removed >= 1 && !rateLimitStores.chat.has('a'));
  check('sweep keeps live windows', rateLimitStores.chat.has('b'));

  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  if (failed) process.exit(1);
}

main().catch(e => { console.error(e); process.exit(1); });
