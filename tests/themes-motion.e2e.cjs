// Checks in a real browser that themes are still at rest and move only when asked:
// opening a page or picking a theme plays the theme's own entrance once (at most 400 ms), it
// leaves nothing behind, and nothing moves with reduced motion.
// Needs the dev server:  npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/themes-motion.e2e.cjs      (E2E_OUT=dir also saves a film strip per movement)
const { chromium } = require('playwright');
const fs = require('fs');
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
const OUT = process.env.E2E_OUT;
if (OUT) fs.mkdirSync(OUT, { recursive: true });
// One theme per movement
const THEMES = { still: 'minimalism', settle: 'obsidian-blue', shutter: 'midnight-industrial', climb: 'forest', stoop: 'falcon', cut: 'brutal-bw', stamp: 'brutalist', steps: 'pixel', drop: 'collage', press: 'clay', rule: 'editorial', unroll: 'bohemian', write: 'handwritten', drift: 'aurora-night', tide: 'ocean', gate: 'aot', sink: 'sunset' };
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; if (!ok) console.log('FAIL ' + name + ' :: ' + extra); };
const entrance = () => document.getAnimations().filter(a => a.animationName === 'theme-enter').map(a => ({ on: a.effect.target.className.split(' ')[0], ms: a.effect.getComputedTiming().activeDuration, loops: a.effect.getTiming().iterations }));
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
async function one(browser, motion, theme) {
  const { ctx, page, errors } = await open(browser, theme, false);
  check(`${theme}: data-motion`, await page.evaluate(() => document.documentElement.dataset.motion) === motion);
  const still = await page.evaluate(rest);
  check(`${theme}: nothing moves at rest`, still.running.length === 0, still.running.join());
  check(`${theme}: entrance leaves nothing behind`, still.clip === 'none' && still.translate === 'none' && still.scale === 'none' && still.opacity === '1', JSON.stringify(still));
  // Picking the theme (from another one) plays its entrance
  const played = await page.evaluate(async ([id, other, src]) => {
    const { commitTheme } = await import('/src/themes/resolver.ts');
    commitTheme(other); commitTheme(id); return new Function('return (' + src + ')()')();
  }, [theme, theme === 'midnight-indigo' ? 'ocean' : 'midnight-indigo', entrance.toString()]);
  check(`${theme}: picking it plays its entrance once, within 400 ms`, played.length > 0 && played.every(a => a.ms <= 400 && a.loops === 1), JSON.stringify(played));
  if (OUT) {
    const clip = { x: 68, y: 56, width: 640, height: 480 };
    await page.evaluate(() => { window.__a = document.getAnimations().filter(a => a.animationName === 'theme-enter'); window.__a.forEach(a => a.pause()); });
    let i = 0;
    for (const at of [0.02, 0.3, 0.6, 0.999]) {
      await page.evaluate(t => window.__a.forEach(a => { a.currentTime = a.effect.getComputedTiming().activeDuration * t; }), at);
      await page.screenshot({ path: `${OUT}/${motion}-${i++}.png`, clip });
    }
    await page.evaluate(() => window.__a.forEach(a => a.finish()));
  }
  // Going to another page plays it too
  const paged = await page.evaluate(async src => {
    document.querySelector('[data-testid=rail-puzzles]').click();
    for (let i = 0; i < 200; i++) { await new Promise(r => requestAnimationFrame(r)); const a = new Function('return (' + src + ')()')(); if (a.length) return a; }
    return [];
  }, entrance.toString());
  check(`${theme}: opening a page plays its entrance`, paged.length > 0, JSON.stringify(paged));
  check(`${theme}: no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch();
  const jobs = Object.entries(THEMES);
  await Promise.all([1, 2, 3, 4].map(async () => { while (jobs.length) { const [m, t] = jobs.shift(); await one(browser, m, t); } }));
  const { ctx, page } = await open(browser, 'collage', true);
  const quiet = await page.evaluate(async src => { const { commitTheme } = await import('/src/themes/resolver.ts'); commitTheme('ocean'); return new Function('return (' + src + ')()')(); }, entrance.toString());
  check('reduced motion: picking a theme moves nothing', quiet.length === 0, JSON.stringify(quiet));
  await ctx.close(); await browser.close();
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
