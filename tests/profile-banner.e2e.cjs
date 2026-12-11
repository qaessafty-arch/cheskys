// Profile banners: the player picks a preset, it shows at once, is saved on the profile
// and is still there after a reload; the picker works from the keyboard; phone and desktop
// keep the hero readable. Needs the Firebase emulators (auth 9099, firestore 8085, firestore.rules
// loaded) and the dev server: VITE_USE_FIREBASE_EMULATORS=true npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/profile-banner.e2e.cjs   (SHOTS=dir to save screenshots)
const { chromium } = require('playwright');
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;
const SHOTS = process.env.SHOTS || '';
let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra && !ok ? ' :: ' + extra : '')); };

async function readRaw(path) {
  const r = await fetch(`${FS}/${path}`, { headers: { Authorization: 'Bearer owner' } });
  return r.ok ? r.json() : null;
}
const bannerOnPage = page => page.locator('[data-testid=profile-banner]').getAttribute('data-banner');

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
    await ctx.route(FIREBASE_REAL, r => r.abort());
    await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    const uid0 = 'pb-' + Date.now().toString(36);
    await page.goto(APP + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 20000 });
    await page.evaluate(([u]) => window.__emulatorGoogleSignIn(u, 'Banner Tester', `${u}@example.com`), [uid0]);
    await page.waitForTimeout(3000);
    const uid = await page.evaluate(async () => (await import('/src/utils/firebase.ts')).auth.currentUser?.uid);
    check('signed in', !!uid);

    await page.goto(APP + '/profile', { waitUntil: 'load' }); await page.waitForTimeout(3000);
    check('a new profile shows the default pattern', (await bannerOnPage(page)) === 'default');
    check('the picker is closed at first', (await page.locator('[data-testid=banner-picker]').count()) === 0);
    await page.locator('[data-testid=banner-toggle]').click();
    const options = page.locator('[data-testid=banner-picker] [role=radio]');
    check('five presets offered', (await options.count()) === 5);
    check('the current one is checked', (await page.locator('[data-banner-option=default]').getAttribute('aria-checked')) === 'true');
    check('every option has a name', (await options.evaluateAll(els => els.every(e => (e.getAttribute('aria-label') || '').trim().length > 0))));

    await page.locator('[data-banner-option=summit]').click(); await page.waitForTimeout(400);
    check('picking shows it at once', (await bannerOnPage(page)) === 'summit');
    const img = await page.locator('[data-testid=profile-banner]').evaluate(el => getComputedStyle(el).backgroundImage);
    check('the summit banner uses the shipped photo', /hero-mountains/.test(img), img.slice(0, 120));
    check('the photo is not stretched', /cover/.test(await page.locator('[data-testid=profile-banner]').evaluate(el => getComputedStyle(el).backgroundSize)));
    await page.waitForTimeout(1500);
    const doc = await readRaw(`users/${uid}`);
    check('saved on the profile', doc?.fields?.bannerId?.stringValue === 'summit', JSON.stringify(doc?.fields?.bannerId ?? null));

    // Keyboard: arrows move the choice.
    await page.locator('[data-banner-option=summit]').focus();
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300);
    check('ArrowRight picks the next preset', (await bannerOnPage(page)) === 'board');
    check('focus follows the choice', await page.evaluate(() => document.activeElement?.getAttribute('data-banner-option') === 'board'));
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(1500);
    check('two more steps reach Kurdistan', (await bannerOnPage(page)) === 'kurdistan');

    await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(3500);
    check('the choice survives a reload', (await bannerOnPage(page)) === 'kurdistan');
    check('the flag banner fills its area', !/32px/.test(await page.locator('[data-testid=profile-banner]').evaluate(el => getComputedStyle(el).backgroundSize)));

    // The name stays readable over a banner: it keeps its colour and sits above the art.
    const name = page.locator('.pf-hero__name');
    check('the name is visible over the banner', await name.isVisible());
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check('no sideways scroll on desktop', !overflow);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/banner-desktop-kurdistan.png` });

    for (const [id, theme] of [['summit', 'night-summit'], ['night', 'daylight'], ['board', 'brutal-bw']]) {
      await page.evaluate(async t => { (await import('/src/themes/resolver.ts')).commitTheme(t); }, theme);
      if (!(await page.locator('[data-testid=banner-picker]').count())) await page.locator('[data-testid=banner-toggle]').click();
      await page.locator(`[data-banner-option=${id}]`).click(); await page.waitForTimeout(600);
      check(`${id} shows`, (await bannerOnPage(page)) === id);
      const box = await page.locator('[data-testid=profile-banner]').evaluate(el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { w: r.width, h: r.height, size: cs.backgroundSize }; });
      check(`${id} fills its area`, box.w > 200 && box.h > 100 && !/32px/.test(box.size), JSON.stringify(box));
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/banner-desktop-${id}.png`, clip: { x: 0, y: 0, width: 1280, height: 420 } });
    }

    // Phone width.
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(600);
    check('no sideways scroll on a phone', !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
    if (!(await page.locator('[data-testid=banner-picker]').count())) await page.locator('[data-testid=banner-toggle]').click();
    await page.waitForTimeout(300);
    const pickerBox = await page.locator('[data-testid=banner-picker]').boundingBox();
    check('the picker fits a phone', !!pickerBox && pickerBox.x >= 0 && pickerBox.x + pickerBox.width <= 390, JSON.stringify(pickerBox));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/banner-phone.png` });
    check('no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();

  } catch (e) { check('ran without throwing', false, e.message.split('\n')[0]); }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) console.log('Failures:\n  - ' + failures.join('\n  - '));
  process.exit(fail ? 1 : 0);
})();
