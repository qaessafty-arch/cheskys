// End-to-end checks of the player profile (/profile) in a real browser: your own profile
// stays yours when it is private, the edit dialog shows only what you saved, recent games
// filter and page, milestones come from the game history, and the hero, numbers and
// overview columns lay out for desktop and phone from real records only.
//
// Needs, all local (the real Firebase hosts are blocked):
//   1. Firebase emulators: auth on 9099, firestore on 8085, loaded with firestore.rules
//   2. The dev server against them:
//      VITE_USE_FIREBASE_EMULATORS=true npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/profile.e2e.cjs [suite,suite]
const { chromium } = require('playwright');
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;
const only = process.argv[2] ? process.argv[2].split(',') : null;
let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra && !ok ? ' :: ' + extra : '')); };

const toValue = v => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(toValue) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
async function patch(path, fields) {
  const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await fetch(`${FS}/${path}?${mask}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toValue(v)])) }) });
  if (!r.ok) throw new Error('patch ' + path + ' ' + r.status + ' ' + await r.text());
}

const fromValue = v => 'stringValue' in v ? v.stringValue : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'nullValue' in v ? null : v;
async function read(path) {
  const r = await fetch(`${FS}/${path}`, { headers: { Authorization: 'Bearer owner' } });
  if (!r.ok) return null;
  const d = await r.json();
  return Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, fromValue(v)]));
}

async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 390, height: 844 }, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
}
const settle = (page, ms = 2500) => page.waitForTimeout(ms);
const go = async (page, p, ms) => { await page.goto(APP + p, { waitUntil: 'load' }); await settle(page, ms); };
const has = (page, sel) => page.locator(sel).count().then(n => n > 0);
const text = page => page.locator('main').innerText().catch(() => '');
async function signIn(page, uid, name, email = `${uid}@example.com`) {
  await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 20000 });
  await page.evaluate(([u, n, e]) => window.__emulatorGoogleSignIn(u, n, e), [uid, name, email]);
  await page.waitForTimeout(3000);
  return page.evaluate(async () => (await import('/src/utils/firebase.ts')).auth.currentUser?.uid);
}
const gid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const suites = {};

// A player who makes their profile private still sees their own profile.
suites.privacy = async browser => {
  const { ctx, page, errors } = await newPage(browser);
  const id = gid('pf-priv');
  await go(page, '/');
  const uid = await signIn(page, id, 'Dara Private');
  await patch(`users/${uid}`, { isPublic: false });
  await go(page, '/profile', 4000);
  const t = await text(page);
  check('private: own profile is not locked out', !/This profile is private/i.test(t), t.slice(0, 200));
  check('private: own name is shown', /Dara Private/.test(t), t.slice(0, 200));
  check('private: own profile has its tabs', await has(page, '#pf-tab-overview'));
  check('private: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// The edit dialog shows only what the player saved; saving never invents a country, flag or status.
suites.edit = async browser => {
  const { ctx, page, errors } = await newPage(browser, { viewport: { width: 1280, height: 900 } });
  const id = gid('pf-edit');
  await go(page, '/');
  const uid = await signIn(page, id, 'Avin Editor');
  await go(page, '/profile', 3500);
  const openEdit = async () => {
    await page.locator('[data-testid=profile-edit]').click(); await settle(page, 1200);
    await page.getByRole('button', { name: 'Edit', exact: true }).click(); await settle(page, 600);
  };
  const field = label => page.locator(`label:text-is("${label}") + input`);
  await openEdit();
  check('edit: empty country stays empty', await field('Country').inputValue() === '');
  check('edit: country has an example placeholder', /e\.g\./.test(await field('Country').getAttribute('placeholder') || ''));
  check('edit: empty status stays empty', await field('Status Message').inputValue() === '');
  await page.getByRole('button', { name: 'Save Changes' }).click(); await settle(page, 2000);
  let doc = await read(`users/${uid}`);
  check('edit: saving writes no made-up country', !doc?.country, JSON.stringify(doc?.country));
  check('edit: saving writes no made-up flag', !doc?.flag, JSON.stringify(doc?.flag));
  check('edit: saving writes no made-up status', !doc?.customStatus, JSON.stringify(doc?.customStatus));
  await page.keyboard.press('Escape'); await settle(page, 600);
  check('edit: profile shows no country the player did not give', !/Kurdistan/.test(await page.locator('header[aria-label="Player profile"]').innerText()));

  // Values the player did save come back as they are.
  await patch(`users/${uid}`, { country: 'Norway', customStatus: 'Studying endgames' });
  await go(page, '/profile', 3500);
  await openEdit();
  check('edit: saved country is kept', await field('Country').inputValue() === 'Norway');
  check('edit: saved status is kept', await field('Status Message').inputValue() === 'Studying endgames');
  check('edit: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// Your own profile claims no presence; it only says so when this device loses the network.
suites.presence = async browser => {
  const { ctx, page, errors } = await newPage(browser);
  await go(page, '/');
  await signIn(page, gid('pf-pres'), 'Rezan Presence');
  await go(page, '/profile', 3500);
  check('presence: own profile claims no online status', !(await has(page, '[data-testid=profile-presence]')));
  await ctx.setOffline(true); await settle(page, 800);
  check('presence: offline device is noted', /Offline/.test(await page.locator('[data-testid=profile-presence]').innerText().catch(() => '')));
  await ctx.setOffline(false); await settle(page, 800);
  check('presence: the note goes when the network is back', !(await has(page, '[data-testid=profile-presence]')));
  check('presence: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// A game history the test owns: 60 games across modes and time controls, newest first.
function history(n = 60) {
  const modes = ['ai', 'online_match', 'pass_and_play'], tcs = ['3 min', '10 min', 'Unlimited'], results = ['win', 'loss', 'draw'];
  return Array.from({ length: n }, (_, i) => ({
    id: 'g' + i, date: new Date(Date.UTC(2026, 10, 30) - i * 86400000).toISOString(), mode: modes[i % 3],
    opponentName: 'Opponent ' + i, opponentElo: 800 + i, playerColor: i % 2 ? 'b' : 'w', result: results[i % 3],
    reason: 'checkmate', movesCount: 30 + i, timeControlName: tcs[Math.floor(i / 3) % 3], pgn: '1. e4 e5 2. Nf3 Nc6',
    finalFen: '', respectChange: 0, eloChange: i % 3 === 0 ? 8 : i % 3 === 1 ? -8 : 0,
  }));
}
const seed = (page, logs) => page.evaluate(l => localStorage.setItem('chesskys_match_history_logs', JSON.stringify(l)), logs);

// Recent games: filters by mode and time control beside the result filter, 25 at a time.
suites.games = async browser => {
  const { ctx, page, errors } = await newPage(browser, { viewport: { width: 1280, height: 900 } });
  await go(page, '/');
  await signIn(page, gid('pf-games'), 'Hana Games');
  await seed(page, history());
  await go(page, '/profile', 3500);
  await page.locator('#pf-tab-games').click(); await settle(page, 600);
  const rows = () => page.locator('[data-testid=games-list] > li').count();
  const count = () => page.locator('[data-testid=games-count]').innerText();
  check('games: the first page is 25 games', await rows() === 25, String(await rows()));
  check('games: says how many there are', /25 of 60/.test(await count()), await count());
  await page.locator('[data-testid=games-more]').click(); await settle(page, 300);
  check('games: Show more adds 25', await rows() === 50);
  await page.locator('[data-testid=games-more]').click(); await settle(page, 300);
  check('games: the last page shows the rest', await rows() === 60 && !(await has(page, '[data-testid=games-more]')));
  await page.locator('[data-testid=games-mode]').selectOption('online_match'); await settle(page, 300);
  check('games: mode filter keeps only that mode', await rows() === 20 && /20 of 20/.test(await count()), await count());
  await page.locator('[data-testid=games-category]').selectOption('blitz'); await settle(page, 300);
  const blitzOnline = history().filter(l => l.mode === 'online_match' && l.timeControlName === '3 min').length;
  check('games: time-control filter combines with mode', new RegExp(`of ${blitzOnline} `).test(await count()), await count() + ' want ' + blitzOnline);
  await page.locator('[data-testid=games-mode]').selectOption('all'); await settle(page, 300);
  await page.getByRole('radio', { name: 'Wins' }).click(); await settle(page, 300);
  const blitzWins = history().filter(l => l.result === 'win' && l.timeControlName === '3 min').length;
  check('games: result filter combines too', new RegExp(`of ${blitzWins} `).test(await count()), await count() + ' want ' + blitzWins);
  const t = await page.locator('[data-testid=games-list]').innerText().catch(() => '');
  check('games: only wins are listed', !/Loss|Draw/.test(t) && /Win/.test(t), t.slice(0, 120));
  check('games: the tab count is the whole history', /60/.test(await page.locator('#pf-tab-games').innerText()));
  check('games: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// Milestones: grouped by category, dated by the record that met them, nothing earned without one.
suites.milestones = async browser => {
  const { ctx, page, errors } = await newPage(browser, { viewport: { width: 1280, height: 900 } });
  await go(page, '/');
  await signIn(page, gid('pf-ms'), 'Lana Milestones');
  await go(page, '/profile', 3500);
  await page.locator('#pf-tab-achievements').click(); await settle(page, 600);
  check('milestones: an honest note says where they come from', await has(page, '[data-testid=milestones-note]'));
  for (const c of ['competitive', 'tactics', 'learning', 'consistency', 'community']) check(`milestones: ${c} section`, await has(page, `[data-testid=milestones-${c}]`));
  check('milestones: a new player has none earned', await page.locator('[data-earned=true]').count() === 0);
  await seed(page, history(12));
  await go(page, '/profile', 3500);
  await page.locator('#pf-tab-achievements').click(); await settle(page, 600);
  const first = page.locator('[data-milestone=first_win]');
  check('milestones: first win earned from the history', await first.getAttribute('data-earned') === 'true');
  const want = new Date(history(12).filter(l => l.result === 'win').map(l => l.date).sort()[0]).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  check('milestones: first win carries the date of that game', (await first.locator('[data-testid=milestone-date]').innerText().catch(() => '')).includes(want), want);
  check('milestones: 10 games earned', await page.locator('[data-milestone=games_10]').getAttribute('data-earned') === 'true');
  check('milestones: 50 games still locked with progress', await page.locator('[data-milestone=games_50]').getAttribute('data-earned') === 'false' && /12 \/ 50/.test(await page.locator('[data-milestone=games_50]').innerText()));
  check('milestones: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// The redesign: one hero and five numbers, three overview columns on desktop, a 2×2 on phones.
suites.layout = async browser => {
  const { ctx, page, errors } = await newPage(browser, { viewport: { width: 1280, height: 900 } });
  await go(page, '/');
  await signIn(page, gid('pf-lay'), 'Dara Layout');
  await go(page, '/profile', 3500);
  check('layout: edit profile is the main action', await has(page, '[data-testid=profile-edit]'));
  const dna = page.locator('[data-testid=chess-dna]');
  check('layout: a new player has no Chess DNA scores', await dna.getAttribute('data-measured') === '0');
  check('layout: unmeasured areas say so', await page.locator('[data-dna]', { hasText: 'Not measured yet' }).count() === 5);
  check('layout: no radar without data', !(await has(page, '[data-testid=dna-radar]')));
  check('layout: no strongest/weakest without data', !(await has(page, '[data-testid=dna-summary]')));
  check('layout: new player win rate is a dash', /Win rate\s*—/.test(await page.locator('[data-testid=profile-stats]').innerText()));

  const logs = history(12);
  await seed(page, logs);
  await go(page, '/profile', 3500);
  const stats = await page.locator('[data-testid=profile-stats]').innerText();
  const wins = logs.filter(l => l.result === 'win').length, losses = logs.filter(l => l.result === 'loss').length;
  check('layout: games played from the history', /Games played\s*12/.test(stats), stats.replace(/\s+/g, ' '));
  check('layout: win rate from the history', new RegExp(`${Math.round(wins / 12 * 100)}%`).test(stats) && new RegExp(`${wins}W / ${losses}L`).test(stats), stats.replace(/\s+/g, ' '));
  check('layout: rating change of the latest game', /\+8/.test(stats), stats.replace(/\s+/g, ' '));
  check('layout: five numbers on desktop', await page.locator('[data-testid=profile-stats] .pf-stat:visible').count() === 5);
  check('layout: five recent games', await page.locator('[data-testid=recent-games] > li').count() === 5);
  check('layout: recent games are the newest', (await page.locator('[data-testid=recent-games] > li').first().innerText()).includes('Opponent 0'));
  check('layout: milestone highlights shown', await page.locator('[data-testid=milestone-highlights] > li').count() === 6);
  check('layout: openings measured from 12 games', await page.locator('[data-dna=openings]').innerText().then(t => /%/.test(t)));
  const cols = await page.locator('[data-testid=profile-trio]').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  check('layout: three columns on desktop', cols === 3, String(cols));
  await page.locator('[data-testid=recent-games]').locator('xpath=ancestor::section').getByRole('button', { name: 'View all' }).click(); await settle(page, 400);
  check('layout: View all opens the games tab', await page.locator('#pf-tab-games').getAttribute('aria-selected') === 'true');

  await page.setViewportSize({ width: 390, height: 844 }); await go(page, '/profile', 3000);
  check('layout: phone shows four numbers', await page.locator('[data-testid=profile-stats] .pf-stat:visible').count() === 4);
  const phoneCols = await page.locator('[data-testid=profile-stats]').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  check('layout: phone numbers are 2×2', phoneCols === 2, String(phoneCols));
  const trioCols = await page.locator('[data-testid=profile-trio]').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  check('layout: phone sections stack', trioCols === 1, String(trioCols));
  for (const w of [320, 360, 375, 430, 768]) {
    await page.setViewportSize({ width: w, height: 800 }); await settle(page, 300);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(`layout: no sideways scroll at ${w}px`, over <= 0, String(over));
  }
  check('layout: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  for (const [name, fn] of Object.entries(suites)) {
    if (only && !only.includes(name)) continue;
    try { await fn(browser); } catch (e) { check(`${name}: ran without throwing`, false, e.message.split('\n')[0]); }
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) console.log('Failures:\n  - ' + failures.join('\n  - '));
  process.exit(fail ? 1 : 0);
})();
