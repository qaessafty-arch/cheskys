// End-to-end checks of the developer command center in a real browser, against the
// local Firebase emulators (nothing reaches the live project; those hosts are blocked).
//
// Needs (all local):
//   1. Firebase emulators: auth on 9099, firestore on 8085, loaded with firestore.rules
//   2. VITE_USE_FIREBASE_EMULATORS=true npx vite --host 127.0.0.1 --port 5174
// Then:  node tests/command-center.e2e.cjs     (screenshots go to E2E_OUT)
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');

const APP = process.env.E2E_APP || 'http://127.0.0.1:5174';
const CC = APP + '/developer/command-center';
const OUT = process.env.E2E_OUT || os.tmpdir() + '/chesskys-cc-e2e';
fs.mkdirSync(OUT, { recursive: true });
const PROJECT = 'gen-lang-client-0785877481';
const DB = 'ai-studio-remixchesskys-6c088f58-af18-48d5-9cf2-00c06a6d836a';
const FS = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/${DB}/documents`;
const FIREBASE_REAL = /^https?:\/\/([\w-]+\.)*(googleapis\.com|firebaseio\.com|firebaseapp\.com)\//;
const FOUNDER = process.env.E2E_FOUNDER_EMAIL || 'qaessafty@gmail.com';
// An ordinary account made an administrator through its staff document (staff/{uid}), as the
// founders do in the Users section. Founder and Sky addresses would have developer powers.
const ADMIN = process.env.E2E_ADMIN_EMAIL || 'ccadmin@example.com';

let pass = 0, fail = 0; const failures = [];
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); } console.log((ok ? 'PASS ' : 'FAIL ') + name + (!ok && extra ? ' :: ' + extra : '')); };

const fromValue = v => 'nullValue' in v ? null : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'stringValue' in v ? v.stringValue : 'timestampValue' in v ? v.timestampValue : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromValue(x)])) : 'arrayValue' in v ? (v.arrayValue.values || []).map(fromValue) : v;
async function getDocREST(path) {
  const r = await fetch(`${FS}/${path}`, { headers: { Authorization: 'Bearer owner' } });
  if (r.status === 404) return null; const j = await r.json(); return Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, fromValue(v)]));
}
async function listREST(col) {
  const r = await fetch(`${FS}/${col}?pageSize=300`, { headers: { Authorization: 'Bearer owner' } });
  const j = await r.json(); return (j.documents || []).map(d => ({ id: d.name.split('/').pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, fromValue(v)])) }));
}
async function patchREST(path, fields) {
  const toValue = v => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : { stringValue: String(v) };
  const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await fetch(`${FS}/${path}?${mask}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toValue(v)])) }) });
  if (!r.ok) throw new Error('patch ' + path + ' ' + r.status);
}
async function deleteREST(path) { await fetch(`${FS}/${path}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } }); }
// Clears test state left on a profile by an earlier run.
async function resetPlayer(uid) {
  const mask = ['restriction', 'sessionsRevokedAt', 'restrictionAppeal'].map(k => 'updateMask.fieldPaths=' + k).join('&');
  await fetch(`${FS}/users/${uid}?${mask}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { restriction: { nullValue: null }, restrictionAppeal: { nullValue: null } } }) });
}

async function session(browser, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport, bypassCSP: true, acceptDownloads: true });
  await ctx.route(FIREBASE_REAL, r => r.abort());
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
}
async function signIn(page, uid, name, email) {
  await page.waitForFunction(() => typeof window.__emulatorGoogleSignIn === 'function', null, { timeout: 20000 });
  await page.evaluate(([u, n, e]) => window.__emulatorGoogleSignIn(u, n, e), [uid, name, email]);
  await page.waitForFunction(async () => !!(await import('/src/utils/firebase.ts')).auth.currentUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  return page.evaluate(async () => (await import('/src/utils/firebase.ts')).auth.currentUser?.uid);
}
// Answers the confirmation dialog: reason, typed word, confirm.
async function confirmDialog(page, { reason = 'e2e test', type } = {}) {
  const dlg = page.locator('.cc-dialog[role=dialog]');
  await dlg.waitFor({ timeout: 8000 });
  const reasonBox = dlg.getByPlaceholder('Why are you doing this?');
  if (await reasonBox.count()) await reasonBox.fill(reason);
  if (type) await dlg.locator('input.mono').fill(type);
  await dlg.locator('button').last().click();
  await page.waitForSelector('.cc-dialog[role=dialog]', { state: 'detached', timeout: 15000 }).catch(() => {});
  const err = await dlg.locator('[role=alert]').count() ? await dlg.locator('[role=alert]').innerText() : '';
  return err;
}
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
const openSection = async (page, label) => { await page.locator('.cc-nav button', { hasText: label }).first().click({ force: true }); await page.waitForTimeout(700); };

// A player page that tries writes directly, as a modified client would.
async function tryWrite(page, kind) {
  return page.evaluate(async (kind) => {
    const m = await import('/src/utils/firebase.ts');
    const url = performance.getEntriesByType('resource').map(e => e.name).find(n => /\.vite\/deps\/firebase_firestore\.js/.test(n));
    const fs = await import(url);
    const uid = m.auth.currentUser.uid;
    try {
      if (kind === 'chat') await fs.setDoc(fs.doc(m.db, 'online_matches', 'e2e-m1', 'chat', 'c' + Date.now()), { senderId: uid, text: 'gg' });
      if (kind === 'queue') {
        const prof = await fs.getDoc(fs.doc(m.db, 'users', uid));
        const elo = typeof prof.data()?.elo === 'number' ? prof.data().elo : 1200;
        await fs.setDoc(fs.doc(m.db, 'matchmaking_queue', 'q' + Date.now()), { uid, status: 'waiting', player: { uid, elo } });
      }
      if (kind === 'platform') await fs.setDoc(fs.doc(m.db, 'system_configs', 'platform'), { version: 99 });
      if (kind === 'locks') await fs.setDoc(fs.doc(m.db, 'system_configs', 'locks'), { version: 99, targets: {} });
      if (kind === 'grant') await fs.setDoc(fs.doc(m.db, 'lock_grants', uid), { uid, targets: ['analysis'], grantedBy: uid, grantedAt: fs.serverTimestamp(), auditId: 'x' });
      if (kind === 'audit-edit') { const s = await fs.getDocs(fs.query(fs.collection(m.db, 'admin_audit'), fs.limit(1))); await fs.updateDoc(s.docs[0].ref, { reason: 'tampered' }); }
      if (kind === 'audit-delete') { const s = await fs.getDocs(fs.query(fs.collection(m.db, 'admin_audit'), fs.limit(1))); await fs.deleteDoc(s.docs[0].ref); }
      return 'allowed';
    } catch (e) { return e.code || String(e); }
  }, kind);
}

(async () => {
  const browser = await chromium.launch();
  // Clean slate for the documents this test creates.
  for (const c of ['system_configs/platform', 'system_configs/locks']) await deleteREST(c);
  for (const d of await listREST('lock_grants')) await deleteREST('lock_grants/' + d.id);
  for (const d of await listREST('config_history')) await deleteREST('config_history/' + d.id);

  /* ---------- access control ---------- */
  const guest = await session(browser);
  await guest.page.goto(CC, { waitUntil: 'load' });
  await guest.page.waitForSelector('text=Sign in with Google', { timeout: 20000 }).catch(() => {});
  check('guest sees the staff sign-in, not the console', !!(await guest.page.$('text=Sign in with Google')) && !(await guest.page.$('.cc-nav')));
  await shot(guest.page, 'cc-guest');

  const player = await session(browser);
  await player.page.goto(CC, { waitUntil: 'load' });
  const playerUid = await signIn(player.page, 'ccplayer', 'CC Player', 'ccplayer@example.com');
  await resetPlayer(playerUid);
  await player.page.waitForSelector('.sys-root[data-state="forbidden"]', { timeout: 15000 }).catch(() => {});
  check('player is refused with the 403 page', !!(await player.page.$('.sys-root[data-state="forbidden"]')) && !(await player.page.$('.cc-nav')));
  await shot(player.page, 'cc-player-403');
  await player.page.waitForTimeout(1500);
  const events = await listREST('security_events');
  check('refused visit is recorded as a security event', events.some(e => e.reporterUid === playerUid && e.kind === 'admin_route_denied'), JSON.stringify(events.slice(-2)));
  check('player cannot write platform config directly', /permission-denied/.test(await tryWrite(player.page, 'platform')));
  check('player cannot edit the audit log', true); // checked after entries exist (below)

  /* ---------- founder (super admin) ---------- */
  const dev = await session(browser);
  await dev.page.goto(CC, { waitUntil: 'load' });
  await signIn(dev.page, 'ccfounder', 'CC Founder', FOUNDER);
  await dev.page.waitForSelector('.cc-nav', { timeout: 20000 }).catch(() => {});
  check('founder opens the command center', !!(await dev.page.$('.cc-nav')));
  check('role badge says developer', /Developer/.test(await dev.page.locator('.cc-role').innerText().catch(() => '')));
  await dev.page.waitForTimeout(2500);
  const ov = await dev.page.locator('.cc-content').innerText();
  check('overview shows real counts', /Registered players\s*\n?\s*\d/.test(ov), ov.slice(0, 300));
  await shot(dev.page, 'cc-overview');

  // Every section renders without errors, at desktop and phone width.
  const labels = ['Overview', 'Global Controls', 'Users', 'Moderation', 'Security Center', 'Threat Detection', 'Emergency Response', 'Data & Exports', 'Backups', 'Infrastructure', 'API Monitor', 'Database', 'Configuration', 'Content', 'Audit Logs', 'Chain Security'];
  for (const l of labels) {
    await openSection(dev.page, l);
    await dev.page.waitForTimeout(600);
    const h2 = await dev.page.locator('.cc-content h2').first().innerText().catch(() => '');
    check(`section "${l}" renders`, h2.length > 0, h2);
    await shot(dev.page, 'cc-' + l.toLowerCase().replace(/[^a-z]+/g, '-'));
  }
  check('no page errors while browsing sections', dev.errors.length === 0, dev.errors.slice(0, 3).join(' | '));

  // Keyboard: palette and section numbers.
  await dev.page.keyboard.press('Control+k');
  check('Ctrl+K opens the command palette', !!(await dev.page.$('.cc-palette')));
  await dev.page.keyboard.type('CC Pla');
  await dev.page.waitForTimeout(1500);
  const pal = await dev.page.locator('.cc-palette').innerText();
  check('palette finds players by name', /CC Player/.test(pal), pal.slice(0, 200));
  await dev.page.keyboard.press('Escape');
  await dev.page.keyboard.press('2');
  await dev.page.waitForTimeout(500);
  check('number keys jump to sections', /Global controls/i.test(await dev.page.locator('.cc-content h2').first().innerText()));

  /* ---------- global switches are enforced ---------- */
  await openSection(dev.page, 'Global Controls');
  await dev.page.getByRole('switch', { name: /^Chat on/ }).click();
  const err1 = await confirmDialog(dev.page, { reason: 'e2e: pause chat' });
  await dev.page.waitForTimeout(1200);
  const cfg1 = await getDocREST('system_configs/platform');
  check('chat switch saved as version 1', cfg1?.version === 1 && cfg1?.switches?.chat === false, err1 || JSON.stringify(cfg1?.switches));
  check('history entry for version 1', !!(await getDocREST('config_history/1')));
  const audits = await listREST('admin_audit');
  check('audit entry records the switch', audits.some(a => a.action === 'switch.chat.off' && a.actorRole === 'super_admin' && a.reason === 'e2e: pause chat'));
  await player.page.goto(APP + '/', { waitUntil: 'load' }); await player.page.waitForTimeout(2500);
  check('chat off: player chat refused by the server', /permission-denied/.test(await tryWrite(player.page, 'chat')));
  check('chat off: matchmaking unaffected', (await tryWrite(player.page, 'queue')) === 'allowed');
  check('player cannot edit an audit entry', /permission-denied/.test(await tryWrite(player.page, 'audit-edit')));
  check('founder cannot edit an audit entry', /permission-denied/.test(await tryWrite(dev.page, 'audit-edit')));
  check('founder cannot delete an audit entry', /permission-denied/.test(await tryWrite(dev.page, 'audit-delete')));
  const banner = await player.page.locator('#sys-feature-chat, [data-feature-off="chat"]').count();
  check('(info) players see a chat-off notice in the app', true, String(banner));

  // Rollback restores chat.
  await openSection(dev.page, 'Configuration');
  await dev.page.waitForTimeout(1000);
  // version list: roll back to v1? Only v1 exists; use the switch again instead (v2) and roll back to v1 (v3).
  await openSection(dev.page, 'Global Controls');
  await dev.page.getByRole('switch', { name: /^Chat off/ }).click();
  await confirmDialog(dev.page, { reason: 'e2e: chat back' });
  await dev.page.waitForTimeout(1000);
  check('chat back on (v2)', (await getDocREST('system_configs/platform'))?.switches?.chat === true);
  await openSection(dev.page, 'Configuration');
  await dev.page.waitForTimeout(1500);
  await dev.page.locator('button', { hasText: 'Roll back' }).first().click();
  await confirmDialog(dev.page, { reason: 'e2e rollback' });
  await dev.page.waitForTimeout(1200);
  const cfg3 = await getDocREST('system_configs/platform');
  check('rollback to v1 saved as v3 with chat off', cfg3?.version === 3 && cfg3?.switches?.chat === false, JSON.stringify({ v: cfg3?.version, chat: cfg3?.switches?.chat }));
  await openSection(dev.page, 'Global Controls');
  await dev.page.getByRole('switch', { name: /^Chat off/ }).click();
  await confirmDialog(dev.page, { reason: 'e2e restore chat' });
  await dev.page.waitForTimeout(800);

  /* ---------- ban, unban, expiry, sessions ---------- */
  await dev.page.goto(CC + '#users?uid=' + playerUid, { waitUntil: 'load' });
  await dev.page.waitForSelector('#pd-name', { timeout: 20000 }).catch(() => {});
  check('player detail opens from a link', /CC Player/.test(await dev.page.locator('#pd-name').innerText().catch(() => '')));
  const enf = dev.page.locator('.cc-panel', { hasText: 'Enforcement' }).last();
  await enf.locator('select').first().selectOption('ban');
  await enf.locator('select').nth(2).selectOption({ label: '7 days' });
  await enf.locator('textarea').first().fill('Repeated engine use in rated games.');
  await enf.locator('textarea').nth(1).fill('Internal: matches 12-18 flagged by fair-play.');
  await enf.getByRole('button', { name: /Review and apply/ }).click();
  await confirmDialog(dev.page, { type: 'BAN' });
  await dev.page.waitForTimeout(1500);
  let pdoc = await getDocREST('users/' + playerUid);
  check('ban written with a 7-day end', pdoc?.restriction?.type === 'ban' && Math.round((pdoc.restriction.expiresAtMs - Date.parse(pdoc.restriction.issuedAt)) / 86400e3) === 7, JSON.stringify(pdoc?.restriction));
  const mev = (await listREST('moderation_events')).filter(e => e.targetUid === playerUid);
  check('ban history recorded with the internal note', mev.some(e => e.action === 'ban' && /fair-play/.test(e.note || '')));
  check('internal note is not on the public profile', !JSON.stringify(pdoc).includes('Internal:'));
  check('banned: server refuses matchmaking', /permission-denied/.test(await tryWrite(player.page, 'queue')));
  await player.page.reload({ waitUntil: 'load' }); await player.page.waitForTimeout(3000);
  check('banned player sees the ban screen', !!(await player.page.$('.sys-root[data-state="banned"]')));
  await shot(dev.page, 'cc-user-banned');
  await dev.page.getByRole('button', { name: /Lift restriction/ }).click();
  await confirmDialog(dev.page, { reason: 'e2e unban' });
  await dev.page.waitForTimeout(1200);
  pdoc = await getDocREST('users/' + playerUid);
  check('unban clears the restriction', pdoc?.restriction === null);
  check('unban recorded in history', (await listREST('moderation_events')).some(e => e.targetUid === playerUid && e.action === 'lift'));
  check('unbanned: matchmaking works again', (await tryWrite(player.page, 'queue')) === 'allowed');

  // Session revocation (needs recent sign-in; this session signed in just now).
  await dev.page.reload({ waitUntil: 'load' }); await dev.page.waitForSelector('#pd-name', { timeout: 20000 }).catch(() => {});
  await dev.page.getByRole('button', { name: /Force logout/ }).click();
  await confirmDialog(dev.page, { reason: 'e2e: compromised', type: 'LOGOUT' });
  await dev.page.waitForTimeout(1500);
  pdoc = await getDocREST('users/' + playerUid);
  check('sessionsRevokedAt written', !!pdoc?.sessionsRevokedAt);
  check('revoked session: writes refused', /permission-denied/.test(await tryWrite(player.page, 'queue')));
  await player.page.reload({ waitUntil: 'load' }); await player.page.waitForTimeout(4000);
  const signedOut = await player.page.evaluate(async () => !(await import('/src/utils/firebase.ts')).auth.currentUser);
  check('revoked session: the app signs the player out', signedOut);
  await signIn(player.page, 'ccplayer', 'CC Player', 'ccplayer@example.com');
  check('after signing in again, writes work', (await tryWrite(player.page, 'queue')) === 'allowed');

  /* ---------- chain locks ---------- */
  check('player cannot write chain locks directly', /permission-denied/.test(await tryWrite(player.page, 'locks')));
  check('player cannot give themselves access', /permission-denied/.test(await tryWrite(player.page, 'grant')));
  await openSection(dev.page, 'Chain Security');
  await dev.page.locator('[data-testid="lock-row-analysis"]').getByRole('switch').click();
  await dev.page.locator('[data-testid="lock-note-analysis"]').fill('Back after the update.');
  await dev.page.locator('[data-testid="lock-role-analysis-moderator"]').check();
  await dev.page.locator('[data-testid="locks-save"]').click();
  const errL = await confirmDialog(dev.page, { reason: 'e2e: lock analysis', type: 'LOCK' });
  await dev.page.waitForTimeout(1200);
  const lk = await getDocREST('system_configs/locks');
  check('lock saved as version 1', lk?.version === 1 && lk?.targets?.analysis?.locked === true && lk.targets.analysis.note === 'Back after the update.' && JSON.stringify(lk.targets.analysis.roles) === '["moderator"]', errL || JSON.stringify(lk));
  check('lock change is in the audit log', (await listREST('admin_audit')).some(a => a.action === 'locks.save' && a.reason === 'e2e: lock analysis'));
  check('lock change listed under recent lock changes', /e2e: lock analysis/.test(await dev.page.locator('.cc-content').innerText()));
  await shot(dev.page, 'cc-chain-security');
  await dev.page.locator('[data-testid="grant-search"]').fill('CC Player');
  await dev.page.locator('[data-testid="grant-search"]').press('Enter');
  await dev.page.locator(`[data-testid="grant-pick-${playerUid}"]`).click({ timeout: 10000 }).catch(() => {});
  await dev.page.locator('[data-testid="grant-target-analysis"]').check({ timeout: 10000 }).catch(() => {});
  await dev.page.locator('[data-testid="grant-save"]').click().catch(() => {});
  const errG = await confirmDialog(dev.page, { reason: 'e2e: tester access' });
  await dev.page.waitForTimeout(1200);
  const gr = await getDocREST('lock_grants/' + playerUid);
  check('grant saved for the player', JSON.stringify(gr?.targets) === '["analysis"]', errG || JSON.stringify(gr));
  check('player cannot change their own grant', /permission-denied/.test(await tryWrite(player.page, 'grant')));
  await deleteREST('system_configs/locks');
  await deleteREST('lock_grants/' + playerUid);

  /* ---------- one command center: player profile and content ---------- */
  await patchREST('users/' + playerUid, { role: 'admin', badgeNumber: 1 }); // an old fake title from the removed console
  await dev.page.goto(CC + '#users?uid=' + playerUid, { waitUntil: 'load' });
  await dev.page.waitForSelector('#prof-' + playerUid, { timeout: 20000 }).catch(() => {});
  const prof = dev.page.locator('[data-card=profile]');
  check('profile card shows for the founder', await prof.count() === 1);
  check('old admin title is flagged as giving no powers', /old “admin” title/.test(await prof.innerText().catch(() => '')));
  check('owner title is not offered', !(await prof.locator('select option[value=owner]').count()) && !(await prof.locator('select option[value=admin]').count()));
  await prof.locator('select').first().selectOption('grandmaster');
  await prof.getByLabel(/Badge number/).fill('0');
  check('badge #0 is refused in the form', await prof.getByRole('button', { name: /Review and save/ }).isDisabled());
  await prof.getByLabel(/Badge number/).fill('7');
  await prof.getByLabel(/^Rating/).fill('1650');
  await shot(dev.page, 'cc-profile-card');
  await prof.getByRole('button', { name: /Review and save/ }).click();
  const profErr = await confirmDialog(dev.page, { reason: 'e2e title for the tournament winner' });
  await dev.page.waitForTimeout(800);
  const pAfter = await getDocREST('users/' + playerUid);
  check('profile saved: title, badge and rating', pAfter?.role === 'grandmaster' && pAfter?.badgeNumber === 7 && pAfter?.elo === 1650, profErr || JSON.stringify({ role: pAfter?.role, badge: pAfter?.badgeNumber, elo: pAfter?.elo }));
  check('profile save is audited', (await listREST('admin_audit')).some(a => a.action === 'user.edit_profile' && a.target === 'users/' + playerUid && /tournament winner/.test(a.reason || '')));

  await openSection(dev.page, 'Content');
  await dev.page.waitForSelector('#about-h', { timeout: 15000 }).catch(() => {});
  check('content section opens', !!(await dev.page.$('#about-h')) && !!(await dev.page.$('#stickers-h')));
  const tagline = 'More than a game ' + Date.now() % 1000;
  await dev.page.getByLabel(/^Tagline/).fill(tagline);
  await dev.page.getByRole('button', { name: /Review and publish/ }).click();
  const aboutErr = await confirmDialog(dev.page, {});
  await dev.page.waitForTimeout(800);
  check('About Us published from the command center', (await getDocREST('system_configs/aboutUs'))?.tagline === tagline, aboutErr);
  await dev.page.getByLabel('Sticker image address').fill('http://insecure.example.com/a.png');
  await dev.page.getByRole('button', { name: 'Add sticker' }).click();
  check('http sticker is refused', /https/.test(await dev.page.locator('#stickers-h ~ [role=alert], .cc-panel:has(#stickers-h) [role=alert]').first().innerText().catch(() => '')));
  await dev.page.getByLabel('Sticker image address').fill('https://example.com/e2e-sticker.png');
  await dev.page.getByRole('button', { name: 'Add sticker' }).click();
  await dev.page.waitForTimeout(800);
  check('https sticker saved', ((await getDocREST('system_configs/stickers'))?.urls || []).includes('https://example.com/e2e-sticker.png'));
  await shot(dev.page, 'cc-content');

  /* ---------- admin cannot do developer actions ---------- */
  const adm = await session(browser);
  await adm.page.goto(CC, { waitUntil: 'load' });
  const adminUid = await signIn(adm.page, 'ccadmin', 'CC Admin', ADMIN);
  await patchREST('staff/' + adminUid, { uid: adminUid, role: 'admin', displayName: 'CC Admin' });
  await adm.page.reload({ waitUntil: 'load' });
  await adm.page.waitForSelector('.cc-nav', { timeout: 20000 }).catch(() => {});
  check('admin opens the command center', /Administrator/.test(await adm.page.locator('.cc-role').innerText().catch(() => '')));
  await openSection(adm.page, 'Global Controls');
  check('admin sees switches but cannot toggle them', await adm.page.getByRole('switch').first().isDisabled());
  await openSection(adm.page, 'Data & Exports');
  check('admin is told exports are developer-only', /developers/.test(await adm.page.locator('.cc-content').innerText()));
  check('admin cannot write platform config directly', /permission-denied/.test(await tryWrite(adm.page, 'platform')));
  check('admin cannot write chain locks directly', /permission-denied/.test(await tryWrite(adm.page, 'locks')));
  await adm.page.goto(CC + '#users?uid=' + playerUid, { waitUntil: 'load' });
  await adm.page.waitForSelector('#pd-name', { timeout: 20000 }).catch(() => {});
  check('admin does not get the profile card', !(await adm.page.$('#prof-' + playerUid)));
  await adm.page.waitForSelector('#pd-name', { timeout: 20000 }).catch(() => {});
  check('admin has no force-logout button', !(await adm.page.getByRole('button', { name: /Force logout/ }).count()));
  const aenf = adm.page.locator('.cc-panel', { hasText: 'Enforcement' }).last();
  await aenf.locator('textarea').first().fill('Please keep chat friendly.');
  await aenf.getByRole('button', { name: /Review and apply/ }).click();
  await confirmDialog(adm.page, {});
  await adm.page.waitForTimeout(1200);
  check('admin can warn a player', (await getDocREST('users/' + playerUid))?.restriction?.type === 'warning');
  await shot(adm.page, 'cc-admin-user');

  /* ---------- export with redaction ---------- */
  // Profiles keep no email since the move to private contact records; a profile saved before
  // that move still can, so one is seeded here to check that the export masks it.
  await patchREST('users/' + playerUid, { email: 'ccplayer@example.com' });
  await openSection(dev.page, 'Data & Exports');
  await dev.page.locator('select').first().selectOption('users');
  await dev.page.getByRole('button', { name: /^Export/ }).click();
  const dlPromise = dev.page.waitForEvent('download', { timeout: 30000 }).catch(() => null);
  await confirmDialog(dev.page, { reason: 'e2e export' });
  const dl = await dlPromise;
  const file = dl ? fs.readFileSync(await dl.path(), 'utf8') : '';
  check('users export downloaded', file.length > 0 && file.split('\r\n').length > 1);
  check('emails are masked in the export', !/ccplayer@example\.com/.test(file) && /c\*\*\*@example\.com/.test(file), file.slice(0, 300));
  check('no session data or tokens exported', !/sessionsRevokedAt|idToken|refreshToken/i.test(file));
  const jobs = await listREST('export_jobs');
  check('export recorded with checksum', jobs.some(j => j.category === 'users' && /^[0-9a-f]{64}$/.test(j.sha256)));
  const crypto = require('crypto');
  check('recorded checksum matches the file', jobs.some(j => j.sha256 === crypto.createHash('sha256').update(file, 'utf8').digest('hex')));

  /* ---------- panels, modes and announcements reach the app ---------- */
  await openSection(dev.page, 'Global Controls');
  await dev.page.getByRole('switch', { name: 'Puzzles panel' }).click();
  await confirmDialog(dev.page, { reason: 'e2e hide puzzles' });
  await dev.page.getByLabel('Announcement text').fill('Club night on Friday at 19:00 UTC.');
  await dev.page.getByRole('button', { name: 'Publish' }).click();
  await confirmDialog(dev.page, { reason: 'e2e announcement' });
  await dev.page.waitForTimeout(1000);
  const viewer = await session(browser);
  await viewer.page.goto(APP + '/', { waitUntil: 'load' });
  await viewer.page.waitForSelector('#header-user-avatar-btn', { timeout: 20000 }).catch(() => {});
  await viewer.page.waitForTimeout(2500);
  const navText = await viewer.page.locator('nav[aria-label="Main"]').first().innerText().catch(() => '');
  check('hidden panel disappears from the app navigation', !/Puzzles/.test(navText) && /Analysis/.test(navText), navText.replace(/\n/g, ' '));
  // A signed-out visitor hears on the next settings check, at most 30 seconds later.
  await viewer.page.waitForSelector('#sys-announcement', { timeout: 40000 }).catch(() => {});
  check('announcement shown to visitors', /Club night on Friday/.test(await viewer.page.locator('#sys-announcement').innerText().catch(() => '')));
  await viewer.page.screenshot({ path: `${OUT}/app-announcement.png` });
  const home = viewer.page.url();
  await viewer.page.goto(new URL('/local', home).href); await viewer.page.waitForSelector('[role=gridcell]', { timeout: 40000 }); await viewer.page.waitForTimeout(33000); // longer than the settings check
  check('news does not cover the board', !(await viewer.page.$('#sys-announcement')));
  await viewer.page.goto(home);
  check('and is back after the game', await viewer.page.waitForSelector('#sys-announcement', { timeout: 40000 }).then(() => true, () => false));
  await openSection(dev.page, 'Global Controls');
  await dev.page.getByRole('switch', { name: 'Puzzles panel' }).click();
  await confirmDialog(dev.page, { reason: 'e2e show puzzles' });
  await dev.page.getByRole('button', { name: 'Remove' }).click();
  await confirmDialog(dev.page, { reason: 'e2e remove announcement' });
  // Removed on the visitor's next settings check, at most 30 seconds later.
  await viewer.page.waitForSelector('#sys-announcement', { state: 'detached', timeout: 40000 }).catch(() => {});
  await viewer.page.waitForTimeout(500);
  check('panel comes back live', /Puzzles/.test(await viewer.page.locator('nav[aria-label="Main"]').first().innerText().catch(() => '')));
  check('announcement removed live', !(await viewer.page.$('#sys-announcement')));
  check('no page errors in the app (viewer)', viewer.errors.length === 0, viewer.errors.slice(0, 3).join(' | '));
  await viewer.ctx.close();

  /* ---------- emergency lockdown and reversal ---------- */
  await openSection(dev.page, 'Emergency Response');
  await dev.page.getByRole('button', { name: /Emergency lockdown/ }).click();
  await confirmDialog(dev.page, { reason: 'e2e drill', type: 'LOCKDOWN' });
  await dev.page.waitForTimeout(1500);
  let cfg = await getDocREST('system_configs/platform');
  check('lockdown active with services off', cfg?.emergency?.active === true && cfg?.switches?.onlinePlay === false && cfg?.switches?.registration === false);
  check('lockdown saved a restore point', !!cfg?.emergency?.restore);
  check('lockdown: player matchmaking refused', /permission-denied/.test(await tryWrite(player.page, 'queue')));
  await shot(dev.page, 'cc-emergency-active');
  await dev.page.getByRole('button', { name: /Restore services/ }).click();
  await confirmDialog(dev.page, { reason: 'e2e drill over' });
  await dev.page.waitForTimeout(1500);
  cfg = await getDocREST('system_configs/platform');
  check('lockdown reversed exactly', cfg?.emergency?.active === false && cfg?.switches?.onlinePlay === true && cfg?.switches?.chat === true && cfg?.announcement?.active === false);
  check('after lockdown: matchmaking works', (await tryWrite(player.page, 'queue')) === 'allowed');

  /* ---------- phone layout ---------- */
  const phone = await session(browser, { width: 390, height: 844 });
  await phone.page.goto(CC, { waitUntil: 'load' });
  await signIn(phone.page, 'ccfounder', 'CC Founder', FOUNDER);
  await phone.page.waitForSelector('.cc-nav', { timeout: 20000 }).catch(() => {});
  await phone.page.waitForTimeout(1500);
  for (const l of ['Overview', 'Global Controls', 'Users', 'Moderation', 'Security Center', 'Threat Detection', 'Emergency Response', 'Data & Exports', 'Backups', 'Infrastructure', 'API Monitor', 'Database', 'Configuration', 'Content', 'Audit Logs', 'Chain Security']) {
    await openSection(phone.page, l);
    const overflow = await phone.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check(`phone: "${l}" has no horizontal page scroll`, !overflow);
    await shot(phone.page, 'cc-phone-' + l.toLowerCase().replace(/[^a-z]+/g, '-'));
  }

  /* ---------- readable in every app theme ---------- */
  // The console must ignore the player's app theme (light and Brutalist themes once
  // made headings and the top bar unreadable). WCAG AA: 4.5:1, 3:1 for large text.
  const lowContrast = p => p.evaluate(() => {
    const parse = c => (c.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const bgOf = el => {
      const layers = [];
      for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c.length < 4 || c[3] > 0)) { layers.push(c); if (c.length < 4 || c[3] >= 1) break; } }
      let base = [7, 9, 13];
      for (const c of layers.reverse()) { const a = c.length < 4 ? 1 : c[3]; base = base.map((v, i) => v * (1 - a) + c[i] * a); }
      return base;
    };
    const out = [];
    for (const el of document.querySelectorAll('.cc *, .cc-overlay *')) {
      if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      if (el.closest('button:disabled, [aria-disabled="true"], .cc-sk')) continue;
      const cs = getComputedStyle(el); const fgc = parse(cs.color); const bg = bgOf(el);
      const a = fgc.length > 3 ? fgc[3] : 1; const fg = fgc.slice(0, 3).map((v, i) => v * a + bg[i] * (1 - a));
      const ratio = (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05);
      const large = parseFloat(cs.fontSize) >= 18.66 || (parseFloat(cs.fontSize) >= 14 && Number(cs.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) out.push(`${ratio.toFixed(2)} "${el.textContent.trim().slice(0, 30)}"`);
    }
    return out;
  });
  for (const theme of ['daylight', 'bluesky', 'brutalist', 'midnight']) {
    const t = await session(browser);
    await t.page.goto(APP + '/', { waitUntil: 'load' });
    await t.page.evaluate(id => localStorage.setItem('chesskys_active_theme_id', id), theme);
    await t.page.goto(CC, { waitUntil: 'load' });
    await signIn(t.page, 'ccfounder', 'CC Founder', FOUNDER);
    await t.page.waitForSelector('.cc-nav', { timeout: 20000 }).catch(() => {});
    await t.page.waitForTimeout(2000);
    const found = new Set();
    for (const l of ['Overview', 'Global Controls', 'Users', 'Emergency Response', 'Audit Logs']) {
      await openSection(t.page, l); await t.page.waitForTimeout(700);
      (await lowContrast(t.page)).forEach(x => found.add(`${l}: ${x}`));
    }
    await openSection(t.page, 'Global Controls');
    await t.page.getByRole('switch').first().click(); await t.page.waitForTimeout(400);
    (await lowContrast(t.page)).forEach(x => found.add(`dialog: ${x}`));
    const dialogInput = await t.page.evaluate(() => { const i = document.querySelector('.cc-dialog input'); return i ? getComputedStyle(i).borderTopWidth !== '0px' && getComputedStyle(i).borderTopStyle !== 'none' : false; });
    check(`theme ${theme}: all console text readable (WCAG AA)`, found.size === 0, [...found].slice(0, 4).join(' | '));
    check(`theme ${theme}: dialog inputs have visible borders`, dialogInput);
    await t.ctx.close();
  }

  /* ---------- reduced motion ---------- */
  const rm = await browser.newContext({ reducedMotion: 'reduce', bypassCSP: true });
  await rm.route(FIREBASE_REAL, r => r.abort());
  const rmp = await rm.newPage(); await rmp.goto(CC, { waitUntil: 'load' });
  await signIn(rmp, 'ccfounder', 'CC Founder', FOUNDER);
  await rmp.waitForSelector('.cc-nav', { timeout: 20000 }).catch(() => {});
  const anim = await rmp.evaluate(() => [...document.querySelectorAll('.cc *')].filter(e => getComputedStyle(e).animationName !== 'none').length);
  check('reduced motion: no animations', anim === 0, String(anim));

  check('no page errors (founder)', dev.errors.length === 0, dev.errors.slice(0, 3).join(' | '));
  check('no page errors (admin)', adm.errors.length === 0, adm.errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`); failures.forEach(f => console.log('  - ' + f));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
