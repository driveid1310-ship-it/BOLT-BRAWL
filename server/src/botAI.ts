import { ARENAS } from '../../shared/arenas';
import { GAME_CONFIG, ROBOT_CONFIGS } from '../../shared/config';
import {
  ArenaDefinition,
  GameMode,
  PlayerInput,
  RobotType,
  TeamId,
} from '../../shared/types';
import { hasLineOfSight, overlapsAnyWall } from './physics';

export interface BotEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  robotType: RobotType;
  alive: boolean;
  team?: TeamId;
  health?: number;
  maxHealth?: number;
  bladeSpin?: number;
  lastPosition: { x: number; y: number };
  strafeDir: number;
  strafeUntil: number;
}

export interface BotAIContext {
  arena?: ArenaDefinition;
  mode?: GameMode;
  difficulty?: number; // 0.6 (easy) .. 1.0 (standard) .. 1.3 (late survival waves - affects reaction/aim, never stats)
}

/**
 * Computes tactical AI input for a bot using the exact same PlayerInput interface as human players.
 */
export function computeBotInput(
  bot: BotEntity,
  allRobots: BotEntity[],
  now: number,
  ctx: BotAIContext = {}
): PlayerInput {
  const arena = ctx.arena ?? ARENAS.foundry;
  const mode = ctx.mode ?? 'classic';
  const difficulty = ctx.difficulty ?? 1.0;

  const myHp = bot.health ?? 100;
  const myMaxHp = bot.maxHealth ?? 100;
  const hpRatio = myHp / Math.max(1, myMaxHp);

  // 1. Target prioritization (respect teams, survival mode, low HP, line of sight, and bot coordination)
  let bestTarget: BotEntity | null = null;
  let bestScore = Infinity;

  for (const other of allRobots) {
    if (other.id === bot.id || !other.alive) continue;
    if (bot.team && other.team && bot.team === other.team) continue;

    const dist = Math.hypot(other.x - bot.x, other.y - bot.y);
    const los = hasLineOfSight(bot.x, bot.y, other.x, other.y, arena);
    const sightPenalty = los ? 0 : 320;

    // Prioritize wounded targets & dangerous nearby threats
    const otherHpRatio = (other.health ?? 100) / Math.max(1, other.maxHealth ?? 100);
    const lowHpBonus = (1 - otherHpRatio) * 180;

    // Role-specific target preference
    let roleBias = 0;
    if (bot.robotType === 'spinner' && other.robotType === 'shooter') roleBias = -90;
    if (bot.robotType === 'shooter' && other.robotType === 'flipper') roleBias = -60;

    // KOTA: prioritize enemies inside or near the control zone
    let kotaBias = 0;
    if (mode === 'king') {
      const dZone = Math.hypot(other.x - arena.controlZone.x, other.y - arena.controlZone.y);
      if (dZone < arena.controlZone.radius + 80) kotaBias = -140;
    }

    // Coordination: slight spread so bots don't all tunnel one target unless team focus
    const hashBias = ((bot.id.charCodeAt(bot.id.length - 1) + other.id.charCodeAt(other.id.length - 1)) % 3) * 35;

    const score = dist + sightPenalty - lowHpBonus + roleBias + kotaBias + hashBias;
    if (score < bestScore) {
      bestScore = score;
      bestTarget = other;
    }
  }

  if (!bestTarget) {
    // In King of the Arena, move toward control zone if no enemies alive
    if (mode === 'king') {
      const zdx = arena.controlZone.x - bot.x;
      const zdy = arena.controlZone.y - bot.y;
      const zdist = Math.hypot(zdx, zdy);
      if (zdist > 60) {
        return {
          up: zdy < -20,
          down: zdy > 20,
          left: zdx < -20,
          right: zdx > 20,
          aimAngle: Math.atan2(zdy, zdx),
          attacking: false,
          seq: 0,
        };
      }
    }
    return {
      up: false,
      down: false,
      left: false,
      right: false,
      aimAngle: bot.angle,
      attacking: false,
      seq: 0,
    };
  }

  const dx = bestTarget.x - bot.x;
  const dy = bestTarget.y - bot.y;
  const dist = Math.hypot(dx, dy);
  const directAngle = Math.atan2(dy, dx);
  const los = hasLineOfSight(bot.x, bot.y, bestTarget.x, bestTarget.y, arena);

  // Unstick detection
  const movedDist = Math.hypot(bot.x - bot.lastPosition.x, bot.y - bot.lastPosition.y);
  if (movedDist < 1.2 && now > bot.strafeUntil) {
    bot.strafeDir = Math.random() < 0.5 ? 1 : -1;
    bot.strafeUntil = now + 520;
  }
  bot.lastPosition = { x: bot.x, y: bot.y };

  let moveX = 0;
  let moveY = 0;
  let aimAngle = directAngle;
  let attacking = false;
  const cfg = ROBOT_CONFIGS[bot.robotType];

  // 2. Robot-Specific Tactical Behavior
  if (bot.robotType === 'spinner') {
    // Vortex Spinner: Aggressive close-range pursuit, flanking, spin & surge management
    const flankOffset = dist < 240 && dist > 70 ? 0.42 * bot.strafeDir : 0;
    const approachAngle = directAngle + flankOffset;

    if (now < bot.strafeUntil) {
      const perp = directAngle + (Math.PI / 2) * bot.strafeDir;
      moveX = Math.cos(perp);
      moveY = Math.sin(perp);
    } else if (dist > 44 || !los) {
      moveX = Math.cos(approachAngle);
      moveY = Math.sin(approachAngle);
    } else {
      // Orbit tightly to keep sawblade grinding
      const orbit = directAngle + (Math.PI / 2.3) * bot.strafeDir;
      moveX = Math.cos(orbit) * 0.8 + Math.cos(directAngle) * 0.35;
      moveY = Math.sin(orbit) * 0.8 + Math.sin(directAngle) * 0.35;
    }

    // Overdrive surge when closing in with clear LOS and sufficient blade spin
    const bladeReady = (bot.bladeSpin ?? 0.9) >= 0.65;
    attacking = dist < 260 && dist > 55 && los && bladeReady;
  } else if (bot.robotType === 'flipper') {
    // Hydra Flipper: Defensive positioning, opportunistic launches into hazards, escape when low HP
    if (hpRatio < 0.3 && dist < 220) {
      // Tactical escape away from threat
      moveX = -Math.cos(directAngle) * 0.85 + Math.cos(directAngle + Math.PI / 2) * 0.45 * bot.strafeDir;
      moveY = -Math.sin(directAngle) * 0.85 + Math.sin(directAngle + Math.PI / 2) * 0.45 * bot.strafeDir;
    } else if (now < bot.strafeUntil) {
      const perp = directAngle + (Math.PI / 2) * bot.strafeDir;
      moveX = Math.cos(perp);
      moveY = Math.sin(perp);
    } else if (dist > 95 || !los) {
      moveX = Math.cos(directAngle);
      moveY = Math.sin(directAngle);
    } else {
      // Position behind target relative to nearest hazard if possible
      let bestHazAngle = directAngle;
      let nearestHazDist = Infinity;
      for (const haz of arena.hazards) {
        const hd = Math.hypot(haz.x - bestTarget.x, haz.y - bestTarget.y);
        if (hd < nearestHazDist) {
          nearestHazDist = hd;
          bestHazAngle = Math.atan2(haz.y - bestTarget.y, haz.x - bestTarget.x);
        }
      }
      if (nearestHazDist < 360) {
        // Steer slightly to align launch toward hazard
        const idealX = bestTarget.x - Math.cos(bestHazAngle) * 58;
        const idealY = bestTarget.y - Math.sin(bestHazAngle) * 58;
        const toIdeal = Math.atan2(idealY - bot.y, idealX - bot.x);
        moveX = Math.cos(toIdeal);
        moveY = Math.sin(toIdeal);
      } else {
        const orbit = directAngle + (Math.PI / 2) * bot.strafeDir;
        moveX = Math.cos(orbit) * 0.7;
        moveY = Math.sin(orbit) * 0.7;
      }
    }

    const attackReach = (cfg.attackRange ?? 98) + bestTarget.radius + 8;
    attacking = dist <= attackReach && los;
  } else {
    // Rail-MK4 Shooter: Distance management, projectile lead prediction, kiting, tactical retreat
    const projSpeed = cfg.projectileSpeed ?? 840;
    const travelTime = Math.min(0.85, dist / projSpeed) * Math.min(1.15, difficulty);
    const predX = bestTarget.x + bestTarget.vx * travelTime;
    const predY = bestTarget.y + bestTarget.vy * travelTime;
    aimAngle = Math.atan2(predY - bot.y, predX - bot.x);

    const idealDist = hpRatio < 0.35 ? 460 : 370;
    if (now < bot.strafeUntil) {
      const perp = directAngle + (Math.PI / 2) * bot.strafeDir;
      moveX = Math.cos(perp);
      moveY = Math.sin(perp);
    } else if (dist < idealDist - 90) {
      // Kite backwards + lateral strafe
      const kiteAngle = directAngle + Math.PI + 0.45 * bot.strafeDir;
      moveX = Math.cos(kiteAngle);
      moveY = Math.sin(kiteAngle);
    } else if (dist > idealDist + 110 || !los) {
      moveX = Math.cos(directAngle);
      moveY = Math.sin(directAngle);
    } else {
      // Strafe perpendicular at optimal range
      const strafe = directAngle + (Math.PI / 2) * bot.strafeDir;
      moveX = Math.cos(strafe) * 0.85;
      moveY = Math.sin(strafe) * 0.85;
    }

    attacking = dist <= (cfg.projectileRange ?? 800) * 0.94 && los;
  }

  // 3. King of the Arena objective pull (when healthy and not in immediate duel)
  if (mode === 'king' && hpRatio > 0.45) {
    const zdx = arena.controlZone.x - bot.x;
    const zdy = arena.controlZone.y - bot.y;
    const zdist = Math.hypot(zdx, zdy);
    if (zdist > arena.controlZone.radius * 0.75) {
      const pull = dist > 380 ? 0.8 : 0.3;
      moveX += (zdx / zdist) * pull;
      moveY += (zdy / zdist) * pull;
    }
  }

  // 4. Obstacle & Wall Avoidance (multi-probe steering)
  const moveLen = Math.hypot(moveX, moveY);
  if (moveLen > 0.01) {
    const nx = moveX / moveLen;
    const ny = moveY / moveLen;
    const probeX = bot.x + nx * 64;
    const probeY = bot.y + ny * 64;
    if (overlapsAnyWall(probeX, probeY, bot.radius + 4, arena)) {
      const baseAngle = Math.atan2(ny, nx);
      const leftAngle = baseAngle - Math.PI / 2.3;
      const rightAngle = baseAngle + Math.PI / 2.3;
      const leftBlocked = overlapsAnyWall(
        bot.x + Math.cos(leftAngle) * 60,
        bot.y + Math.sin(leftAngle) * 60,
        bot.radius,
        arena
      );
      const chosen = leftBlocked ? rightAngle : leftAngle;
      moveX = Math.cos(chosen);
      moveY = Math.sin(chosen);
    }
  }

  // 5. Intelligent Hazard Avoidance
  for (const haz of arena.hazards) {
    const hdx = bot.x - haz.x;
    const hdy = bot.y - haz.y;
    const hdist = Math.hypot(hdx, hdy);
    const dangerRadius = haz.radius + bot.radius + 54;
    if (hdist < dangerRadius && hdist > 0.01) {
      const weight = ((dangerRadius - hdist) / dangerRadius) * 2.2;
      moveX += (hdx / hdist) * weight;
      moveY += (hdy / hdist) * weight;
    }
  }

  // 6. Allied / Robot Collision Avoidance (prevent clumping)
  for (const other of allRobots) {
    if (other.id === bot.id || !other.alive) continue;
    const odx = bot.x - other.x;
    const ody = bot.y - other.y;
    const odist = Math.hypot(odx, ody);
    const minSep = bot.radius + other.radius + 22;
    if (odist < minSep && odist > 0.01) {
      const push = (other.team && bot.team === other.team) ? 1.1 : 0.45;
      moveX += (odx / odist) * push;
      moveY += (ody / odist) * push;
    }
  }

  // 7. Outer boundary margin
  const margin = GAME_CONFIG.WALL_THICKNESS + 90;
  if (bot.x < margin) moveX += 0.9;
  if (bot.x > arena.width - margin) moveX -= 0.9;
  if (bot.y < margin) moveY += 0.9;
  if (bot.y > arena.height - margin) moveY -= 0.9;

  return {
    up: moveY < -0.25,
    down: moveY > 0.25,
    left: moveX < -0.25,
    right: moveX > 0.25,
    aimAngle,
    attacking,
    seq: 0,
  };
}
