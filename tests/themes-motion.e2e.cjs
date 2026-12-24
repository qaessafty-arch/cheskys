// Checks in a real browser that every theme is still at rest and opens pages the same calm way:
// one short fade that leaves nothing behind, and nothing at all with reduced motion.
// Needs the dev server:  npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/themes-motion.e2e.cjs
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
// Themes of every style, with how their pressed buttons feel
const THEMES = { minimalism: 'still', 'obsidian-blue': 'settle', 'midnight-industrial': 'push', falcon: 'push', brutalist: 'push', pixel: 'push', collage: 'push', editorial: 'still', bohemian: 'settle', handwritten: 'still', 'aurora-night': 'settle', aot: 'push' };
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; if (!ok) console.log('FAIL ' + name + ' :: ' + extra); };
const entrance = () => document.getAnimations().filter(a => a.animationName === 'page-enter').map(a => ({ ms: a.effect.getComputedTiming().activeDuration, loops: a.effect.getTiming().iterations, moves: a.effect.getKeyframes().some(k => k.translate || k.scale || k.rotate || k.clipPath || k.transform) }));
const rest = () => {
  const el = document.querySelector('.home-dash'); const s = getComputedStyle(el);
  return { clip: s.clipPath, translate: s.translate, scale: s.scale, opacity: s.opacity,
    running: document.getAnimations().filter(a => a.playState === 'running' && a.effect.getTiming().iterations === Infinity).map(a => a.animationName) };
};
async function open(browser, theme, reduced) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 }, bypassCSP: true, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(id => { if (!localStorage.getItem('chesskys_active_theme_id')) localStorage.setItem('chesskys_active_theme_id', id); }, theme);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP + '/', { waitUntil: 'load' }); await page.waitForSelector('.home-dash'); await page.waitForTimeout(1500);
  return { ctx, page, errors };
}
const nextPage = page => page.evaluate(async src => {
  document.querySelector('[data-testid=rail-puzzles]').click();
  for (let i = 0; i < 200; i++) { await new Promise(r => requestAnimationFrame(r)); const a = new Function('return (' + src + ')()')(); if (a.length) return a; }
  return [];
}, entrance.toString());
async function one(browser, theme, press) {
  const { ctx, page, errors } = await open(browser, theme, false);
  check(`${theme}: data-motion`, await page.evaluate(() => document.documentElement.dataset.motion) === press);
  const still = await page.evaluate(rest);
  check(`${theme}: nothing moves at rest`, still.running.length === 0, still.running.join());
  check(`${theme}: entrance leaves nothing behind`, still.clip === 'none' && still.translate === 'none' && still.scale === 'none' && still.opacity === '1', JSON.stringify(still));
  const paged = await nextPage(page);
  check(`${theme}: a page fades in once, within 200 ms, and does not move`, paged.length === 1 && paged.every(a => a.ms <= 200 && a.loops === 1 && !a.moves), JSON.stringify(paged));
  check(`${theme}: no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch();
  const jobs = Object.entries(THEMES);
  await Promise.all([1, 2, 3, 4].map(async () => { while (jobs.length) await one(browser, ...jobs.shift()); }));
  const { ctx, page } = await open(browser, 'collage', true);
  const quiet = await nextPage(page);
  check('reduced motion: a new page moves nothing', quiet.length === 0, JSON.stringify(quiet));
  await ctx.close(); await browser.close();
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
