// Run with: npx tsx src/admin/admin.test.ts
import { can, resolveStaffRole } from './roles';
import {
  DEFAULT_PLATFORM, diffConfig, isModeDisabled, lockdownBody, parsePlatformConfig, stripMeta, validateConfigBody,
} from './platformConfig';
import { flatten, inRange, maskEmail, redact, sha256Hex, toCSV } from './exports';
import { buildRestriction } from './moderation';
import {
  detectDeniedBursts, detectRatingAnomalies, detectSignupBursts, detectWinTrading, severityFor, type MatchRecord,
} from './detectors';
import { DEFAULT_THRESHOLDS } from './platformConfig';
import { restrictionStatus } from '../system/restrictions';
import { displayRoleOf, profileChanges, profileProblem, stickerUrlProblem, type PlayerProfileFields } from './profileRules';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};
const throws = (fn: () => unknown) => { try { fn(); return false; } catch { return true; } };

// ---- roles: the browser mirrors the rules
const founders = ['founder@example.com'];
const admins = ['admin@example.com'];
const role = (email: string, verified = true, staffDocRole: string | null = null) =>
  resolveStaffRole({ email, emailVerified: verified, staffDocRole, founderEmails: founders, adminEmails: admins });
check('founder is super admin', role('Founder@Example.com') === 'super_admin');
check('unverified founder email is nobody', role('founder@example.com', false) === null);
check('admin email is admin', role('admin@example.com') === 'admin');
check('staff doc developer is super admin', role('x@example.com', true, 'developer') === 'super_admin');
check('staff doc moderator', role('x@example.com', true, 'moderator') === 'moderator');
check('role "none" is nobody', role('x@example.com', true, 'none') === null);
check('player is nobody', role('x@example.com') === null);
check('admin cannot change platform', !can('admin', 'platform') && !can('admin', 'export') && !can('admin', 'sessions') && !can('admin', 'staff'));
check('admin can sanction', can('admin', 'sanction'));
check('moderator can only moderate', can('moderator', 'moderate') && !can('moderator', 'sanction'));
check('super admin can everything', (['platform', 'emergency', 'export', 'staff', 'sessions', 'audit_all'] as const).every(c => can('super_admin', c)));
check('no role, no access', !can(null, 'view'));

// ---- platform config
check('missing config means everything on', Object.values(parsePlatformConfig(null).switches).every(Boolean));
const parsed = parsePlatformConfig({ version: 3, switches: { chat: false, bogus: false }, panels: { puzzles: 'no' }, announcement: { text: 'Hi', active: true, tone: 'weird' } });
check('switch read', parsed.switches.chat === false && parsed.switches.matchmaking === true);
check('unknown switch ignored', !('bogus' in parsed.switches));
check('non-boolean panel falls back to on', parsed.panels.puzzles === true);
check('unknown tone falls back to info', parsed.announcement.tone === 'info' && parsed.announcement.active === true);
check('empty announcement is not active', parsePlatformConfig({ announcement: { text: '  ', active: true } }).announcement.active === false);
check('valid body passes', validateConfigBody(stripMeta(DEFAULT_PLATFORM)).length === 0);
check('unknown section rejected', validateConfigBody({ secrets: {} }).length === 1);
check('unknown switch rejected', validateConfigBody({ switches: { launchMissiles: true } }).length === 1);
check('non-boolean switch rejected', validateConfigBody({ switches: { chat: 'off' } }).length === 1);
check('threshold out of range rejected', validateConfigBody({ security: { winTradingGames: 1 } }).length === 1);
check('long announcement rejected', validateConfigBody({ announcement: { text: 'x'.repeat(501) } }).length === 1);
check('non-object rejected', validateConfigBody('[]').length === 1);
const a = stripMeta(DEFAULT_PLATFORM);
const b = { ...a, switches: { ...a.switches, chat: false } };
check('diff names the change', diffConfig(a, b).length === 1 && diffConfig(a, b)[0] === 'Chat: on → off');
check('no diff for equal configs', diffConfig(a, a).length === 0);
const lock = lockdownBody(DEFAULT_PLATFORM, '');
check('lockdown turns online services off', !lock.switches.onlinePlay && !lock.switches.chat && !lock.switches.registration);
check('lockdown keeps bot games and puzzles', lock.modes.ai && lock.panels.puzzles);
check('lockdown posts a critical notice', lock.announcement.active && lock.announcement.tone === 'critical' && lock.announcement.text.length > 0);
const offPuzzles = { ...DEFAULT_PLATFORM, panels: { ...DEFAULT_PLATFORM.panels, puzzles: false } };
check('panel off hides its modes', isModeDisabled(offPuzzles, 'puzzle') && isModeDisabled(offPuzzles, 'daily_puzzle'));
check('panel off leaves other modes', !isModeDisabled(offPuzzles, 'analysis') && !isModeDisabled(offPuzzles, 'ai'));
check('mode off', isModeDisabled({ ...DEFAULT_PLATFORM, modes: { ...DEFAULT_PLATFORM.modes, ai: false } }, 'ai'));
check('screens without a toggle stay on', !isModeDisabled(offPuzzles, 'profile_page'));

// ---- exports: redaction, CSV safety, checksums
check('email masked', maskEmail('player@gmail.com') === 'p***@gmail.com');
const red = redact({ email: 'abc@x.io', idToken: 't', apiKey: 'k', nested: { refreshToken: 'r', ok: 1 }, audio: 'data:x', list: [{ password: 'p', a: 1 }] }) as any;
check('secrets removed', !('idToken' in red) && !('apiKey' in red) && !('refreshToken' in red.nested) && !('audio' in red) && !('password' in red.list[0]));
check('email field masked', red.email === 'a***@x.io');
check('other fields kept', red.nested.ok === 1 && red.list[0].a === 1);
check('timestamps become ISO', (redact({ at: { toDate: () => new Date('2026-01-02T00:00:00Z') } }) as any).at === '2026-01-02T00:00:00.000Z');
check('large data URLs removed', redact({ photo: 'data:image/png;base64,' + 'A'.repeat(300) }, '') !== null && (redact({ photo: 'data:image/png;base64,' + 'A'.repeat(300) }) as any).photo === '[binary data removed]');
const csv = toCSV([{ id: 1, name: 'a,b', note: '=HYPERLINK("x")', nested: { k: 'v' }, list: [1, 2] }, { id: 2, extra: 'y' }]);
const lines = csv.split('\r\n');
check('csv header has all columns', lines[0] === 'id,name,note,nested.k,list,extra', lines[0]);
check('csv quotes commas', lines[1].includes('"a,b"'));
check('csv defuses formulas', lines[1].includes(`"'=HYPERLINK(""x"")"`), lines[1]);
check('csv lists as JSON', lines[1].includes('"[1,2]"'));
check('flatten nests with dots', JSON.stringify(flatten({ a: { b: { c: 1 } } })) === '{"a.b.c":1}');
const from = new Date('2026-01-01'), to = new Date('2026-01-31');
check('date filter keeps inside', inRange({ createdAt: '2026-01-15T00:00:00Z' }, 'createdAt', from, to));
check('date filter drops outside', !inRange({ createdAt: '2026-02-15T00:00:00Z' }, 'createdAt', from, to));
check('date filter drops undated when filtering', !inRange({}, 'createdAt', from, to));
check('no filter keeps everything', inRange({}, 'createdAt', null, null));

// ---- moderation input
check('reason required', throws(() => buildRestriction({ type: 'ban', category: 'other', reason: 'no', durationMs: null }, 'u')));
check('limit needs scopes', throws(() => buildRestriction({ type: 'limit', category: 'chat', reason: 'spam in chat', durationMs: 3600e3, scopes: [] }, 'u')));
const r7 = buildRestriction({ type: 'suspension', category: 'fair-play', reason: 'engine use', durationMs: 7 * 86400e3 }, 'staff1', Date.parse('2026-03-01T00:00:00Z'));
check('suspension ends after its duration', r7.expiresAt === '2026-03-08T00:00:00.000Z' && r7.expiresAtMs === Date.parse('2026-03-08T00:00:00Z'));
check('warning never expires', buildRestriction({ type: 'warning', category: 'chat', reason: 'be kind please', durationMs: 999 }, 'u').expiresAt === null);
const lim = buildRestriction({ type: 'limit', category: 'chat', reason: 'spam in chat', durationMs: 3600e3, scopes: ['chat'] }, 'u', Date.now() - 1000);
check('limit is a limited status', restrictionStatus(lim).kind === 'limited');
check('expired ban is none', restrictionStatus({ ...r7, type: 'ban' }, Date.parse('2026-03-09T00:00:00Z')).kind === 'none');

// ---- detectors: flag, never act
const now = Date.parse('2026-06-01T12:00:00Z');
const game = (i: number, winner: 'w' | 'b', plies = 6): MatchRecord => ({ id: `g${i}`, white: 'farmer', black: 'feeder', winner, status: 'resigned', plies, at: now - i * 60e3 });
const farm = Array.from({ length: 6 }, (_, i) => game(i, 'w'));
const wt = detectWinTrading(farm, DEFAULT_THRESHOLDS, now);
check('win trading found', wt.length === 1 && wt[0].subjectUid === 'farmer');
check('win trading evidence listed', wt[0]?.evidence.length === 6);
check('win trading is high or worse with short games', wt[0] && ['high', 'critical'].includes(wt[0].severity), wt[0]?.severity);
check('mixed results are not win trading', detectWinTrading([...farm.slice(0, 3), game(7, 'b'), game(8, 'b'), game(9, 'b')], DEFAULT_THRESHOLDS, now).length === 0);
check('few games are not win trading', detectWinTrading(farm.slice(0, 3), DEFAULT_THRESHOLDS, now).length === 0);
check('old games ignored', detectWinTrading(farm.map(g => ({ ...g, at: now - 3 * 86400e3 })), DEFAULT_THRESHOLDS, now).length === 0);
const users = [
  { uid: 'ok', displayName: 'ok', elo: 1500, gamesPlayed: 10, createdAt: now },
  { uid: 'odd', displayName: 'odd', elo: 2900, gamesPlayed: 3, createdAt: now },
  { uid: 'staff1', displayName: 'staff', elo: 999999, gamesPlayed: 0, createdAt: now },
];
const ra = detectRatingAnomalies(users, DEFAULT_THRESHOLDS, new Set(['staff1']), now);
check('impossible rating flagged', ra.length === 1 && ra[0].subjectUid === 'odd');
check('staff accounts skipped', !ra.some(f => f.subjectUid === 'staff1'));
const burst = Array.from({ length: 30 }, (_, i) => ({ uid: `b${i}`, displayName: `bot${i}`, elo: 1200, gamesPlayed: 0, createdAt: now - 10 * 60e3 }));
check('signup burst flagged', detectSignupBursts(burst, DEFAULT_THRESHOLDS, now).length === 1);
check('normal signups not flagged', detectSignupBursts(burst.slice(0, 5), DEFAULT_THRESHOLDS, now).length === 0);
const ev = (kind: string) => ({ reporterUid: 'probe', kind, detail: 'x', page: '/developer/command-center', at: now - 60e3 });
check('admin route probing flagged', detectDeniedBursts([ev('admin_route_denied'), ev('admin_route_denied'), ev('admin_route_denied')], DEFAULT_THRESHOLDS, now).length === 1);
check('a single denial is not flagged', detectDeniedBursts([ev('permission_denied')], DEFAULT_THRESHOLDS, now).length === 0);
check('severity bands', severityFor(0.95) === 'critical' && severityFor(0.8) === 'high' && severityFor(0.6) === 'medium' && severityFor(0.3) === 'low');

// Profile titles and edits (Command Center → Users → Profile).
check('owner and admin titles show as member', displayRoleOf('owner') === 'member' && displayRoleOf('admin') === 'member' && displayRoleOf('developer') === 'member' && displayRoleOf(undefined) === 'member');
check('display titles are kept', displayRoleOf('grandmaster') === 'grandmaster' && displayRoleOf('vip') === 'vip');
const pf: PlayerProfileFields = { role: 'member', badgeNumber: 10, customBadge: '', customStatus: '', elo: 800, respectPoints: 100 };
check('a normal profile is valid', profileProblem(pf) === null);
check('owner title refused', profileProblem({ ...pf, role: 'owner' as any }) !== null);
check('badge #0 refused', profileProblem({ ...pf, badgeNumber: 0 }) !== null);
check('fractional or huge rating refused', profileProblem({ ...pf, elo: 1500.5 }) !== null && profileProblem({ ...pf, elo: 99999 }) !== null);
check('negative respect refused', profileProblem({ ...pf, respectPoints: -1 }) !== null);
check('long status refused', profileProblem({ ...pf, customStatus: 'x'.repeat(121) }) !== null);
check('changes list only what moved', JSON.stringify(profileChanges(pf, { ...pf, elo: 900 })) === '{"elo":900}');
check('no changes when equal', Object.keys(profileChanges(pf, { ...pf })).length === 0);
check('https sticker accepted', stickerUrlProblem('https://cdn.example.com/a.png') === null);
check('http, data and javascript stickers refused', stickerUrlProblem('http://x.com/a.png') !== null && stickerUrlProblem('data:image/png;base64,AA') !== null && stickerUrlProblem('javascript:alert(1)') !== null);
check('not-an-address sticker refused', stickerUrlProblem('sticker') !== null);

(async () => {
  check('sha256 matches a known vector', (await sha256Hex('abc')) === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  if (failed) process.exit(1);
})();
