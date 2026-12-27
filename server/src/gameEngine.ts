import crypto from 'crypto';
import { ARENAS, getArena } from '../../shared/arenas';
import {
  BOT_NAMES,
  GAME_CONFIG,
  ROBOT_CONFIGS,
} from '../../shared/config';
import { DEFAULT_COSMETICS } from '../../shared/cosmetics';
import {
  ArenaDefinition,
  ArenaId,
  CombatEvent,
  CosmeticLoadout,
  GameMode,
  GameStateSnapshot,
  JoinAck,
  KotaState,
  LeaderboardEntry,
  MatchHighlight,
  MatchPhase,
  MatchSummary,
  PlayerInput,
  ProjectileSnapshot,
  RankTier,
  RobotSnapshot,
  RobotType,
  TeamId,
} from '../../shared/types';
import { BotEntity, computeBotInput } from './botAI';
import {
  clampVelocity,
  findSafeSpawnPosition,
  normalizeAngle,
  overlapsAnyWall,
  resolveArenaCollisions,
  rotateTowards,
} from './physics';

export interface ServerRobot extends BotEntity {
  nickname: string;
  playerId?: string;
  isBot: boolean;
  team: TeamId;
  mass: number;
  health: number;
  maxHealth: number;
  kills: number;
  deaths: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  controlPoints: number;
  respawnAt: number;
  invulnerableUntil: number;
  input: PlayerInput;
  lastAttackAt: number;
  surgeUntil: number;
  bladeSpin: number;
  airborneStartAt: number;
  airborneEndAt: number;
  lastHitAt: number;
  lastHazardAt: number;
  lastInputAt: number;
  contactCooldowns: Map<string, number>;
  cosmetics: CosmeticLoadout;
  rankTier?: RankTier;
  title?: string;
}

interface ServerProjectile {
  id: string;
  ownerId: string;
  team: TeamId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  knockback: number;
  distanceTraveled: number;
  maxRange: number;
  color: string;
}

export interface AddPlayerOptions {
  playerId?: string;
  team?: TeamId;
  cosmetics?: CosmeticLoadout;
  rankTier?: RankTier;
  title?: string;
}

export interface GameEngineOptions {
  roomId?: string;
  mode?: GameMode;
  arenaId?: ArenaId;
  fillBots?: boolean;
  onMatchEnd?: (summary: MatchSummary, robots: ServerRobot[]) => void;
}

const VALID_ROBOT_TYPES: RobotType[] = ['spinner', 'flipper', 'shooter'];

export function sanitizeNickname(raw: unknown): string {
  if (typeof raw !== 'string') return 'Player';
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, GAME_CONFIG.MAX_NICKNAME_LENGTH);
  return cleaned.length > 0 ? cleaned : 'Player';
}

export function isValidRobotType(raw: unknown): raw is RobotType {
  return typeof raw === 'string' && VALID_ROBOT_TYPES.includes(raw as RobotType);
}

/**
 * Authoritative game simulation running on the server at 30 Hz.
 * Supports Classic, Team Battle, Survival, and King of the Arena across multiple arenas.
 */
export class GameEngine {
  private roomId: string;
  private mode: GameMode;
  private arena: ArenaDefinition;
  private fillBots: boolean;
  private onMatchEnd?: (summary: MatchSummary, robots: ServerRobot[]) => void;

  private robots = new Map<string, ServerRobot>();
  private spectators = new Set<string>();
  private projectiles: ServerProjectile[] = [];
  private events: CombatEvent[] = [];
  private tickCount = 0;
  private nextBotId = 1;
  private nextProjId = 1;

  // Match Round State
  private matchId = '';
  private phase: MatchPhase = 'countdown';
  private matchStartedAt = 0;
  private phaseEndsAt = 0;
  private matchEndsAt = 0;
  private summary: MatchSummary | null = null;

  // Mode-specific State
  private teamScores = { red: 0, blue: 0 };
  private survivalWave = 1;
  private survivalWaveClearAt = 0;
  private kotaControllerId: string | null = null;
  private kotaControllerTeam: TeamId = null;
  private kotaContested = false;
  private kotaProgress = 0;

  constructor(options: GameEngineOptions = {}) {
    this.roomId = options.roomId ?? 'default';
    this.mode = options.mode ?? 'classic';
    this.arena = getArena(options.arenaId ?? 'foundry');
    this.fillBots = options.fillBots ?? true;
    this.onMatchEnd = options.onMatchEnd;
  }

  public getMode(): GameMode {
    return this.mode;
  }

  public getArenaId(): ArenaId {
    return this.arena.id;
  }

  public getPhase(): MatchPhase {
    return this.phase;
  }

  public setConfig(mode: GameMode, arenaId: ArenaId, fillBots = true): void {
    this.mode = mode;
    this.arena = getArena(arenaId);
    this.fillBots = fillBots;
  }

  public getHumanCount(): number {
    let count = 0;
    for (const r of this.robots.values()) {
      if (!r.isBot) count++;
    }
    return count;
  }

  public getSpectatorCount(): number {
    return this.spectators.size;
  }

  public addSpectator(socketId: string): boolean {
    if (this.spectators.size >= GAME_CONFIG.MAX_SPECTATORS) return false;
    if (this.robots.has(socketId)) return false;
    this.spectators.add(socketId);
    return true;
  }

  public removeSpectator(socketId: string): void {
    this.spectators.delete(socketId);
  }

  public addPlayer(
    socketId: string,
    rawNickname: unknown,
    rawRobotType: unknown,
    opts: AddPlayerOptions = {}
  ): JoinAck {
    if (this.robots.has(socketId)) {
      return { ok: true, playerId: socketId, roomId: this.roomId };
    }

    if (this.getHumanCount() >= GAME_CONFIG.MAX_HUMAN_PLAYERS) {
      return { ok: false, error: 'Arena is full (max 8 players). Please try again shortly.' };
    }

    const wasEmpty = this.getHumanCount() === 0;
    const robotType: RobotType = isValidRobotType(rawRobotType) ? rawRobotType : 'spinner';
    const nickname = sanitizeNickname(rawNickname);
    const now = Date.now();

    if (wasEmpty) {
      this.startCountdown(now);
    }

    let team: TeamId = opts.team ?? null;
    if (this.mode === 'team' && !team) {
      team = this.pickBalancedTeam();
    } else if (this.mode === 'survival') {
      team = 'red';
    }

    const robot = this.createRobot(socketId, nickname, robotType, false, now, {
      ...opts,
      team,
    });
    this.robots.set(socketId, robot);
    if (wasEmpty && this.mode === 'survival') {
      this.spawnSurvivalWave(1, now);
    }
    this.rebalanceBots(now);

    return { ok: true, playerId: socketId, roomId: this.roomId };
  }

  public removePlayer(socketId: string): void {
    this.robots.delete(socketId);
    this.spectators.delete(socketId);
    this.rebalanceBots(Date.now());
  }

  public reclaimPlayer(oldSocketId: string, newSocketId: string): boolean {
    const robot = this.robots.get(oldSocketId);
    if (!robot || robot.isBot) return false;
    this.robots.delete(oldSocketId);
    robot.id = newSocketId;
    this.robots.set(newSocketId, robot);
    return true;
  }

  public hasPlayer(socketId: string): boolean {
    return this.robots.has(socketId);
  }

  public resetForNewMatch(now = Date.now()): void {
    this.startCountdown(now);
    this.rebalanceBots(now);
  }

  private pickBalancedTeam(): 'red' | 'blue' {
    let red = 0;
    let blue = 0;
    for (const r of this.robots.values()) {
      if (r.team === 'red') red++;
      else if (r.team === 'blue') blue++;
    }
    return red <= blue ? 'red' : 'blue';
  }

  public handleInput(socketId: string, raw: unknown): void {
    // Spectators cannot send game inputs
    if (this.spectators.has(socketId)) return;
    const robot = this.robots.get(socketId);
    if (!robot || robot.isBot || !raw || typeof raw !== 'object') return;

    const now = Date.now();
    // Rate-limit excessive input spam (> ~100 packets/sec)
    if (now - robot.lastInputAt < 10) return;
    robot.lastInputAt = now;

    const data = raw as Record<string, unknown>;
    const aimAngle =
      typeof data.aimAngle === 'number' && Number.isFinite(data.aimAngle)
        ? normalizeAngle(data.aimAngle)
        : robot.input.aimAngle;

    robot.input = {
      up: Boolean(data.up),
      down: Boolean(data.down),
      left: Boolean(data.left),
      right: Boolean(data.right),
      aimAngle,
      attacking: Boolean(data.attacking),
      special: Boolean(data.special),
      seq: typeof data.seq === 'number' && Number.isFinite(data.seq) ? data.seq : 0,
    };
  }

  private getMatchDurationMs(): number {
    switch (this.mode) {
      case 'team':
        return GAME_CONFIG.TEAM_DURATION_MS;
      case 'king':
        return GAME_CONFIG.KOTA_DURATION_MS;
      case 'survival':
        return GAME_CONFIG.SURVIVAL_DURATION_MS;
      default:
        return GAME_CONFIG.MATCH_DURATION_MS;
    }
  }

  private startCountdown(now: number): void {
    this.matchId = `m_${now}_${crypto.randomBytes(4).toString('hex')}`;
    this.phase = 'countdown';
    this.phaseEndsAt = now + GAME_CONFIG.COUNTDOWN_DURATION_MS;
    this.matchStartedAt = this.phaseEndsAt;
    this.matchEndsAt = this.phaseEndsAt + this.getMatchDurationMs();
    this.summary = null;
    this.projectiles = [];
    this.teamScores = { red: 0, blue: 0 };
    this.survivalWave = 1;
    this.survivalWaveClearAt = 0;
    this.kotaControllerId = null;
    this.kotaControllerTeam = null;
    this.kotaContested = false;
    this.kotaProgress = 0;

    // Clear old survival bots so wave 1 spawns cleanly
    if (this.mode === 'survival') {
      for (const [id, r] of this.robots.entries()) {
        if (r.isBot) this.robots.delete(id);
      }
    }

    for (const r of this.robots.values()) {
      r.kills = 0;
      r.deaths = 0;
      r.damageDealt = 0;
      r.shotsFired = 0;
      r.shotsHit = 0;
      r.controlPoints = 0;
      if (this.mode === 'survival' && !r.isBot) {
        r.team = 'red';
      }
      this.respawnRobot(r, now);
    }

    if (this.mode === 'survival' && this.getHumanCount() > 0) {
      this.spawnSurvivalWave(1, now);
    }
  }

  private spawnSurvivalWave(wave: number, now: number): void {
    const botCount = Math.min(8, 2 + wave);
    for (let i = 0; i < botCount; i++) {
      const botId = `bot-${this.nextBotId++}`;
      const botType = VALID_ROBOT_TYPES[(wave + i) % VALID_ROBOT_TYPES.length];
      const name = `W${wave}-${BOT_NAMES[(this.nextBotId + i) % BOT_NAMES.length]}`;
      this.robots.set(
        botId,
        this.createRobot(botId, name, botType, true, now, { team: 'blue' })
      );
    }
    this.events.push({
      type: 'wave',
      x: this.arena.width / 2,
      y: this.arena.height / 2,
      color: '#facc15',
      message: `WAVE ${wave} INCOMING (${botCount} BOTS)`,
    });
  }

  private endRound(reason: 'kills' | 'time' | 'score' | 'survival', now: number): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.phaseEndsAt = now + GAME_CONFIG.MATCH_END_DURATION_MS;
    this.projectiles = [];

    const standings = this.buildLeaderboard();
    const top = standings[0];
    const second = standings[1];
    let winnerId: string | null = top ? top.id : null;
    let winnerTeam: TeamId = null;
    let winnerName = top ? top.nickname : 'Nobody';

    if (this.mode === 'team') {
      if (this.teamScores.red === this.teamScores.blue) {
        winnerTeam = null;
        winnerId = null;
        winnerName = 'DRAW MATCH';
      } else {
        winnerTeam = this.teamScores.red > this.teamScores.blue ? 'red' : 'blue';
        winnerName = winnerTeam === 'red' ? 'RED SQUAD' : 'BLUE SQUAD';
      }
    } else if (this.mode === 'survival') {
      winnerTeam = 'red';
      winnerName = `SURVIVED WAVE ${this.survivalWave}`;
    } else if (
      top &&
      second &&
      ((this.mode === 'classic' &&
        top.kills === second.kills &&
        top.damageDealt === second.damageDealt &&
        top.deaths === second.deaths) ||
        (this.mode === 'king' &&
          top.controlPoints === second.controlPoints &&
          top.kills === second.kills))
    ) {
      winnerId = null;
      winnerName = 'DRAW MATCH';
    }

    const durationMs = Math.max(0, now - this.matchStartedAt);
    const highlights = this.computeHighlights(standings);

    this.summary = {
      matchId: this.matchId,
      mode: this.mode,
      arenaId: this.arena.id,
      winnerId,
      winnerName,
      winnerRobot: top ? top.robotType : 'spinner',
      winnerTeam,
      reason,
      durationMs,
      teamScores: this.mode === 'team' ? { ...this.teamScores } : undefined,
      survivalWave: this.mode === 'survival' ? this.survivalWave : undefined,
      standings,
      ratingChanges: [],
      highlights,
      nextRoundInMs: GAME_CONFIG.MATCH_END_DURATION_MS,
    };

    if (this.onMatchEnd) {
      this.onMatchEnd(this.summary, Array.from(this.robots.values()));
    }
  }

  private computeHighlights(standings: LeaderboardEntry[]): MatchHighlight[] {
    const highlights: MatchHighlight[] = [];
    if (standings.length === 0) return highlights;

    const topKills = [...standings].sort((a, b) => b.kills - a.kills)[0];
    if (topKills && topKills.kills > 0) {
      highlights.push({
        label: 'Most Eliminations',
        playerName: topKills.nickname,
        value: `${topKills.kills} KILLS`,
      });
    }

    const topDmg = [...standings].sort((a, b) => b.damageDealt - a.damageDealt)[0];
    if (topDmg && topDmg.damageDealt > 0) {
      highlights.push({
        label: 'Heavy Hitter',
        playerName: topDmg.nickname,
        value: `${topDmg.damageDealt} DMG`,
      });
    }

    const sharpshooter = [...standings]
      .filter((s) => s.shotsFired >= 5)
      .sort((a, b) => b.shotsHit / b.shotsFired - a.shotsHit / a.shotsFired)[0];
    if (sharpshooter) {
      const acc = Math.round((sharpshooter.shotsHit / sharpshooter.shotsFired) * 100);
      highlights.push({
        label: 'Sharpshooter',
        playerName: sharpshooter.nickname,
        value: `${acc}% ACC`,
      });
    }

    if (this.mode === 'king') {
      const king = [...standings].sort((a, b) => b.controlPoints - a.controlPoints)[0];
      if (king && king.controlPoints > 0) {
        highlights.push({
          label: 'Zone Anchor',
          playerName: king.nickname,
          value: `${Math.round(king.controlPoints)} PTS`,
        });
      }
    }

    return highlights;
  }

  private createRobot(
    id: string,
    nickname: string,
    robotType: RobotType,
    isBot: boolean,
    now: number,
    opts: AddPlayerOptions = {}
  ): ServerRobot {
    const cfg = ROBOT_CONFIGS[robotType];
    const occupied = Array.from(this.robots.values())
      .filter((r) => r.alive)
      .map((r) => ({ x: r.x, y: r.y, radius: r.radius }));

    const spawn = findSafeSpawnPosition(cfg.radius, occupied, this.arena);

    return {
      id,
      nickname,
      playerId: opts.playerId,
      robotType,
      isBot,
      team: opts.team ?? null,
      mass: cfg.mass,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      angle: Math.random() * Math.PI * 2 - Math.PI,
      radius: cfg.radius,
      health: cfg.maxHealth,
      maxHealth: cfg.maxHealth,
      kills: 0,
      deaths: 0,
      damageDealt: 0,
      shotsFired: 0,
      shotsHit: 0,
      controlPoints: 0,
      alive: true,
      respawnAt: 0,
      invulnerableUntil: now + GAME_CONFIG.SPAWN_INVULNERABILITY_MS,
      input: {
        up: false,
        down: false,
        left: false,
        right: false,
        aimAngle: 0,
        attacking: false,
        seq: 0,
      },
      lastAttackAt: 0,
      surgeUntil: 0,
      bladeSpin: robotType === 'spinner' ? 0.8 : 0,
      airborneStartAt: 0,
      airborneEndAt: 0,
      lastHitAt: 0,
      lastHazardAt: 0,
      lastInputAt: 0,
      contactCooldowns: new Map(),
      lastPosition: { x: spawn.x, y: spawn.y },
      strafeDir: Math.random() < 0.5 ? 1 : -1,
      strafeUntil: 0,
      cosmetics: opts.cosmetics ?? { ...DEFAULT_COSMETICS },
      rankTier: opts.rankTier,
      title: opts.title,
    };
  }

  private rebalanceBots(now: number): void {
    const humanCount = this.getHumanCount();
    if (humanCount === 0 || !this.fillBots) {
      if (this.mode !== 'survival' || humanCount === 0) {
        for (const [id, r] of this.robots.entries()) {
          if (r.isBot) this.robots.delete(id);
        }
        this.projectiles = [];
        return;
      }
    }

    if (this.mode === 'survival') {
      // Survival manages bots per wave
      return;
    }

    const desiredTotal =
      this.mode === 'team'
        ? Math.max(GAME_CONFIG.TARGET_TOTAL_ENTITIES, humanCount + (humanCount % 2))
        : GAME_CONFIG.TARGET_TOTAL_ENTITIES;

    const desiredBots = Math.max(0, desiredTotal - humanCount);
    const currentBots = Array.from(this.robots.values()).filter((r) => r.isBot);

    if (currentBots.length < desiredBots) {
      const toAdd = desiredBots - currentBots.length;
      for (let i = 0; i < toAdd; i++) {
        const botId = `bot-${this.nextBotId++}`;
        const botType = VALID_ROBOT_TYPES[Math.floor(Math.random() * VALID_ROBOT_TYPES.length)];
        const name = BOT_NAMES[(this.nextBotId + i) % BOT_NAMES.length];
        const team: TeamId = this.mode === 'team' ? this.pickBalancedTeam() : null;
        this.robots.set(botId, this.createRobot(botId, name, botType, true, now, { team }));
      }
    } else if (currentBots.length > desiredBots) {
      const toRemove = currentBots.length - desiredBots;
      for (let i = 0; i < toRemove; i++) {
        this.robots.delete(currentBots[i].id);
      }
    }
  }

  public step(dtSec: number, now: number): GameStateSnapshot {
    this.tickCount++;
    this.events = [];

    // Phase transitions
    if (this.phase === 'countdown' && now >= this.phaseEndsAt) {
      this.phase = 'active';
    } else if (this.phase === 'active' && now >= this.matchEndsAt) {
      this.endRound(this.mode === 'survival' ? 'survival' : 'time', now);
    } else if (this.phase === 'ended' && now >= this.phaseEndsAt) {
      this.startCountdown(now);
      this.rebalanceBots(now);
    }

    const allList = Array.from(this.robots.values());

    if (this.phase === 'ended') {
      if (this.summary) {
        this.summary.nextRoundInMs = Math.max(0, this.phaseEndsAt - now);
      }
      return this.buildSnapshot(now);
    }

    // 1. Respawns & AI input
    const aiDifficulty = this.mode === 'survival' ? Math.min(1.25, 0.85 + this.survivalWave * 0.08) : 1.0;
    for (const robot of allList) {
      if (!robot.alive) {
        // In survival mode, bots do not respawn mid-wave
        if (!(this.mode === 'survival' && robot.isBot) && now >= robot.respawnAt) {
          this.respawnRobot(robot, now);
        }
        continue;
      }

      if (robot.isBot) {
        robot.input = computeBotInput(robot, allList, now, {
          arena: this.arena,
          mode: this.mode,
          difficulty: aiDifficulty,
        });
      }
    }

    // During countdown, allow aiming only
    if (this.phase === 'countdown') {
      for (const robot of allList) {
        if (!robot.alive) continue;
        const cfg = ROBOT_CONFIGS[robot.robotType];
        robot.angle = rotateTowards(robot.angle, robot.input.aimAngle, cfg.turnRate * dtSec);
      }
      return this.buildSnapshot(now);
    }

    // 2. Acceleration, Momentum, Turning Inertia
    const dragFactor = Math.exp(-GAME_CONFIG.LINEAR_DRAG_PER_SEC * dtSec);
    for (const robot of allList) {
      if (!robot.alive) continue;

      const cfg = ROBOT_CONFIGS[robot.robotType];
      const isAirborne = now < robot.airborneEndAt;

      robot.angle = rotateTowards(robot.angle, robot.input.aimAngle, cfg.turnRate * dtSec);

      let moveX = (robot.input.right ? 1 : 0) - (robot.input.left ? 1 : 0);
      let moveY = (robot.input.down ? 1 : 0) - (robot.input.up ? 1 : 0);
      const inputLen = Math.hypot(moveX, moveY);
      if (inputLen > 0) {
        moveX /= inputLen;
        moveY /= inputLen;
      }

      const surgeMult =
        robot.robotType === 'spinner' && now < robot.surgeUntil
          ? cfg.surgeSpeedMultiplier ?? 1.5
          : 1;

      const controlScale = isAirborne ? 0.25 : 1;
      const accel = cfg.acceleration * surgeMult * controlScale;

      robot.vx += moveX * accel * dtSec;
      robot.vy += moveY * accel * dtSec;

      if (!isAirborne) {
        if (inputLen === 0) {
          robot.vx *= dragFactor;
          robot.vy *= dragFactor;
        } else {
          const currentSpeed = Math.hypot(robot.vx, robot.vy);
          const maxSpd = cfg.moveSpeed * surgeMult;
          if (currentSpeed > maxSpd) {
            const excessDecay = Math.exp(-4.5 * dtSec);
            const targetSpd = maxSpd + (currentSpeed - maxSpd) * excessDecay;
            robot.vx = (robot.vx / currentSpeed) * targetSpd;
            robot.vy = (robot.vy / currentSpeed) * targetSpd;
          }
        }
      }

      if (Math.hypot(robot.vx, robot.vy) < 3) {
        robot.vx = 0;
        robot.vy = 0;
      }

      if (robot.robotType === 'spinner') {
        const targetSpin =
          now < robot.surgeUntil
            ? 1.55
            : 0.85 + Math.min(0.25, Math.hypot(robot.vx, robot.vy) / 1200);
        robot.bladeSpin += (targetSpin - robot.bladeSpin) * Math.min(1, dtSec * 6);
      }

      const vel = { x: robot.vx, y: robot.vy };
      clampVelocity(vel, GAME_CONFIG.MAX_ROBOT_SPEED);
      robot.vx = vel.x;
      robot.vy = vel.y;
    }

    // 3. Substepped Position Integration & Collisions
    const substeps = GAME_CONFIG.PHYSICS_SUBSTEPS;
    const subDt = dtSec / substeps;
    for (let s = 0; s < substeps; s++) {
      for (const robot of allList) {
        if (!robot.alive) continue;
        robot.x += robot.vx * subDt;
        robot.y += robot.vy * subDt;

        const vel = { x: robot.vx, y: robot.vy };
        const col = resolveArenaCollisions(robot, vel, robot.radius, this.arena);
        robot.vx = vel.x;
        robot.vy = vel.y;

        if (col.maxWallImpactSpeed > 180) {
          this.events.push({
            type: 'wall_hit',
            x: robot.x,
            y: robot.y,
            intensity: Math.min(1, col.maxWallImpactSpeed / 600),
            color: '#fbbf24',
          });
        }
        if (col.bumperHit) {
          this.events.push({
            type: 'bumper',
            x: col.bumperHit.x,
            y: col.bumperHit.y,
            color: '#38bdf8',
          });
        }
      }

      for (let i = 0; i < allList.length; i++) {
        const a = allList[i];
        if (!a.alive) continue;
        for (let j = i + 1; j < allList.length; j++) {
          const b = allList[j];
          if (!b.alive) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minDist = a.radius + b.radius;

          if (dist < minDist) {
            const nx = dist > 0.001 ? dx / dist : 1;
            const ny = dist > 0.001 ? dy / dist : 0;
            const overlap = minDist - dist;

            const invMassA = 1 / a.mass;
            const invMassB = 1 / b.mass;
            const invMassSum = invMassA + invMassB;
            a.x -= nx * overlap * (invMassA / invMassSum);
            a.y -= ny * overlap * (invMassA / invMassSum);
            b.x += nx * overlap * (invMassB / invMassSum);
            b.y += ny * overlap * (invMassB / invMassSum);

            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;

            if (velAlongNormal < 0) {
              const e = GAME_CONFIG.ROBOT_RESTITUTION;
              const impulseMag = (-(1 + e) * velAlongNormal) / invMassSum;
              a.vx -= impulseMag * invMassA * nx;
              a.vy -= impulseMag * invMassA * ny;
              b.vx += impulseMag * invMassB * nx;
              b.vy += impulseMag * invMassB * ny;

              if (-velAlongNormal > 190) {
                this.events.push({
                  type: 'clash',
                  x: (a.x + b.x) / 2,
                  y: (a.y + b.y) / 2,
                  intensity: Math.min(1, -velAlongNormal / 600),
                  color: '#e2e8f0',
                });
              }
            }

            const velA = { x: a.vx, y: a.vy };
            resolveArenaCollisions(a, velA, a.radius, this.arena);
            clampVelocity(velA, GAME_CONFIG.MAX_ROBOT_SPEED);
            a.vx = velA.x;
            a.vy = velA.y;

            const velB = { x: b.vx, y: b.vy };
            resolveArenaCollisions(b, velB, b.radius, this.arena);
            clampVelocity(velB, GAME_CONFIG.MAX_ROBOT_SPEED);
            b.vx = velB.x;
            b.vy = velB.y;
          }
        }
      }
    }

    // 4. Floor Hazard Zones
    for (const robot of allList) {
      if (!robot.alive || now < robot.invulnerableUntil) continue;
      if (now < robot.airborneEndAt) continue;

      for (const haz of this.arena.hazards) {
        if (Math.hypot(robot.x - haz.x, robot.y - haz.y) < haz.radius + robot.radius * 0.4) {
          if (now - robot.lastHazardAt >= GAME_CONFIG.HAZARD_TICK_INTERVAL_MS) {
            robot.lastHazardAt = now;
            const angle = Math.atan2(robot.y - haz.y, robot.x - haz.x);
            this.events.push({
              type: 'hazard',
              x: robot.x,
              y: robot.y,
              color: haz.kind === 'plasma_vent' ? '#38bdf8' : '#f97316',
            });
            this.applyDamage(
              null,
              robot,
              GAME_CONFIG.HAZARD_DAMAGE_PER_TICK,
              180,
              angle,
              now,
              false
            );
          }
          break;
        }
      }
    }

    // 5. Attacks
    for (const robot of allList) {
      if (!robot.alive) continue;

      if (robot.robotType === 'spinner') {
        this.processSpinnerContact(robot, allList, now);
      }

      if (robot.input.attacking) {
        this.tryPrimaryAttack(robot, allList, now);
      }
    }

    // 6. Projectiles
    this.updateProjectiles(dtSec, allList, now);

    // 7. Mode-specific updates (King of the Arena / Survival)
    if (this.phase === 'active') {
      if (this.mode === 'king') {
        this.updateKota(dtSec, allList, now);
      } else if (this.mode === 'survival') {
        this.updateSurvival(now);
      }
    }

    return this.buildSnapshot(now);
  }

  private updateKota(dtSec: number, allList: ServerRobot[], now: number): void {
    const zone = this.arena.controlZone;
    const inside = allList.filter(
      (r) => r.alive && Math.hypot(r.x - zone.x, r.y - zone.y) <= zone.radius
    );

    if (inside.length === 0) {
      this.kotaControllerId = null;
      this.kotaControllerTeam = null;
      this.kotaContested = false;
      this.kotaProgress = Math.max(0, this.kotaProgress - dtSec * 0.5);
      return;
    }

    if (inside.length === 1) {
      const holder = inside[0];
      this.kotaControllerId = holder.id;
      this.kotaControllerTeam = holder.team;
      this.kotaContested = false;
      this.kotaProgress = Math.min(1, this.kotaProgress + dtSec * 1.2);
      if (this.kotaProgress >= 1) {
        holder.controlPoints += GAME_CONFIG.KOTA_POINTS_PER_SEC * dtSec;
        if (holder.controlPoints >= GAME_CONFIG.KOTA_POINT_TARGET) {
          this.endRound('score', now);
        }
      }
    } else {
      // Multiple robots inside zone: contested!
      this.kotaContested = true;
      this.kotaControllerId = null;
      this.kotaControllerTeam = null;
    }
  }

  private updateSurvival(now: number): void {
    const humans = Array.from(this.robots.values()).filter((r) => !r.isBot);
    const aliveHumans = humans.filter((r) => r.alive);
    if (humans.length > 0 && aliveHumans.length === 0) {
      this.endRound('survival', now);
      return;
    }

    const aliveBots = Array.from(this.robots.values()).filter((r) => r.isBot && r.alive);
    if (aliveBots.length === 0) {
      if (this.survivalWaveClearAt === 0) {
        this.survivalWaveClearAt = now + 2200;
        // Remove dead wave bots
        for (const [id, r] of this.robots.entries()) {
          if (r.isBot && !r.alive) this.robots.delete(id);
        }
      } else if (now >= this.survivalWaveClearAt) {
        this.survivalWaveClearAt = 0;
        this.survivalWave += 1;
        // Heal surviving humans & respawn downed allies
        for (const h of humans) {
          if (!h.alive) {
            this.respawnRobot(h, now);
          } else {
            h.health = Math.min(h.maxHealth, h.health + Math.round(h.maxHealth * 0.35));
          }
        }
        this.spawnSurvivalWave(this.survivalWave, now);
      }
    }
  }

  private areAllies(a: ServerRobot | null, b: ServerRobot): boolean {
    if (!a) return false;
    if (a.id === b.id) return true;
    if (a.team && b.team && a.team === b.team) return true;
    return false;
  }

  private processSpinnerContact(
    spinner: ServerRobot,
    allRobots: ServerRobot[],
    now: number
  ): void {
    const cfg = ROBOT_CONFIGS.spinner;
    const bladeReach = cfg.bladeRadius ?? 41;
    const contactCd = cfg.contactCooldownMs ?? 300;
    const isSurging = now < spinner.surgeUntil;

    for (const target of allRobots) {
      if (target.id === spinner.id || !target.alive) continue;
      if (this.areAllies(spinner, target)) continue;
      if (now < target.invulnerableUntil) continue;

      const dist = Math.hypot(target.x - spinner.x, target.y - spinner.y);
      if (dist <= bladeReach + target.radius) {
        const nextAllowed = spinner.contactCooldowns.get(target.id) ?? 0;
        if (now >= nextAllowed) {
          spinner.contactCooldowns.set(target.id, now + contactCd);
          spinner.bladeSpin = Math.max(0.45, spinner.bladeSpin - 0.18);

          const dmg = isSurging ? Math.round(cfg.damage * 1.25) : cfg.damage;
          const kb = isSurging ? cfg.knockback * 1.35 : cfg.knockback;
          const angle = Math.atan2(target.y - spinner.y, target.x - spinner.x);
          this.applyDamage(spinner, target, dmg, kb, angle, now, false);
        }
      }
    }
  }

  private tryPrimaryAttack(
    attacker: ServerRobot,
    allRobots: ServerRobot[],
    now: number
  ): void {
    const cfg = ROBOT_CONFIGS[attacker.robotType];
    if (now - attacker.lastAttackAt < cfg.cooldownMs) return;
    attacker.lastAttackAt = now;

    if (attacker.robotType === 'spinner') {
      attacker.surgeUntil = now + (cfg.surgeDurationMs ?? 400);
      attacker.bladeSpin = 1.6;
      const surgeImpulse = 340 / attacker.mass;
      attacker.vx += Math.cos(attacker.angle) * surgeImpulse;
      attacker.vy += Math.sin(attacker.angle) * surgeImpulse;
      return;
    }

    if (attacker.robotType === 'flipper') {
      const range = cfg.attackRange ?? 98;
      const halfArc = (cfg.attackArcRad ?? Math.PI * 0.6) / 2;

      attacker.vx += Math.cos(attacker.angle) * (cfg.recoilImpulse / attacker.mass);
      attacker.vy += Math.sin(attacker.angle) * (cfg.recoilImpulse / attacker.mass);
      attacker.shotsFired += 1;

      this.events.push({
        type: 'flip',
        x: attacker.x + Math.cos(attacker.angle) * (attacker.radius + 18),
        y: attacker.y + Math.sin(attacker.angle) * (attacker.radius + 18),
        angle: attacker.angle,
        color: cfg.accentColor,
        attackerId: attacker.id,
      });

      let hitAny = false;
      for (const target of allRobots) {
        if (target.id === attacker.id || !target.alive) continue;
        if (this.areAllies(attacker, target)) continue;
        if (now < target.invulnerableUntil) continue;

        const dx = target.x - attacker.x;
        const dy = target.y - attacker.y;
        const dist = Math.hypot(dx, dy);
        if (dist > range + target.radius) continue;

        const angleToTarget = Math.atan2(dy, dx);
        const angleDiff = Math.abs(normalizeAngle(angleToTarget - attacker.angle));
        if (angleDiff <= halfArc) {
          hitAny = true;
          this.applyDamage(
            attacker,
            target,
            cfg.damage,
            cfg.knockback,
            angleToTarget,
            now,
            true
          );
        }
      }
      if (hitAny) attacker.shotsHit += 1;
      return;
    }

    if (attacker.robotType === 'shooter') {
      const speed = cfg.projectileSpeed ?? 840;
      const muzzleDist = attacker.radius + 14;
      const px = attacker.x + Math.cos(attacker.angle) * muzzleDist;
      const py = attacker.y + Math.sin(attacker.angle) * muzzleDist;

      attacker.vx -= Math.cos(attacker.angle) * (cfg.recoilImpulse / attacker.mass);
      attacker.vy -= Math.sin(attacker.angle) * (cfg.recoilImpulse / attacker.mass);
      attacker.shotsFired += 1;

      this.events.push({
        type: 'shoot',
        x: px,
        y: py,
        angle: attacker.angle,
        color: cfg.accentColor,
        attackerId: attacker.id,
      });

      this.projectiles.push({
        id: `p-${this.nextProjId++}`,
        ownerId: attacker.id,
        team: attacker.team,
        x: px,
        y: py,
        vx: Math.cos(attacker.angle) * speed,
        vy: Math.sin(attacker.angle) * speed,
        radius: cfg.projectileRadius ?? 7,
        damage: cfg.damage,
        knockback: cfg.knockback,
        distanceTraveled: 0,
        maxRange: cfg.projectileRange ?? 800,
        color: cfg.accentColor,
      });
    }
  }

  private updateProjectiles(
    dtSec: number,
    allRobots: ServerRobot[],
    now: number
  ): void {
    const surviving: ServerProjectile[] = [];
    const substeps = GAME_CONFIG.PHYSICS_SUBSTEPS;
    const subDt = dtSec / substeps;

    for (const proj of this.projectiles) {
      let destroyed = false;

      for (let s = 0; s < substeps; s++) {
        const stepX = proj.vx * subDt;
        const stepY = proj.vy * subDt;
        proj.x += stepX;
        proj.y += stepY;
        proj.distanceTraveled += Math.hypot(stepX, stepY);

        if (proj.distanceTraveled >= proj.maxRange) {
          destroyed = true;
          break;
        }

        if (overlapsAnyWall(proj.x, proj.y, proj.radius, this.arena)) {
          this.events.push({
            type: 'wall_hit',
            x: proj.x,
            y: proj.y,
            color: proj.color,
            intensity: 0.5,
          });
          destroyed = true;
          break;
        }

        for (const target of allRobots) {
          if (!target.alive || target.id === proj.ownerId) continue;
          if (proj.team && target.team && proj.team === target.team) continue;
          if (now < target.invulnerableUntil) continue;

          const dist = Math.hypot(target.x - proj.x, target.y - proj.y);
          if (dist <= target.radius + proj.radius) {
            const attacker = this.robots.get(proj.ownerId);
            if (attacker) attacker.shotsHit += 1;
            const angle = Math.atan2(proj.vy, proj.vx);
            this.applyDamage(
              attacker ?? null,
              target,
              proj.damage,
              proj.knockback,
              angle,
              now,
              false
            );
            destroyed = true;
            break;
          }
        }

        if (destroyed) break;
      }

      if (!destroyed) surviving.push(proj);
    }

    this.projectiles = surviving;
  }

  private applyDamage(
    attacker: ServerRobot | null,
    target: ServerRobot,
    damage: number,
    knockback: number,
    angle: number,
    now: number,
    launchAirborne: boolean
  ): void {
    const actualDamage = Math.min(target.health, damage);
    target.health = Math.max(0, target.health - damage);
    target.lastHitAt = now;

    const impulse = knockback / target.mass;
    target.vx += Math.cos(angle) * impulse;
    target.vy += Math.sin(angle) * impulse;

    if (launchAirborne) {
      target.airborneStartAt = now;
      target.airborneEndAt = now + 460;
    }

    if (attacker && attacker.id !== target.id) {
      attacker.damageDealt += actualDamage;
    }

    this.events.push({
      type: 'hit',
      x: target.x - Math.cos(angle) * (target.radius * 0.6),
      y: target.y - Math.sin(angle) * (target.radius * 0.6),
      angle,
      color: attacker ? ROBOT_CONFIGS[attacker.robotType].accentColor : '#ff7b00',
      targetId: target.id,
      attackerId: attacker?.id,
    });

    if (target.health <= 0 && target.alive) {
      target.alive = false;
      target.deaths += 1;
      target.respawnAt =
        now +
        (target.isBot ? GAME_CONFIG.BOT_RESPAWN_DELAY_MS : GAME_CONFIG.RESPAWN_DELAY_MS);

      if (attacker && attacker.id !== target.id) {
        attacker.kills += 1;
        if (this.mode === 'team' && attacker.team) {
          this.teamScores[attacker.team] += 1;
        }
      }

      this.events.push({
        type: 'death',
        x: target.x,
        y: target.y,
        color: ROBOT_CONFIGS[target.robotType].accentColor,
        targetId: target.id,
        attackerId: attacker?.id,
        killerName: attacker ? attacker.nickname : 'ARENA HAZARD',
        victimName: target.nickname,
        weaponType: attacker?.robotType,
      });

      if (this.phase === 'active') {
        if (this.mode === 'classic' && attacker && attacker.kills >= GAME_CONFIG.MATCH_KILL_TARGET) {
          this.endRound('kills', now);
        } else if (
          this.mode === 'team' &&
          (this.teamScores.red >= GAME_CONFIG.TEAM_KILL_TARGET ||
            this.teamScores.blue >= GAME_CONFIG.TEAM_KILL_TARGET)
        ) {
          this.endRound('kills', now);
        }
      }
    }
  }

  private respawnRobot(robot: ServerRobot, now: number): void {
    const occupied = Array.from(this.robots.values())
      .filter((r) => r.alive && r.id !== robot.id)
      .map((r) => ({ x: r.x, y: r.y, radius: r.radius }));

    const pos = findSafeSpawnPosition(robot.radius, occupied, this.arena);
    robot.x = pos.x;
    robot.y = pos.y;
    robot.vx = 0;
    robot.vy = 0;
    robot.health = robot.maxHealth;
    robot.alive = true;
    robot.surgeUntil = 0;
    robot.airborneStartAt = 0;
    robot.airborneEndAt = 0;
    robot.invulnerableUntil = now + GAME_CONFIG.SPAWN_INVULNERABILITY_MS;
    robot.contactCooldowns.clear();
  }

  private buildLeaderboard(): LeaderboardEntry[] {
    const list: LeaderboardEntry[] = [];
    for (const r of this.robots.values()) {
      list.push({
        id: r.id,
        nickname: r.nickname,
        robotType: r.robotType,
        isBot: r.isBot,
        team: r.team,
        kills: r.kills,
        deaths: r.deaths,
        damageDealt: Math.round(r.damageDealt),
        shotsFired: r.shotsFired,
        shotsHit: r.shotsHit,
        controlPoints: Math.round(r.controlPoints),
        rankTier: r.rankTier,
        title: r.title,
      });
    }
    if (this.mode === 'king') {
      list.sort(
        (a, b) =>
          b.controlPoints - a.controlPoints ||
          b.kills - a.kills ||
          b.damageDealt - a.damageDealt
      );
    } else {
      list.sort(
        (a, b) => b.kills - a.kills || b.damageDealt - a.damageDealt || a.deaths - b.deaths
      );
    }
    return list;
  }

  private buildSnapshot(now: number): GameStateSnapshot {
    const robots: RobotSnapshot[] = [];
    for (const r of this.robots.values()) {
      let airborne = 0;
      if (now < r.airborneEndAt && r.airborneEndAt > r.airborneStartAt) {
        const p = (now - r.airborneStartAt) / (r.airborneEndAt - r.airborneStartAt);
        airborne = Math.sin(p * Math.PI);
      }

      robots.push({
        id: r.id,
        nickname: r.nickname,
        robotType: r.robotType,
        isBot: r.isBot,
        team: r.team,
        x: Math.round(r.x * 10) / 10,
        y: Math.round(r.y * 10) / 10,
        vx: Math.round(r.vx),
        vy: Math.round(r.vy),
        angle: Math.round(r.angle * 1000) / 1000,
        health: r.health,
        maxHealth: r.maxHealth,
        kills: r.kills,
        deaths: r.deaths,
        damageDealt: Math.round(r.damageDealt),
        shotsFired: r.shotsFired,
        shotsHit: r.shotsHit,
        controlPoints: Math.round(r.controlPoints),
        alive: r.alive,
        respawnAt: r.respawnAt,
        lastAttackAt: r.lastAttackAt,
        surgeActive: r.robotType === 'spinner' && now < r.surgeUntil,
        bladeSpin: Math.round(r.bladeSpin * 100) / 100,
        airborne: Math.round(airborne * 100) / 100,
        lastHitAt: r.lastHitAt,
        cosmetics: r.cosmetics,
        rankTier: r.rankTier,
      });
    }

    const projectiles: ProjectileSnapshot[] = this.projectiles.map((p) => ({
      id: p.id,
      ownerId: p.ownerId,
      team: p.team,
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      vx: p.vx,
      vy: p.vy,
      radius: p.radius,
      color: p.color,
    }));

    const kota: KotaState | undefined =
      this.mode === 'king'
        ? {
            x: this.arena.controlZone.x,
            y: this.arena.controlZone.y,
            radius: this.arena.controlZone.radius,
            controllerId: this.kotaControllerId,
            controllerTeam: this.kotaControllerTeam,
            contested: this.kotaContested,
            progress: Math.round(this.kotaProgress * 100) / 100,
          }
        : undefined;

    const survivalEnemiesRemaining =
      this.mode === 'survival'
        ? Array.from(this.robots.values()).filter((r) => r.isBot && r.alive).length
        : undefined;

    return {
      serverTime: now,
      tick: this.tickCount,
      roomId: this.roomId,
      mode: this.mode,
      arenaId: this.arena.id,
      phase: this.phase,
      phaseEndsAt: this.phaseEndsAt,
      matchTimeRemainingMs:
        this.phase === 'active'
          ? Math.max(0, this.matchEndsAt - now)
          : this.phase === 'countdown'
          ? this.getMatchDurationMs()
          : 0,
      teamScores: this.mode === 'team' ? { ...this.teamScores } : undefined,
      survivalWave: this.mode === 'survival' ? this.survivalWave : undefined,
      survivalEnemiesRemaining,
      kota,
      spectatorCount: this.spectators.size,
      robots,
      projectiles,
      events: this.events,
      leaderboard: this.buildLeaderboard(),
      summary: this.summary,
    };
  }
}
