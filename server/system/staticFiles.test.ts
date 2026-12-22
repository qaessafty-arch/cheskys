import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { cacheControlFor, hideServerFiles, missingAssets, staticCacheHeaders } from './staticFiles';

assert.match(cacheControlFor('/x/dist/assets/index-BDGF3qLi.js'), /immutable/);
assert.match(cacheControlFor('/x/dist/assets/index-DfqVMrML.css'), /immutable/);
assert.equal(cacheControlFor('/x/dist/index.html'), 'no-cache');
assert.equal(cacheControlFor('/x/dist/sw.js'), 'no-cache', 'an update must be seen at once');
assert.equal(cacheControlFor('/x/dist/boot.js'), 'no-cache');
assert.equal(cacheControlFor('/x/dist/brand/logo-256.webp'), 'public, max-age=86400');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'static-'));
fs.mkdirSync(path.join(dir, 'assets'));
for (const f of ['index.html', 'server.cjs', 'server.cjs.map', 'fairPlayWorker.cjs', 'assets/index-BDGF3qLi.js']) fs.writeFileSync(path.join(dir, f), f);
const app = express();
app.use(hideServerFiles, express.static(dir, { setHeaders: staticCacheHeaders }), missingAssets);
app.get('*', (_q, r) => { r.sendFile(path.join(dir, 'index.html')); });
const server = http.createServer(app).listen(0, '127.0.0.1', async () => {
  const get = async (p: string) => { const r = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}${p}`); return { status: r.status, cache: r.headers.get('cache-control'), text: await r.text() }; };
  try {
    const good = await get('/assets/index-BDGF3qLi.js');
    assert.equal(good.status, 200);
    assert.match(good.cache ?? '', /immutable/);
    assert.equal((await get('/assets/index-OLDOLD12.js')).status, 404, 'a file of an older release is missing, not the start page');
    for (const p of ['/server.cjs', '/server.cjs.map', '/fairPlayWorker.cjs', '/SERVER.CJS', '/server%2ecjs']) {
      const r = await get(p);
      assert.equal(r.status, 404, `${p} is not part of the website`);
      assert.equal(r.text, 'Not found');
    }
    assert.equal((await get('/shop')).text, 'index.html', 'screens still open the app');
    console.log('static files: all checks passed');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { server.close(); fs.rmSync(dir, { recursive: true }); }
});
