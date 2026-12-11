/**
 * Online results, decided on the server.
 *
 * Players never send their own rating change: the game server knows who played, how the game
 * ended and (from the database) both players' ratings, and works out the change with the same
 * rules the app explains (src/utils/rating.ts). This module is pure: no database, no sockets.
 */
import { gameOutcome, resultMetrics, GameEnding, GameScore, STARTING_RATING, STARTING_RESPECT } from '../../src/utils/rating';
import { getHonorRank } from '../../src/utils/respectSystem';

export type Color = 'w' | 'b';
export type Winner = Color | 'draw';

/** The stored numbers a result is computed from and adds to. */
export interface StoredStats {
  elo?: unknown;
  gamesPlayed?: unknown;
  wins?: unknown;
  losses?: unknown;
  draws?: unknown;
  respectPoints?: unknown;
  executions?: unknown;
  merciesGranted?: unknown;
}

/** What the server writes to one player's profile, and the change it shows them. */
export interface PlayerUpdate {
  fields: {
    elo: number; wins: number; losses: number; draws: number; gamesPlayed: number;
    respectPoints: number; executions: number; merciesGranted: number;
    honorRank: string; rankBadge: string;
  };
  ratingDelta: number;
  respectDelta: number;
}

const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const count = (v: unknown) => Math.max(0, Math.floor(num(v, 0)));

/** A guest, a bot or an empty seat never has a rating saved. */
export const isAccountUid = (uid: unknown): uid is string =>
  typeof uid === 'string' && uid.length > 0 && uid.length <= 128 && !/^guest_/.test(uid) && !/^bot[_-]/i.test(uid) && !uid.includes('/');

/** The ending as the rating rules know it, from the server's reason. */
export function endingFor(reason: string, winner: Winner): GameEnding {
  if (winner === 'draw') return 'draw';
  switch (reason) {
    case 'execute': case 'checkmate': return 'execute';
    case 'spare': return 'spare';
    case 'resignation': return 'resign';
    case 'timeout': return 'timeout';
    case 'abandoned': return 'abandon';
    default: return 'execute';
  }
}

function scoreOf(winner: Winner, color: Color): GameScore {
  if (winner === 'draw') return 0.5;
  return winner === color ? 1 : 0;
}

/** Both players' updates for one finished game, from what is stored for them now. */
export function onlineResult(args: {
  white: StoredStats;
  black: StoredStats;
  winner: Winner;
  ending: GameEnding;
}): { white: PlayerUpdate; black: PlayerUpdate } {
  const wElo = num(args.white.elo, STARTING_RATING);
  const bElo = num(args.black.elo, STARTING_RATING);
  const one = (me: StoredStats, own: number, opponent: number, color: Color): PlayerUpdate => {
    const score = scoreOf(args.winner, color);
    const outcome = gameOutcome({ own, opponent, score, gamesPlayed: count(me.gamesPlayed), ending: args.ending });
    const m = resultMetrics(score, outcome) as { wins?: number; losses?: number; draws?: number; elo: number; respectPoints?: number; executions?: number; merciesGranted?: number };
    const respect = Math.max(0, num(me.respectPoints, STARTING_RESPECT) + (m.respectPoints ?? 0));
    const rank = getHonorRank(respect);
    return {
      fields: {
        elo: Math.max(100, Math.round(own + m.elo)),
        wins: count(me.wins) + (m.wins ?? 0),
        losses: count(me.losses) + (m.losses ?? 0),
        draws: count(me.draws) + (m.draws ?? 0),
        gamesPlayed: count(me.gamesPlayed) + 1,
        respectPoints: respect,
        executions: count(me.executions) + (m.executions ?? 0),
        merciesGranted: count(me.merciesGranted) + (m.merciesGranted ?? 0),
        honorRank: rank.title,
        rankBadge: rank.badge,
      },
      ratingDelta: Math.max(100, Math.round(own + m.elo)) - Math.round(own),
      respectDelta: m.respectPoints ?? 0,
    };
  };
  return { white: one(args.white, wElo, bElo, 'w'), black: one(args.black, bElo, wElo, 'b') };
}

/**
 * Whether a finished game may change ratings: two signed-in accounts that both joined the game on
 * this server, a game the server followed from the opening position, and a move from each side
 * (a game abandoned before both have moved is aborted, as on other chess sites).
 */
export function ratingEligible(m: {
  whiteUid?: string; blackUid?: string;
  verifiedJoined?: Set<string>;
  fromOpening?: boolean;
  pliesPlayed: number;
}): boolean {
  return isAccountUid(m.whiteUid) && isAccountUid(m.blackUid) && m.whiteUid !== m.blackUid
    && !!m.verifiedJoined?.has(m.whiteUid) && !!m.verifiedJoined?.has(m.blackUid)
    && m.fromOpening === true && m.pliesPlayed >= 2;
}
