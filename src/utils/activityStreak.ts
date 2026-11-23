/**
 * The activity streak: consecutive days on which the player did something
 * chess-related. Any finished game, a solved daily puzzle or a game review
 * counts. A missed day is forgiven once per rolling seven days ("a grace
 * day"), so one busy week does not end a streak. Pure functions over day keys
 * (YYYY-MM-DD, local calendar days); no storage and no React.
 */

export const GRACE_WINDOW_DAYS = 7;

const DAY_MS = 86400000;

/** Local calendar day key for a timestamp. */
export const dayKeyOf = (time: number): string => {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A day key moved by `delta` days. Uses UTC noon so daylight-saving changes cannot skip or repeat a day. */
export const shiftDay = (key: string, delta: number): string => {
  const [y, m, d] = key.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d, 12) + delta * DAY_MS;
  const x = new Date(t);
  return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}-${String(x.getUTCDate()).padStart(2, '0')}`;
};

/** Whole days from `a` to `b` (b - a). */
export const daysBetween = (a: string, b: string): number => {
  const ms = (k: string) => {
    const [y, m, d] = k.split('-').map(Number);
    return Date.UTC(y, m - 1, d, 12);
  };
  return Math.round((ms(b) - ms(a)) / DAY_MS);
};

export interface ActivityStreak {
  /** Days in the current streak, counting forgiven days. 0 when there is no streak. */
  length: number;
  /** Whether the player has been active today. */
  activeToday: boolean;
  /** The forgiven day inside the streak, if one was used. */
  graceDay: string | null;
  /** True when a grace day is available to be used if the player misses a day. */
  graceAvailable: boolean;
  /** Days still left to keep the streak alive today (0 once active today, or when the streak has ended). */
  daysToKeep: number;
}

/**
 * Works backward from today. Today is allowed to be empty without breaking the
 * streak (the day is not over yet). Every other empty day is a miss: it is
 * forgiven when no other grace day was used within the previous seven days,
 * otherwise the streak ends there.
 */
export function computeActivityStreak(activeDays: Iterable<string>, today: string): ActivityStreak {
  const active = new Set(activeDays);
  const activeToday = active.has(today);

  let length = 0;
  let newestGrace: string | null = null; // the grace day closest to today, if any
  let lastGrace: string | null = null; // the grace day walked over most recently (the next older one)
  // Today may be empty without breaking the streak: the day is not over yet
  let cursor = activeToday ? today : shiftDay(today, -1);

  const LIMIT = 3660; // ten years of days; keeps the loop finite
  for (let i = 0; i < LIMIT; i++) {
    if (active.has(cursor)) {
      length++;
    } else {
      // A miss is forgiven only when it sits between two active days (a single gap),
      // and only when no other grace day is within the previous seven days
      const singleGap = active.has(shiftDay(cursor, -1));
      const spaced = lastGrace === null || daysBetween(cursor, lastGrace) >= GRACE_WINDOW_DAYS;
      if (!singleGap || !spaced) break;
      lastGrace = cursor;
      if (newestGrace === null) newestGrace = cursor;
      length++;
    }
    cursor = shiftDay(cursor, -1);
  }

  // A grace day is available for the next miss unless one was used within the last seven days
  const graceAvailable = newestGrace === null || daysBetween(newestGrace, today) >= GRACE_WINDOW_DAYS;

  return {
    length,
    activeToday,
    graceDay: newestGrace,
    graceAvailable,
    daysToKeep: activeToday ? 0 : length > 0 ? 1 : 0,
  };
}

/** The day keys on which the player was active, from game logs and solved daily puzzles. */
export function activeDaysFrom(gameDates: Iterable<string | number>, solvedPuzzleDays: Iterable<string> = []): Set<string> {
  const days = new Set<string>();
  for (const g of gameDates) {
    const t = typeof g === 'number' ? g : new Date(g).getTime();
    if (!Number.isNaN(t)) days.add(dayKeyOf(t));
  }
  for (const d of solvedPuzzleDays) if (d) days.add(d);
  return days;
}
