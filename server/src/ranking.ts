import { getRankTier, MIN_RATING, STARTING_RATING } from '../../shared/ranking';
import {
  ArenaId,
  GameMode,
  LeaderboardEntry,
  MatchHistoryEntry,
  RatingChange,
  TeamId,
} from '../../shared/types';
import { ProfileStore } from './persistence';

export interface MatchParticipantResult {
  playerId: string; // persistent profile playerId (only registered players get ranked)
  entityId: string;
  robotType: LeaderboardEntry['robotType'];
  team: TeamId;
  kills: number;
  deaths: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  controlPoints: number;
  currentRating: number;
  placement: number; // 1-based
  won: boolean;
}

export interface ProcessMatchRankingInput {
  matchId: string;
  mode: GameMode;
  arenaId: ArenaId;
  durationMs: number;
  survivalWave?: number;
  participants: MatchParticipantResult[];
  totalEntitiesInMatch: number;
}

const MIN_VALID_MATCH_DURATION_MS = 15_000;

export function isMatchValidForRanking(input: ProcessMatchRankingInput): boolean {
  if (input.durationMs < MIN_VALID_MATCH_DURATION_MS) return false;
  if (input.totalEntitiesInMatch < 2) return false;
  const totalActivity = input.participants.reduce(
    (sum, p) => sum + p.kills + p.damageDealt + p.controlPoints,
    0
  );
  if (totalActivity <= 0 && (input.survivalWave ?? 0) < 2) return false;
  return true;
}

/**
 * Calculates fair Elo-based rating changes for all ranked participants.
 */
export function computeRatingChanges(input: ProcessMatchRankingInput): RatingChange[] {
  if (!isMatchValidForRanking(input)) {
    return [];
  }

  const ranked = input.participants;
  if (ranked.length === 0) return [];

  const avgRating =
    ranked.reduce((sum, p) => sum + p.currentRating, 0) / ranked.length || STARTING_RATING;

  const changes: RatingChange[] = [];

  for (const p of ranked) {
    const oldRating = p.currentRating;
    let delta = 0;

    if (input.mode === 'survival') {
      const wave = input.survivalWave ?? 1;
      // Survival awards modest positive progression for waves cleared + kills, or small loss on wave 1
      const waveScore = wave >= 2 ? (wave - 1) * 8 : -8;
      const perfBonus = Math.min(16, Math.floor(p.kills * 1.5));
      delta = waveScore + perfBonus;
    } else {
      // Expected score against field average (or opposing team average)
      let opponentAvg = avgRating;
      if (input.mode === 'team' && p.team) {
        const opponents = ranked.filter((o) => o.team !== p.team);
        if (opponents.length > 0) {
          opponentAvg =
            opponents.reduce((sum, o) => sum + o.currentRating, 0) / opponents.length;
        }
      }

      const expected = 1 / (1 + Math.pow(10, (opponentAvg - oldRating) / 400));
      let actual = 0;
      if (input.mode === 'team') {
        actual = p.won ? 1 : 0;
      } else {
        // Placement normalized 1.0 (1st) to 0.0 (last)
        const n = Math.max(2, input.totalEntitiesInMatch);
        actual = Math.max(0, Math.min(1, (n - p.placement) / (n - 1)));
      }

      const kFactor = 32;
      const perfMod = Math.min(8, Math.floor(p.kills * 0.8)) - (p.deaths > p.kills + 4 ? 3 : 0);
      delta = Math.round(kFactor * (actual - expected) + perfMod * 0.5);
      if (p.won && delta < 6) delta = 6;
      if (!p.won && p.placement > Math.ceil(input.totalEntitiesInMatch / 2) && delta > -2) {
        delta = -4;
      }
    }

    const newRating = Math.max(MIN_RATING, oldRating + delta);
    const actualDelta = newRating - oldRating;

    changes.push({
      playerId: p.playerId,
      oldRating,
      newRating,
      delta: actualDelta,
      oldTier: getRankTier(oldRating),
      newTier: getRankTier(newRating),
    });
  }

  return changes;
}

/**
 * Idempotently processes match rewards and persists profile updates.
 */
export function processMatchRewards(
  store: ProfileStore,
  input: ProcessMatchRankingInput
): RatingChange[] {
  if (!input.matchId || store.hasProcessedMatch(input.matchId)) {
    return [];
  }

  if (!isMatchValidForRanking(input)) {
    return [];
  }

  store.markMatchProcessed(input.matchId);
  const changes = computeRatingChanges(input);
  const changeMap = new Map(changes.map((c) => [c.playerId, c]));

  for (const p of input.participants) {
    const rc = changeMap.get(p.playerId);
    const newRating = rc ? rc.newRating : p.currentRating;
    const accuracy =
      p.shotsFired > 0 ? Math.min(100, Math.round((p.shotsHit / p.shotsFired) * 100)) : 0;

    const entry: MatchHistoryEntry = {
      matchId: input.matchId,
      timestamp: Date.now(),
      mode: input.mode,
      arenaId: input.arenaId,
      robotType: p.robotType,
      kills: p.kills,
      deaths: p.deaths,
      damageDealt: Math.round(p.damageDealt),
      accuracy,
      won: p.won,
      ratingBefore: p.currentRating,
      ratingAfter: newRating,
      ratingDelta: rc ? rc.delta : 0,
      durationMs: input.durationMs,
    };

    store.recordMatchResult(p.playerId, entry, newRating, input.survivalWave);
  }

  return changes;
}
