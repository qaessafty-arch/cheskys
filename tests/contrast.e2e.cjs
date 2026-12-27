/*
 * Text on every screen is readable (WCAG AA: 4.5, or 3 for large text) in dark and light mode.
 * Needs a running app. E2E_APP=http://127.0.0.1:3200 node tests/contrast.e2e.cjs [theme,theme] [/screen,/screen]
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
const THEMES = (process.argv[2] || 'obsidian-cobalt,obsidian-blue,daylight').split(',');
const SCREENS = (process.argv[3] || '/,/play,/play#Create Room,/play#Join by Code,/play#Rooms,/play#Tournaments,/ai,/local,/watch,/puzzles,/practice,/race,/daily,/authoring,/analysis,/learn,/academy,/academy#Quizzes,/academy#Wallet,/academy#Start:,/shop,/shop#My inventory,/shop#Purchase history,/shop#Boards,/tournaments,/leaderboard,/profile,/history,/login,/room,/database').split(',');

const unreadable = () => {
  // The browser paints one pixel, so every colour format (rgb, oklab, color-mix) is read correctly.
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const seen = {};
  const parse = c => seen[c] ??= (() => {
    pen.clearRect(0, 0, 1, 1); pen.fillStyle = c; pen.fillRect(0, 0, 1, 1);
    const d = pen.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  })();
  const light = c => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const bad = new Set();
  for (const e of document.querySelectorAll('body *')) {
    const text = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim();
    if (!/[\p{L}\p{N}]/u.test(text)) continue;
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (r.width < 2 || r.height < 2 || s.visibility === 'hidden') continue;
    let skip = false, opacity = 1; const layers = [];
    for (let p = e; p; p = p.parentElement) {
      const q = getComputedStyle(p); opacity *= +q.opacity;
      // Disabled controls and hidden text are exempt; a picture behind the text cannot be judged here.
      if (p.matches('[aria-hidden=true], :disabled, [aria-disabled=true], .sr-only, .board-3d-frame, #chess-board-container') || /url\(/.test(q.backgroundImage)) { skip = true; break; }
      const c = parse(q.backgroundColor); layers.push(c); if (c[3] === 1) break;
    }
    if (skip || opacity < 0.6) continue;
    const bg = layers.reverse().reduce((under, c) => over(c, under), [0, 0, 0, 1]);
    const a = light(over(parse(s.color), bg)), b = light(bg);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && +s.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5) - 0.02) bad.add(`${ratio.toFixed(2)} "${text.slice(0, 28)}" ${s.color} on ${bg.slice(0, 3).map(Math.round)} .${String(e.className.baseVal ?? e.className).slice(0, 70)}`);
  }
  return [...bad];
};

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const jobs = THEMES.flatMap(theme => SCREENS.map(screen => ({ theme, screen })));
  const total = jobs.length; let failed = 0;
  await Promise.all([1, 2, 3, 4].map(async () => {
    for (let job; (job = jobs.shift());) {
      const context = await browser.newContext({ viewport: { width: 1100, height: 800 }, bypassCSP: true, reducedMotion: 'reduce' });
      await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
      await context.addInitScript(t => localStorage.setItem('chesskys_active_theme_id', t), job.theme);
      const page = await context.newPage();
      const name = `${job.theme} ${job.screen}`;
      try {
        // "/shop#Boards" opens /shop and presses the button called Boards.
        const [path, press] = job.screen.split('#');
        await page.goto(APP + path, { waitUntil: 'load' });
        await page.locator('main').first().waitFor({ timeout: 15000 });
        if (press) await page.locator('main').getByRole(/^(Quizzes|Wallet|My inventory|Purchase history)$/.test(press) ? 'tab' : 'button', { name: press }).first().click({ timeout: 15000 });
        await page.waitForTimeout(3500);
        const bad = await page.evaluate(unreadable);
        if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/contrast-${name.replace(/[ /#:]+/g, '-')}.png` });
        if (bad.length) failed++;
        console.log(`${bad.length ? 'FAIL' : 'PASS'} ${name}${bad.map(x => `\n     ${x}`).join('')}`);
      } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message.slice(0, 120)}`); }
      await context.close();
    }
  }));
  await browser.close();
  console.log(`${total - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
