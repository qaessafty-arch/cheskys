import { readFileSync } from 'node:fs';
// Run with: npx tsx src/system/screenRoutes.test.ts
import { pathForScreen, screenFromLocation, screenFromPath, sameScreen, SCREEN_PATHS, SCREEN_SEGMENTS } from './screenRoutes';
import { resolveRoute } from './routes';
import { isMatchParticipant, parseSavedLocalGame, replayMoves, LOCAL_GAME_MAX_AGE_MS, type SavedLocalGame } from './gameResume';
import { accountCounts, compareCounts, greetingFor, historyCounts, latestRatingChange, recentGames } from '../components/home/homeData';
import { navIdForMode, TAB_BAR_IDS } from '../components/AppNav';
import type { GameMode, MatchLogRecord } from '../types/chess';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

// ---- Screen addresses
check('home is the base address', pathForScreen({ mode: 'home' }) === '');
check('root opens Home', screenFromPath('')?.mode === 'home');
check('index.html opens Home', screenFromPath('index.html')?.mode === 'home');
check('/play is the lobby', screenFromPath('play')?.mode === 'multiplayer');
check('/ai is the bot game', screenFromPath('ai')?.mode === 'ai');
check('/watch is spectating', screenFromPath('watch')?.mode === 'watch');
check('segments ignore case and slashes', screenFromPath('/PLAY/')?.mode === 'multiplayer');
check('unknown segment is not a screen', screenFromPath('nope') === null);
check('every mode has an address', (Object.keys(SCREEN_PATHS) as GameMode[]).every(m => typeof SCREEN_PATHS[m] === 'string'));
check('addresses are one segment deep', SCREEN_SEGMENTS.every(s => !s.includes('/') && s.length > 0));
check('addresses are unique', new Set(Object.values(SCREEN_PATHS)).size === Object.keys(SCREEN_PATHS).length);
for (const mode of Object.keys(SCREEN_PATHS) as GameMode[]) {
  if (mode === 'online_match') continue;
  check(`${mode} round-trips`, screenFromPath(pathForScreen({ mode }))?.mode === mode);
}

// ---- Match addresses
const m = screenFromPath('match', '?id=abc_123-X');
check('match id is read', m?.mode === 'online_match' && m.matchId === 'abc_123-X' && !m.spectate);
check('watch flag is read', screenFromPath('match', '?id=abc&watch=1')?.spectate === true);
check('match without id goes to the lobby', screenFromPath('match', '')?.mode === 'multiplayer');
check('malformed match id goes to the lobby', screenFromPath('match', '?id=a%20b')?.mode === 'multiplayer');
check('script in id is rejected', screenFromPath('match', '?id=<script>')?.mode === 'multiplayer');
check('match path carries the id', pathForScreen({ mode: 'online_match', matchId: 'abc' }) === 'match?id=abc');
check('spectator path carries watch', pathForScreen({ mode: 'online_match', matchId: 'abc', spectate: true }) === 'match?id=abc&watch=1');
check('match path without id is the lobby', pathForScreen({ mode: 'online_match' }) === 'play');
check('same screen compares ids', !sameScreen({ mode: 'online_match', matchId: 'a' }, { mode: 'online_match', matchId: 'b' }));
check('location under a sub-path', screenFromLocation('/cheskys/learn', '', '/cheskys/').mode === 'coach');
check('location: unknown falls back to Home', screenFromLocation('/zzz', '', '/').mode === 'home');

// ---- The route resolver accepts screens and still 404s the rest
for (const seg of SCREEN_SEGMENTS) check(`/${seg} resolves to the app`, resolveRoute('/' + seg, '/').kind === 'app');
check('/play/deeper is not the app', resolveRoute('/play/x', '/').kind === 'system');
check('/nope stays a 404', resolveRoute('/nope', '/').kind === 'system');
check('/404 stays a system page', resolveRoute('/404', '/').kind === 'system');
check('screens under a sub-path', resolveRoute('/sub/watch', '/sub/').kind === 'app');

// ---- Navigation
check('tab bar has four screens beside More, no Watch', TAB_BAR_IDS.length === 4 && !TAB_BAR_IDS.includes('watch') && TAB_BAR_IDS[0] === 'home');
check('Home highlights Home', navIdForMode('home') === 'home');
check('the bot game is under Play, not Home', navIdForMode('ai') === 'play');
check('spectating highlights Watch', navIdForMode('online_match', true) === 'watch');
check('playing a match highlights Play', navIdForMode('online_match', false) === 'play');

// ---- Saved local games
const now = 1_800_000_000_000;
const tc = { id: 'blitz5', name: '5+0', initialSeconds: 300, incrementSeconds: 0, category: 'blitz' as const };
const good: SavedLocalGame = { v: 1, mode: 'ai', botId: 'bot', timeControl: tc, playerColor: 'w', moves: [{ from: 'e2', to: 'e4' }, { from: 'e7', to: 'e5' }], whiteTime: 280, blackTime: 290, savedAt: now - 1000 };
check('a valid save is accepted', parseSavedLocalGame(good, now) !== null);
check('an illegal move is rejected', parseSavedLocalGame({ ...good, moves: [{ from: 'e2', to: 'e5' }] }, now) === null);
check('a bad square is rejected', parseSavedLocalGame({ ...good, moves: [{ from: 'z9', to: 'e4' }] }, now) === null);
check('an empty game is not offered', parseSavedLocalGame({ ...good, moves: [] }, now) === null);
check('an old save is not offered', parseSavedLocalGame({ ...good, savedAt: now - LOCAL_GAME_MAX_AGE_MS - 1 }, now) === null);
check('a future save is rejected', parseSavedLocalGame({ ...good, savedAt: now + 3_600_000 }, now) === null);
check('negative clock is rejected', parseSavedLocalGame({ ...good, whiteTime: -1 }, now) === null);
check('unknown mode is rejected', parseSavedLocalGame({ ...good, mode: 'online_match' }, now) === null);
check('bad time control is rejected', parseSavedLocalGame({ ...good, timeControl: { ...tc, category: 'x' } }, now) === null);
check('wrong version is rejected', parseSavedLocalGame({ ...good, v: 2 }, now) === null);
const mate = [{ from: 'f2', to: 'f3' }, { from: 'e7', to: 'e5' }, { from: 'g2', to: 'g4' }, { from: 'd8', to: 'h4' }];
check('a finished game is not offered', parseSavedLocalGame({ ...good, moves: mate }, now) === null);
const promo = parseSavedLocalGame({ ...good, moves: [{ from: 'e2', to: 'e4', promotion: 'k' }] }, now);
check('a bad promotion piece is rejected', promo === null);
const replay = replayMoves(good.moves);
check('replay rebuilds the moves', !!replay && replay.logs.map(l => l.san).join(' ') === 'e4 e5' && replay.logs[1].fen === replay.game.fen());

// ---- Match seats
const session = { hostId: 'h', guestId: 'g', whiteId: 'h', blackId: 'g', whitePlayer: { uid: 'h', displayName: 'H' }, blackPlayer: { uid: 'g', displayName: 'G' } } as any;
check('host is a participant', isMatchParticipant(session, 'h'));
check('guest is a participant', isMatchParticipant(session, 'g'));
check('a stranger is not', !isMatchParticipant(session, 'x'));
check('no user is not', !isMatchParticipant(session, null));
check('empty ids never match', !isMatchParticipant({ hostId: '', guestId: '' } as any, ''));

// ---- Dashboard numbers
const log = (result: MatchLogRecord['result'], date: string, eloChange = 0, mode: GameMode = 'ai'): MatchLogRecord => ({ id: date, date, mode, opponentName: 'B', playerColor: 'w', result, reason: '', movesCount: 10, timeControlName: '5+0', pgn: '', finalFen: '', respectChange: 0, eloChange });
const logs = [log('win', '2026-01-02', 8), log('loss', '2026-01-03', -6), log('draw', '2026-01-01'), log('win', '2026-01-04', 0, 'daily_puzzle'), log('executed', '2026-01-05', 12)];
const h = historyCounts(logs);
check('history counts games only', h.games === 4 && h.wins === 2 && h.losses === 1 && h.draws === 1, JSON.stringify(h));
check('account counters are used', JSON.stringify(accountCounts({ gamesPlayed: 10, wins: 5, losses: 3, draws: 2 })) === JSON.stringify({ games: 10, wins: 5, losses: 3, draws: 2 }));
check('games never below results', accountCounts({ gamesPlayed: 1, wins: 5, losses: 3, draws: 2 })?.games === 10);
check('string counters are read', accountCounts({ wins: '3' as any })?.wins === 3);
check('bad counters are zero', accountCounts({ wins: -2, losses: NaN })?.wins === 0);
check('no profile, no counters', accountCounts(null) === null);
check('equal counts: no note', compareCounts({ games: 4, wins: 2, losses: 1, draws: 1 }, h).kind === 'none');
check('shorter history is explained', compareCounts({ games: 9, wins: 2, losses: 1, draws: 1 }, h).kind === 'history-shorter');
check('longer history is explained', compareCounts({ games: 1, wins: 1, losses: 0, draws: 0 }, h).kind === 'history-longer');
check('latest rating change is from the newest game', latestRatingChange(logs) === 12);
check('no rating change without games', latestRatingChange([]) === null);
check('a practice game is not the main rating change', latestRatingChange([...logs, { ...logs[0], id: 'px', date: '2026-02-01T00:00:00.000Z', mode: 'ai', eloChange: 30, practice: true }]) === 12);
check('recent games newest first, puzzles left out', recentGames(logs, 3).map(l => l.date).join() === '2026-01-05,2026-01-03,2026-01-02');
check('greeting by hour', greetingFor(8) === 'morning' && greetingFor(13) === 'afternoon' && greetingFor(21) === 'evening' && greetingFor(2) === 'evening');

check('profile of another player by username', screenFromPath('profile', '?player=%40ana_1')?.player === '@ana_1');
check('profile of another player by uid', screenFromPath('profile', '?player=AbCdEf123456')?.player === 'AbCdEf123456');
check('a bad player key opens your own profile', screenFromPath('profile', '?player=../x')?.player === undefined && screenFromPath('profile', '?player=../x')?.mode === 'profile_page');
check('player profile path round-trips', screenFromPath('profile', pathForScreen({ mode: 'profile_page', player: '@ana_1' }).split('?')[1] ? '?' + pathForScreen({ mode: 'profile_page', player: '@ana_1' }).split('?')[1] : '')?.player === '@ana_1');
check('own profile path has no query', pathForScreen({ mode: 'profile_page' }) === 'profile');

// A screen missing from this list answers 404 on Vercel when its address is opened directly.
const vercel = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')) as { rewrites: { source: string; destination: string }[] };
const served = new Set(vercel.rewrites.flatMap(r => /\(([a-z|_-]+)\)/.exec(r.source)?.[1].split('|') ?? []));
const unserved = SCREEN_SEGMENTS.filter(s => s && !served.has(s));
check('vercel.json opens every screen', unserved.length === 0, unserved.join(', '));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
