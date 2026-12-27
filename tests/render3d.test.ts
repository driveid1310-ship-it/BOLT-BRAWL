import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DEFAULT_COSMETICS } from '../shared/cosmetics';
import { CombatEvent, RobotSnapshot } from '../shared/types';
import { AssetPipeline } from '../client/src/render3d/assetPipeline';
import { Effects3DManager } from '../client/src/render3d/effects3d';
import {
  buildProceduralRobotRig,
  updateRobotRigAnimation,
} from '../client/src/render3d/robotModels3d';

console.log('--- Running 3D Rendering & Pipeline Regression Tests ---');

// Mock minimal document.createElement('canvas') for Node sprite nameplate creation
if (typeof (globalThis as Record<string, unknown>).document === 'undefined') {
  (globalThis as Record<string, unknown>).document = {
    createElement: () => ({
      width: 256,
      height: 48,
      getContext: () => ({
        clearRect: () => {},
        strokeText: () => {},
        fillText: () => {},
        font: '',
        textAlign: 'center',
        textBaseline: 'middle',
        lineWidth: 1,
        strokeStyle: '',
        fillStyle: '',
      }),
    }),
  };
}

// 1. Robot 3D Rigs: Node Naming, Coordinate Alignment & Weapon Animations
{
  const now = Date.now();
  const baseSnap: RobotSnapshot = {
    id: 'r1',
    nickname: 'TestPilot',
    robotType: 'spinner',
    isBot: false,
    team: null,
    x: 1234,
    y: 567,
    vx: 200,
    vy: 0,
    angle: Math.PI / 4,
    health: 100,
    maxHealth: 135,
    kills: 2,
    deaths: 1,
    damageDealt: 240,
    shotsFired: 0,
    shotsHit: 0,
    controlPoints: 0,
    alive: true,
    respawnAt: 0,
    lastAttackAt: now - 50,
    surgeActive: true,
    bladeSpin: 1.5,
    airborne: 0.5,
    lastHitAt: now - 40,
    cosmetics: DEFAULT_COSMETICS,
  };

  // Spinner
  const spinRig = buildProceduralRobotRig('spinner', DEFAULT_COSMETICS);
  assert.ok(spinRig.sawblade, 'Spinner rig has part_sawblade');
  assert.ok(spinRig.root.getObjectByName('part_treads_l'), 'Has left treads');
  assert.ok(spinRig.root.getObjectByName('part_treads_r'), 'Has right treads');
  const prevBladeRot = spinRig.sawblade!.rotation.y;
  updateRobotRigAnimation(spinRig, baseSnap, true, now, now, 1 / 60);
  assert.equal(spinRig.root.position.x, 1234, 'Server X aligns to Three.js X');
  assert.equal(spinRig.root.position.z, 567, 'Server Y aligns to Three.js Z');
  assert.ok(spinRig.root.position.y > 0, 'Airborne factor lifts robot along +Y');
  assert.ok(Math.abs(spinRig.bodyGroup.rotation.y - -Math.PI / 4) < 0.001, 'Yaw aligns to -angle');
  assert.ok(spinRig.sawblade!.rotation.y > prevBladeRot, 'Sawblade rotates on update');

  // Flipper
  const flipRig = buildProceduralRobotRig('flipper', DEFAULT_COSMETICS);
  assert.ok(flipRig.wedgeArm, 'Flipper rig has part_wedge_arm');
  updateRobotRigAnimation(flipRig, { ...baseSnap, robotType: 'flipper' }, false, now, now, 1 / 60);
  assert.ok(flipRig.wedgeArm!.rotation.z > 0, 'Flipper wedge lifts during attack');

  // Shooter
  const shootRig = buildProceduralRobotRig('shooter', DEFAULT_COSMETICS);
  assert.ok(shootRig.railBarrel, 'Shooter rig has part_rail_barrel');
  updateRobotRigAnimation(shootRig, { ...baseSnap, robotType: 'shooter' }, false, now, now, 1 / 60);
  assert.ok(shootRig.railBarrel!.position.x < 0, 'Shooter rail barrel recoils on fire');

  console.log('[PASS] 1. 3D robot rigs, node naming, coordinate alignment, and weapon animations');
}

// 2. Pooled 3D Effects Manager
{
  const fx = new Effects3DManager();
  const events: CombatEvent[] = [
    { type: 'hit', x: 500, y: 600, color: '#ff7b00' },
    { type: 'flip', x: 520, y: 610, color: '#00e5ff' },
    { type: 'shoot', x: 540, y: 620, color: '#a3e635' },
    { type: 'bumper', x: 1000, y: 740 },
    { type: 'death', x: 800, y: 800, color: '#ef4444' },
  ];
  fx.processEvents(events);
  for (let i = 0; i < 30; i++) {
    fx.update(1 / 60);
  }
  assert.ok(fx.group.children.length >= 2, 'Shockwaves & decals added to 3D effects group');
  fx.clear();
  console.log('[PASS] 2. Pooled 3D instanced particles, shockwaves, and scorch decals');
}

// 3. AssetPipeline Fallback When GLB Is Unavailable
async function testAssetFallback() {
  const pipeline = new AssetPipeline();
  const res = await pipeline.loadOrFallback('/assets/3d/models/robots/nonexistent.glb', () => {
    const g = new THREE.Group();
    g.name = 'fallback_group';
    return g;
  });
  assert.equal(res.fromFallback, true, 'Missing GLB gracefully uses procedural fallback');
  assert.equal(res.scene.name, 'fallback_group');
  console.log('[PASS] 3. AssetPipeline graceful GLB fallback verified');
}

testAssetFallback()
  .then(() => {
    console.log('All 3D rendering regression tests passed!');
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
