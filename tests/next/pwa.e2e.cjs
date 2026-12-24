/*
 * Cheskys 2.0 as an installed app, on a real build: installable, works offline, keeps no private data,
 * offers a new version without forcing it, and the switch that removes the worker.
 * Builds twice (about a minute). node tests/next/pwa.e2e.cjs
 */
const { chromium } = require('playwright');
const { execFile } = require('child_process');
const { promisify } = require('util');
const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };

(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cheskys-pwa-'));
  const build = (name, env) => promisify(execFile)('npx', ['vite', 'build', '--outDir', path.join(work, name), '--emptyOutDir'], { cwd: ROOT, env: { ...process.env, VITE_NEXT: '1', ...env }, maxBuffer: 1e8 });
  // The second build differs in its page only by a marker added below, as a release would.
  await Promise.all([build('one', {}), build('off', { VITE_NEXT_SW: 'off' })]);
  fs.cpSync(path.join(work, 'one'), path.join(work, 'two'), { recursive: true });
  const edit = (f, change) => fs.writeFileSync(f, change(fs.readFileSync(f, 'utf8')));
  edit(path.join(work, 'two/next/index.html'), s => s.replace('<body>', '<body data-release="two">'));
  edit(path.join(work, 'two/next/sw.js'), s => s.replace(/VERSION = '\w+'/, "VERSION = 'two'"));

  // Nothing is left to the browser's own cache, so what works offline works from the kept files.
  // The files as the game server serves them, with one API answer that must never be kept.
  let release = 'one', apiCalls = 0;
  const app = express();
  app.get('/api/*', (_q, r) => { apiCalls++; r.json({ secret: 'private' }); });
  app.use((q, r, n) => express.static(path.join(work, release), { cacheControl: false, setHeaders: r => r.setHeader('Cache-Control', 'no-store') })(q, r, n));
  app.get(['/next', '/next/*'], (_q, r) => r.sendFile(path.join(work, release, 'next/index.html')));
  const server = await new Promise(ok => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  const APP = `http://127.0.0.1:${server.address().port}`;

  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const errors = [];
  try {
    const c = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const p = await c.newPage();
    p.on('pageerror', e => errors.push(e.message));
    await p.goto(APP + '/next/');
    const manifest = await (await p.request.get(APP + '/next/manifest.webmanifest')).json();
    const icons = await Promise.all(manifest.icons.map(i => p.request.get(APP + i.src).then(r => r.ok())));
    // On a page of its own: this connection would undo setOffline for the page it is on.
    const probe = await c.newPage();
    await probe.goto(APP + '/next/');
    const cdp = await c.newCDPSession(probe);
    const seen = await cdp.send('Page.getAppManifest');
    check('the manifest is its own and its icons exist', manifest.id === '/next/' && manifest.scope === '/next/' && icons.every(Boolean) && seen.url.endsWith('/next/manifest.webmanifest') && !seen.errors.length, JSON.stringify(seen.errors));
    await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 });
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    // The test browser runs in private mode, which is the only thing it may object to.
    check('the browser agrees it can be installed', installabilityErrors.every(e => e.errorId === 'in-incognito'), JSON.stringify(installabilityErrors));
    await probe.close();
    check('the first visit shows no update', await p.getByText('A new version of Cheskys is ready.').count() === 0);
    await p.evaluate(() => fetch('/api/private').then(r => r.json()));
    const kept = await p.evaluate(async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(`${k} ${new URL(r.url).pathname}`); return out; });
    check('only app files are kept, never an answer of the server', kept.length > 20 && kept.every(k => /^cheskys-next-\w+ \/(assets|next)\//.test(k)), kept.filter(k => !/ \/(assets|next)\//.test(k)).join());

    await p.goto(APP + '/next/identity');
    await p.getByRole('heading', { level: 1 }).waitFor();
    check('no install button when the browser does not offer it', await p.getByRole('region', { name: 'Install' }).count() === 0);
    await p.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { window.__asked = (window.__asked || 0) + 1; }; window.dispatchEvent(e); });
    await p.getByRole('button', { name: 'Install' }).click();
    check('Install asks the browser once, then the button goes', await p.evaluate(() => window.__asked) === 1 && await p.getByRole('region', { name: 'Install' }).count() === 0);

    await c.setOffline(true);
    await p.goto(APP + '/next/academy?lesson=board-coordinates');
    await p.locator('[role=grid]').waitFor({ timeout: 20000 });
    check('offline, a lesson opens that was never opened before', await p.getByText('You are offline.').waitFor({ timeout: 5000 }).then(() => true, () => false));
    await p.goto(APP + '/next/analysis');
    await p.locator('[data-square="e2"]').click();
    await p.locator('[data-square="e4"]').click();
    check('offline, the engine works', await p.getByRole('region', { name: 'Engine' }).getByText('Best:').waitFor({ timeout: 20000 }).then(() => true));
    await p.goto(APP + '/next/play');
    check('offline, no search can be started', await p.getByRole('button', { name: /^Find a match/ }).isDisabled());
    const failed = await p.evaluate(() => fetch('/api/private').then(() => 'answered', () => 'failed'));
    check('offline, the server is not imitated', failed === 'failed');
    await p.goto(APP + '/next/play');
    await p.getByRole('region', { name: 'Play a bot' }).getByText('White', { exact: true }).click();
    await p.getByRole('region', { name: 'Play a bot' }).getByRole('button', { name: /^Play / }).click();
    await p.locator('[data-square="e2"]').click(); await p.locator('[data-square="e4"]').click();
    check('offline, a bot plays', await p.waitForFunction(() => document.querySelectorAll('[aria-label="Move list"] li').length === 2, null, { timeout: 30000 }).then(() => true, () => false));
    await c.setOffline(false);

    await p.goto(APP + '/next/');
    const other = await c.newPage();
    await other.goto(APP + '/next/watch');
    release = 'two';
    await p.evaluate(() => navigator.serviceWorker.getRegistration('/next/').then(r => r.update()));
    await p.getByText('A new version of Cheskys is ready.').waitFor({ timeout: 20000 });
    check('a new version is offered, not forced', await p.locator('body[data-release]').count() === 0);
    const inGame = await c.newPage();
    await inGame.goto(APP + '/next/match?id=NONE01');
    await inGame.waitForTimeout(800);
    check('and never on the game page', await inGame.getByText('A new version of Cheskys is ready.').count() === 0);
    await inGame.close();
    await p.evaluate(() => { window.__same = true; });
    await other.evaluate(() => { window.__same = true; });
    await p.getByRole('button', { name: 'Update now' }).click();
    await p.waitForFunction(() => !window.__same && document.body?.dataset.release === 'two', null, { timeout: 20000 });
    check('Update now loads it', await p.getByText('A new version of Cheskys is ready.').count() === 0);
    check('another tab is not reloaded, only told', await other.evaluate(() => window.__same === true) && await other.getByText('A new version of Cheskys is ready.').waitFor({ timeout: 10000 }).then(() => true));
    const versions = await p.evaluate(() => caches.keys());
    check('the old version is removed', versions.join() === 'cheskys-next-two', versions.join());

    release = 'off';
    await p.evaluate(() => navigator.serviceWorker.getRegistration('/next/').then(r => r.update()));
    await p.waitForFunction(async () => !(await navigator.serviceWorker.getRegistration('/next/')) && !(await caches.keys()).length, null, { timeout: 20000 });
    check('the off switch removes the worker and its files', true);
    check('no page errors', !errors.length, errors.join(' | '));
  } catch (e) {
    check('finished', false, e.message.split('\n').slice(0, 5).join(' '));
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(work, { recursive: true, force: true });
    console.log(`${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
