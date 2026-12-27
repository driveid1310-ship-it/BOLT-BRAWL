export type RobotType = 'spinner' | 'flipper' | 'shooter';

export type MatchPhase = 'countdown' | 'active' | 'ended';

export type GameMode = 'classic' | 'team' | 'survival' | 'king';

export type ArenaId = 'foundry' | 'factory' | 'plasma_lab' | 'combat_dome';

export type TeamId = 'red' | 'blue' | null;

export type RankTier =
  | 'Scrap'
  | 'Bronze'
  | 'Silver'
  | 'Gold'
  | 'Platinum'
  | 'Diamond'
  | 'Master'
  | 'Grandmaster';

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

export interface ControlZone {
  x: number;
  y: number;
  radius: number;
}

export interface ArenaTheme {
  floorColor: string;
  gridColor: string;
  wallFill: string;
  wallStroke: string;
  accentColor: string;
}

export interface ArenaDefinition {
  id: ArenaId;
  name: string;
  subtitle: string;
  description: string;
  width: number;
  height: number;
  theme: ArenaTheme;
  walls: ArenaWall[];
  hazards: HazardZone[];
  bumpers: BumperPillar[];
  controlZone: ControlZone;
  spawnPoints: Vec2[];
}

export interface CosmeticLoadout {
  skin: string;
  armorColor: string;
  weaponStyle: string;
  badge: string;
  title: string;
  victoryAnim: string;
}

export interface PlayerInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  aimAngle: number;
  attacking: boolean;
  special?: boolean;
  seq: number;
}

export interface JoinPayload {
  nickname: string;
  robotType: RobotType;
  token?: string;
  cosmetics?: Partial<CosmeticLoadout>;
}

export interface JoinAck {
  ok: boolean;
  playerId?: string;
  reconnectToken?: string;
  roomId?: string;
  error?: string;
}

export interface RobotSnapshot {
  id: string;
  nickname: string;
  robotType: RobotType;
  isBot: boolean;
  team: TeamId;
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
  shotsFired: number;
  shotsHit: number;
  controlPoints: number;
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
  cosmetics?: CosmeticLoadout;
  rankTier?: RankTier;
}

export interface ProjectileSnapshot {
  id: string;
  ownerId: string;
  team: TeamId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
}

export interface CombatEvent {
  type: 'hit' | 'flip' | 'shoot' | 'death' | 'wall_hit' | 'bumper' | 'hazard' | 'clash' | 'wave' | 'capture';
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
  message?: string;
}

export interface LeaderboardEntry {
  id: string;
  nickname: string;
  robotType: RobotType;
  isBot: boolean;
  team: TeamId;
  kills: number;
  deaths: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  controlPoints: number;
  rankTier?: RankTier;
  title?: string;
}

export interface RatingChange {
  playerId: string;
  oldRating: number;
  newRating: number;
  delta: number;
  oldTier: RankTier;
  newTier: RankTier;
}

export interface MatchHighlight {
  label: string;
  playerName: string;
  value: string;
}

export interface MatchSummary {
  matchId: string;
  mode: GameMode;
  arenaId: ArenaId;
  winnerId: string | null;
  winnerName: string;
  winnerRobot: RobotType;
  winnerTeam: TeamId;
  reason: 'kills' | 'time' | 'score' | 'survival';
  durationMs: number;
  teamScores?: { red: number; blue: number };
  survivalWave?: number;
  standings: LeaderboardEntry[];
  ratingChanges: RatingChange[];
  highlights: MatchHighlight[];
  nextRoundInMs: number;
}

export interface KotaState {
  x: number;
  y: number;
  radius: number;
  controllerId: string | null;
  controllerTeam: TeamId;
  contested: boolean;
  progress: number; // 0..1
}

export interface GameStateSnapshot {
  serverTime: number;
  tick: number;
  roomId: string;
  mode: GameMode;
  arenaId: ArenaId;
  phase: MatchPhase;
  phaseEndsAt: number;
  matchTimeRemainingMs: number;
  teamScores?: { red: number; blue: number };
  survivalWave?: number;
  survivalEnemiesRemaining?: number;
  kota?: KotaState;
  spectatorCount: number;
  robots: RobotSnapshot[];
  projectiles: ProjectileSnapshot[];
  events: CombatEvent[];
  leaderboard: LeaderboardEntry[];
  summary: MatchSummary | null;
}

// Lobby & Matchmaking Types
export type RoomVisibility = 'public' | 'private';
export type RoomStatus = 'waiting' | 'countdown' | 'playing' | 'ended';

export interface LobbyPlayerInfo {
  playerId: string;
  socketId: string;
  nickname: string;
  robotType: RobotType;
  team: TeamId;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
  rankTier: RankTier;
  rating: number;
  cosmetics: CosmeticLoadout;
}

export interface RoomStateSnapshot {
  roomId: string;
  code: string;
  visibility: RoomVisibility;
  mode: GameMode;
  arenaId: ArenaId;
  status: RoomStatus;
  maxPlayers: number;
  fillBots: boolean;
  countdownEndsAt: number | null;
  players: LobbyPlayerInfo[];
  spectatorCount: number;
}

export interface MatchHistoryEntry {
  matchId: string;
  timestamp: number;
  mode: GameMode;
  arenaId: ArenaId;
  robotType: RobotType;
  kills: number;
  deaths: number;
  damageDealt: number;
  accuracy: number;
  won: boolean;
  ratingBefore: number;
  ratingAfter: number;
  ratingDelta: number;
  durationMs: number;
}

export interface PlayerProfile {
  playerId: string;
  username: string;
  rating: number;
  peakRating: number;
  tier: RankTier;
  totalMatches: number;
  wins: number;
  losses: number;
  totalKills: number;
  totalDeaths: number;
  totalDamage: number;
  robotMatches: Record<RobotType, number>;
  selectedRobot: RobotType;
  cosmetics: CosmeticLoadout;
  unlockedCosmetics: string[];
  achievements: string[];
  bestKillsInMatch: number;
  bestDamageInMatch: number;
  bestSurvivalWave: number;
  matchHistory: MatchHistoryEntry[];
  createdAt: number;
  lastActiveAt: number;
}

export interface PublicLeaderboardEntry {
  playerId: string;
  username: string;
  rating: number;
  tier: RankTier;
  wins: number;
  losses: number;
  totalMatches: number;
  totalKills: number;
  winRate: number;
  favoriteRobot: RobotType;
  title: string;
  badge: string;
}
