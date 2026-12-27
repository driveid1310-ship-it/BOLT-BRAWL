import { ARENAS } from '../../shared/arenas';
import { GAME_CONFIG } from '../../shared/config';
import { ArenaDefinition, ArenaWall, Vec2 } from '../../shared/types';

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function clampVelocity(vel: Vec2, maxSpeed: number): void {
  const spd = Math.hypot(vel.x, vel.y);
  if (spd > maxSpeed) {
    const scale = maxSpeed / spd;
    vel.x *= scale;
    vel.y *= scale;
  }
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Rotates `current` toward `target` by at most `maxStep` radians.
 */
export function rotateTowards(current: number, target: number, maxStep: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxStep) return normalizeAngle(target);
  return normalizeAngle(current + Math.sign(diff) * maxStep);
}

/**
 * Resolve circle vs axis-aligned wall collision with velocity bounce/scrape.
 * Returns the normal impact speed (> 0 if collided).
 */
export function resolveCircleWallWithBounce(
  pos: Vec2,
  vel: Vec2,
  radius: number,
  wall: ArenaWall,
  restitution: number
): number {
  const closestX = clamp(pos.x, wall.x, wall.x + wall.width);
  const closestY = clamp(pos.y, wall.y, wall.y + wall.height);

  const dx = pos.x - closestX;
  const dy = pos.y - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) return 0;

  let nx = 0;
  let ny = 0;
  let overlap = 0;

  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    nx = dx / dist;
    ny = dy / dist;
    overlap = radius - dist;
  } else {
    const leftPen = pos.x - wall.x;
    const rightPen = wall.x + wall.width - pos.x;
    const topPen = pos.y - wall.y;
    const bottomPen = wall.y + wall.height - pos.y;
    const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
    if (minPen === leftPen) {
      nx = -1;
      overlap = leftPen + radius;
    } else if (minPen === rightPen) {
      nx = 1;
      overlap = rightPen + radius;
    } else if (minPen === topPen) {
      ny = -1;
      overlap = topPen + radius;
    } else {
      ny = 1;
      overlap = bottomPen + radius;
    }
  }

  pos.x += nx * overlap;
  pos.y += ny * overlap;

  const vn = vel.x * nx + vel.y * ny;
  if (vn < 0) {
    vel.x -= (1 + restitution) * vn * nx;
    vel.y -= (1 + restitution) * vn * ny;
    return -vn;
  }
  return 0;
}

export interface ArenaCollisionResult {
  maxWallImpactSpeed: number;
  bumperHit: { x: number; y: number } | null;
}

/**
 * Resolves outer bounds, all arena walls, and kinetic bumper pillars with realistic bounce.
 */
export function resolveArenaCollisions(
  pos: Vec2,
  vel: Vec2,
  radius: number,
  arena: ArenaDefinition = ARENAS.foundry
): ArenaCollisionResult {
  const pad = GAME_CONFIG.WALL_THICKNESS + radius;
  const rest = GAME_CONFIG.WALL_RESTITUTION;
  let maxImpact = 0;
  let bumperHit: { x: number; y: number } | null = null;

  if (pos.x < pad) {
    pos.x = pad;
    if (vel.x < 0) {
      maxImpact = Math.max(maxImpact, -vel.x);
      vel.x = -vel.x * rest;
    }
  } else if (pos.x > arena.width - pad) {
    pos.x = arena.width - pad;
    if (vel.x > 0) {
      maxImpact = Math.max(maxImpact, vel.x);
      vel.x = -vel.x * rest;
    }
  }

  if (pos.y < pad) {
    pos.y = pad;
    if (vel.y < 0) {
      maxImpact = Math.max(maxImpact, -vel.y);
      vel.y = -vel.y * rest;
    }
  } else if (pos.y > arena.height - pad) {
    pos.y = arena.height - pad;
    if (vel.y > 0) {
      maxImpact = Math.max(maxImpact, vel.y);
      vel.y = -vel.y * rest;
    }
  }

  for (let pass = 0; pass < 2; pass++) {
    for (const wall of arena.walls) {
      const impact = resolveCircleWallWithBounce(pos, vel, radius, wall, rest);
      if (impact > maxImpact) maxImpact = impact;
    }

    // Kinetic bumper pillars
    for (const bmp of arena.bumpers) {
      const dx = pos.x - bmp.x;
      const dy = pos.y - bmp.y;
      const dist = Math.hypot(dx, dy);
      const minDist = radius + bmp.radius;
      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        pos.x = bmp.x + nx * minDist;
        pos.y = bmp.y + ny * minDist;

        const vn = vel.x * nx + vel.y * ny;
        const bounceSpeed = Math.max(GAME_CONFIG.BUMPER_IMPULSE, Math.abs(vn) * 1.15);
        vel.x = nx * bounceSpeed;
        vel.y = ny * bounceSpeed;
        bumperHit = { x: bmp.x + nx * bmp.radius, y: bmp.y + ny * bmp.radius };
      }
    }
  }

  pos.x = clamp(pos.x, pad, arena.width - pad);
  pos.y = clamp(pos.y, pad, arena.height - pad);

  return { maxWallImpactSpeed: maxImpact, bumperHit };
}

export function overlapsAnyWall(
  x: number,
  y: number,
  radius: number,
  arena: ArenaDefinition = ARENAS.foundry
): boolean {
  const pad = GAME_CONFIG.WALL_THICKNESS + radius;
  if (
    x < pad ||
    x > arena.width - pad ||
    y < pad ||
    y > arena.height - pad
  ) {
    return true;
  }

  for (const wall of arena.walls) {
    const closestX = clamp(x, wall.x, wall.x + wall.width);
    const closestY = clamp(y, wall.y, wall.y + wall.height);
    const dx = x - closestX;
    const dy = y - closestY;
    if (dx * dx + dy * dy < radius * radius) {
      return true;
    }
  }

  for (const bmp of arena.bumpers) {
    if (Math.hypot(x - bmp.x, y - bmp.y) < radius + bmp.radius) {
      return true;
    }
  }
  return false;
}

export function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  arena: ArenaDefinition = ARENAS.foundry
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const steps = Math.ceil(dist / 24);
  if (steps <= 1) return true;

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    for (const wall of arena.walls) {
      if (
        px >= wall.x &&
        px <= wall.x + wall.width &&
        py >= wall.y &&
        py <= wall.y + wall.height
      ) {
        return false;
      }
    }
  }
  return true;
}

export function findSafeSpawnPosition(
  radius: number,
  occupied: Array<{ x: number; y: number; radius: number }>,
  arena: ArenaDefinition = ARENAS.foundry
): Vec2 {
  const margin = GAME_CONFIG.WALL_THICKNESS + radius + 70;
  let bestPos: Vec2 = {
    x: arena.width / 2,
    y: arena.height / 2,
  };
  let bestMinDist = -1;

  // Prefer curated arena spawn points first if clear of opponents and hazards
  const shuffledSpawns = [...arena.spawnPoints].sort(() => Math.random() - 0.5);
  for (const sp of shuffledSpawns) {
    if (overlapsAnyWall(sp.x, sp.y, radius + 16, arena)) continue;
    let inHazard = false;
    for (const haz of arena.hazards) {
      if (Math.hypot(sp.x - haz.x, sp.y - haz.y) < haz.radius + radius + 35) {
        inHazard = true;
        break;
      }
    }
    if (inHazard) continue;

    let minDist = Infinity;
    for (const other of occupied) {
      const d = Math.hypot(sp.x - other.x, sp.y - other.y);
      if (d < minDist) minDist = d;
    }
    if (minDist > 300) return { x: sp.x, y: sp.y };
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      bestPos = { x: sp.x, y: sp.y };
    }
  }

  for (let attempt = 0; attempt < 36; attempt++) {
    const x = margin + Math.random() * (arena.width - margin * 2);
    const y = margin + Math.random() * (arena.height - margin * 2);

    if (overlapsAnyWall(x, y, radius + 16, arena)) continue;

    let inHazard = false;
    for (const haz of arena.hazards) {
      if (Math.hypot(x - haz.x, y - haz.y) < haz.radius + radius + 30) {
        inHazard = true;
        break;
      }
    }
    if (inHazard) continue;

    let minDist = Infinity;
    for (const other of occupied) {
      const d = Math.hypot(x - other.x, y - other.y);
      if (d < minDist) minDist = d;
    }

    if (minDist > 280) return { x, y };
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      bestPos = { x, y };
    }
  }

  return bestPos;
}
