/**
 * How hard each milestone is, as a fixed tier set by design. This is not a share of players who
 * earned it: Cheskys does not count that, so no percentage is shown or implied.
 */
export type MilestoneTier = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export const TIER_LABEL: Record<MilestoneTier, string> = {
  common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', legendary: 'Legendary',
};

const TIERS: Record<string, MilestoneTier> = {
  first_win: 'common', puzzles_1: 'common', coach_1: 'common', days_3: 'common', friends_1: 'common',
  games_10: 'uncommon', puzzles_7: 'uncommon', days_7: 'uncommon', friends_5: 'uncommon',
  games_50: 'rare', streak_5: 'rare', rating_1600: 'rare', coach_25: 'rare', respect_150: 'rare',
  giant_slayer: 'epic', puzzles_30: 'epic', days_30: 'epic',
  rating_2000: 'legendary',
};

export const tierOf = (id: string): MilestoneTier => TIERS[id] ?? 'common';
