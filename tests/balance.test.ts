import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../shared/config';
import { RobotType } from '../shared/types';
import { GameEngine } from '../server/src/gameEngine';

console.log('--- Running Robot Combat Balance Simulation ---');

function simulateMatchup(typeA: RobotType, typeB: RobotType, ticks = 30 * 45) {
  const engine = new GameEngine();
  // Add 1 human idle observer or use 2 bots? Better: add 2 players and drive them with botAI?
  // Note: GameEngine auto-fills bots up to TARGET_TOTAL_ENTITIES. Let's measure a full 6-bot arena
  // where 2 bots are typeA, 2 are typeB, 2 are the 3rd type, OR compare K/D & damage across 30 rounds!
  engine.addPlayer('p1', 'TestA', typeA);
  engine.addPlayer('p2', 'TestB', typeB);

  const dt = 1 / GAME_CONFIG.TICK_RATE;
  let now = Date.now();
  // Advance past 3s countdown
  for (let i = 0; i < 100; i++) {
    now += GAME_CONFIG.TICK_INTERVAL_MS;
    engine.step(dt, now);
  }

  let snap = engine.step(dt, now);
  for (let i = 0; i < ticks; i++) {
    now += GAME_CONFIG.TICK_INTERVAL_MS;
    // Simple AI-like input for p1 & p2 so they actively fight in the arena
    const r1 = snap.robots.find((r) => r.id === 'p1');
    const r2 = snap.robots.find((r) => r.id === 'p2');
    if (r1 && r2 && r1.alive && r2.alive) {
      const a12 = Math.atan2(r2.y - r1.y, r2.x - r1.x);
      const a21 = Math.atan2(r1.y - r2.y, r1.x - r2.x);
      engine.handleInput('p1', {
        up: r2.y < r1.y - 40,
        down: r2.y > r1.y + 40,
        left: r2.x < r1.x - 40,
        right: r2.x > r1.x + 40,
        aimAngle: a12,
        attacking: true,
        seq: i,
      });
      engine.handleInput('p2', {
        up: r1.y < r2.y - 40,
        down: r1.y > r2.y + 40,
        left: r1.x < r2.x - 40,
        right: r1.x > r2.x + 40,
        aimAngle: a21,
        attacking: true,
        seq: i,
      });
    }
    snap = engine.step(dt, now);
  }

  const s1 = snap.leaderboard.find((e) => e.id === 'p1')!;
  const s2 = snap.leaderboard.find((e) => e.id === 'p2')!;
  return { s1, s2, all: snap.leaderboard };
}

const pairs: Array<[RobotType, RobotType]> = [
  ['spinner', 'flipper'],
  ['spinner', 'shooter'],
  ['flipper', 'shooter'],
];

for (const [a, b] of pairs) {
  const res = simulateMatchup(a, b);
  console.log(
    `Matchup ${a} vs ${b} (45s arena): ${a}=${res.s1.kills}K/${res.s1.deaths}D (${res.s1.damageDealt} dmg) | ${b}=${res.s2.kills}K/${res.s2.deaths}D (${res.s2.damageDealt} dmg)`
  );
  assert.ok(
    res.s1.damageDealt > 0 || res.s2.damageDealt > 0,
    `Expected combat damage in ${a} vs ${b}`
  );
}

console.log('Combat balance simulation completed!');
