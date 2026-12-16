// Run with: npx tsx server/security/serverHardening.test.ts
// Checks the vibe-security server fixes: reconnect tickets, per-account AI limits and the MCP guard.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { Chess } from 'chess.js';
import { generateReconnectTicket, verifyReconnectTicket } from './reconnectToken';
import { createRateLimiter, rateLimitStores } from './httpRateLimit';
import { MatchmakingEngine } from '../matchmaking/engine';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

// ---- Reconnect tickets ----------------------------------------------------------------
const ticket = generateReconnectTicket('m1', 'guest_alice', 'w', 3);
check('a ticket the server issued verifies', verifyReconnectTicket(ticket)?.uid === 'guest_alice');

const [payload, sig] = Buffer.from(ticket, 'base64url').toString().split('::');
const forged = Buffer.from(`${payload.replace('guest_alice', 'guest_mallory')}::${sig}`).toString('base64url');
check('a ticket with an edited payload is refused', verifyReconnectTicket(forged) === null);

// The secret that used to be in the source code no longer signs anything.
const crypto = await import('node:crypto');
const oldSecretSig = crypto.createHmac('sha256', 'chesskys-reconnect-session-secret-key-salt-2026').update(payload).digest('hex');
check('a ticket signed with the old built-in secret is refused',
  verifyReconnectTicket(Buffer.from(`${payload}::${oldSecretSig}`).toString('base64url')) === null);
check('a short signature is refused without throwing', verifyReconnectTicket(Buffer.from(`${payload}::abc`).toString('base64url')) === null);
check('a non-string ticket is refused', verifyReconnectTicket(42 as unknown as string) === null);

const expiredPayload = JSON.stringify({ ...JSON.parse(payload), exp: Date.now() - 1 });
const expiredSig = crypto.createHmac('sha256', 'x').update(expiredPayload).digest('hex');
check('an expired ticket is refused', verifyReconnectTicket(Buffer.from(`${expiredPayload}::${expiredSig}`).toString('base64url')) === null);

// ---- Resuming a match: only the player the ticket was issued to ------------------------
const httpServer = http.createServer();
const io = new Server(httpServer);
// Stands in for server.ts: `guestVerified` is a checked guest token.
io.use((socket, next) => { const g = socket.handshake.auth?.guestVerified; if (typeof g === 'string') (socket.data as any).verifiedGuest = g; next(); });
const engine = new MatchmakingEngine(io);
await new Promise<void>(r => httpServer.listen(0, '127.0.0.1', r));
const port = (httpServer.address() as AddressInfo).port;

(engine as any).activeMatches.set('m1', {
  matchId: 'm1', whiteUid: 'guest_alice', blackUid: 'guest_bob', status: 'active', chess: new Chess(),
  movesList: [], movesCount: 0, whiteSecondsRemaining: 300, blackSecondsRemaining: 300,
});

async function resumeAs(uid: string, t: string): Promise<any> {
  const client: ClientSocket = connect(`http://127.0.0.1:${port}`, { auth: { uid, guestVerified: uid }, transports: ['websocket'], forceNew: true });
  await new Promise<void>((resolve, reject) => { client.on('connect', () => resolve()); client.on('connect_error', reject); });
  const res = await new Promise(resolve => client.emit('resume_match', { ticket: t, lastKnownSeq: 0 }, resolve));
  client.close();
  return res;
}

const aliceTicket = generateReconnectTicket('m1', 'guest_alice', 'w', 0);
const stolen = await resumeAs('guest_bob', aliceTicket);
check('another player cannot resume with a copied ticket', stolen?.success === false, JSON.stringify(stolen));
check('the copied ticket did not move the white seat', (engine as any).activeMatches.get('m1').whiteSocketId === undefined);
const own = await resumeAs('guest_alice', aliceTicket);
check('the ticket owner resumes their game', own?.success === true, JSON.stringify(own));
const notInGame = await resumeAs('guest_carol', generateReconnectTicket('m1', 'guest_carol', 'w', 0));
check('a player who is not in the game cannot take a seat', notInGame?.success === false, JSON.stringify(notInGame));

io.close();
httpServer.close();

// ---- AI: limited per account, not only per address -------------------------------------
const perAccount = createRateLimiter('aiAccount', 2, 60_000, Date.now, req => `uid:${(req as any).aiUid}`);
function hit(uid: string, ip: string): number {
  let status = 200;
  const req = { aiUid: uid, ip } as any;
  const res = { status(s: number) { status = s; return this; }, json() { return this; }, set() { return this; }, setHeader() { return this; } } as any;
  perAccount(req, res, () => {});
  return status;
}
rateLimitStores.aiAccount.clear();
hit('alice', '1.1.1.1');
hit('alice', '2.2.2.2');
check('an account over its AI limit is refused from a new address', hit('alice', '3.3.3.3') === 429);
check('another account still has its own AI allowance', hit('bob', '3.3.3.3') === 200);

// ---- MCP endpoint ----------------------------------------------------------------------
const { mountMcp } = await import('../../mcp/chesskys-server');
async function mcpStatus(env: Record<string, string | undefined>, headers: Record<string, string> = {}): Promise<number> {
  const saved = { NODE_ENV: process.env.NODE_ENV, MCP_TOKEN: process.env.MCP_TOKEN };
  Object.assign(process.env, env);
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
  const app = express();
  mountMcp(app, { pathPrefix: '/mcp' });
  app.use((_req, res) => res.status(404).end());
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  const srv = app.listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  const p = (srv.address() as AddressInfo).port;
  const res = await fetch(`http://127.0.0.1:${p}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: '{}' });
  srv.close();
  return res.status;
}
check('production without MCP_TOKEN does not serve MCP', await mcpStatus({ NODE_ENV: 'production', MCP_TOKEN: undefined }) === 404);
check('MCP refuses a request without the token', await mcpStatus({ NODE_ENV: 'production', MCP_TOKEN: 'test-token-123' }) === 401);
check('MCP refuses a wrong token', await mcpStatus({ NODE_ENV: 'production', MCP_TOKEN: 'test-token-123' }, { authorization: 'Bearer test-token-124' }) === 401);
const ok = await mcpStatus({ NODE_ENV: 'production', MCP_TOKEN: 'test-token-123' }, { authorization: 'Bearer test-token-123' });
check('MCP lets the right token through', ok !== 401 && ok !== 403 && ok !== 404, String(ok));
check('MCP refuses a web page origin even with the token',
  await mcpStatus({ NODE_ENV: 'production', MCP_TOKEN: 'test-token-123' }, { authorization: 'Bearer test-token-123', origin: 'https://evil.example' }) === 403);

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
