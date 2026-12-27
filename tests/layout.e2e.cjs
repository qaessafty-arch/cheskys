/*
 * Every main screen at every kind of size: nothing runs off the side, and the whole board fits the first screen.
 * Needs a running app. E2E_APP=http://127.0.0.1:4182 node tests/layout.e2e.cjs [routes]
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
const ROUTES = process.argv[2] ? process.argv[2].split(',') : ['/', '/play', '/ai', '/puzzles', '/daily', '/academy', '/learn', '/themes', '/profile', '/leaderboard', '/tournaments', '/shop', '/room', '/login'];
const TOUCH = [[320, 568], [360, 800], [390, 844], [430, 932], [600, 960], [768, 1024], [820, 1180], [568, 320], [640, 360], [667, 375], [844, 390], [932, 430], [1024, 768], [1180, 820]];
const MOUSE = [[900, 700], [1023, 700], [1024, 700], [1280, 720], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440]];
// Too small to show a usable board whole: it may continue below the fold here.
const TINY = new Set(['320x568', '568x320']);
let pass = 0, fail = 0;
const check = (name, bad) => { bad.length ? fail++ : pass++; console.log(`${bad.length ? 'FAIL' : 'PASS'} ${name}${bad.length ? ' ' + bad.slice(0, 5).join(' | ') : ''}`); };

const faults = () => {
  const W = innerWidth, out = [];
  if (document.documentElement.scrollWidth > W) out.push(`page is ${document.documentElement.scrollWidth - W}px too wide`);
  const seen = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && +s.opacity > 0.05 && !e.closest('[aria-hidden=true],[inert]'); };
  const scrolls = e => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth) return true; return false; };
  for (const e of document.querySelectorAll('button,a,input,h1,h2,h3,p,[role=grid]')) {
    if (!seen(e) || getComputedStyle(e).position === 'fixed' || /sr-only|skip/.test(e.className)) continue;
    const r = e.getBoundingClientRect();
    if ((r.right > W + 1 || r.left < -1) && !scrolls(e)) out.push(`${e.tagName} "${(e.innerText || e.ariaLabel || '').trim().slice(0, 24)}" spans ${r.left | 0} to ${r.right | 0} of ${W}`);
  }
  const board = document.querySelector('[role=grid]');
  let hidden = 0;
  if (board && seen(board)) {
    const bar = document.querySelector('.app-tab-bar');
    const floor = bar && seen(bar) ? bar.getBoundingClientRect().top : innerHeight;
    hidden = Math.round(board.getBoundingClientRect().bottom + scrollY - floor);
  }
  return { out, hidden };
};

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const jobs = ROUTES.flatMap(r => [[r, TOUCH, true], [r, MOUSE, false]]);
  const work = async () => {
    for (let job; (job = jobs.shift());) {
      const [route, sizes, touch] = job;
      const context = await browser.newContext({ viewport: { width: sizes[0][0], height: sizes[0][1] }, hasTouch: touch, reducedMotion: 'reduce', bypassCSP: true });
      await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
      await context.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
      const page = await context.newPage();
      await page.goto(APP + route, { waitUntil: 'load' });
      await page.locator('main h1, main [role=grid], main h2').first().waitFor({ timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(1200);
      for (const [w, h] of sizes) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(350);
        const { out, hidden } = await page.evaluate(faults);
        if (hidden > 2 && route !== '/themes' && !TINY.has(`${w}x${h}`)) out.push(`${hidden}px of the board is below the first screen`);
        check(`${route} ${w}x${h}${touch ? ' touch' : ''}`, out);
      }
      await context.close();
    }
  };
  await Promise.all([1, 2, 3].map(work));
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
