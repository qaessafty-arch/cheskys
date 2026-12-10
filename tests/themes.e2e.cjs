// Browser checks for the theme system. Needs the app on http://localhost:4173 (npm run build && npx vite preview --port 4173).
// Run: node tests/themes.e2e.cjs [screenshot-dir]
const { chromium } = require('playwright');
// The board screen: since Home became the entry point, / no longer shows a board.
const APP = process.env.APP_URL || 'http://localhost:4173/local';
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//; // never the live project

const OUT = process.argv[2] || require('os').tmpdir();
const IDS = ['minimalism','collage','clay','pixel','editorial','bohemian','aurora-night','handwritten'];
const VPS = [['desk',{width:1440,height:900}],['phone',{width:390,height:844}]];
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const errs = []; const results = [];
  const ok = (name, cond, extra='') => { results.push([cond, name, extra]); console.log((cond?'PASS':'FAIL')+': '+name+(extra?'  '+extra:'')); };

  // 1. Studio flow, in the running page
  for (const [vn, vp] of VPS) {
    const p = await b.newPage({ viewport: vp }); await p.route(FIREBASE_REAL, r => r.abort());
    p.on('console', m => { if (m.type()==='error' && !/404|Failed to load resource|firestore|firebase/i.test(m.text())) errs.push(vn+': '+m.text()); });
    p.on('pageerror', e => errs.push(vn+' pageerror: '+e.message));
    await p.goto(APP, { waitUntil: 'load' });
    await p.waitForTimeout(2500);
    await p.evaluate(() => { window.__marker = 'same-page'; });
    // start a game so we can prove a theme change never resets it
    const click = async sq => { await p.locator(`[aria-label^="${sq},"]`).first().click(); await p.waitForTimeout(250); };
    await click('e2'); await click('e4'); await p.waitForTimeout(2200);
    const fenBefore = await p.evaluate(() => document.querySelectorAll('[role="gridcell"]').length);
    await p.locator('button[aria-label="Open Navigation Menu"]').first().click({ timeout: 8000 });
    await p.waitForTimeout(400);
    await p.locator('#sidebar-switch-theme-btn').click({ timeout: 8000 });
    await p.waitForTimeout(800);
    // The eight identities sit in a collapsed "Identity styles" section until opened.
    const identities = p.locator('button[aria-expanded]', { hasText: /Identity styles/ }).first();
    if (await identities.getAttribute('aria-expanded') === 'false') { await identities.click(); await p.waitForTimeout(400); }
    ok(`${vn}: identity styles section opens`, await identities.getAttribute('aria-expanded') === 'true');
    const studio = p.locator('#ts-title');
    ok(`${vn}: Theme Studio renders`, await studio.count() === 1);
    ok(`${vn}: eight identity cards`, await p.locator('[id^="ts-card-"]').count() === 8);
    await p.screenshot({ path: `${OUT}/${vn}-studio.png` });
    for (const id of IDS) {
      const t0 = Date.now();
      await p.locator(`#ts-card-${id}`).scrollIntoViewIfNeeded();
      await p.locator(`#ts-card-${id}`).click();
      const previewMs = Date.now() - t0;
      await p.locator('button', { hasText: /Apply / }).first().click();
      await p.waitForTimeout(450);
      const st = await p.evaluate(() => ({ idn: document.documentElement.getAttribute('data-identity'), m: window.__marker, font: getComputedStyle(document.documentElement).getPropertyValue('--ds-font-display').trim().slice(0,40), sheets: [...document.styleSheets].length }));
      ok(`${vn}/${id}: applied without a reload`, st.idn === id && st.m === 'same-page', `(${previewMs}ms click)`);
    }
    // persisted? active card is the last applied
    ok(`${vn}: active indicator on the applied theme`, await p.locator('#ts-card-handwritten[aria-checked="true"]').count() === 1);
    // Preview then cancel restores
    await p.locator('#ts-card-pixel').click();
    const during = await p.evaluate(() => document.documentElement.getAttribute('data-identity'));
    await p.locator('button', { hasText: /Cancel/ }).first().click();
    await p.waitForTimeout(300);
    const after = await p.evaluate(() => document.documentElement.getAttribute('data-identity'));
    ok(`${vn}: preview shows a theme, cancel restores the previous one`, during === 'pixel' && after === 'handwritten', `(${during} -> ${after})`);
    // Reset
    await p.locator('button', { hasText: /Reset/ }).first().click();
    await p.waitForTimeout(400);
    const reset = await p.evaluate(() => document.documentElement.getAttribute('data-identity'));
    ok(`${vn}: reset returns to Obsidian Blue (no identity layer)`, reset === null);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    const cells = await p.evaluate(() => document.querySelectorAll('[role="gridcell"]').length);
    const e4 = await p.locator('[aria-label^="e4,"]').first().getAttribute('aria-label');
    ok(`${vn}: the game on the board survived every theme change`, cells === fenBefore && /pawn|white/i.test(e4 || ''), `(e4: ${e4})`);
    await p.close();
  }

  // 2. Each identity on a live board, seeded so we also prove it persists across a reload
  for (const [vn, vp] of VPS) {
    for (const id of IDS) {
      const ctx = await b.newContext({ viewport: vp }); await ctx.route(FIREBASE_REAL, r => r.abort());
      await ctx.addInitScript(([id]) => {
        localStorage.setItem('chesskys_active_theme_id', id);
        localStorage.setItem('chess_settings', JSON.stringify({ uiThemeId: id, boardTheme: 'custom', pieceTheme: id === 'pixel' ? 'pixel' : 'alpha', sound: false }));
      }, [id]);
      const p = await ctx.newPage();
      p.on('pageerror', e => errs.push(`${vn}/${id} pageerror: `+e.message));
      await p.goto(APP, { waitUntil: 'load' });
      await p.waitForTimeout(2200);
      const idn = await p.evaluate(() => document.documentElement.getAttribute('data-identity'));
      ok(`${vn}/${id}: identity persists across a reload`, idn === id);
      await p.locator('[aria-label^="e2,"]').first().click(); await p.waitForTimeout(500);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(`${vn}/${id}: no horizontal overflow`, over <= 1, `(${over}px)`);
      await p.screenshot({ path: `${OUT}/${vn}-${id}.png` });
      await ctx.close();
    }
  }
  console.log('console/page errors:', errs.length ? errs : 'none');
  const bad = results.filter(r => !r[0]).length;
  console.log(`\n${results.length - bad} passed, ${bad} failed`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
