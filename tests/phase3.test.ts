import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ARENA_IDS, getArena } from '../shared/arenas';
import { GAME_CONFIG } from '../shared/config';
import { evaluateCosmeticUnlocks, sanitizeCosmetics } from '../shared/cosmetics';
import { getRankTier, RANK_TIERS } from '../shared/ranking';
import { buildMobilePlayerInput, VirtualJoystick } from '../client/src/mobileControls';
import { BotEntity, computeBotInput } from '../server/src/botAI';
import { GameEngine } from '../server/src/gameEngine';
import { ProfileStore, verifySessionToken } from '../server/src/persistence';
import { findSafeSpawnPosition, overlapsAnyWall } from '../server/src/physics';
import { computeRatingChanges, processMatchRewards } from '../server/src/ranking';
import { RoomManager } from '../server/src/roomManager';

console.log('--- Running Phase 3 Comprehensive Test Suite ---');

// 1. Mobile Input Handling
{
  const moveStick = new VirtualJoystick(50, 0.16, 1.0);
  const aimStick = new VirtualJoystick(50, 0.16, 1.0);

  moveStick.start(1, 100, 100);
  moveStick.move(105, 100); // inside deadzone (5/50 = 0.10 < 0.16)
  assert.equal(moveStick.sample().magnitude, 0, 'Deadzone should suppress micro-jitter');

  moveStick.move(150, 100); // full right
  aimStick.start(2, 500, 500);
  aimStick.move(500, 450); // full up (-PI/2)

  const input = buildMobilePlayerInput(moveStick.sample(), aimStick.sample(), true, false, 0, 42);
  assert.equal(input.right, true);
  assert.equal(input.left, false);
  assert.ok(Math.abs(input.aimAngle - -Math.PI / 2) < 0.1, 'Aim stick should control aimAngle');
  assert.equal(input.attacking, true);
  assert.equal(input.seq, 42);
  console.log('[PASS] 1. Mobile virtual joystick deadzone, multi-touch, and input mapping');
}

// Temp ProfileStore for persistence, ranking, and room tests
const tmpDbPath = path.join(os.tmpdir(), `bolt_brawl_test_${Date.now()}.json`);
const store = new ProfileStore(tmpDbPath);

// 2. Player Profiles, Auth Security & Cosmetics
{
  const badUser = store.register('ab', 'password123');
  assert.equal(badUser.ok, false, 'Short username rejected');

  const badPass = store.register('AcePilot', '123');
  assert.equal(badPass.ok, false, 'Short password rejected');

  const reg1 = store.register('AcePilot', 'secretPass99');
  assert.equal(reg1.ok, true);
  if (reg1.ok) {
    assert.ok(reg1.profile.playerId.startsWith('usr_'));
    assert.equal(reg1.profile.rating, 1000);
    assert.equal(reg1.profile.tier, 'Silver');
    const verified = verifySessionToken(reg1.token);
    assert.equal(verified?.playerId, reg1.profile.playerId);
    assert.equal(verifySessionToken(reg1.token + 'tamper'), null, 'Tampered token rejected');
  }

  const dup = store.register('acepilot', 'anotherPass1');
  assert.equal(dup.ok, false, 'Duplicate case-insensitive username rejected');

  const badLogin = store.login('AcePilot', 'wrongpass');
  assert.equal(badLogin.ok, false);

  const goodLogin = store.login('AcePilot', 'secretPass99');
  assert.equal(goodLogin.ok, true);

  // Cosmetic unlock enforcement
  const profile = store.getProfileById(reg1.ok ? reg1.profile.playerId : '')!;
  const unlocked = evaluateCosmeticUnlocks(profile);
  const sanitized = sanitizeCosmetics({ armorColor: 'gold_alloy', skin: 'standard' }, unlocked);
  assert.equal(sanitized.armorColor, 'gunmetal', 'Locked cosmetic cannot be equipped');
  console.log('[PASS] 2. Profile persistence, scrypt auth, token integrity, and cosmetic validation');
}

// 3. Competitive Ranking & Duplicate Reward Prevention
{
  assert.equal(RANK_TIERS.length, 8);
  assert.equal(getRankTier(500), 'Scrap');
  assert.equal(getRankTier(850), 'Bronze');
  assert.equal(getRankTier(1000), 'Silver');
  assert.equal(getRankTier(1250), 'Gold');
  assert.equal(getRankTier(1450), 'Platinum');
  assert.equal(getRankTier(1650), 'Diamond');
  assert.equal(getRankTier(1850), 'Master');
  assert.equal(getRankTier(2100), 'Grandmaster');

  const p1 = store.register('RankerOne', 'pass12345');
  const p2 = store.register('RankerTwo', 'pass12345');
  assert.ok(p1.ok && p2.ok);
  if (p1.ok && p2.ok) {
    // Too short match (<15s) -> no rating changes
    const invalidChanges = computeRatingChanges({
      matchId: 'm_short',
      mode: 'classic',
      arenaId: 'foundry',
      durationMs: 5000,
      totalEntitiesInMatch: 2,
      participants: [
        {
          playerId: p1.profile.playerId,
          entityId: 's1',
          robotType: 'spinner',
          team: null,
          kills: 3,
          deaths: 0,
          damageDealt: 300,
          shotsFired: 0,
          shotsHit: 0,
          controlPoints: 0,
          currentRating: 1000,
          placement: 1,
          won: true,
        },
      ],
    });
    assert.equal(invalidChanges.length, 0, 'Short/incomplete matches award 0 SR');

    const matchInput = {
      matchId: 'm_valid_1',
      mode: 'classic' as const,
      arenaId: 'foundry' as const,
      durationMs: 90_000,
      totalEntitiesInMatch: 2,
      participants: [
        {
          playerId: p1.profile.playerId,
          entityId: 's1',
          robotType: 'spinner' as const,
          team: null,
          kills: 8,
          deaths: 2,
          damageDealt: 900,
          shotsFired: 0,
          shotsHit: 0,
          controlPoints: 0,
          currentRating: 1000,
          placement: 1,
          won: true,
        },
        {
          playerId: p2.profile.playerId,
          entityId: 's2',
          robotType: 'shooter' as const,
          team: null,
          kills: 2,
          deaths: 8,
          damageDealt: 250,
          shotsFired: 20,
          shotsHit: 6,
          controlPoints: 0,
          currentRating: 1000,
          placement: 2,
          won: false,
        },
      ],
    };

    const first = processMatchRewards(store, matchInput);
    assert.equal(first.length, 2);
    assert.ok(first[0].delta > 0, 'Winner gains SR');
    assert.ok(first[1].delta < 0, 'Loser loses SR');

    const duplicate = processMatchRewards(store, matchInput);
    assert.equal(duplicate.length, 0, 'Duplicate matchId reward submission blocked');
  }
  console.log('[PASS] 3. Competitive ranking tiers, Elo deltas, and duplicate reward prevention');
}

// 4. RoomManager: Private Rooms, Full Room Rejection, Matchmaking & Reconnection
{
  const rm = new RoomManager(store);
  const created = rm.createRoom('hostSock', {
    visibility: 'private',
    mode: 'team',
    arenaId: 'plasma_lab',
    nickname: 'HostBot',
    robotType: 'flipper',
  });
  assert.equal(created.ok, true);
  if (created.ok) {
    const code = created.room.code;
    assert.equal(code.length, 6);

    // Join 7 more players (total 8)
    for (let i = 2; i <= 8; i++) {
      const j = rm.joinRoomByCode(`sock_${i}`, code, {
        nickname: `P${i}`,
        robotType: 'spinner',
      });
      assert.equal(j.ok, true);
    }

    // 9th player rejected
    const ninth = rm.joinRoomByCode('sock_9', code, { nickname: 'P9', robotType: 'shooter' });
    assert.equal(ninth.ok, false, 'Full room rejects 9th player');

    // Start match and test disconnect + reconnect
    const started = rm.requestStartMatch('hostSock');
    assert.equal(started.ok, true);

    rm.handleDisconnect('hostSock');
    const reconnected = rm.reconnectPlayer('hostSock_new', created.reconnectToken);
    assert.equal(reconnected.ok, true, 'Player can reconnect with valid reconnectToken');
  }

  // Matchmaking queue pairing
  rm.enqueueMatchmaking('q1', { mode: 'king', nickname: 'Q1', robotType: 'spinner' });
  rm.enqueueMatchmaking('q2', { mode: 'king', nickname: 'Q2', robotType: 'shooter' });
  const formed = rm.processMatchmaking(Date.now());
  assert.equal(formed.length, 1, '2 queued players paired into a match');
  assert.equal(formed[0].room.mode, 'king');
  console.log('[PASS] 4. Private rooms, full room rejection, matchmaking, and reconnection');
}

// 5. Bot Tactical AI (Spinner, Flipper, Shooter, Team Avoidance)
{
  const shooterBot: BotEntity = {
    id: 'b_shoot',
    x: 800,
    y: 900,
    vx: 0,
    vy: 0,
    angle: 0,
    radius: 24,
    robotType: 'shooter',
    alive: true,
    team: 'red',
    health: 105,
    maxHealth: 105,
    lastPosition: { x: 800, y: 900 },
    strafeDir: 1,
    strafeUntil: 0,
  };
  const ally: BotEntity = {
    ...shooterBot,
    id: 'b_ally',
    x: 900,
    y: 900,
    team: 'red',
  };
  const enemy: BotEntity = {
    ...shooterBot,
    id: 'b_enemy',
    x: 1100,
    y: 900,
    vx: 0,
    vy: 250,
    team: 'blue',
  };

  const aiInput = computeBotInput(shooterBot, [shooterBot, ally, enemy], Date.now(), {
    arena: getArena('foundry'),
    mode: 'team',
  });
  assert.ok(aiInput.aimAngle > 0.05, 'Shooter AI leads moving enemy target (+Y velocity)');
  console.log('[PASS] 5. Bot tactical AI: projectile lead prediction & team awareness');
}

// 6. Game Modes: Team Battle, Survival, King of the Arena, Spectator Isolation
{
  // Team Battle: no friendly fire
  const teamEngine = new GameEngine({ mode: 'team', arenaId: 'factory', fillBots: false });
  teamEngine.addPlayer('t1', 'Red1', 'shooter', { team: 'red' });
  teamEngine.addPlayer('t2', 'Red2', 'spinner', { team: 'red' });
  teamEngine.addPlayer('t3', 'Blue1', 'flipper', { team: 'blue' });

  let now = Date.now() + GAME_CONFIG.COUNTDOWN_DURATION_MS + 100;
  let snap = teamEngine.step(1 / 30, now);
  assert.equal(snap.mode, 'team');
  assert.ok(snap.teamScores !== undefined);

  // Survival Mode: wave spawns
  const survEngine = new GameEngine({ mode: 'survival', arenaId: 'combat_dome', fillBots: true });
  survEngine.addPlayer('s1', 'Survivor', 'spinner');
  now += GAME_CONFIG.COUNTDOWN_DURATION_MS + 100;
  snap = survEngine.step(1 / 30, now);
  assert.equal(snap.survivalWave, 1);
  assert.ok((snap.survivalEnemiesRemaining ?? 0) >= 3, 'Survival wave 1 spawns bots');

  // King of the Arena + Spectator isolation
  const kotaEngine = new GameEngine({ mode: 'king', arenaId: 'plasma_lab', fillBots: false });
  kotaEngine.addPlayer('k1', 'KingCandidate', 'flipper');
  assert.equal(kotaEngine.addSpectator('spec_1'), true);
  kotaEngine.handleInput('spec_1', { up: true, attacking: true, aimAngle: 1, seq: 1 });
  now += GAME_CONFIG.COUNTDOWN_DURATION_MS + 100;
  snap = kotaEngine.step(1 / 30, now);
  assert.equal(snap.spectatorCount, 1);
  assert.equal(snap.robots.length, 1, 'Spectator does not spawn a robot in simulation');
  assert.ok(snap.kota !== undefined, 'KOTA state included in snapshot');
  console.log('[PASS] 6. Team Battle, Survival, King of the Arena, and Spectator isolation');
}

// 7. All 4 Arenas: Validated Spawns & Geometry
{
  for (const id of ARENA_IDS) {
    const arena = getArena(id);
    for (let i = 0; i < 8; i++) {
      const pos = findSafeSpawnPosition(28, [], arena);
      assert.equal(overlapsAnyWall(pos.x, pos.y, 28, arena), false, `Safe spawn in ${id}`);
    }
  }
  console.log('[PASS] 7. All 4 industrial arenas validated for safe spawn geometry');
}

// 8. Performance Benchmark: 8 Humans + 300 Ticks (30 Hz target = 33.3ms budget)
{
  const perfEngine = new GameEngine({ mode: 'classic', arenaId: 'foundry', fillBots: false });
  for (let i = 0; i < 8; i++) {
    perfEngine.addPlayer(`h_${i}`, `Human${i}`, i % 3 === 0 ? 'spinner' : i % 3 === 1 ? 'flipper' : 'shooter');
  }
  let now = Date.now() + GAME_CONFIG.COUNTDOWN_DURATION_MS + 100;
  const start = performance.now();
  for (let t = 0; t < 300; t++) {
    now += GAME_CONFIG.TICK_INTERVAL_MS;
    for (let i = 0; i < 8; i++) {
      perfEngine.handleInput(`h_${i}`, {
        up: t % 2 === 0,
        down: false,
        left: i % 2 === 0,
        right: i % 2 === 1,
        aimAngle: (t * 0.1 + i) % Math.PI,
        attacking: true,
        seq: t,
      });
    }
    perfEngine.step(1 / 30, now);
  }
  const elapsedMs = performance.now() - start;
  const avgTickMs = elapsedMs / 300;
  console.log(`[PERF] 300 ticks (8 players): total=${elapsedMs.toFixed(2)}ms, avg=${avgTickMs.toFixed(3)}ms/tick`);
  assert.ok(avgTickMs < 10, `Expected avg tick < 10ms, got ${avgTickMs.toFixed(3)}ms`);
  console.log('[PASS] 8. Performance benchmark well within 30 Hz (33.3ms) budget');
}

// Cleanup temp DB
try {
  fs.unlinkSync(tmpDbPath);
} catch {
  // ignore
}

console.log('All Phase 3 tests passed!');
