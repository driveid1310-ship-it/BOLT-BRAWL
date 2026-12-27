export type RobotType = 'spinner' | 'flipper' | 'shooter';

export type MatchPhase = 'countdown' | 'active' | 'ended';

export interface Vec2 {
  x: number;
  y: number;
}

export interface ArenaWall {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HazardZone {
  id: string;
  x: number;
  y: number;
  radius: number;
  kind: 'plasma_vent' | 'grinder_pit';
}

export interface BumperPillar {
  id: string;
  x: number;
  y: number;
  radius: number;
}

export interface PlayerInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  aimAngle: number;
  attacking: boolean;
  seq: number;
}

export interface JoinPayload {
  nickname: string;
  robotType: RobotType;
}

export interface JoinAck {
  ok: boolean;
  playerId?: string;
  error?: string;
}

export interface RobotSnapshot {
  id: string;
  nickname: string;
  robotType: RobotType;
  isBot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  health: number;
  maxHealth: number;
  kills: number;
  deaths: number;
  damageDealt: number;
  alive: boolean;
  respawnAt: number;
  /** Timestamp (ms) of last active attack trigger */
  lastAttackAt: number;
  /** Whether spinner overdrive surge is currently active */
  surgeActive: boolean;
  /** Spinner sawblade rotational speed factor (0..1.6) */
  bladeSpin: number;
  /** Airborne lift factor (0..1) when launched by a Flipper */
  airborne: number;
  /** Timestamp (ms) of last hit taken */
  lastHitAt: number;
}

export interface ProjectileSnapshot {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
}

export interface CombatEvent {
  type: 'hit' | 'flip' | 'shoot' | 'death' | 'wall_hit' | 'bumper' | 'hazard' | 'clash';
  x: number;
  y: number;
  angle?: number;
  intensity?: number;
  color?: string;
  targetId?: string;
  attackerId?: string;
  killerName?: string;
  victimName?: string;
  weaponType?: RobotType;
}

export interface LeaderboardEntry {
  id: string;
  nickname: string;
  robotType: RobotType;
  isBot: boolean;
  kills: number;
  deaths: number;
  damageDealt: number;
}

export interface MatchSummary {
  winnerId: string | null;
  winnerName: string;
  winnerRobot: RobotType;
  reason: 'kills' | 'time';
  standings: LeaderboardEntry[];
  nextRoundInMs: number;
}

export interface GameStateSnapshot {
  serverTime: number;
  tick: number;
  phase: MatchPhase;
  phaseEndsAt: number;
  matchTimeRemainingMs: number;
  robots: RobotSnapshot[];
  projectiles: ProjectileSnapshot[];
  events: CombatEvent[];
  leaderboard: LeaderboardEntry[];
  summary: MatchSummary | null;
}
