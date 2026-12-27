import { ARENA_HAZARDS, GAME_CONFIG, ROBOT_CONFIGS } from '../../shared/config';
import { PlayerInput, RobotType } from '../../shared/types';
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
  lastPosition: { x: number; y: number };
  strafeDir: number;
  strafeUntil: number;
}

/**
 * Computes AI input for a bot using the exact same input interface as human players.
 */
export function computeBotInput(
  bot: BotEntity,
  allRobots: BotEntity[],
  now: number
): PlayerInput {
  let nearest: BotEntity | null = null;
  let nearestScore = Infinity;

  for (const other of allRobots) {
    if (other.id === bot.id || !other.alive) continue;
    const dist = Math.hypot(other.x - bot.x, other.y - bot.y);
    const sightPenalty = hasLineOfSight(bot.x, bot.y, other.x, other.y) ? 0 : 350;
    const score = dist + sightPenalty;
    if (score < nearestScore) {
      nearestScore = score;
      nearest = other;
    }
  }

  if (!nearest) {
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

  const dx = nearest.x - bot.x;
  const dy = nearest.y - bot.y;
  const dist = Math.hypot(dx, dy);
  const targetAngle = Math.atan2(dy, dx);
  const los = hasLineOfSight(bot.x, bot.y, nearest.x, nearest.y);

  const movedDist = Math.hypot(bot.x - bot.lastPosition.x, bot.y - bot.lastPosition.y);
  if (movedDist < 1.2 && now > bot.strafeUntil) {
    bot.strafeDir = Math.random() < 0.5 ? 1 : -1;
    bot.strafeUntil = now + 550;
  }
  bot.lastPosition = { x: bot.x, y: bot.y };

  let desiredDist = 45;
  if (bot.robotType === 'flipper') desiredDist = 65;
  else if (bot.robotType === 'shooter') desiredDist = 340;

  let moveX = 0;
  let moveY = 0;

  if (now < bot.strafeUntil) {
    const perpAngle = targetAngle + (Math.PI / 2) * bot.strafeDir;
    moveX = Math.cos(perpAngle);
    moveY = Math.sin(perpAngle);
  } else if (dist > desiredDist + 30 || !los) {
    moveX = Math.cos(targetAngle);
    moveY = Math.sin(targetAngle);
  } else if (bot.robotType === 'shooter' && dist < desiredDist - 80) {
    moveX = -Math.cos(targetAngle);
    moveY = -Math.sin(targetAngle);
  } else {
    const orbitAngle = targetAngle + (Math.PI / 2) * bot.strafeDir;
    moveX = Math.cos(orbitAngle) * 0.65;
    moveY = Math.sin(orbitAngle) * 0.65;
  }

  // Avoid walls ahead
  const probeX = bot.x + moveX * 62;
  const probeY = bot.y + moveY * 62;
  if (overlapsAnyWall(probeX, probeY, bot.radius)) {
    const avoidAngle = Math.atan2(moveY, moveX) + (Math.PI / 2.2) * bot.strafeDir;
    moveX = Math.cos(avoidAngle);
    moveY = Math.sin(avoidAngle);
  }

  // Steer away from floor hazards
  for (const haz of ARENA_HAZARDS) {
    const hdx = bot.x - haz.x;
    const hdy = bot.y - haz.y;
    const hdist = Math.hypot(hdx, hdy);
    if (hdist < haz.radius + bot.radius + 45 && hdist > 0.01) {
      moveX += (hdx / hdist) * 1.4;
      moveY += (hdy / hdist) * 1.4;
    }
  }

  const margin = GAME_CONFIG.WALL_THICKNESS + 90;
  if (bot.x < margin) moveX += 0.8;
  if (bot.x > GAME_CONFIG.ARENA_WIDTH - margin) moveX -= 0.8;
  if (bot.y < margin) moveY += 0.8;
  if (bot.y > GAME_CONFIG.ARENA_HEIGHT - margin) moveY -= 0.8;

  let attacking = false;
  const cfg = ROBOT_CONFIGS[bot.robotType];
  if (bot.robotType === 'spinner') {
    attacking = dist < 240 && dist > 60 && los;
  } else if (bot.robotType === 'flipper') {
    attacking = dist <= (cfg.attackRange ?? 98) + nearest.radius + 8;
  } else if (bot.robotType === 'shooter') {
    attacking = dist <= (cfg.projectileRange ?? 800) * 0.9 && los;
  }

  return {
    up: moveY < -0.25,
    down: moveY > 0.25,
    left: moveX < -0.25,
    right: moveX > 0.25,
    aimAngle: targetAngle,
    attacking,
    seq: 0,
  };
}
