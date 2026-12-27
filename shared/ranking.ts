import { RankTier } from './types';

export interface TierDefinition {
  tier: RankTier;
  minRating: number;
  color: string;
  badge: string;
}

export const RANK_TIERS: TierDefinition[] = [
  { tier: 'Scrap', minRating: 0, color: '#78716c', badge: '⚙️' },
  { tier: 'Bronze', minRating: 800, color: '#cd7f32', badge: '🥉' },
  { tier: 'Silver', minRating: 1000, color: '#cbd5e1', badge: '🥈' },
  { tier: 'Gold', minRating: 1200, color: '#facc15', badge: '🥇' },
  { tier: 'Platinum', minRating: 1400, color: '#22d3ee', badge: '💎' },
  { tier: 'Diamond', minRating: 1600, color: '#60a5fa', badge: '🔷' },
  { tier: 'Master', minRating: 1800, color: '#c084fc', badge: '🔮' },
  { tier: 'Grandmaster', minRating: 2000, color: '#f43f5e', badge: '👑' },
];

export const STARTING_RATING = 1000;
export const MIN_RATING = 100;

export function getTierForRating(rating: number): TierDefinition {
  let current = RANK_TIERS[0];
  for (const def of RANK_TIERS) {
    if (rating >= def.minRating) {
      current = def;
    }
  }
  return current;
}

export function getRankTier(rating: number): RankTier {
  return getTierForRating(rating).tier;
}
