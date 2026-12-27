// Profile 2.0: viewing another player's profile, against the emulators.
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
//   VITE_USE_FIREBASE_EMULATORS=true PORT=3100 npx tsx server.ts
//   node tests/publicProfile.e2e.cjs
const { chromium } = require('playwright');

const APP = process.env.E2E_SERVER || 'http://127.0.0.1:3100';
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;
const SHOTS = process.env.SHOTS || '';

let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (!ok && extra ? ' :: ' + extra : '')); };

const val = x => typeof x === 'string' ? { stringValue: x } : typeof x === 'number' ? { integerValue: String(x) } : typeof x === 'boolean' ? { booleanValue: x }
  : { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, y]) => [k, val(y)])) } };
const put = (path, o) => fetch(`${FS}/${path}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
  body: JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, y]) => [k, val(y)])) }) });

async function seed(tag) {
  const a = `pp_${tag}_a`, b = `pp_${tag}_b`, name = `pp${tag}`.slice(0, 20);
  await put(`users/${a}`, { uid: a, displayName: 'Profile Ana', username: name, elo: 1520, gamesPlayed: 14, wins: 8, losses: 4, draws: 2, respectPoints: 120,
    country: 'Iraq', flag: '🇮🇶', customStatus: 'Seeded for tests', isPublic: true, createdAt: '2026-03-01T00:00:00Z', email: 'leak@example.com' });
  await put(`users/${b}`, { uid: b, displayName: 'Private Bo', elo: 1490, gamesPlayed: 3, isPublic: false });
  await put(`usernames/${name}`, { uid: a });
  for (let i = 0; i < 3; i++) {
    const id = `pp${tag}g${i}`;
    await put(`rated_games/${id}`, { white: { uid: a, ratingDelta: 8 - i, newRating: 1520 - i * 8, saved: true }, black: { uid: b, ratingDelta: -8, newRating: 1490, saved: true },
      winner: i === 1 ? 'b' : 'w', ending: 'checkmate', savedAt: `2026-12-1${4 - i}T10:00:00Z` });
    await put(`online_matches/${id}`, { pgn: '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0', moveCount: 7, timeControl: { name: 'Blitz 5 min', initialSeconds: 300, incrementSeconds: 0 },
      whitePlayer: { uid: a, displayName: 'Profile Ana' }, blackPlayer: { uid: b, displayName: 'Private Bo' } });
  }
  return { a, b, name };
}

async function session(browser, viewport) {
  const ctx = await browser.newContext({ viewport, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
}

(async () => {
  const tag = Date.now().toString(36).slice(-6);
  const { a, b, name } = await seed(tag);
  const browser = await chromium.launch();
  try {
    // Signed out, phone size.
    {
      const { ctx, page, errors } = await session(browser, { width: 360, height: 740 });
      await page.goto(`${APP}/profile?player=${encodeURIComponent('@' + name)}`, { waitUntil: 'load' });
      await page.waitForSelector('[data-testid=public-profile]', { timeout: 30000 });
      const text = await page.locator('[data-testid=public-profile]').innerText();
      check('opens by @username from the address', text.includes('Profile Ana'));
      check('shows the server rating', text.includes('1520'));
      check('identity worked out on the server', /Regular/.test(await page.locator('[data-testid=public-profile-identity]').innerText()));
      check('no email anywhere on the page', !(await page.content()).includes('leak@example.com'));
      check('signed out: invited to sign in, no friend button', await page.locator('[data-testid=public-profile-signin]').count() === 1 && await page.locator('[data-testid=public-profile-add]').count() === 0);
      await page.getByRole('tab', { name: /Games/ }).click();
      await page.waitForSelector('[data-testid=games-list]', { timeout: 5000 });
      check('verified games listed', await page.locator('[data-testid=games-list] > li').count() === 3);
      check('time control from the match record', (await page.locator('[data-testid=games-list]').innerText()).includes('Blitz 5 min'));
      // The last game card must clear the bottom tab bar once scrolled to the end.
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(300);
      const gap = await page.evaluate(() => {
        const items = document.querySelectorAll('[data-testid=games-list] > li');
        const last = items[items.length - 1]?.getBoundingClientRect();
        const nav = document.querySelector('nav[aria-label]')?.getBoundingClientRect();
        const bars = [...document.querySelectorAll('nav')].map(n => n.getBoundingClientRect()).filter(r => r.bottom >= window.innerHeight - 2 && r.height < 120);
        const top = bars.length ? Math.min(...bars.map(r => r.top)) : window.innerHeight;
        return last ? top - last.bottom : -999;
      });
      check('mobile: last game not under the tab bar', gap >= 0, String(gap));
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/public-360.png`, fullPage: false });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole('tab', { name: /Achievements/ }).click();
      await page.waitForSelector('[data-testid=public-profile-achievements]', { timeout: 5000 });
      const earned = await page.$$eval('[data-testid=public-profile-achievements] li[data-earned=true]', els => els.map(e => e.getAttribute('data-milestone')).sort().join(','));
      check('verified achievements from server numbers', earned === 'first_win,games_10', earned);
      check('no streak or giant-slayer guesses', await page.locator('[data-milestone=streak_5], [data-milestone=giant_slayer]').count() === 0);
      check('tier shown, no player percentage', /Common|Uncommon|Rare/.test(await page.locator('[data-testid=public-profile-achievements]').innerText())
        && !/%/.test(await page.locator('[data-testid=public-profile-achievements]').innerText()));
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/public-achievements-360.png`, fullPage: true });
      const anon = await page.evaluate(async (target) => (await fetch(`/api/profile/${target}/report`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'spam' }) })).status, a);
      check('signed out: report refused by the server', anon === 401);
      check('no page errors (signed out)', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }

    // Private profile.
    {
      const { ctx, page } = await session(browser, { width: 1280, height: 860 });
      await page.goto(`${APP}/profile?player=${b}`, { waitUntil: 'load' });
      await page.waitForSelector('[data-testid=public-profile-private]', { timeout: 30000 });
      check('private: name shown, stats hidden', (await page.locator('[data-testid=public-profile]').innerText()).includes('Private Bo')
        && await page.locator('[data-testid=public-profile-stats]').count() === 0);
      await ctx.close();
    }

    // Unknown player.
    {
      const { ctx, page } = await session(browser, { width: 1280, height: 860 });
      await page.goto(`${APP}/profile?player=@nobody_${tag}`, { waitUntil: 'load' });
      await page.waitForSelector('[data-testid=public-profile-error]', { timeout: 30000 });
      check('unknown username: clear message', /No player with that username/.test(await page.locator('[data-testid=public-profile-error]').innerText()));
      await ctx.close();
    }

    // Signed in, desktop: add friend, block confirmation, own profile untouched.
    {
      const { ctx, page, errors } = await session(browser, { width: 1280, height: 860 });
      await page.goto(APP + '/', { waitUntil: 'load' });
      await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 30000 });
      const me = 'ppv' + tag;
      await page.evaluate(([u]) => window.__emulatorGoogleSignIn(u, 'Viewer', `${u}@example.com`), [me]);
      await page.waitForFunction(async () => !!(await import('/src/utils/firebase.ts')).auth.currentUser, null, { timeout: 15000 });
      await page.waitForTimeout(3000);
      await page.goto(`${APP}/profile?player=${a}`, { waitUntil: 'load' });
      await page.waitForSelector('[data-testid=public-profile-add]', { timeout: 30000 });
      check('signed in: Add friend offered', true);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/public-desktop.png` });
      await page.click('[data-testid=public-profile-add]');
      await page.waitForSelector('[data-testid=public-profile-note]', { timeout: 10000 }).catch(() => {});
      const note = await page.locator('[data-testid=public-profile-note]').innerText().catch(() => '');
      check('friend request sent', /sent/i.test(note), note);
      await page.waitForFunction(() => /Cancel request/.test(document.querySelector('[data-testid=public-profile-actions]')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
      check('button turns into Cancel request', /Cancel request/.test(await page.locator('[data-testid=public-profile-actions]').innerText()));
      await page.click('[data-testid=public-profile-block]');
      check('block asks first', await page.locator('[data-testid=public-profile-block-confirm]').count() === 1);
      // Report: a fixed reason, stored by the server with the staff's moderation records.
      await page.click('[data-testid=public-profile-block-confirm] + button'); // Keep: no block
      await page.click('[data-testid=public-profile-report]');
      check('report: send waits for a reason', await page.locator('[data-testid=public-profile-report-send]').isDisabled());
      await page.getByLabel('What is wrong?').selectOption('abuse');
      await page.getByLabel('Details (optional)').fill('Insulted me in chat (test)');
      await page.click('[data-testid=public-profile-report-send]');
      await page.waitForFunction(() => /Report sent/.test(document.querySelector('[data-testid=public-profile-note]')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
      check('report: confirmed', /Report sent/.test(await page.locator('[data-testid=public-profile-note]').innerText().catch(() => '')));
      const viewerUid = await page.evaluate(async () => (await import('/src/utils/firebase.ts')).auth.currentUser.uid);
      const day = new Date().toISOString().slice(0, 10);
      const stored = await fetch(`${FS}/moderation_events/report_${day}_${viewerUid}_${a}`, { headers: { Authorization: 'Bearer owner' } }).then(r => r.json());
      check('report: stored for staff', stored?.fields?.action?.stringValue === 'report' && /Abusive/.test(stored?.fields?.reason?.stringValue || ''), JSON.stringify(stored).slice(0, 200));
      const again = await page.evaluate(async (target) => (await fetch(`/api/profile/${target}/report`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'spam' }) })).json(), a);
      check('report: a second one the same day changes nothing', again.duplicate === true);
      const selfReport = await page.evaluate(async (me) => (await fetch(`/api/profile/${me}/report`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'spam' }) })).status, viewerUid);
      check('report: cannot report yourself', selfReport === 400);
      // Profile tab in the navigation always shows your own profile.
      await page.goto(`${APP}/profile`, { waitUntil: 'load' });
      await page.waitForSelector('[data-testid=profile-stats]', { timeout: 30000 });
      check('own profile still the existing page', await page.locator('[data-testid=public-profile]').count() === 0);
      check('no page errors (signed in)', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
  } catch (e) {
    check('run completed', false, e.message);
  } finally {
    await browser.close();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log('Failures:\n  - ' + failures.join('\n  - ')); process.exit(1); }
})();
