import { isAvatarPath } from './avatarImage';
/**
 * Public profiles, read on the server.
 *
 * A profile someone else looks at is built here, never from what the player's own browser wrote:
 * the numbers come from the profile fields only this server changes (rating, W/D/L, respect) and
 * the recent games from `rated_games`, which only the rating writer creates. Fields are copied
 * through an allowlist, so an email, a restriction or a staff note on the document can never leak.
 *
 * The identity (Founder, Designer, Developer, Administrator, level) is worked out here too. It is a
 * label only: nothing reads it to decide what anyone may do.
 */

export type IdentityId =
  | 'founder' | 'designer' | 'developer' | 'administrator' | 'moderator'
  | 'guest' | 'beginner' | 'regular' | 'experienced' | 'expert';

export interface Identity {
  id: IdentityId;
  label: string;
  /** Staff identities: their numbers are not competitive and are shown as exempt. */
  staff: boolean;
}

export type Privileged = 'founder' | 'sky' | null;
export type StaffRole = 'developer' | 'admin' | 'moderator' | null;

/** Levels need real games: no level from a rating alone. */
export const LEVELS = { regularGames: 10, experiencedGames: 100, expertRating: 1800, expertGames: 30 } as const;

const IDENTITY_LABEL: Record<IdentityId, string> = {
  founder: 'Founder', designer: 'Designer', developer: 'Developer', administrator: 'Administrator',
  moderator: 'Moderator', guest: 'Guest', beginner: 'Beginner', regular: 'Regular',
  experienced: 'Experienced', expert: 'Expert',
};

const ident = (id: IdentityId, staff: boolean): Identity => ({ id, label: IDENTITY_LABEL[id], staff });

export function identityOf(a: { privileged: Privileged; staffRole: StaffRole; isGuest: boolean; games: number; rating: number }): Identity {
  if (a.privileged === 'founder') return ident('founder', true);
  if (a.privileged === 'sky') return ident('designer', true);
  if (a.staffRole === 'developer') return ident('developer', true);
  if (a.staffRole === 'admin') return ident('administrator', true);
  if (a.staffRole === 'moderator') return ident('moderator', true);
  if (a.isGuest) return ident('guest', false);
  if (a.games >= LEVELS.expertGames && a.rating >= LEVELS.expertRating) return ident('expert', false);
  if (a.games >= LEVELS.experiencedGames) return ident('experienced', false);
  if (a.games >= LEVELS.regularGames) return ident('regular', false);
  return ident('beginner', false);
}

const str = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
const count = (v: unknown): number => Math.max(0, int(v) ?? 0);

/** A date from a Firestore timestamp, an ISO string or epoch ms; null when there is none. */
export function isoOf(v: unknown): string | null {
  let ms: number | null = null;
  if (v && typeof v === 'object') {
    const t = v as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof t.toMillis === 'function') ms = t.toMillis();
    else if (typeof t.seconds === 'number') ms = t.seconds * 1000;
    else if (typeof t._seconds === 'number') ms = t._seconds * 1000;
  } else if (typeof v === 'string' || typeof v === 'number') {
    ms = new Date(v).getTime();
  }
  return ms !== null && Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** Only https avatars, or a known in-app path; anything else is dropped. */
const safeImage = (v: unknown): string | null => {
  const s = str(v, 2000);
  if (!s) return null;
  if (/^https:\/\//i.test(s) || /^\/[\w\-./]+$/.test(s) || isAvatarPath(s)) return s;
  return null;
};

export interface PublicGame {
  id: string;
  /** Opponent as stored by the server: uid and their public name, when still known. */
  opponent: { uid: string; name: string | null; avatar: string | null; isBot: false };
  color: 'w' | 'b';
  result: 'win' | 'loss' | 'draw';
  ending: string | null;
  ratingChange: number | null;
  ratingAfter: number | null;
  /** From the match record when it still exists; null otherwise, never guessed. */
  timeControl: string | null;
  moves: number | null;
  pgn: string | null;
  date: string | null;
}

export interface PublicProfileView {
  uid: string;
  private: boolean;
  displayName: string;
  username: string | null;
  avatar: string | null;
  identity: Identity;
  /** Present only when the profile is visible to this viewer. */
  details?: {
    country: string | null;
    flag: string | null;
    bio: string | null;
    bannerId: string | null;
    joined: string | null;
    online: boolean | null;
    honorRank: string | null;
    title: string | null;
  };
  competitive?: {
    /** True for staff accounts: their numbers are fixed and never count as a rating. */
    exempt: boolean;
    rating: number | null;
    games: number;
    wins: number;
    losses: number;
    draws: number;
    winRate: number | null;
    respect: number | null;
    /** Highest "rating after" in the verified games below; null without any. */
    peakVerified: number | null;
    /** Server-verified online games, newest first. */
    recent: PublicGame[];
  };
}

// Same window as the friends list (src/services/friendService.ts): two missed 3-minute check-ins.
const ONLINE_WINDOW_MS = 420_000;

/** Presence only as online or not: no match id, no timestamps. */
export function onlineOf(presence: unknown, now: number): boolean | null {
  if (!presence || typeof presence !== 'object') return null;
  const p = presence as { status?: unknown; lastSeen?: unknown };
  if (p.status === 'offline') return false;
  if (p.status !== 'online' && p.status !== 'in-game') return null;
  const seen = isoOf(p.lastSeen);
  if (!seen) return null;
  return now - new Date(seen).getTime() <= ONLINE_WINDOW_MS;
}

export interface RatedSide { uid?: unknown; ratingDelta?: unknown; newRating?: unknown; saved?: unknown }
export interface RatedDoc { id: string; white?: RatedSide; black?: RatedSide; winner?: unknown; ending?: unknown; savedAt?: unknown }
export interface MatchDoc {
  pgn?: unknown;
  moveCount?: unknown;
  timeControl?: unknown;
  whitePlayer?: { name?: unknown; displayName?: unknown; photoURL?: unknown };
  blackPlayer?: { name?: unknown; displayName?: unknown; photoURL?: unknown };
}

const tcLabel = (tc: unknown): string | null => {
  if (typeof tc === 'string') return str(tc, 40);
  if (tc && typeof tc === 'object') {
    const t = tc as { name?: unknown; initialSeconds?: unknown; incrementSeconds?: unknown };
    const named = str(t.name, 40);
    if (named) return named;
    const initial = int(t.initialSeconds);
    if (initial !== null) return `${Math.round(initial / 60)}+${int(t.incrementSeconds) ?? 0}`;
  }
  return null;
};

const plyCount = (pgn: string): number => {
  const body = pgn.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\d+\.(\.\.)?/g, ' ');
  return body.split(/\s+/).filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).length;
};

/** One rated game from this player's side. Null when the record does not involve them.
 *  A private opponent is shown as "Private player", without their name, picture or id. */
export function gameFor(uid: string, g: RatedDoc, m: MatchDoc | null, opponentPrivate = false): PublicGame | null {
  const wUid = typeof g.white?.uid === 'string' ? g.white.uid : '';
  const bUid = typeof g.black?.uid === 'string' ? g.black.uid : '';
  const color: 'w' | 'b' | null = wUid === uid ? 'w' : bUid === uid ? 'b' : null;
  if (!color) return null;
  const me = color === 'w' ? g.white! : g.black!;
  const oppUid = color === 'w' ? bUid : wUid;
  const oppSeat = m ? (color === 'w' ? m.blackPlayer : m.whitePlayer) : undefined;
  const winner = g.winner;
  const result: PublicGame['result'] = winner === 'draw' ? 'draw' : winner === color ? 'win' : 'loss';
  const pgn = m ? str(m.pgn, 20000) : null;
  return {
    id: g.id,
    opponent: opponentPrivate
      ? { uid: '', name: 'Private player', avatar: null, isBot: false }
      : { uid: oppUid, name: str(oppSeat?.displayName, 60) ?? str(oppSeat?.name, 60), avatar: safeImage(oppSeat?.photoURL), isBot: false },
    color,
    result,
    ending: str(g.ending, 40),
    ratingChange: me.saved === false ? null : int(me.ratingDelta),
    ratingAfter: me.saved === false ? null : int(me.newRating),
    timeControl: m ? tcLabel(m.timeControl) : null,
    moves: m && int(m.moveCount) !== null ? Math.ceil((int(m.moveCount) as number) / 2) : pgn ? Math.ceil(plyCount(pgn) / 2) : null,
    pgn,
    date: isoOf(g.savedAt),
  };
}

export interface ProfileInputs {
  uid: string;
  doc: Record<string, unknown>;
  privileged: Privileged;
  staffRole: StaffRole;
  rated: RatedDoc[];
  matches: Map<string, MatchDoc>;
  /** Opponents whose own profile is private (their names are not shown). */
  privateOpponents?: Set<string>;
  /** The viewer: the player themself and staff see a private profile in full. */
  viewer: { uid: string | null; staff: boolean };
  now: number;
  recentLimit?: number;
}

export function buildPublicProfile(p: ProfileInputs): PublicProfileView {
  const d = p.doc;
  const isGuest = d.isGuest === true || p.uid.startsWith('guest_');
  const games = count(d.gamesPlayed);
  const rating = int(d.elo);
  const identity = identityOf({ privileged: p.privileged, staffRole: p.staffRole, isGuest, games, rating: rating ?? 0 });
  const displayName = str(d.displayName, 60) ?? (isGuest ? 'Guest' : 'Player');
  const base = { uid: p.uid, displayName, username: str(d.username, 30), avatar: safeImage(d.photoURL), identity };
  const self = !!p.viewer.uid && p.viewer.uid === p.uid;
  const hidden = d.isPublic === false && !self && !p.viewer.staff;
  if (hidden) return { ...base, private: true };

  const recent = p.rated
    .map(g => {
      const opp = g.white?.uid === p.uid ? g.black?.uid : g.white?.uid;
      // The viewer's own games always show their own name.
      const hide = typeof opp === 'string' && opp !== p.viewer.uid && !!p.privateOpponents?.has(opp) && !p.viewer.staff;
      return gameFor(p.uid, g, p.matches.get(g.id) ?? null, hide);
    })
    .filter((g): g is PublicGame => !!g)
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
    .slice(0, p.recentLimit ?? RECENT);
  const afters = recent.map(g => g.ratingAfter).filter((n): n is number => n !== null);
  const wins = count(d.wins), losses = count(d.losses), draws = count(d.draws);
  const exempt = identity.staff;
  const decided = wins + losses + draws;
  const title = str(d.title, 4);

  return {
    ...base,
    private: d.isPublic === false,
    details: {
      country: str(d.country, 60),
      flag: str(d.flag, 16),
      bio: str(d.customStatus, 160),
      bannerId: str(d.bannerId, 40),
      joined: isoOf(d.createdAt),
      online: onlineOf(d.presence, p.now),
      honorRank: str(d.honorRank, 40),
      title: title && ['GM', 'IM', 'FM', 'NM'].includes(title) ? title : null,
    },
    competitive: {
      exempt,
      rating: exempt ? null : rating,
      games: exempt ? 0 : games,
      wins: exempt ? 0 : wins,
      losses: exempt ? 0 : losses,
      draws: exempt ? 0 : draws,
      winRate: exempt || decided === 0 ? null : Math.round((wins / decided) * 100),
      respect: exempt ? null : int(d.respectPoints),
      peakVerified: exempt || afters.length === 0 ? null : Math.max(...afters),
      recent,
    },
  };
}

/* ------------------------------------------------------------------------------------------ *
 * Loading from Firestore (Admin SDK). Kept to a small, typed surface so tests can fake it.    *
 * ------------------------------------------------------------------------------------------ */

interface Snap { id: string; exists: boolean; data(): Record<string, unknown> | undefined }
interface QuerySnap { docs: Snap[] }
interface Query { where(f: string, op: '==', v: unknown): Query; orderBy(f: string, dir: 'desc'): Query; limit(n: number): Query; get(): Promise<QuerySnap> }
export interface ProfileDb {
  doc(path: string): { get(): Promise<Snap> };
  collection(path: string): Query;
}

export interface ProfileLoaderDeps {
  db: ProfileDb;
  /** Founder / Sky from the account's verified email, on the server. */
  privilegedOf: (uid: string) => Promise<Privileged>;
  now?: () => number;
  cacheMs?: number;
}

const UID = /^[A-Za-z0-9_-]{6,128}$/;
const USERNAME = /^[a-z0-9_]{3,20}$/;
const PER_SIDE = 12;
const RECENT = 12;

export type LoadResult = { status: 200; body: PublicProfileView } | { status: 400 | 404; body: { error: string } };

export function publicProfileLoader(deps: ProfileLoaderDeps) {
  const now = deps.now ?? Date.now;
  const cacheMs = deps.cacheMs ?? 120_000;
  // Cached per player: the raw reads, not the view, since the view depends on who is looking.
  const cache = new Map<string, { at: number; raw: Omit<ProfileInputs, 'viewer' | 'now'> | null }>();

  const ratedFor = async (uid: string, side: 'white' | 'black'): Promise<RatedDoc[]> => {
    const q = deps.db.collection('rated_games').where(`${side}.uid`, '==', uid);
    let snap: QuerySnap;
    try {
      snap = await q.orderBy('savedAt', 'desc').limit(PER_SIDE).get();
    } catch {
      // Without the composite index the ordered query is refused; an unordered page still shows
      // real games, sorted by date below.
      snap = await q.limit(PER_SIDE).get();
    }
    return snap.docs.map(d => ({ id: d.id, ...(d.data() ?? {}) }) as RatedDoc);
  };

  const readRaw = async (uid: string) => {
    const hit = cache.get(uid);
    if (hit && now() - hit.at < cacheMs) return hit.raw;
    const user = await deps.db.doc(`users/${uid}`).get();
    if (!user.exists) { cache.set(uid, { at: now(), raw: null }); return null; }
    const [privileged, staff, white, black] = await Promise.all([
      deps.privilegedOf(uid).catch(() => null),
      deps.db.doc(`staff/${uid}`).get().catch(() => null),
      ratedFor(uid, 'white').catch(() => [] as RatedDoc[]),
      ratedFor(uid, 'black').catch(() => [] as RatedDoc[]),
    ]);
    const rated = [...white, ...black]
      .sort((a, b) => (isoOf(b.savedAt) ?? '').localeCompare(isoOf(a.savedAt) ?? ''))
      .slice(0, RECENT);
    const oppUids = [...new Set(rated.map(g => (g.white?.uid === uid ? g.black?.uid : g.white?.uid)).filter((u): u is string => typeof u === 'string' && UID.test(u)))];
    const [matchSnaps, oppSnaps] = await Promise.all([
      Promise.all(rated.map(g => deps.db.doc(`online_matches/${g.id}`).get().catch(() => null))),
      Promise.all(oppUids.map(u => deps.db.doc(`users/${u}`).get().catch(() => null))),
    ]);
    const matches = new Map<string, MatchDoc>();
    matchSnaps.forEach((s, i) => { if (s?.exists) matches.set(rated[i].id, (s.data() ?? {}) as MatchDoc); });
    const privateOpponents = new Set<string>();
    oppSnaps.forEach((s, i) => { if (s?.exists && s.data()?.isPublic === false) privateOpponents.add(oppUids[i]); });
    const role = staff?.exists ? staff.data()?.role : null;
    const staffRole: StaffRole = role === 'developer' || role === 'admin' || role === 'moderator' ? role : null;
    const raw = { uid, doc: user.data() ?? {}, privileged, staffRole, rated, matches, privateOpponents };
    cache.set(uid, { at: now(), raw });
    if (cache.size > 500) cache.delete(cache.keys().next().value as string);
    return raw;
  };

  const resolveUid = async (key: string): Promise<string | null> => {
    if (key.startsWith('@')) {
      const name = key.slice(1).toLowerCase();
      if (!USERNAME.test(name)) return null;
      const s = await deps.db.doc(`usernames/${name}`).get();
      const uid = s.exists ? s.data()?.uid : null;
      return typeof uid === 'string' && UID.test(uid) ? uid : null;
    }
    return UID.test(key) ? key : null;
  };

  return {
    async load(key: string, viewer: { uid: string | null; staff: boolean }): Promise<LoadResult> {
      if (typeof key !== 'string' || key.length > 130) return { status: 400, body: { error: 'Invalid profile id.' } };
      const uid = await resolveUid(key);
      if (!uid) return { status: key.startsWith('@') ? 404 : 400, body: { error: key.startsWith('@') ? 'No player with that username.' : 'Invalid profile id.' } };
      const raw = await readRaw(uid);
      if (!raw) return { status: 404, body: { error: 'Player not found.' } };
      return { status: 200, body: buildPublicProfile({ ...raw, viewer, now: now() }) };
    },
    /** Drops a cached profile, e.g. after the player edits it. */
    forget(uid: string) { cache.delete(uid); },
  };
}
