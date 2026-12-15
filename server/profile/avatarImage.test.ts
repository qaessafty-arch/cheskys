import assert from 'node:assert/strict';
import { checkAvatarBody, avatarPath, isAvatarPath, AVATAR_MAX_BYTES } from './avatarImage';

let n = 0;
const ok = (c: boolean, m: string) => { assert.ok(c, m); n++; };

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]).toString('base64');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]).toString('base64');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP'), Buffer.alloc(100)]).toString('base64');

const good = checkAvatarBody({ dataUrl: `data:image/jpeg;base64,${JPEG}` });
ok(good.ok === true && good.type === 'image/jpeg', 'jpeg accepted');
ok(checkAvatarBody({ dataUrl: `data:image/png;base64,${PNG}` }).ok === true, 'png accepted');
ok(checkAvatarBody({ dataUrl: `data:image/webp;base64,${WEBP}` }).ok === true, 'webp accepted');

const svg = checkAvatarBody({ dataUrl: `data:image/svg+xml;base64,${JPEG}` });
ok(svg.ok === false && svg.status === 400, 'svg refused');
const fake = checkAvatarBody({ dataUrl: `data:image/png;base64,${JPEG}` });
ok(fake.ok === false && fake.status === 400, 'a jpeg labelled png is refused');
ok(checkAvatarBody({ dataUrl: 'https://example.com/a.png' }).ok === false, 'a plain link is refused');
ok(checkAvatarBody({}).ok === false, 'missing picture refused');
ok(checkAvatarBody({ dataUrl: 'data:image/png;base64,' }).ok === false, 'empty picture refused');
const big = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(AVATAR_MAX_BYTES)]).toString('base64');
const tooBig = checkAvatarBody({ dataUrl: `data:image/png;base64,${big}` });
ok(tooBig.ok === false && tooBig.status === 413, 'oversized picture refused');

ok(avatarPath('abc123_uid', 1700000000000) === '/api/avatar/abc123_uid?v=1700000000000', 'path format');
ok(isAvatarPath('/api/avatar/abc123_uid?v=1700000000000'), 'own path accepted');
ok(isAvatarPath('/api/avatar/abc123_uid') , 'path without version accepted');
ok(!isAvatarPath('https://evil.example/x.png'), 'external link not an avatar path');
ok(!isAvatarPath('/api/avatar/../../secret'), 'traversal refused');

console.log(`avatarImage: ${n} passed`);
