// Run with: npx tsx server/security/publicMessage.test.ts
import assert from 'node:assert/strict';
import { publicMessage } from './publicMessage';
import { generateGameCode, validateGameCodeFormat } from '../matchmaking/gameCode';

console.error = () => {};
assert.equal(publicMessage(new Error('Room is full.'), 'x'), 'Room is full.');
assert.equal(publicMessage(new TypeError('cannot read properties of undefined'), 'x'), 'x');
assert.equal(publicMessage(Object.assign(new Error('connect ECONNREFUSED 10.0.0.1'), { code: 'ECONNREFUSED' }), 'x'), 'x');
assert.equal(publicMessage('oops', 'x'), 'x');

const codes = new Set(Array.from({ length: 2000 }, generateGameCode));
assert.equal(codes.size, 2000);
for (const c of codes) assert.ok(validateGameCodeFormat(c).valid, c);
console.log('public message and game code tests passed');
