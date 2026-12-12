// Run with: npx tsx server/security/gameServerAccess.test.ts
import {
  allowedSocketOrigins, isAllowedSocketOrigin, accountLookupUrl,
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

// Rate-limit key: only the address Express resolved, never a header value.
const fakeReq = (headers: Record<string, string>, ip: string) => ({ headers, ip, socket: { remoteAddress: ip } }) as any;
check('rate-limit key is req.ip', clientKey(fakeReq({}, '198.51.100.20')) === '198.51.100.20');
check('rate-limit key ignores x-vercel-forwarded-for', clientKey(fakeReq({ 'x-vercel-forwarded-for': '203.0.113.9' }, '198.51.100.20')) === '198.51.100.20');
check('rate-limit key ignores other client headers', clientKey(fakeReq({ 'x-real-ip': '203.0.113.9', 'true-client-ip': '203.0.113.8', 'cf-connecting-ip': '203.0.113.7' }, '198.51.100.20')) === '198.51.100.20');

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
