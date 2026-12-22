// Game Film in a real browser: makes a film from a saved game, plays it, moves through it,
// records it, and reads the saved video back. Also: Kurdish on a phone, reduced motion, and
// the button on the result screen after a game played on the board.
// Needs the dev server:  npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/film.e2e.cjs      (E2E_OUT=dir also saves the video and pictures)
const { chromium } = require('playwright');
const { spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
const OUT = process.env.E2E_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'film-'));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' :: ' + extra}`); };

// Black gives the queen away on move 8, and resigns.
const PGN = '[White "Sample White"]\n[Black "Sample Black"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 6. O-O O-O 7. Re1 Qd7 8. Nbd2 Qh3 9. gxh3 Bxh3 10. Nf1 Rae8 11. Bg5 a6 1-0';
const game = (over = {}) => ({ id: 'film-1', date: '2026-01-05T10:00:00Z', mode: 'ai', opponentName: 'Pawn Cadet', playerColor: 'w', result: 'win', reason: 'Black resigned', movesCount: 22, timeControlName: '5 min', pgn: PGN, finalFen: '', respectChange: 0, eloChange: 8, practice: true, ...over });

async function open(browser, { lang = 'en', theme = 'obsidian-blue', logs = [game()], url = '/', ...ctxOptions } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 820 }, acceptDownloads: true, ...ctxOptions });
  await ctx.addInitScript(([l, th, g]) => {
    localStorage.setItem('app_language', l);
    localStorage.setItem('chesskys_active_theme_id', th);
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('chesskys_match_history_logs', JSON.stringify(g)); sessionStorage.setItem('seeded', '1'); }
  }, [lang, theme, logs]);
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/^https?:\/\/([\w-]+\.)*(googleapis|firebaseio|firebaseapp)\.com\//, r => r.abort());
  await page.goto(APP + url, { waitUntil: 'load' });
  return { ctx, page, errors };
}
const time = page => page.locator('.film__scrub').evaluate(e => Number(e.value));
const picture = page => page.locator('.film__canvas').evaluate(c => c.toDataURL('image/jpeg', 0.5));
const savePicture = async (page, name) => { const d = await page.locator('.film__canvas').evaluate(c => c.toDataURL()); fs.writeFileSync(path.join(OUT, name), Buffer.from(d.split(',')[1], 'base64')); };

async function desktop(browser) {
  const { ctx, page, errors } = await open(browser);
  const button = page.locator('.home-game__film').first();
  await button.waitFor({ timeout: 20000 });
  check('Home: the film button names the game', /Pawn Cadet/.test(await button.getAttribute('aria-label')));
  await button.click();
  await page.waitForSelector('.film__graph', { timeout: 10000 });
  const first = await page.locator('.film__count').innerText();
  await page.waitForTimeout(900);
  const later = await page.locator('.film__count').innerText().catch(() => 'done');
  check('progress is real and moves', first !== later, `${first} / ${later}`);
  await page.waitForSelector('.film__canvas', { timeout: 40000 });
  const a = await picture(page); await page.waitForTimeout(1500);
  check('the film starts by itself and the picture changes', await time(page) > 0.5 && a !== await picture(page));
  await page.locator('.film__icon--play').click();
  const t1 = await time(page); await page.waitForTimeout(500);
  check('pause holds it', t1 === await time(page));
  const stops = await page.locator('.film__stop').allInnerTexts();
  check('the lost queen is the turning point', stops.some(s => /Qh3/.test(s) && /turning point/i.test(s)), stops.join(' | '));
  await page.locator('.film__stop', { hasText: 'turning point' }).click();
  const m1 = await picture(page); await savePicture(page, 'turning-point.png');
  await page.locator('.film__stop').last().click(); await savePicture(page, 'last-move.png');
  check('each chapter shows its own picture', m1 !== await picture(page));
  await page.locator('.film__stop', { hasText: 'turning point' }).click();
  check('the same moment always draws the same picture', m1 === await picture(page));
  check('names are off until asked for', !(await page.locator('.film__names input').isChecked()));
  await page.locator('.film__names input').check(); await page.waitForTimeout(150);
  check('showing names changes the film', m1 !== await picture(page)); await savePicture(page, 'names.png');
  await page.locator('.film__names input').uncheck();

  // Save it for real
  const length = await page.locator('.film__scrub').evaluate(e => Number(e.max));
  await page.locator('.film__btn--main').click();
  await page.waitForTimeout(600);
  check('controls wait while it saves', await page.locator('.film__scrub').isDisabled());
  const link = page.locator('.film__save a[download]');
  await link.waitFor({ timeout: (length + 25) * 1000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), link.click()]);
  const file = path.join(OUT, dl.suggestedFilename()); await dl.saveAs(file);
  check('a video file is saved', /^cheskys-film\.(mp4|webm)$/.test(dl.suggestedFilename()) && fs.statSync(file).size > 200000, `${dl.suggestedFilename()} ${fs.statSync(file).size}`);
  const probe = spawnSync('ffprobe', ['-v', 'error', '-count_packets', '-show_entries', 'stream=codec_type,codec_name,width,height,nb_read_packets', '-show_entries', 'packet=pts_time', '-of', 'json', file], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (probe.error) console.log('SKIP ffprobe is not installed: the video was not read back');
  else {
    const j = JSON.parse(probe.stdout), v = j.streams.find(s => s.codec_type === 'video'), au = j.streams.find(s => s.codec_type === 'audio');
    const end = Math.max(...j.packets.map(p => Number(p.pts_time) || 0));
    console.log(`     ${v?.codec_name} ${v?.width}x${v?.height}, ${v?.nb_read_packets} frames, ${au?.codec_name ?? 'no sound'}, ${end.toFixed(1)} s of ${length.toFixed(1)} s, ${(fs.statSync(file).size / 1e6).toFixed(1)} MB`);
    check('it is a 1080 x 1920 video with sound', v?.width === 1080 && v?.height === 1920 && !!au);
    check('it holds the whole film', Math.abs(end - length) < 1.5, `${end} / ${length}`);
    const vol = spawnSync('ffmpeg', ['-i', file, '-af', 'volumedetect', '-vn', '-f', 'null', '-'], { encoding: 'utf8' });
    if (!vol.error) { const max = Number(/max_volume: (-?[\d.]+)/.exec(vol.stderr)?.[1]); check('the sound can be heard and is not clipped', max > -30 && max <= 0, String(max)); }
  }
  await page.keyboard.press('Escape');
  check('Escape closes it and focus returns', await page.locator('.film').count() === 0 && await page.evaluate(() => document.activeElement?.className) === 'home-game__film');
  check('desktop: no page errors', errors.length === 0, errors.join());
  await ctx.close();
}

async function phone(browser) {
  // A loss as Black, in Kurdish, with reduced motion
  const { ctx, page, errors } = await open(browser, { lang: 'ckb', theme: 'bohemian', logs: [game({ playerColor: 'b', result: 'loss' })], viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  await page.locator('.home-game__film').first().waitFor({ timeout: 20000 });
  await page.locator('.home-game__film').first().tap();
  await page.waitForSelector('.film__canvas', { timeout: 40000 }); await page.waitForTimeout(800);
  check('reduced motion: it waits to be played', await time(page) === 0);
  const box = await page.evaluate(() => ({ over: document.querySelector('.film').scrollWidth > innerWidth, small: [...document.querySelectorAll('.film button, .film a, .film__names')].filter(e => e.getBoundingClientRect().height < 44).map(e => e.className), film: document.querySelector('.film__canvas').getBoundingClientRect().height }));
  check('phone: nothing runs off the side and targets are big enough', !box.over && box.small.length === 0 && box.film >= 280, JSON.stringify(box));
  check('phone: it is in Kurdish', /فیلمی/.test(await page.locator('.film__title').innerText()));
  await page.locator('.film__stop').first().tap(); await savePicture(page, 'phone-moment.png');
  await page.screenshot({ path: path.join(OUT, 'phone.png') });
  check('phone: no page errors', errors.length === 0, errors.join());
  await ctx.close();
}

async function result(browser) {
  const { ctx, page, errors } = await open(browser, { url: '/local', logs: [] });
  await page.locator('[aria-label^="e2,"]').first().waitFor({ timeout: 20000 });
  for (const m of ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7']) for (const sq of [m.slice(0, 2), m.slice(2)]) {
    await page.locator(`[aria-label^="${sq},"]`).first().click(); await page.waitForTimeout(180);
  }
  await page.getByRole('button', { name: /Execute/ }).first().click({ timeout: 20000 });
  const button = page.getByTestId('watch-film');
  await button.click({ timeout: 25000 });
  await page.waitForSelector('.film__canvas', { timeout: 30000 });
  await page.locator('.film__title').click();
  check('result: a click in the film keeps the result open', await button.count() === 1);
  await page.keyboard.press('Escape');
  check('result: Escape closes only the film', await page.locator('.film').count() === 0 && await button.isVisible());
  check('result: no page errors', errors.length === 0, errors.join());
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  // Recording runs in real time, so it has the machine to itself.
  for (const step of [() => Promise.all([phone(browser), result(browser)]), () => desktop(browser)]) {
    try { await step(); } catch (e) { check('runs to the end', false, e.message.split('\n')[0]); }
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed. Files: ${OUT}`);
  process.exit(fail ? 1 : 0);
})();
