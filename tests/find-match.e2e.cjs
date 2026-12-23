/*
 * The Play page: Find Match is on the first screen at every size, the last time control is
 * remembered, and the bot button in the search panel opens a bot game. Six people who press
 * Find Match at the same moment end up in three games of two.
 * Needs a running app with the Firebase emulators.
 * E2E_APP=http://127.0.0.1:3200 node tests/find-match.e2e.cjs
 */
const { chromium } = require('playwright');
const APP = process.env.E2E_APP || 'http://127.0.0.1:3000';
const SIZES = [[320, 640], [360, 800], [412, 915], [844, 390], [768, 1024], [1366, 768], [1920, 1080]];
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); };
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const open = async lang => {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, bypassCSP: true, reducedMotion: 'reduce' });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
    await context.addInitScript(l => localStorage.setItem('app_language', l), lang);
    const page = await context.newPage();
    await page.goto(APP + '/play');
    return page;
  };
  try {
    await Promise.all(['en', 'ckb'].map(async lang => {
      const page = await open(lang);
      const find = page.locator('#quick-times + button');
      await find.waitFor();
      const reads = await find.evaluate(b => {
        // Where each digit of "5 | 3" is drawn: 5 must be left of 3 in every language.
        const walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let n;
        while ((n = walk.nextNode())) { const i = n.data.indexOf('5 | 3'); if (i < 0) continue;
          const at = k => { const r = document.createRange(); r.setStart(n, i + k); r.setEnd(n, i + k + 1); return r.getBoundingClientRect().left; };
          return at(0) < at(4); }
        return false;
      });
      check(`the time control reads 5 | 3, ${lang}`, reads);
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(500);
        const r = await find.boundingBox();
        const covered = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('nav, header'), [r.x + r.width / 2, r.y + r.height - 3]);
        check(`Find Match on the first screen, ${lang} ${width}x${height}`, r.y + r.height <= height && r.x >= 0 && r.x + r.width <= width && !covered, JSON.stringify(r));
        if (process.env.E2E_SHOTS && [360, 844, 1366].includes(width)) await page.screenshot({ path: `${process.env.E2E_SHOTS}/find-${lang}-${width}.png` });
      }
      await page.context().close();
    }));
    const page = await open('en');
    const times = page.locator('#quick-times button');
    await times.first().waitFor();
    check('four times at first', await times.count() === 4);
    await page.getByRole('button', { name: 'More times' }).click();
    check('all twelve under More times', await times.count() === 12);
    await times.filter({ hasText: '30 min' }).first().click();
    await page.reload();
    check('the last time is remembered and shown', await page.getByRole('button', { name: 'Find Match (30 min)' }).waitFor({ timeout: 10000 }).then(() => true, () => false) && await times.count() === 4 && await times.filter({ hasText: '30 min' }).count() === 1);
    await page.getByRole('button', { name: /^Find Match/ }).click();
    await page.getByRole('button', { name: 'Cancel search' }).click();
    check('a search can be cancelled', await page.getByRole('button', { name: /^Find Match/ }).isVisible());
    await page.getByRole('button', { name: /^Find Match/ }).click();
    await page.getByRole('button', { name: 'Play the bot now' }).click();
    check('the bot button opens a bot game', await page.waitForURL(/\/ai/, { timeout: 8000, waitUntil: 'commit' }).then(() => true, () => false), page.url());
    await page.context().close();

    const six = await Promise.all(Array.from({ length: 6 }, () => open('en')));
    for (let round = 1; round <= 3; round++) {
      await Promise.all(six.map(p => p.locator('#quick-times').waitFor()));
      await six[0].waitForTimeout(1500);
      await Promise.all(six.map(p => p.getByRole('button', { name: /^Find Match/ }).click()));
      const ids = await Promise.all(six.map(p => p.waitForURL(/\/match\?/, { timeout: 15000, waitUntil: 'commit' })
        .then(() => new URL(p.url()).searchParams.get('id'), () => 'still searching')));
      const games = {};
      for (const id of ids) games[id] = (games[id] || 0) + 1;
      check(`six people press Find Match together: three games of two, round ${round}`,
        Object.keys(games).length === 3 && Object.values(games).every(n => n === 2), JSON.stringify(games));
      await Promise.all(six.map(p => p.goto(APP + '/play')));
    }

    // What the search is doing is told in the player's language.
    const kurd = await open('ckb');
    await kurd.locator('#quick-times + button').click();
    const status = kurd.getByRole('status').filter({ hasText: /\S/ }).first();
    await status.waitFor();
    await kurd.waitForTimeout(1500);
    const said = await status.innerText();
    check('the search status is not in English for a Kurdish player', !/[A-Za-z]{4}/.test(said), said);
    await kurd.context().close();

    // Someone who closes the tab, or reloads, while searching is not given to the next player.
    for (const [how, leave] of [['closes the tab', p => p.close()], ['reloads', p => p.reload()]]) {
      const [gone, ann, ben] = await Promise.all([open('en'), open('en'), open('en')]);
      await Promise.all([gone, ann, ben].map(p => p.locator('#quick-times').waitFor()));
      await gone.waitForTimeout(1500);
      await gone.getByRole('button', { name: /^Find Match/ }).click();
      await gone.waitForTimeout(1500);
      await leave(gone);
      await ann.waitForTimeout(1500);
      for (const p of [ann, ben]) await p.getByRole('button', { name: /^Find Match/ }).click();
      const ids = await Promise.all([ann, ben].map(p => p.waitForURL(/\/match\?/, { timeout: 15000, waitUntil: 'commit' })
        .then(() => new URL(p.url()).searchParams.get('id'), () => 'still searching')));
      check(`a searcher who ${how} is not paired: the next two play each other`, ids[0] === ids[1] && ids[0] !== 'still searching', JSON.stringify(ids));
      await Promise.all([gone, ann, ben].map(p => p.context().close()));
    }
  } catch (e) { check('finished', false, e.message); }
  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
