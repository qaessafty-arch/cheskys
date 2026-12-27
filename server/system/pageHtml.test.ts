import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import express from 'express';
import { pageHandler, pageHtml } from './pageHtml';
import { pageMeta, PUBLIC_SEGMENTS, SITE } from '../../src/system/pageMeta';
import { SCREEN_SEGMENTS } from '../../src/system/screenRoutes';

const html = fs.readFileSync('index.html', 'utf8');
const canonical = (h: string) => h.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
const title = (h: string) => h.match(/<title>([^<]*)</)?.[1];

// Home, as built, already says what the server would say.
assert.equal(title(html), pageMeta('/').title);
assert.equal(pageHtml(html, '/'), html, 'index.html and pageMeta.ts agree about home');

const titles = new Set<string>();
for (const seg of PUBLIC_SEGMENTS) {
  assert.ok(SCREEN_SEGMENTS.includes(seg), `${seg} is a screen`);
  const page = pageHtml(html, `/${seg}`);
  assert.equal(canonical(page), `${SITE}/${seg}`);
  assert.ok(page.includes(`<meta property="og:url" content="${SITE}/${seg}"`));
  assert.ok(!page.includes('noindex'));
  titles.add(title(page)!);
}
assert.equal(titles.size, PUBLIC_SEGMENTS.length, 'every page has its own title');
assert.equal(canonical(pageHtml(html, '/puzzles/')), `${SITE}/puzzles`, 'a trailing slash is the same page');

for (const path of ['/login', '/match', '/profile', '/dev', '/nothing-here', '/constructor']) {
  const page = pageHtml(html, path);
  assert.ok(page.includes('<meta name="robots" content="noindex" />'), `${path} stays out of search`);
  assert.equal(canonical(page), undefined);
}
// Nothing from the address reaches the page.
assert.ok(!pageHtml(html, '/"><script>alert(1)</script>').includes('alert(1)'));

// The sitemap lists the public pages, and no page that asks not to be listed.
const listed = [...fs.readFileSync('public/sitemap.xml', 'utf8').matchAll(/<loc>([^<]*)<\/loc>/g)].map(m => m[1]);
for (const seg of PUBLIC_SEGMENTS) assert.ok(listed.includes(`${SITE}/${seg}`), `sitemap has ${seg}`);
for (const url of listed) {
  const path = url.slice(SITE.length);
  if (!['/privacy/', '/terms/', '/delete-account/'].includes(path)) assert.ok(pageMeta(path).index, `${url} may be listed`);
}
// Over HTTP, as the server sends it.
const app = express();
app.get('*', pageHandler('index.html'));
const server = http.createServer(app).listen(0, '127.0.0.1', async () => {
  try {
    const r = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/race?x=1`);
    const body = await r.text();
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type') ?? '', /^text\/html; charset=utf-8/);
    assert.equal(r.headers.get('cache-control'), 'no-cache');
    assert.equal(canonical(body), `${SITE}/race`);
    assert.ok(body.trimEnd().endsWith('</html>'), 'the whole page is sent');
    console.log('page html: all checks passed');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { server.close(); }
});
