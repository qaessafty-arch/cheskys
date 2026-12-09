import { collection, query, orderBy, limit, getDocs, where, getCountFromServer } from 'firebase/firestore';
import { db } from '../utils/firebase';
import { INFINITE_STAT } from '../config/privilegedAccounts';
import { apiV2, pgGamesEnabled } from './pgApi';

// Real leaderboard rows built from `users` documents. Nothing here is generated:
// a player appears only if their profile exists in Firestore, with the stats it holds.

export type LeaderboardSort = 'elo' | 'respect';

export interface RankedPlayer {
  uid: string;
  displayName: string;
  username: string;
  photoURL: string;
  avatar: string;
  country: string;
  flag: string;
  elo: number;
  respectPoints: number;
  wins: number;
  losses: number;
  draws: number;
  gamesPlayed: number;
  executions: number;
  mercies: number;
  winRate: number;
  streak: number;
  streakType: 'win' | 'loss';
  rank: number;
  title: string;
  honorRank?: string;
  role?: string;
  isCurrentUser?: boolean;
  /** The owner or Sky account, pinned to the top with infinite stats. */
  pinned?: 'owner' | 'sky';
  /** A founder's throne, 1 or 2. */
  throneSeat?: number;
}

const finite = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

export const ratingField = (mode: string = 'blitz') =>
  mode === 'blitz' ? 'elo' : `elo${mode.charAt(0).toUpperCase()}${mode.slice(1)}`;

const sortField = (sortBy: LeaderboardSort) => (sortBy === 'elo' ? 'elo' : 'respectPoints');

/**
 * Converts a user document to a row, or null when it cannot be ranked honestly:
 * private profiles, and placeholder values such as '∞' that are not real ratings.
 */
export function toRankedPlayer(uid: string, d: any, mode: string = 'blitz'): RankedPlayer | null {
  // Seeded demo players (DatabaseView) use readable ids like gm_*; real Firebase uids never do.
  if (!d || d.isPublic === false || d.isGuest || d.isSample || uid.startsWith('gm_')) return null;
  const elo = finite(d[ratingField(mode)]) ?? finite(d.elo);
  const respectPoints = finite(d.respectPoints);
  if (elo === null || respectPoints === null) return null;

  const wins = finite(d.wins) ?? 0;
  const draws = finite(d.draws) ?? 0;
  const gamesPlayed = Math.max(finite(d.gamesPlayed) ?? 0, wins + draws);
  // Older profiles never stored losses; every game that was not a win or draw was one.
  const losses = finite(d.losses) ?? Math.max(0, gamesPlayed - wins - draws);
  const decided = wins + losses + draws;
  const streak = finite(d.streak) ?? 0;

  return {
    uid,
    displayName: d.displayName || d.username || 'Player',
    username: d.username || '',
    photoURL: d.photoURL || '',
    avatar: d.photoURL || '',
    country: d.country || '',
    flag: d.flag || '',
    elo,
    respectPoints,
    wins,
    losses,
    draws,
    gamesPlayed,
    executions: finite(d.executions) ?? 0,
    mercies: finite(d.merciesGranted) ?? 0,
    winRate: decided > 0 ? Math.round((wins / decided) * 100) : 0,
    streak,
    streakType: d.streakType === 'loss' ? 'loss' : 'win',
    rank: 0,
    title: d.title || '',
    honorRank: d.honorRank || undefined,
    role: d.role || undefined,
  };
}

export const SKY_ROW_UID = 'sky_celestial_account_uid';
const OWNER_ROW_UID = 'developer_qayssafty_uid';
/** The Sky profile's badge number; with its role, it tells the real Sky profile apart. */
const SKY_BADGE_NUMBER = 999;
/** Two founders, two thrones. */
export const THRONE_COUNT = 2;

function pinnedRow(uid: string, d: any, kind: 'owner' | 'sky'): RankedPlayer {
  const sky = kind === 'sky';
  const seat = finite(d.throneSeat);
  return {
    uid,
    displayName: sky ? 'sky' : (d.displayName || d.username || 'q.brz'),
    username: sky ? 'sky' : (d.username || ''),
    photoURL: d.photoURL || (sky ? '/images/celestial-avatar.png' : ''),
    avatar: d.photoURL || (sky ? '/images/celestial-avatar.png' : ''),
    country: d.country || 'Kurdistan',
    flag: sky ? '🦋' : (d.flag || '👑'),
    elo: INFINITE_STAT,
    respectPoints: INFINITE_STAT,
    wins: INFINITE_STAT,
    losses: 0,
    draws: 0,
    gamesPlayed: INFINITE_STAT,
    executions: INFINITE_STAT,
    mercies: INFINITE_STAT,
    winRate: 100,
    streak: 0,
    streakType: 'win',
    rank: 0,
    title: sky ? 'CELESTIAL' : 'OWNER',
    honorRank: sky ? 'CELESTIAL IMMORTAL 🦋' : 'SUPREME OWNER & CREATOR 👑',
    role: sky ? 'grandmaster' : 'owner',
    pinned: kind,
    ...(sky ? {} : { throneSeat: seat !== null && seat > 0 ? seat : undefined }),
  };
}

/**
 * Splits profiles into the founders' thrones and the Sky entry. A founder is a profile
 * whose role is 'owner' and Sky the 'grandmaster' profile with Sky's badge number: players
 * cannot set either field on themselves (firestore.rules keepsPrivilegedFields), so nobody
 * can climb onto a throne. Thrones are ordered by seat, at most THRONE_COUNT of them.
 */
export function pickPinned(docs: { id: string; data: any }[]): { owners: RankedPlayer[]; sky: RankedPlayer[] } {
  const owners: RankedPlayer[] = [];
  const sky: RankedPlayer[] = [];
  for (const { id, data } of docs) {
    if (!data) continue;
    if (data.role === 'owner') owners.push(pinnedRow(id, data, 'owner'));
    else if (data.role === 'grandmaster' && (data.badgeNumber === SKY_BADGE_NUMBER || id === SKY_ROW_UID)) {
      sky.push(pinnedRow(id, data, 'sky'));
    }
  }
  const seatOf = (r: RankedPlayer) => r.throneSeat ?? THRONE_COUNT + 1;
  owners.sort((a, b) => seatOf(a) - seatOf(b) || a.uid.localeCompare(b.uid));
  // The Sky account itself first; the older seeded Sky profile only when no account has taken the role.
  sky.sort((a, b) => Number(a.uid === SKY_ROW_UID) - Number(b.uid === SKY_ROW_UID));
  return {
    owners: owners.slice(0, THRONE_COUNT).map((row, i) => ({ ...row, throneSeat: i + 1 })),
    sky: sky.slice(0, 1),
  };
}

/**
 * The founders for the thrones and Sky for the top of the boards: their profiles when
 * the board can read them, otherwise the built-in q.brz and sky entries.
 */
// Each board read costs one Firestore read per profile, so a result is reused for a few
// minutes: reopening the leaderboard or switching back to a mode does not read it again.
const BOARD_TTL_MS = 3 * 60_000;
const boardCache = new Map<string, { at: number; value: Promise<unknown> }>();
function cachedRead<T>(key: string, read: () => Promise<T>): Promise<T> {
  const hit = boardCache.get(key);
  if (hit && Date.now() - hit.at < BOARD_TTL_MS) return hit.value as Promise<T>;
  const value = read();
  boardCache.set(key, { at: Date.now(), value });
  value.catch(() => { if (boardCache.get(key)?.value === value) boardCache.delete(key); });
  return value;
}

export function fetchPinnedPlayers(): Promise<{ owners: RankedPlayer[]; sky: RankedPlayer[] }> {
  return cachedRead('pinned', readPinnedPlayers);
}

async function readPinnedPlayers(): Promise<{ owners: RankedPlayer[]; sky: RankedPlayer[] }> {
  let owners: RankedPlayer[] = [];
  let sky: RankedPlayer[] = [];
  try {
    const snap = await getDocs(query(collection(db, 'users'), where('role', 'in', ['owner', 'grandmaster'])));
    ({ owners, sky } = pickPinned(snap.docs.map(d => ({ id: d.id, data: d.data() }))));
  } catch {
    // Unreadable (signed out or offline): the built-in entries below still show.
  }
  if (owners.length === 0) owners = [{ ...pinnedRow(OWNER_ROW_UID, { displayName: 'q.brz', username: 'q.brz' }, 'owner'), throneSeat: 1 }];
  if (sky.length === 0) sky = [pinnedRow(SKY_ROW_UID, {}, 'sky')];
  return { owners, sky };
}

/**
 * Orders a board: the founders on their thrones first (rank 0, shown as a crown, not a
 * number), then Sky and the players, ranked 1..n.
 */
export function arrangeBoard(
  rows: RankedPlayer[],
  owners: RankedPlayer[],
  sky: RankedPlayer[],
  max: number,
  currentUid?: string
): RankedPlayer[] {
  const pinnedIds = new Set([...owners, ...sky].map(p => p.uid));
  const ranked = [...sky, ...rows.filter(r => !pinnedIds.has(r.uid))]
    .slice(0, Math.max(0, max - owners.length))
    .map((row, i) => ({ ...row, rank: i + 1 }));
  return [...owners.map(o => ({ ...o, rank: 0 })), ...ranked]
    .map(row => ({ ...row, isCurrentUser: !!currentUid && row.uid === currentUid }));
}

/**
 * Top players from Postgres (with games on Postgres) or straight from Firestore. Rating boards only list players who have
 * finished at least one game, so untouched starting ratings do not fill the table.
 */
export function fetchRankedPlayers(
  sortBy: LeaderboardSort = 'elo',
  max: number = 200,
  currentUid?: string,
  mode: string = 'blitz'
): Promise<RankedPlayer[]> {
  return cachedRead(`ranked:${sortBy}:${max}:${currentUid ?? ''}:${mode}`, () => readRankedPlayers(sortBy, max, currentUid, mode));
}

async function readRankedPlayers(
  sortBy: LeaderboardSort,
  max: number,
  currentUid: string | undefined,
  mode: string
): Promise<RankedPlayer[]> {
  if (pgGamesEnabled()) {
    // Postgres keeps one rating for every mode and already leaves out private, guest and sample players.
    const list = await apiV2<Record<string, any>[]>('GET', `/leaderboard?sort=${sortBy}&limit=${Math.min(max + 20, 220)}`);
    const rows = list.map((d) => toRankedPlayer(String(d.uid), d, mode)).filter((r): r is RankedPlayer => !!r);
    const { owners, sky } = await fetchPinnedPlayers();
    return arrangeBoard(rows, owners, sky, max, currentUid);
  }
  const field = sortBy === 'elo' ? ratingField(mode) : sortField(sortBy);
  // Over-fetch a little: placeholder or private profiles are dropped after the read.
  const snap = await getDocs(query(collection(db, 'users'), orderBy(field, 'desc'), limit(max + 20)));
  const rows: RankedPlayer[] = [];
  snap.forEach(docSnap => {
    const row = toRankedPlayer(docSnap.id, docSnap.data(), mode);
    if (!row) return;
    if (sortBy === 'elo' && row.gamesPlayed === 0) return;
    rows.push(row);
  });
  rows.sort((a, b) => (sortBy === 'elo' ? b.elo - a.elo : b.respectPoints - a.respectPoints));
  const { owners, sky } = await fetchPinnedPlayers();
  return arrangeBoard(rows, owners, sky, max, currentUid);
}

/**
 * 1-based position of a score on the board, counted on the server so it is correct
 * for players outside the fetched top list. Ties share the better position.
 */
export async function fetchRankForScore(sortBy: LeaderboardSort, score: number, mode: string = 'blitz'): Promise<number | null> {
  try {
    if (pgGamesEnabled()) {
      const { rank } = await apiV2<{ rank: number }>('GET', `/leaderboard/rank?sort=${sortBy}&score=${encodeURIComponent(String(score))}`);
      return rank;
    }
    const field = sortBy === 'elo' ? ratingField(mode) : sortField(sortBy);
    const ahead = await getCountFromServer(query(collection(db, 'users'), where(field, '>', score)));
    return ahead.data().count + 1;
  } catch {
    return null;
  }
}
