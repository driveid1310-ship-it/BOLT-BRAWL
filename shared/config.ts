import { ArenaWall, BumperPillar, HazardZone, RobotType } from './types';

/**
 * Central game balance, physics, and arena configuration.
 * All speed, mass, acceleration, damage, health, cooldown, and arena dimensions live here.
 */
export const GAME_CONFIG = {
  // Networking & Simulation
  TICK_RATE: 30, // Authoritative server ticks per second
  get TICK_INTERVAL_MS() {
    return 1000 / this.TICK_RATE;
  },
  INTERPOLATION_DELAY_MS: 90,
  MAX_SNAPSHOT_HISTORY: 20,

  // Match Flow
  MATCH_DURATION_MS: 120_000, // 2-minute rounds
  MATCH_KILL_TARGET: 10, // First to 10 kills wins early
  TEAM_KILL_TARGET: 15,
  TEAM_DURATION_MS: 150_000,
  KOTA_POINT_TARGET: 100,
  KOTA_DURATION_MS: 150_000,
  KOTA_POINTS_PER_SEC: 4,
  SURVIVAL_DURATION_MS: 240_000,
  COUNTDOWN_DURATION_MS: 3000,
  MATCH_END_DURATION_MS: 8000,

  // Room, Matchmaking & Bot Filling
  MAX_HUMAN_PLAYERS: 8,
  MAX_SPECTATORS: 8,
  TARGET_TOTAL_ENTITIES: 6,
  MAX_NICKNAME_LENGTH: 16,
  MATCHMAKING_TIMEOUT_MS: 12_000,
  RECONNECT_GRACE_MS: 20_000,
  ROOM_IDLE_CLEANUP_MS: 120_000,

  // Arena Dimensions
  ARENA_WIDTH: 2400,
  ARENA_HEIGHT: 1800,
  WALL_THICKNESS: 40,

  // Physics & Respawn
  PHYSICS_SUBSTEPS: 3, // Substeps per tick to prevent high-speed wall/robot tunnelling
  MAX_ROBOT_SPEED: 1050, // Hard velocity cap (px/sec) for collision stability
  LINEAR_DRAG_PER_SEC: 4.8,
  WALL_RESTITUTION: 0.35,
  ROBOT_RESTITUTION: 0.45,
  BUMPER_IMPULSE: 620,
  HAZARD_DAMAGE_PER_TICK: 6,
  HAZARD_TICK_INTERVAL_MS: 400,
  RESPAWN_DELAY_MS: 3000,
  SPAWN_INVULNERABILITY_MS: 1400,
  BOT_RESPAWN_DELAY_MS: 3200,
} as const;

export interface RobotStatConfig {
  type: RobotType;
  displayName: string;
  tagline: string;
  description: string;
  maxHealth: number;
  mass: number; // Affects momentum, collision impulse, and knockback resistance
  moveSpeed: number; // Max sustained drive speed (px/sec)
  acceleration: number; // Drive thrust acceleration (px/sec^2)
  turnRate: number; // Max chassis rotation speed (rad/sec)
  radius: number;
  damage: number;
  cooldownMs: number;
  knockback: number;
  recoilImpulse: number;
  accentColor: string;
  // Type-specific tuning
  bladeRadius?: number;
  contactCooldownMs?: number;
  surgeSpeedMultiplier?: number;
  surgeDurationMs?: number;
  attackRange?: number;
  attackArcRad?: number;
  projectileSpeed?: number;
  projectileRadius?: number;
  projectileRange?: number;
  uiStats: {
    health: number;
    speed: number;
    power: number;
    range: number;
  };
}

export const ROBOT_CONFIGS: Record<RobotType, RobotStatConfig> = {
  spinner: {
    type: 'spinner',
    displayName: 'Vortex Spinner',
    tagline: 'High-RPM Sawblade Brawler',
    description:
      'Balanced titanium chassis with a momentum-driven outer sawblade. Left-click triggers an Overdrive Surge lunge.',
    maxHealth: 135,
    mass: 1.15,
    moveSpeed: 315,
    acceleration: 1550,
    turnRate: 8.5,
    radius: 26,
    damage: 16,
    cooldownMs: 1400,
    contactCooldownMs: 300,
    knockback: 310,
    recoilImpulse: 0,
    bladeRadius: 41,
    surgeSpeedMultiplier: 1.5,
    surgeDurationMs: 400,
    accentColor: '#ff7b00',
    uiStats: {
      health: 7,
      speed: 9,
      power: 7,
      range: 3,
    },
  },
  flipper: {
    type: 'flipper',
    displayName: 'Hydra Flipper',
    tagline: 'Pneumatic Wedge Tank',
    description:
      'Heavy armored juggernaut. Left-click fires a hydraulic wedge that launches opponents airborne into walls or hazards.',
    maxHealth: 165,
    mass: 1.65,
    moveSpeed: 268,
    acceleration: 1200,
    turnRate: 6.2,
    radius: 28,
    damage: 28,
    cooldownMs: 780,
    knockback: 920,
    recoilImpulse: 80,
    attackRange: 98,
    attackArcRad: Math.PI * 0.6,
    accentColor: '#00e5ff',
    uiStats: {
      health: 9,
      speed: 6,
      power: 9,
      range: 4,
    },
  },
  shooter: {
    type: 'shooter',
    displayName: 'Rail-MK4 Shooter',
    tagline: 'Electromagnetic Rail Turret',
    description:
      'Lightweight agile striker. Left-click fires high-velocity rail slugs with crisp recoil and long-range stopping power.',
    maxHealth: 105,
    mass: 0.9,
    moveSpeed: 298,
    acceleration: 1750,
    turnRate: 11.0,
    radius: 24,
    damage: 22,
    cooldownMs: 420,
    knockback: 240,
    recoilImpulse: 95,
    projectileSpeed: 840,
    projectileRadius: 7,
    projectileRange: 800,
    accentColor: '#a3e635',
    uiStats: {
      health: 5,
      speed: 8,
      power: 7,
      range: 10,
    },
  },
};

export const ARENA_WALLS: ArenaWall[] = [
  // Four corner L-shaped steel bunkers
  { id: 'nw-h', x: 360, y: 300, width: 220, height: 42 },
  { id: 'nw-v', x: 360, y: 342, width: 42, height: 180 },

  { id: 'ne-h', x: 1820, y: 300, width: 220, height: 42 },
  { id: 'ne-v', x: 1998, y: 342, width: 42, height: 180 },

  { id: 'sw-h', x: 360, y: 1458, width: 220, height: 42 },
  { id: 'sw-v', x: 360, y: 1278, width: 42, height: 180 },

  { id: 'se-h', x: 1820, y: 1458, width: 220, height: 42 },
  { id: 'se-v', x: 1998, y: 1278, width: 42, height: 180 },

  // Central diamond steel barriers
  { id: 'mid-n', x: 1120, y: 560, width: 160, height: 48 },
  { id: 'mid-s', x: 1120, y: 1192, width: 160, height: 48 },
  { id: 'mid-w', x: 780, y: 820, width: 48, height: 160 },
  { id: 'mid-e', x: 1572, y: 820, width: 48, height: 160 },
];

/**
 * Environmental floor hazards that damage and spark robots pushed onto them.
 */
export const ARENA_HAZARDS: HazardZone[] = [
  { id: 'haz-west', x: 540, y: 900, radius: 64, kind: 'grinder_pit' },
  { id: 'haz-east', x: 1860, y: 900, radius: 64, kind: 'grinder_pit' },
  { id: 'haz-north', x: 1200, y: 310, radius: 56, kind: 'plasma_vent' },
  { id: 'haz-south', x: 1200, y: 1490, radius: 56, kind: 'plasma_vent' },
];

/**
 * Kinetic hydraulic bumper posts in the central pit that rebound colliding robots.
 */
export const ARENA_BUMPERS: BumperPillar[] = [
  { id: 'bmp-nw', x: 1000, y: 740, radius: 26 },
  { id: 'bmp-ne', x: 1400, y: 740, radius: 26 },
  { id: 'bmp-sw', x: 1000, y: 1060, radius: 26 },
  { id: 'bmp-se', x: 1400, y: 1060, radius: 26 },
];

export const BOT_NAMES: string[] = [
  'CLANK-9',
  'IRONJAW',
  'VOLT-BOT',
  'SCRAPPER',
  'MECH-X',
  'TITAN-02',
  'RUSTY',
  'SPARK-V',
];
