import type { MatchLogRecord } from '../../types/chess';
import { isGameLog, outcomeOf, type Outcome } from '../../utils/profileStats';

/** The four numbers shown under "Your stats". */
export interface StatCounts { games: number; wins: number; losses: number; draws: number }

/**
 * Totals for the stats strip. The account's own counters are the authority (they
 * are kept by the server for signed-in players). They are only replaced when the
 * account has no counters at all, e.g. a fresh guest profile.
 */
export function accountCounts(profile: { gamesPlayed?: unknown; wins?: unknown; losses?: unknown; draws?: unknown } | null | undefined): StatCounts | null {
  if (!profile) return null;
  const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0; };
  const wins = n(profile.wins), losses = n(profile.losses), draws = n(profile.draws);
  const played = n(profile.gamesPlayed);
  // gamesPlayed can lag behind or include aborted games; never show fewer games than results.
  return { games: Math.max(played, wins + losses + draws), wins, losses, draws };
}

/** Counts from the game history the app holds (this device plus synced cloud history). */
export function historyCounts(logs: MatchLogRecord[]): StatCounts {
  const games = logs.filter(isGameLog);
  const c = { games: games.length, wins: 0, losses: 0, draws: 0 };
  for (const g of games) {
    const o: Outcome = outcomeOf(g.result);
    if (o === 'win') c.wins++; else if (o === 'loss') c.losses++; else c.draws++;
  }
  return c;
}

/**
 * When the account totals and the history disagree, say so plainly instead of
 * hiding it. History is often shorter (older games, other devices not synced yet);
 * it is longer only when results were never written to the account.
 */
export type Discrepancy = { kind: 'none' } | { kind: 'history-shorter'; history: number; account: number } | { kind: 'history-longer'; history: number; account: number };

export function compareCounts(account: StatCounts | null, history: StatCounts): Discrepancy {
  if (!account) return { kind: 'none' };
  if (account.games === history.games) return { kind: 'none' };
  return account.games > history.games
    ? { kind: 'history-shorter', history: history.games, account: account.games }
    : { kind: 'history-longer', history: history.games, account: account.games };
}

/** The main rating's change from the most recent rated game (not practice), or null if there is none. */
export function latestRatingChange(logs: MatchLogRecord[]): number | null {
  const newest = logs.filter(l => isGameLog(l) && !l.practice).sort((a, b) => timeOf(b) - timeOf(a))[0];
  if (!newest || typeof newest.eloChange !== 'number' || !Number.isFinite(newest.eloChange) || newest.eloChange === 0) return null;
  return Math.round(newest.eloChange);
}

/** The newest finished games first. */
export function recentGames(logs: MatchLogRecord[], count = 3): MatchLogRecord[] {
  return logs.filter(isGameLog).sort((a, b) => timeOf(b) - timeOf(a)).slice(0, count);
}

function timeOf(l: MatchLogRecord): number {
  const t = new Date(l.date).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** "Good morning" / "Good afternoon" / "Good evening" by the player's local hour. */
export function greetingFor(hour: number): 'morning' | 'afternoon' | 'evening' {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  return 'evening';
}
