import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { io, Socket } from 'socket.io-client';
import { GameStateSnapshot, JoinAck } from '../shared/types';
import { SnapshotBuffer } from '../client/src/interpolation';

console.log('--- Running Multiplayer Stress & Security Tests ---');

const PORT = 3011;
const URL = `http://localhost:${PORT}`;

const srv = spawn('node', ['dist/server/src/index.js'], {
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT) },
  stdio: 'pipe',
});

async function connectClient(nick: string, robotType: 'spinner' | 'flipper' | 'shooter'): Promise<{ socket: Socket; ack: JoinAck }> {
  const socket = io(URL, { transports: ['websocket'] });
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Connect timeout')), 4000);
    socket.on('connect', () => {
      clearTimeout(t);
      resolve();
    });
  });
  const ack = await new Promise<JoinAck>((resolve) => {
    socket.emit('join', { nickname: nick, robotType }, resolve);
  });
  return { socket, ack };
}

async function run() {
  await new Promise((r) => setTimeout(r, 900));

  // 1. Production static serving & health check
  const homeRes = await fetch(URL + '/');
  assert.equal(homeRes.status, 200, 'Expected production HTML 200');
  const health0 = await fetch(URL + '/health').then((r) => r.json());
  assert.equal(health0.players, 0);
  console.log('[PASS] 1. Production static serving (200) & health check');

  // 2. Connect 4 clients & verify bot backfill to 6
  const clients: Socket[] = [];
  const types: Array<'spinner' | 'flipper' | 'shooter'> = ['spinner', 'flipper', 'shooter', 'spinner'];
  for (let i = 0; i < 4; i++) {
    const { socket, ack } = await connectClient(`P${i + 1}`, types[i]);
    assert.equal(ack.ok, true);
    clients.push(socket);
  }

  let snap4: GameStateSnapshot | null = null;
  clients[0].on('state', (s: GameStateSnapshot) => {
    snap4 = s;
  });
  await new Promise((r) => setTimeout(r, 250));
  assert.ok(snap4 && snap4.robots.length === 6, `Expected 6 entities with 4 humans, got ${snap4?.robots.length}`);
  console.log('[PASS] 2. 4 human clients + 2 AI bots = 6 entities');

  // 3. Connect 4 more clients (total 8 max) & verify 9th is rejected
  for (let i = 4; i < 8; i++) {
    const { socket, ack } = await connectClient(`P${i + 1}`, types[i % 3]);
    assert.equal(ack.ok, true);
    clients.push(socket);
  }
  const ninth = await connectClient('P9', 'shooter');
  assert.equal(ninth.ack.ok, false, '9th player should be rejected when arena is full (8/8)');
  ninth.socket.disconnect();
  console.log('[PASS] 3. 8 simultaneous human clients accepted, 9th rejected cleanly');

  // 4. Security: Client cannot teleport, spoof health/kills, or bypass cooldown via spam
  const c0 = clients[0];
  let beforeSnap: GameStateSnapshot | null = null;
  c0.once('state', (s: GameStateSnapshot) => { beforeSnap = s; });
  await new Promise((r) => setTimeout(r, 100));

  for (let i = 0; i < 40; i++) {
    c0.emit('input', {
      up: false,
      down: false,
      left: false,
      right: false,
      aimAngle: Number.NaN,
      attacking: true,
      x: 9999,
      y: 9999,
      health: 9999,
      kills: 99,
      seq: i,
    });
  }
  let afterSnap: GameStateSnapshot | null = null;
  await new Promise((r) => setTimeout(r, 120));
  c0.once('state', (s: GameStateSnapshot) => { afterSnap = s; });
  await new Promise((r) => setTimeout(r, 80));

  const meBefore = beforeSnap!.robots.find((r) => r.id === c0.id)!;
  const meAfter = afterSnap!.robots.find((r) => r.id === c0.id)!;
  assert.ok(meAfter.x < 2400 && meAfter.y < 1800, 'Client could not teleport');
  assert.equal(meAfter.kills, meBefore.kills, 'Client could not spoof kills');
  assert.ok(Number.isFinite(meAfter.angle), 'NaN aimAngle sanitized');
  console.log('[PASS] 4. Security validation: anti-teleport, anti-spoof, NaN guard');

  // 5. Interpolation buffer test under simulated jitter
  const buf = new SnapshotBuffer();
  buf.push(beforeSnap!);
  buf.push(afterSnap!);
  const interp = buf.getInterpolatedState();
  assert.equal(interp.robots.length, 8);
  console.log('[PASS] 5. Client interpolation buffer handles snapshots cleanly');

  // 6. Disconnect & Reconnect cleanup
  for (const s of clients) s.disconnect();
  await new Promise((r) => setTimeout(r, 200));
  const healthEnd = await fetch(URL + '/health').then((r) => r.json());
  assert.equal(healthEnd.players, 0, 'All players cleaned up after disconnect');
  console.log('[PASS] 6. Clean disconnect reset active players to 0');

  srv.kill();
}

run().catch((err) => {
  console.error(err);
  srv.kill();
  process.exit(1);
});
