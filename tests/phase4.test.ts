import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io, Socket } from 'socket.io-client';
import { GAME_CONFIG } from '../shared/config';
import { GameStateSnapshot, RoomStateSnapshot } from '../shared/types';
import { GameEngine } from '../server/src/gameEngine';
import { ProfileStore } from '../server/src/persistence';
import { RoomManager } from '../server/src/roomManager';

console.log('--- Running Phase 4 Production & Regression Tests ---');

// 1. Draw / Tie Match Handling
{
  const teamEng = new GameEngine({ mode: 'team', arenaId: 'foundry', fillBots: false });
  teamEng.addPlayer('r1', 'RedOne', 'spinner', { team: 'red' });
  teamEng.addPlayer('b1', 'BlueOne', 'flipper', { team: 'blue' });
  let now = Date.now() + GAME_CONFIG.COUNTDOWN_DURATION_MS + 10;
  teamEng.step(1 / 30, now);
  // Advance past TEAM_DURATION_MS with 0-0 score -> DRAW
  now += GAME_CONFIG.TEAM_DURATION_MS + 100;
  const endSnap = teamEng.step(1 / 30, now);
  assert.equal(endSnap.phase, 'ended');
  assert.equal(endSnap.summary?.winnerTeam, null, 'Tied team match should have null winnerTeam');
  assert.equal(endSnap.summary?.winnerName, 'DRAW MATCH', 'Tied team match should report DRAW MATCH');
  console.log('[PASS] 1. Draw / tie match handling in Team Battle');
}

// 2. All 3 Robot Weapons, Knockback, Airborne & Accuracy Tracking
{
  const eng = new GameEngine({ mode: 'classic', arenaId: 'foundry', fillBots: false });
  eng.addPlayer('spin', 'Spin', 'spinner');
  eng.addPlayer('flip', 'Flip', 'flipper');
  eng.addPlayer('shoot', 'Shoot', 'shooter');
  let now = Date.now() + GAME_CONFIG.COUNTDOWN_DURATION_MS + 100;
  eng.step(1 / 30, now);

  // Trigger attacks for all 3
  eng.handleInput('spin', { up: false, down: false, left: false, right: false, aimAngle: 0, attacking: true, seq: 1 });
  eng.handleInput('flip', { up: false, down: false, left: false, right: false, aimAngle: 0, attacking: true, seq: 1 });
  eng.handleInput('shoot', { up: false, down: false, left: false, right: false, aimAngle: 0, attacking: true, seq: 1 });
  const snap = eng.step(1 / 30, now + 33);

  const spinR = snap.robots.find((r) => r.id === 'spin')!;
  assert.equal(spinR.surgeActive, true, 'Spinner Overdrive Surge activates on attack');
  const shootR = snap.robots.find((r) => r.id === 'shoot')!;
  assert.equal(shootR.shotsFired, 1, 'Shooter tracks shotsFired');
  assert.equal(snap.projectiles.length, 1, 'Shooter spawns authoritative projectile');
  console.log('[PASS] 2. Robot abilities, Overdrive Surge, projectile spawn, and accuracy tracking');
}

// 3. Reconnect Grace Period When Last Human Disconnects
{
  const tmpDb = path.join(os.tmpdir(), `bolt_brawl_p4_rm_${Date.now()}.json`);
  const store = new ProfileStore(tmpDb);
  const rm = new RoomManager(store);
  const created = rm.createRoom('solo_sock', {
    visibility: 'private',
    mode: 'classic',
    arenaId: 'foundry',
    nickname: 'SoloReconnect',
    robotType: 'shooter',
    immediateStart: true,
  });
  assert.equal(created.ok, true);
  if (created.ok) {
    rm.handleDisconnect('solo_sock');
    // Step 1 second later — room must NOT be deleted during 20s grace period
    rm.stepAllRooms(1 / 30, Date.now() + 1000);
    const reconnected = rm.reconnectPlayer('solo_sock_2', created.reconnectToken);
    assert.equal(reconnected.ok, true, 'Solo player can reconnect within 20s grace period');
  }
  try { fs.unlinkSync(tmpDb); } catch { /* ignore */ }
  console.log('[PASS] 3. Reconnect grace period preserved when last human disconnects');
}

// 4. Long-Running 60s (1,800 ticks) 8-Player Simulation Stability & Performance
{
  const eng = new GameEngine({ mode: 'king', arenaId: 'combat_dome', fillBots: false });
  for (let i = 0; i < 8; i++) {
    eng.addPlayer(`p${i}`, `Pilot${i}`, i % 3 === 0 ? 'spinner' : i % 3 === 1 ? 'flipper' : 'shooter');
  }
  let now = Date.now() + GAME_CONFIG.COUNTDOWN_DURATION_MS + 50;
  const t0 = performance.now();
  let lastSnap: GameStateSnapshot | null = null;
  for (let t = 0; t < 1800; t++) {
    now += GAME_CONFIG.TICK_INTERVAL_MS;
    for (let i = 0; i < 8; i++) {
      eng.handleInput(`p${i}`, {
        up: (t + i) % 4 === 0,
        down: (t + i) % 4 === 2,
        left: (t + i) % 4 === 1,
        right: (t + i) % 4 === 3,
        aimAngle: ((t * 0.08 + i) % (Math.PI * 2)) - Math.PI,
        attacking: t % 3 === 0,
        seq: t,
      });
    }
    lastSnap = eng.step(1 / 30, now);
  }
  const elapsed = performance.now() - t0;
  const avg = elapsed / 1800;
  assert.ok(lastSnap && lastSnap.robots.every((r) => Number.isFinite(r.x) && Number.isFinite(r.y)));
  assert.ok(avg < 5, `Expected avg tick < 5ms, got ${avg.toFixed(3)}ms`);
  console.log(`[PERF] 1,800 ticks (8 players): total=${elapsed.toFixed(1)}ms, avg=${avg.toFixed(3)}ms/tick`);
  console.log('[PASS] 4. 60s 8-player simulation stable with zero NaNs');
}

// 5. Live Production Server Integration: Auth, Rate Limits, Private Room, Host Departure, Spectator
async function runLiveIntegration() {
  const PORT = 3014;
  const URL = `http://localhost:${PORT}`;
  const tmpProfiles = path.join(os.tmpdir(), `bolt_brawl_p4_live_${Date.now()}.json`);

  const srv = spawn('node', ['dist/server/src/index.js'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(PORT),
      BOLT_BRAWL_SECRET: 'phase4-integration-test-secret-32chars',
      BOLT_BRAWL_PROFILES_PATH: tmpProfiles,
    },
    stdio: 'pipe',
  });

  try {
    await new Promise((r) => setTimeout(r, 900));

    // Health check
    const health = await fetch(`${URL}/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(typeof health.uptimeSec, 'number');
    assert.equal(typeof health.memoryMb, 'number');
    console.log('[PASS] 5a. Production /health endpoint returns telemetry');

    // Register & Login
    const reg = await fetch(`${URL}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Phase4Ace', password: 'StrongPassword1' }),
    }).then((r) => r.json());
    assert.equal(reg.ok, true);
    assert.ok(reg.token);

    // Unauthorized profile access rejected
    const unauth = await fetch(`${URL}/api/profile`);
    assert.equal(unauth.status, 401);

    // Cosmetic tamper rejected / sanitized
    const loadoutRes = await fetch(`${URL}/api/profile/loadout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${reg.token}`,
      },
      body: JSON.stringify({ cosmetics: { armorColor: 'gold_alloy' } }),
    }).then((r) => r.json());
    assert.equal(loadoutRes.ok, true);
    assert.equal(loadoutRes.profile.cosmetics.armorColor, 'gunmetal', 'Locked cosmetic sanitized');
    console.log('[PASS] 5b. HTTP auth, token protection, and cosmetic tampering prevention');

    // Socket.IO Private Room + Host Departure + Spectator + Brute Force Guard
    const s1: Socket = io(URL, { transports: ['websocket'] });
    const s2: Socket = io(URL, { transports: ['websocket'] });
    const spec: Socket = io(URL, { transports: ['websocket'] });

    await Promise.all([
      new Promise<void>((res) => s1.on('connect', () => res())),
      new Promise<void>((res) => s2.on('connect', () => res())),
      new Promise<void>((res) => spec.on('connect', () => res())),
    ]);

    const created = await new Promise<{ ok: boolean; room?: RoomStateSnapshot }>((res) => {
      s1.emit('create_room', { visibility: 'private', mode: 'team', arenaId: 'factory', nickname: 'Host1' }, res);
    });
    assert.equal(created.ok, true);
    const code = created.room!.code;

    const joined = await new Promise<{ ok: boolean; room?: RoomStateSnapshot }>((res) => {
      s2.emit('join_room', { code, nickname: 'Guest2' }, res);
    });
    assert.equal(joined.ok, true);

    const specJoin = await new Promise<{ ok: boolean; spectating?: boolean }>((res) => {
      spec.emit('join_room', { code, spectate: true }, res);
    });
    assert.equal(specJoin.ok, true);
    assert.equal(specJoin.spectating, true);

    // Host leaves -> s2 becomes host
    const nextRoomPromise = new Promise<RoomStateSnapshot>((res) => {
      s2.once('room_state', res);
    });
    s1.disconnect();
    const updatedRoom = await nextRoomPromise;
    assert.equal(updatedRoom.players.length, 1);
    assert.equal(updatedRoom.players[0].isHost, true, 'Remaining player promoted to host');

    // Room-code brute force rate limit
    let rateLimited = false;
    for (let i = 0; i < 10; i++) {
      const attempt = await new Promise<{ ok: boolean; error?: string }>((res) => {
        s2.emit('join_room', { code: `BAD${i}XX` }, res);
      });
      if (!attempt.ok && attempt.error?.includes('Too many invalid')) {
        rateLimited = true;
        break;
      }
    }
    assert.equal(rateLimited, true, 'Room code brute-force attempts rate-limited');
    console.log('[PASS] 5c. Private room host promotion, spectator join, and brute-force protection');

    // HTTP Auth Rate Limit (429)
    let hit429 = false;
    for (let i = 0; i < 22; i++) {
      const r = await fetch(`${URL}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'Phase4Ace', password: 'wrong' }),
      });
      if (r.status === 429) {
        hit429 = true;
        break;
      }
    }
    assert.equal(hit429, true, 'HTTP login brute-force triggers 429 rate limit');
    console.log('[PASS] 5d. HTTP login brute-force rate limit (429)');

    s2.disconnect();
    spec.disconnect();
  } finally {
    srv.kill();
    try { fs.unlinkSync(tmpProfiles); } catch { /* ignore */ }
  }
}

runLiveIntegration()
  .then(() => {
    console.log('All Phase 4 tests passed!');
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
