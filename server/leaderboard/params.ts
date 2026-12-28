/**
 * The leaderboard's query values. Each distinct pair is cached as its own full copy of the list,
 * so only the known values may reach the cache: anything else is read as the default.
 */
const MODES = ['bullet', 'blitz', 'rapid', 'classical', 'puzzle', 'daily'];
const PERIODS = ['all', 'week', 'month'];

export const leaderboardMode = (v: unknown): string => (typeof v === 'string' && MODES.includes(v) ? v : 'blitz');
export const leaderboardPeriod = (v: unknown): string => (typeof v === 'string' && PERIODS.includes(v) ? v : 'all');
