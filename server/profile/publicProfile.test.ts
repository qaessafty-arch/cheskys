import assert from 'node:assert/strict';
import { buildPublicProfile, identityOf, onlineOf, gameFor, publicProfileLoader, type ProfileDb, type RatedDoc } from './publicProfile';

let passed = 0;
const t = async (name: string, fn: () => void | Promise<void>) => { await fn(); passed++; void name; };

const NOW = Date.parse('2026-12-15T12:00:00Z');
const viewer = { uid: 'viewer_uid_1', staff: false };

const player = {
  uid: 'player_uid_1', displayName: 'Ana', username: 'ana', photoURL: 'https://lh3.googleusercontent.com/a.png',
  email: 'ana@example.com', restriction: { reason: 'secret staff note' }, settings: { theme: 'x' },
  elo: 1534, gamesPlayed: 42, wins: 20, losses: 15, draws: 7, respectPoints: 130, honorRank: 'Knight',
  country: 'Iraq', flag: '🇮🇶', customStatus: 'Hi', bannerId: 'night', createdAt: '2026-01-02T00:00:00Z',
  presence: { status: 'online', lastSeen: new Date(NOW - 60_000).toISOString(), currentMatchId: 'm_secret' },
  isPublic: true,
};

const rated: RatedDoc[] = [
  { id: 'g1', white: { uid: 'player_uid_1', ratingDelta: 8, newRating: 1534, saved: true }, black: { uid: 'opp_uid_1', ratingDelta: -8, newRating: 1490, saved: true }, winner: 'w', ending: 'checkmate', savedAt: '2026-12-14T10:00:00Z' },
  { id: 'g2', white: { uid: 'opp_uid_2', ratingDelta: 5, newRating: 1600, saved: true }, black: { uid: 'player_uid_1', ratingDelta: -5, newRating: 1526, saved: true }, winner: 'w', ending: 'resignation', savedAt: '2026-12-13T10:00:00Z' },
  { id: 'g3', white: { uid: 'x_uid_aaa', ratingDelta: 0, newRating: 1, saved: true }, black: { uid: 'y_uid_bbb', ratingDelta: 0, newRating: 1, saved: true }, winner: 'draw', savedAt: '2026-12-12T10:00:00Z' },
];

const build = (over: Partial<Parameters<typeof buildPublicProfile>[0]> = {}) => buildPublicProfile({
  uid: 'player_uid_1', doc: player, privileged: null, staffRole: null, rated,
  matches: new Map([['g1', { pgn: '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0', moveCount: 7, timeControl: { name: 'Blitz 5 min', initialSeconds: 300, incrementSeconds: 0 }, blackPlayer: { displayName: 'Opp One' } }]]),
  viewer, now: NOW, ...over,
});

(async () => {
  await t('allowlist: email, restriction, settings and match id never leave', () => {
    const json = JSON.stringify(build());
    assert.ok(!json.includes('ana@example.com'));
    assert.ok(!json.includes('secret staff note'));
    assert.ok(!json.includes('m_secret'));
    assert.ok(!json.includes('"settings"'));
  });

  await t('competitive numbers come from the server fields', () => {
    const v = build();
    assert.equal(v.competitive?.rating, 1534);
    assert.equal(v.competitive?.games, 42);
    assert.equal(v.competitive?.winRate, 48);
    assert.equal(v.competitive?.exempt, false);
    assert.equal(v.competitive?.peakVerified, 1534);
  });

  await t('recent games: only this player\'s, newest first, unknown data stays null', () => {
    const r = build().competitive!.recent;
    assert.deepEqual(r.map(g => g.id), ['g1', 'g2']);
    assert.equal(r[0].result, 'win');
    assert.equal(r[0].moves, 4);
    assert.equal(r[0].timeControl, 'Blitz 5 min');
    assert.equal(r[0].opponent.name, 'Opp One');
    assert.equal(r[1].result, 'loss');
    assert.equal(r[1].color, 'b');
    assert.equal(r[1].timeControl, null, 'no match record: no time control invented');
    assert.equal(r[1].moves, null);
    assert.equal(r[1].opponent.name, null);
  });

  await t('a private opponent is not named', () => {
    const r = build({ privateOpponents: new Set(['opp_uid_1']) }).competitive!.recent;
    assert.equal(r[0].opponent.name, 'Private player');
    assert.equal(r[0].opponent.uid, '');
    assert.equal(r[1].opponent.uid, 'opp_uid_2', 'public opponents unchanged');
    const json = JSON.stringify(build({ privateOpponents: new Set(['opp_uid_1']) }));
    assert.ok(!json.includes('Opp One') && !json.includes('opp_uid_1'));
    assert.equal(build({ privateOpponents: new Set(['opp_uid_1']), viewer: { uid: 'opp_uid_1', staff: false } }).competitive!.recent[0].opponent.uid, 'opp_uid_1', 'the opponent sees their own name');
  });

  await t('a game that does not involve the player is dropped', () => {
    assert.equal(gameFor('player_uid_1', rated[2], null), null);
  });

  await t('private profile: hidden from others, visible to the player and staff', () => {
    const doc = { ...player, isPublic: false };
    const other = build({ doc });
    assert.equal(other.private, true);
    assert.equal(other.details, undefined);
    assert.equal(other.competitive, undefined);
    assert.ok(build({ doc, viewer: { uid: 'player_uid_1', staff: false } }).competitive);
    assert.ok(build({ doc, viewer: { uid: 'mod_uid_123', staff: true } }).competitive);
  });

  await t('owner: Founder identity, numbers exempt (never a fake rating)', () => {
    const v = build({ privileged: 'founder', doc: { ...player, elo: 999999, gamesPlayed: 999999, wins: 999999 } });
    assert.equal(v.identity.id, 'founder');
    assert.equal(v.identity.staff, true);
    assert.equal(v.competitive?.exempt, true);
    assert.equal(v.competitive?.rating, null);
    assert.equal(v.competitive?.games, 0);
    assert.equal(v.competitive?.winRate, null);
    assert.equal(v.competitive?.peakVerified, null);
  });

  await t('identities: designer, staff roles, guest and levels', () => {
    const id = (o: Partial<Parameters<typeof identityOf>[0]>) => identityOf({ privileged: null, staffRole: null, isGuest: false, games: 0, rating: 800, ...o }).id;
    assert.equal(id({ privileged: 'sky' }), 'designer');
    assert.equal(id({ staffRole: 'developer' }), 'developer');
    assert.equal(id({ staffRole: 'admin' }), 'administrator');
    assert.equal(id({ staffRole: 'moderator' }), 'moderator');
    assert.equal(id({ isGuest: true }), 'guest');
    assert.equal(id({ games: 3 }), 'beginner');
    assert.equal(id({ games: 10 }), 'regular');
    assert.equal(id({ games: 100 }), 'experienced');
    assert.equal(id({ games: 30, rating: 1800 }), 'expert');
    assert.equal(id({ games: 5, rating: 2400 }), 'beginner', 'no level from rating alone');
  });

  await t('presence: online only when recent; nothing else exposed', () => {
    assert.equal(onlineOf({ status: 'online', lastSeen: new Date(NOW - 60_000).toISOString() }, NOW), true);
    assert.equal(onlineOf({ status: 'online', lastSeen: new Date(NOW - 3_600_000).toISOString() }, NOW), false);
    assert.equal(onlineOf({ status: 'offline' }, NOW), false);
    assert.equal(onlineOf(undefined, NOW), null);
  });

  await t('unsafe avatar URLs are dropped', () => {
    assert.equal(build({ doc: { ...player, photoURL: 'javascript:alert(1)' } }).avatar, null);
    assert.equal(build({ doc: { ...player, photoURL: 'http://insecure.example/a.png' } }).avatar, null);
  });

  await t('unsaved side (frozen account) shows no rating change', () => {
    const g = gameFor('player_uid_1', { id: 'g9', white: { uid: 'player_uid_1', saved: false, ratingDelta: 0, newRating: 999999 }, black: { uid: 'o_uid_123' }, winner: 'b' }, null)!;
    assert.equal(g.ratingChange, null);
    assert.equal(g.ratingAfter, null);
  });

  // Loader with a fake database.
  const docs: Record<string, Record<string, unknown>> = {
    'users/player_uid_1': player,
    'usernames/ana': { uid: 'player_uid_1' },
    'staff/player_uid_1': { role: 'moderator' },
  };
  let reads = 0;
  let orderedRefused = 0;
  const db: ProfileDb = {
    doc: (path) => ({ get: async () => { reads++; const d = docs[path]; return { id: path.split('/').pop()!, exists: !!d, data: () => d }; } }),
    collection: () => {
      // Like Firestore, every call returns a new query.
      const make = (filters: [string, unknown][], ordered: boolean): any => ({
        where: (f: string, _op: '==', v: unknown) => make([...filters, [f, v]], ordered),
        orderBy: () => make(filters, true),
        limit: () => make(filters, ordered),
        async get() {
          reads++;
          if (ordered) { orderedRefused++; throw new Error('FAILED_PRECONDITION: index'); }
          return { docs: rated.filter(g => filters.every(([f, v]) => (g as any)[f.split('.')[0]]?.uid === v)).map(g => ({ id: g.id, exists: true, data: () => ({ ...g }) })) };
        },
      });
      return make([], false);
    },
  };
  let clock = NOW;
  const loader = publicProfileLoader({ db, privilegedOf: async () => null, now: () => clock });

  await t('loader: by username, staff role from the staff doc, index fallback', async () => {
    const r = await loader.load('@ana', viewer);
    assert.equal(r.status, 200);
    const body = r.body as ReturnType<typeof buildPublicProfile>;
    assert.equal(body.uid, 'player_uid_1');
    assert.equal(body.identity.id, 'moderator');
    assert.equal(body.competitive?.recent.length, 2);
    assert.ok(orderedRefused > 0, 'ordered query tried first');
  });

  await t('loader: cached for two minutes', async () => {
    const before = reads;
    await loader.load('player_uid_1', viewer);
    assert.equal(reads, before, 'no reads while cached');
    clock += 121_000;
    await loader.load('player_uid_1', viewer);
    assert.ok(reads > before, 'reads again after the cache expires');
  });

  await t('loader: bad ids and unknown players', async () => {
    assert.equal((await loader.load('../users/x', viewer)).status, 400);
    assert.equal((await loader.load('@no', viewer)).status, 404);
    assert.equal((await loader.load('@nobody_here', viewer)).status, 404);
    assert.equal((await loader.load('missing_uid_1', viewer)).status, 404);
  });

  console.log(`publicProfile: ${passed} passed`);
})().catch((e) => { console.error(e); process.exit(1); });
