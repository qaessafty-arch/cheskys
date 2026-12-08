// Run with: npx tsx server/security/gameServerAccess.test.ts
import {
  allowedSocketOrigins, isAllowedSocketOrigin, clientIpHeader, forwardedClientIp, accountLookupUrl,
} from './gameServerAccess';
import { clientKey } from './httpRateLimit';
import { gameServerOrigin, RENDER_GAME_SERVER } from '../../src/config/gameServer';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

// Socket origins
const prod = allowedSocketOrigins({ NODE_ENV: 'production' });
check('production allows cheskys.online', isAllowedSocketOrigin('https://cheskys.online', prod));
check('production allows www', isAllowedSocketOrigin('https://www.cheskys.online', prod));
check('production allows the Render origin itself', isAllowedSocketOrigin('https://cheskys.onrender.com', prod));
check('production refuses another site', !isAllowedSocketOrigin('https://evil.example', prod));
check('production refuses localhost', !isAllowedSocketOrigin('http://localhost:3000', prod));
check('production refuses http cheskys.online', !isAllowedSocketOrigin('http://cheskys.online', prod));
check('no Origin (not a web page) is allowed', isAllowedSocketOrigin(undefined, prod));
const dev = allowedSocketOrigins({ NODE_ENV: 'development' });
check('development allows localhost', isAllowedSocketOrigin('http://localhost:5173', dev));
const custom = allowedSocketOrigins({ NODE_ENV: 'production', ALLOWED_ORIGINS: 'https://a.example/, https://b.example' });
check('ALLOWED_ORIGINS replaces the defaults', isAllowedSocketOrigin('https://a.example', custom) && !isAllowedSocketOrigin('https://cheskys.online', custom));

// Player address behind Vercel
check('on Render the Vercel header is used by default', clientIpHeader({ RENDER: 'true' }) === 'x-vercel-forwarded-for');
check('off by default elsewhere', clientIpHeader({}) === null);
check('CLIENT_IP_HEADER=none turns it off', clientIpHeader({ RENDER: 'true', CLIENT_IP_HEADER: 'none' }) === null);
check('CLIENT_IP_HEADER names another header', clientIpHeader({ CLIENT_IP_HEADER: 'X-Real-IP' }) === 'x-real-ip');
const h = 'x-vercel-forwarded-for';
check('reads the first address', forwardedClientIp({ [h]: '203.0.113.9, 10.0.0.1' }, h) === '203.0.113.9');
check('reads an IPv6 address', forwardedClientIp({ [h]: '2001:db8::1' }, h) === '2001:db8::1');
check('ignores a value that is not an address', forwardedClientIp({ [h]: 'not-an-ip' }, h) === null);
check('ignores a missing header', forwardedClientIp({}, h) === null);
check('ignores the header when turned off', forwardedClientIp({ [h]: '203.0.113.9' }, null) === null);

const fakeReq = (headers: Record<string, string>, ip: string) => ({ headers, ip, socket: { remoteAddress: ip } }) as any;
check('rate-limit key uses the forwarded address', clientKey(fakeReq({ [h]: '203.0.113.9' }, '76.76.21.1'), h) === '203.0.113.9');
check('two players behind Vercel get different keys',
  clientKey(fakeReq({ [h]: '203.0.113.9' }, '76.76.21.1'), h) !== clientKey(fakeReq({ [h]: '198.51.100.4' }, '76.76.21.1'), h));
check('rate-limit key falls back to the connection address', clientKey(fakeReq({}, '198.51.100.20'), h) === '198.51.100.20');
check('rate-limit key ignores the header when turned off', clientKey(fakeReq({ [h]: '203.0.113.9' }, '198.51.100.20'), null) === '198.51.100.20');

// Token check endpoint
check('token check uses Google by default', accountLookupUrl('k', {}).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=k'));
check('token check uses the Auth emulator when set', accountLookupUrl('k', { FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' }).startsWith('http://127.0.0.1:9099/identitytoolkit.googleapis.com/'));

// Where the browser connects
check('cheskys.online connects to Render', gameServerOrigin({ origin: 'https://cheskys.online', hostname: 'cheskys.online' }) === RENDER_GAME_SERVER);
check('www connects to Render', gameServerOrigin({ origin: 'https://www.cheskys.online', hostname: 'www.cheskys.online' }) === RENDER_GAME_SERVER);
check('the Render site stays on its own origin', gameServerOrigin({ origin: 'https://cheskys.onrender.com', hostname: 'cheskys.onrender.com' }) === 'https://cheskys.onrender.com');
check('local development stays on its own origin', gameServerOrigin({ origin: 'http://localhost:3000', hostname: 'localhost' }) === 'http://localhost:3000');
check('VITE_GAME_SERVER_URL overrides', gameServerOrigin({ origin: 'https://cheskys.online', hostname: 'cheskys.online' }, 'http://127.0.0.1:4000/') === 'http://127.0.0.1:4000');

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
