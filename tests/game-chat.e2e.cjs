// In-game chat must never move the page: new messages scroll the chat list only, so the
// board stays where the player left it. Needs the dev server with emulators (see home.e2e.cjs).
// Run: node tests/game-chat.e2e.cjs
// With E2E_API=1 and E2E_APP at the full server it also sends a report from the chat.
const { chromium } = require('playwright');
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;
const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;
let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra && !ok ? ' :: ' + extra : '')); };

const toValue = v => v instanceof Date ? { timestampValue: v.toISOString() } : v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(toValue) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
async function patch(path, fields) {
  const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await fetch(`${FS}/${path}?${mask}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toValue(v)])) }) });
  if (!r.ok) throw new Error('patch ' + path + ' ' + r.status + ' ' + await r.text());
}
async function signIn(page, uid, name) {
  await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 20000 });
  await page.evaluate(([u, n]) => window.__emulatorGoogleSignIn(u, n, `${u}@example.com`), [uid, name]);
  await page.waitForTimeout(3000);
  return page.evaluate(async () => (await import('/src/utils/firebase.ts')).auth.currentUser?.uid);
}

async function run(browser, label, viewport) {
  const ctx = await browser.newContext({ viewport, bypassCSP: true, reducedMotion: 'reduce' });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  await ctx.addInitScript(() => sessionStorage.setItem('chess_username_later', '1'));
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP + '/', { waitUntil: 'load' }); await page.waitForTimeout(2000);
  const uid = await signIn(page, 'chat-' + label + Date.now().toString(36), 'Chat Tester');
  const id = 'chat' + label + Date.now().toString(36);
  const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const player = u => ({ uid: u, displayName: u, elo: 800 });
  await patch(`online_matches/${id}`, { id, code: id, status: 'active', hostId: uid, guestId: 'guest_other1', whiteId: uid, blackId: 'guest_other1',
    whitePlayer: player(uid), blackPlayer: player('guest_other1'), fen, pgn: '1. e4', moves: ['e4'], createdAt: new Date().toISOString(),
    timeControl: { id: 'blitz5', name: '5 min', initialSeconds: 300, incrementSeconds: 0, category: 'blitz' }, whiteTime: 300, blackTime: 300 });
  await page.goto(`${APP}/match?id=${id}`, { waitUntil: 'load' }); await page.waitForTimeout(5000);

  // Open the chat, then put the board at the top of the screen, as a player watching it would.
  await page.getByRole('button', { name: /^chat$/i }).first().click().catch(() => page.getByRole('button', { name: /show chat/i }).first().click());
  await page.waitForTimeout(800);
  const board = page.locator('[aria-label="Chess board"]').first();
  await board.evaluate(el => { const top = el.getBoundingClientRect().top + window.scrollY; window.scrollTo(0, Math.max(0, top - 10)); });
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => ({ y: window.scrollY, main: document.querySelector('main')?.scrollTop ?? 0 }));
  const boardTop = (await board.boundingBox())?.y;

  for (let i = 0; i < 25; i++) {
    await patch(`online_matches/${id}/chat/m${String(i).padStart(2, '0')}`, { senderUid: 'guest_other1', senderName: 'Opponent', text: 'message number ' + i + ' with some length to it', type: 'text', timestamp: new Date(Date.now() + i * 1000) });
  }
  await page.waitForTimeout(2500);
  const after = await page.evaluate(() => ({ y: window.scrollY, main: document.querySelector('main')?.scrollTop ?? 0 }));
  const boardTopAfter = (await board.boundingBox())?.y;
  const shown = await page.locator('text=message number 24').count();
  check(`${label}: the messages arrived`, shown > 0);
  check(`${label}: new messages do not move the page`, before.y === after.y && before.main === after.main, JSON.stringify({ before, after }));
  check(`${label}: the board stays where it was`, Math.abs((boardTopAfter ?? 0) - (boardTop ?? 0)) < 2, `${boardTop} -> ${boardTopAfter}`);
  // Report the opponent without leaving the game (both app stores ask for this).
  if (process.env.E2E_API) {
    await page.getByRole('button', { name: /^Report / }).first().click();
    const form = page.getByTestId('public-profile-report-form');
    await form.getByRole('combobox').selectOption('abuse');
    await form.getByRole('textbox').fill('Rude messages');
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/chat-report-${label}.png` });
    await form.getByTestId('public-profile-report-send').click();
    const sent = await page.getByText('Report sent. Our moderators will review it.').waitFor({ timeout: 8000 }).then(() => true, () => false);
    check(`${label}: an opponent can be reported from the game`, sent, await form.innerText({ timeout: 1000 }).catch(() => ''));
    check(`${label}: reporting stays in the game`, page.url().includes(`/match?id=${id}`));
  }
  const lastVisible = await page.locator('text=message number 24').last().evaluate(el => {
    let box = el.parentElement; while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    if (!box) return false; const b = box.getBoundingClientRect(), r = el.getBoundingClientRect(); return r.bottom <= b.bottom + 2 && r.top >= b.top - 2;
  }).catch(() => false);
  check(`${label}: the chat list itself shows the newest message`, lastVisible);
  check(`${label}: no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try { await run(browser, 'phone', { width: 390, height: 844 }); } catch (e) { check('phone: ran without throwing', false, e.message.split('\n')[0]); }
  try { await run(browser, 'desktop', { width: 1440, height: 900 }); } catch (e) { check('desktop: ran without throwing', false, e.message.split('\n')[0]); }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) console.log('Failures:\n  - ' + failures.join('\n  - '));
  process.exit(fail ? 1 : 0);
})();
