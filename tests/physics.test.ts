import assert from 'node:assert/strict';
import { ARENA_BUMPERS, ARENA_WALLS, GAME_CONFIG, ROBOT_CONFIGS } from '../shared/config';
import {
  clampVelocity,
  overlapsAnyWall,
  resolveArenaCollisions,
  rotateTowards,
} from '../server/src/physics';

console.log('--- Running Physics Unit Tests ---');

// 1. High-speed robot must NOT tunnel through 42px wall when substepped
{
  const wall = ARENA_WALLS[0]; // x: 360..580, y: 300..342
  const pos = { x: 470, y: wall.y - 26 - 5 };
  const vel = { x: 0, y: GAME_CONFIG.MAX_ROBOT_SPEED }; // 1050 px/s downward
  const subDt = (1 / GAME_CONFIG.TICK_RATE) / GAME_CONFIG.PHYSICS_SUBSTEPS;

  for (let tick = 0; tick < 5; tick++) {
    for (let s = 0; s < GAME_CONFIG.PHYSICS_SUBSTEPS; s++) {
      pos.x += vel.x * subDt;
      pos.y += vel.y * subDt;
      resolveArenaCollisions(pos, vel, 26);
    }
  }
  assert.ok(
    pos.y <= wall.y - 26 + 0.01,
    `Robot tunnelled through wall! pos.y=${pos.y}, wall.y=${wall.y}`
  );
  console.log('[PASS] 1. Substepped robot collision prevents wall tunnelling at 1050 px/s');
}

// 2. Velocity clamping bounds stacked impulses
{
  const vel = { x: 1800, y: 1800 };
  clampVelocity(vel, GAME_CONFIG.MAX_ROBOT_SPEED);
  const spd = Math.hypot(vel.x, vel.y);
  assert.ok(spd <= GAME_CONFIG.MAX_ROBOT_SPEED + 0.01, `Speed exceeded cap: ${spd}`);
  console.log('[PASS] 2. Velocity clamp bounds stacked impulses to', Math.round(spd), 'px/s');
}

// 3. Turning inertia respects turnRate * dt
{
  const flipperTurn = ROBOT_CONFIGS.flipper.turnRate;
  const shooterTurn = ROBOT_CONFIGS.shooter.turnRate;
  const dt = 1 / 30;
  const nextFlipper = rotateTowards(0, Math.PI, flipperTurn * dt);
  const nextShooter = rotateTowards(0, Math.PI, shooterTurn * dt);
  assert.ok(nextShooter > nextFlipper, 'Lighter Shooter must turn faster than heavy Flipper');
  assert.ok(Math.abs(nextFlipper - flipperTurn * dt) < 0.001);
  console.log('[PASS] 3. Turning inertia scales with robot turnRate');
}

// 4. Kinetic bumper rebounds colliding robot
{
  const bmp = ARENA_BUMPERS[0];
  const pos = { x: bmp.x + bmp.radius + 20, y: bmp.y };
  const vel = { x: -200, y: 0 };
  const res = resolveArenaCollisions(pos, vel, 26);
  assert.ok(res.bumperHit !== null, 'Expected bumperHit event');
  assert.ok(vel.x >= GAME_CONFIG.BUMPER_IMPULSE - 1, `Expected bumper rebound, got vx=${vel.x}`);
  console.log('[PASS] 4. Kinetic bumper rebound impulse:', Math.round(vel.x), 'px/s');
}

// 5. Wall overlap check catches projectiles inside walls
{
  const wall = ARENA_WALLS[0];
  assert.equal(overlapsAnyWall(wall.x + 20, wall.y + 20, 7), true);
  assert.equal(overlapsAnyWall(1200, 900, 7), false);
  console.log('[PASS] 5. Wall overlap detection accurate');
}

console.log('All physics unit tests passed!');
