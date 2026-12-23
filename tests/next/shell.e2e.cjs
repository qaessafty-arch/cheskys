/*
 * Cheskys 2.0 foundation: navigation, seven screen sizes, keyboard, guest sign-in,
 * one live connection and an honest offline notice. Needs the server with the Firebase emulators.
 * E2E_APP=http://127.0.0.1:3200 node tests/next/shell.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
const SIZES = [[320, 640], [360, 800], [412, 915], [844, 390], [768, 1024], [1366, 768], [1920, 1080]];
const PAGES = ['Command', 'Play', 'Watch', 'Analysis', 'Academy', 'Competition', 'Identity'];
const PHONE = ['Command', 'Play', 'Watch', 'Academy'];
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, bypassCSP: true, reducedMotion: 'reduce' });
  await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
  const page = await context.newPage();
  const errors = [], sockets = [];
  page.on('pageerror', e => { if (!/WebSocket closed/.test(e.message)) errors.push(e.message); });
  // Each new game-server session asks for a handshake without a session id.
  page.on('request', r => { if (/\/socket\.io\/\?/.test(r.url()) && !/[?&]sid=/.test(r.url())) sockets.push(r.url()); });
  const h1 = () => page.locator('h1');
  try {
    await page.goto(APP + '/next/');
    await h1().waitFor({ timeout: 30000 });
    check('opens on Command', await h1().innerText() === 'Command' && /Command/.test(await page.title()));
    const nav = page.getByRole('navigation', { name: 'Main' });
    for (const name of PAGES.slice(1)) {
      await nav.getByRole('link', { name }).click();
      check(`${name} has its own address and heading`, new URL(page.url()).pathname === `/next/${name.toLowerCase()}` && await h1().innerText() === name && await nav.getByRole('link', { name }).getAttribute('aria-current') === 'page');
    }
    await page.goBack();
    check('Back returns to the previous page', await h1().innerText() === 'Competition');
    await page.goto(APP + '/next/academy');
    await h1().waitFor();
    check('a page opens directly and after refresh', await h1().innerText() === 'Academy');
    await page.goto(APP + '/next/nothing');
    await h1().waitFor();
    check('an unknown address says so', await h1().innerText() === 'Page not found');

    // Counted from the last full page load.
    await page.goto(APP + '/next/');
    sockets.length = 0;
    await h1().waitFor();
    await page.keyboard.press('Tab');
    check('the first Tab is a skip link', await page.evaluate(() => document.activeElement.textContent) === 'Skip to content');
    await page.keyboard.press('Enter');
    check('the skip link moves to the content', await page.evaluate(() => document.activeElement.id) === 'content');

    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(200);
      const r = await page.evaluate(() => ({
        wide: document.documentElement.scrollWidth > window.innerWidth,
        links: [...document.querySelectorAll('nav[aria-label="Main"] a, nav[aria-label="Main"] button')]
          .filter(a => a.getClientRects().length).map(a => { const b = a.getBoundingClientRect(); return { n: a.textContent.trim(), ok: b.height >= 44 && b.width >= 44 && b.bottom <= window.innerHeight && b.right <= window.innerWidth }; }),
      }));
      const want = width < 1024 ? [...PHONE, 'More'] : PAGES;
      check(`${width}x${height}: no sideways scroll, navigation whole and 44px`, !r.wide && r.links.map(l => l.n).join() === want.join() && r.links.every(l => l.ok), JSON.stringify(r));
      if (process.env.E2E_SHOTS && [360, 1366].includes(width)) await page.screenshot({ path: `${process.env.E2E_SHOTS}/next-${width}.png` });
    }
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('link', { name: 'Identity' }).click();
    check('More reaches the other pages on a phone', await h1().innerText() === 'Identity' && await page.getByRole('link', { name: 'Identity' }).count() === 0);

    await page.getByRole('button', { name: 'Play as guest' }).click();
    check('a guest can sign in', await page.getByRole('button', { name: 'Sign out' }).waitFor({ timeout: 15000 }).then(() => true, () => false), await page.locator('main').innerText());
    check('the live connection is up', await page.getByTestId('connection').filter({ hasText: 'Connected' }).waitFor({ timeout: 15000 }).then(() => true, () => false));
    await page.setViewportSize({ width: 1366, height: 768 });
    for (const name of ['Play', 'Watch', 'Identity']) await nav.getByRole('link', { name }).click();
    check('one live connection, however many pages', sockets.length === 1, `${sockets.length}`);

    await context.setOffline(true);
    check('offline is said plainly', await page.getByRole('alert').filter({ hasText: 'You are offline' }).waitFor({ timeout: 5000 }).then(() => true, () => false));
    await context.setOffline(false);
    check('and cleared when back', await page.getByRole('alert').filter({ hasText: 'You are offline' }).waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false));
    check('no page errors', errors.length === 0, errors.join(' | '));
  } catch (e) { check('finished', false, e.message); }
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
