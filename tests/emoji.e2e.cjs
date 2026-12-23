/*
 * Reactions, chat phrases and badges show the same emoji pictures to both players.
 * Needs a running app with the Firebase emulators.
 * E2E_APP=http://127.0.0.1:3200 node tests/emoji.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };
// Emoji pictures on screen: how many, and whether every one really loaded.
const art = (page, inside = 'body') => page.locator(`${inside} img.emoji-art`).evaluateAll(all => ({ n: all.length, loaded: all.every(i => i.complete && i.naturalWidth > 0), names: all.map(i => i.alt).join('') }));
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const run = Date.now().toString(36);
  const player = async (uid, name) => {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    await context.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
    const page = await context.newPage();
    await page.goto(APP + '/');
    await page.waitForFunction(() => window.__emulatorGoogleSignIn);
    await page.evaluate(([u, n]) => window.__emulatorGoogleSignIn(u, n, `${u}@example.com`).then(() => 1), [uid + run, name]);
    await page.waitForTimeout(2000);
    return page;
  };
  const shot = (page, name) => process.env.E2E_SHOTS && page.screenshot({ path: `${process.env.E2E_SHOTS}/emoji-${name}.png` });
  try {
    const [ann, ben] = await Promise.all([player('ema', 'Ann'), player('emb', 'Ben')]);
    for (const p of [ann, ben]) { await p.goto(APP + '/play'); await p.getByRole('button', { name: /find match/i }).first().click(); }
    for (const p of [ann, ben]) { await p.waitForURL(/\/match/, { timeout: 20000, waitUntil: 'commit' }); await p.locator('[aria-label^="a1"]').first().waitFor({ timeout: 15000 }); }
    const bar = ann.getByRole('group', { name: 'Reactions' });
    await ann.waitForTimeout(1500);
    check('six reactions, all drawn', await bar.locator('img.emoji-art').count() === 6 && await bar.getByRole('button', { name: 'Send reaction: Brilliant' }).count() === 1);
    await bar.getByRole('button', { name: 'Send reaction: Brilliant' }).click();
    check('the opponent sees the reaction picture', await ben.locator('[aria-live=polite] img.emoji-art[alt="🔥"]').first().waitFor({ timeout: 6000 }).then(() => true, () => false));
    await shot(ben, 'reaction');
    for (const p of [ann, ben]) if (!(await p.getByRole('button', { name: /Good game!/ }).count())) await p.getByRole('button', { name: /Show Chat|^Chat/ }).first().click();
    await ann.getByRole('button', { name: /Good game!/ }).click();
    check('a phrase arrives with its picture', await ben.locator('.rounded-bl-xs img.emoji-art[alt="🤝"]').first().waitFor({ timeout: 6000 }).then(() => true, () => false));
    await ann.waitForTimeout(1200);
    const box = ann.getByPlaceholder(/msg|message/i).first();
    await box.fill('typed 🔥 and 🦄'); await box.press('Enter');
    const typed = ben.locator('.rounded-bl-xs', { hasText: 'typed' });
    check('typed text keeps its words and other emojis', await typed.first().waitFor({ timeout: 6000 }).then(() => true, () => false) && /typed\s+and 🦄/.test(await typed.first().innerText()) && await typed.locator('img.emoji-art').count() === 1);
    await ben.waitForTimeout(800); await shot(ben, 'chat');
    const inGame = await art(ben);
    check('every picture in the game loaded', inGame.n > 10 && inGame.loaded, JSON.stringify(inGame));
    await ann.goto(APP + '/leaderboard'); await ann.locator('#throne-hall-title').waitFor({ timeout: 15000 }); await ann.waitForTimeout(1500);
    const board = await art(ann, 'main');
    check('founder badges are drawn on the leaderboard', board.loaded && board.names.includes('👑') && board.names.includes('🦋'), JSON.stringify(board));
    await shot(ann, 'leaderboard');
    await ann.goto(APP + '/profile'); await ann.getByTestId('profile-rank-tag').first().waitFor({ timeout: 15000 });
    check('the rank badge is drawn on the profile', await ann.locator('[data-testid=profile-rank-tag] img.emoji-art').count() > 0);
    await shot(ann, 'profile');
  } catch (e) { check('finished', false, e.message); }
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
