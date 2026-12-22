// Browser checks for the theme system. Needs the app on http://localhost:4173 (npm run build && npx vite preview --port 4173).
// Run: node tests/themes.e2e.cjs [screenshot-dir]
const { chromium } = require('playwright');
// The board screen: since Home became the entry point, / no longer shows a board.
const APP = process.env.APP_URL || 'http://localhost:4173/local';
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//; // never the live project

const OUT = process.argv[2] || require('os').tmpdir();
const IDS = ['minimalism','collage','clay','pixel','editorial','bohemian','aurora-night','brutal-bw','brutal-grey','brutal-orange','handwritten'];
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
    ok(`${vn}: one card per identity`, await p.locator('[id^="ts-card-"]').count() === IDS.length);
    await p.screenshot({ path: `${OUT}/${vn}-studio.png` });
    let applied = null;
    for (const id of IDS) {
      const t0 = Date.now();
      await p.locator(`#ts-card-${id}`).scrollIntoViewIfNeeded();
      await p.locator(`#ts-card-${id}`).click();
      const previewMs = Date.now() - t0;
      // Pro themes can be previewed by a guest, never applied: no Apply button, only Cancel.
      if (/\bPro\b/.test(await p.locator(`#ts-card-${id}`).innerText())) {
        const shown = await p.evaluate(() => document.documentElement.getAttribute('data-identity'));
        ok(`${vn}/${id}: Pro theme previews but a guest cannot apply it`, shown === id && await p.locator('button', { hasText: /Apply / }).count() === 0);
        await p.locator('button', { hasText: /Cancel/ }).first().click(); await p.waitForTimeout(200);
        continue;
      }
      await p.locator('button', { hasText: /Apply / }).first().click();
      await p.waitForTimeout(450);
      const st = await p.evaluate(() => ({ idn: document.documentElement.getAttribute('data-identity'), m: window.__marker }));
      ok(`${vn}/${id}: applied without a reload`, st.idn === id && st.m === 'same-page', `(${previewMs}ms click)`);
      applied = id;
    }
    // persisted? active card is the last applied
    ok(`${vn}: active indicator on the applied theme`, await p.locator(`#ts-card-${applied}[aria-checked="true"]`).count() === 1, `(${applied})`);
    // Preview then cancel restores
    await p.locator('#ts-card-pixel').click();
    const during = await p.evaluate(() => document.documentElement.getAttribute('data-identity'));
    await p.locator('button', { hasText: /Cancel/ }).first().click();
    await p.waitForTimeout(300);
    const after = await p.evaluate(() => document.documentElement.getAttribute('data-identity'));
    ok(`${vn}: preview shows a theme, cancel restores the previous one`, during === 'pixel' && after === applied, `(${during} -> ${after})`);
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
  // 3. The header light/dark switch goes through the theme resolver: saved, painted and
  //    written to settings with a timestamp (so the account sync cannot undo it).
  {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); await ctx.route(FIREBASE_REAL, r => r.abort());
    await ctx.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('chesskys_active_theme_id', 'obsidian-blue'); } });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('toggle pageerror: ' + e.message));
    await p.goto(APP.replace(/\/local$/, '/'), { waitUntil: 'load' }); await p.waitForTimeout(2500);
    await p.locator('header button[aria-label="Light mode"]').click(); await p.waitForTimeout(800);
    const st = await p.evaluate(() => ({ mode: document.documentElement.getAttribute('data-color-mode'), saved: localStorage.getItem('chesskys_active_theme_id'), settings: JSON.parse(localStorage.getItem('chess_settings') || '{}') }));
    ok('header switch: light mode painted', st.mode === 'light', JSON.stringify(st.mode));
    ok('header switch: theme saved on this device', st.saved === 'daylight', st.saved);
    ok('header switch: settings carry the theme and a timestamp', st.settings.uiThemeId === 'daylight' && typeof st.settings.uiThemeAt === 'number', JSON.stringify({ id: st.settings.uiThemeId, at: st.settings.uiThemeAt }));
    await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(2500);
    ok('header switch: survives a reload', await p.evaluate(() => document.documentElement.getAttribute('data-color-mode')) === 'light');
    await p.locator('header button[aria-label="Dark mode"]').click(); await p.waitForTimeout(800);
    ok('header switch: back to dark', await p.evaluate(() => localStorage.getItem('chesskys_active_theme_id') === 'obsidian-blue' && JSON.parse(localStorage.getItem('chess_settings')).uiThemeId === 'obsidian-blue'));
    await ctx.close();
  }

  // 4. Home stays readable in every light theme: panel headings contrast with their panel.
  for (const id of ['daylight', 'bluesky', 'brutalist', 'clay', 'collage', 'editorial', 'bohemian', 'handwritten', 'minimalism', 'obsidian-blue', 'midnight']) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); await ctx.route(FIREBASE_REAL, r => r.abort());
    await ctx.addInitScript(([id]) => { localStorage.setItem('chesskys_active_theme_id', id); sessionStorage.setItem('chess_username_later', '1'); }, [id]);
    const p = await ctx.newPage();
    await p.goto(APP.replace(/\/local$/, '/'), { waitUntil: 'load' }); await p.waitForTimeout(2500);
    const worst = await p.evaluate(() => {
      const lum = c => { const m = c.match(/[\d.]+/g).map(Number); const [r, g, bb] = m.slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bb; };
      const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\(.*, 0\)$/.test(c) && c !== 'transparent') return c; } return 'rgb(255,255,255)'; };
      let min = 99, which = '';
      for (const h of document.querySelectorAll('.home-panel__title, .home-hero h1, .home-hero h2')) {
        const a = lum(getComputedStyle(h).color), bg = lum(bgOf(h)); const r = (Math.max(a, bg) + 0.05) / (Math.min(a, bg) + 0.05);
        if (r < min) { min = r; which = h.textContent.trim(); }
      }
      return { min: Math.round(min * 100) / 100, which };
    });
    ok(`home/${id}: headings readable (contrast >= 4.5)`, worst.min >= 4.5, JSON.stringify(worst));
    await ctx.close();
  }
  console.log('console/page errors:', errs.length ? errs : 'none');
  const bad = results.filter(r => !r[0]).length;
  console.log(`\n${results.length - bad} passed, ${bad} failed`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
