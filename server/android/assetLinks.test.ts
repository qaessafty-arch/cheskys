import assert from 'node:assert/strict';
import { assetLinks, ANDROID_PACKAGE } from './assetLinks';

const fp = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0')).join(':');

assert.deepEqual(assetLinks([]), [], 'no fingerprints: empty list');
assert.deepEqual(assetLinks(['nonsense', 'AB:CD']), [], 'bad fingerprints are dropped');
const out = assetLinks([fp]);
assert.equal(out.length, 1);
assert.equal(out[0].target.package_name, ANDROID_PACKAGE);
assert.deepEqual(out[0].target.sha256_cert_fingerprints, [fp.toUpperCase()], 'normalised to upper case');
assert.deepEqual(out[0].relation, ['delegate_permission/common.handle_all_urls']);
console.log('assetLinks: 4 passed');
