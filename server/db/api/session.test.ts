import assert from 'node:assert/strict';
import { apiSessionFromCookie, authTimeFromIdToken } from './session';
import { sslFor, createPool } from '../pool';

const NOW = 1_700_000_000_000;
const cookie = (o: object) => JSON.stringify(o);

// Cookie handling
assert.deepEqual(apiSessionFromCookie(cookie({ uid: 'a', authTimeMs: 5, expiresAt: NOW + 1 }), NOW), { uid: 'a', authTimeMs: 5 });
assert.equal(apiSessionFromCookie(cookie({ uid: 'a', expiresAt: NOW + 1 }), NOW), null, 'old cookie without auth time is signed out');
assert.equal(apiSessionFromCookie(cookie({ uid: 'a', authTimeMs: 5, expiresAt: NOW - 1 }), NOW), null, 'expired');
assert.equal(apiSessionFromCookie(cookie({ authTimeMs: 5 }), NOW), null, 'no uid');
assert.equal(apiSessionFromCookie('{bad json', NOW), null);
assert.equal(apiSessionFromCookie(undefined, NOW), null);

// auth_time from a token (unsigned test token; signature is checked by Firebase before this is used)
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = `${b64({ alg: 'RS256' })}.${b64({ auth_time: 1_700_000_000, sub: 'alice' })}.sig`;
assert.equal(authTimeFromIdToken(token), 1_700_000_000_000);
assert.equal(authTimeFromIdToken('not-a-token'), null);
assert.equal(authTimeFromIdToken(`${b64({})}.${b64({ sub: 'x' })}.sig`), null, 'no auth_time claim');

// TLS choice
assert.equal(sslFor('postgres://u:p@dpg-abc123-a/db', {}), false, 'Render internal host is plain');
assert.deepEqual(sslFor('postgres://u:p@dpg-abc123-a.oregon-postgres.render.com/db', {}), { rejectUnauthorized: true }, 'external host uses TLS');
assert.equal(sslFor('postgres://u:p@dpg-abc123-a.oregon-postgres.render.com/db', { PGSSL: 'disable' }), false);
assert.deepEqual(sslFor('postgres://u:p@dpg-abc123-a/db', { PGSSL: 'require' }), { rejectUnauthorized: true });

// A host name without a scheme is not a database URL; createPool refuses it instead of connecting.
assert.throws(() => createPool('dpg-dcct5s0916s73fhm04g-a'), TypeError);

console.log('session tests passed');
