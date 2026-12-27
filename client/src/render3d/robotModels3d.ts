import * as THREE from 'three';
import { ROBOT_CONFIGS } from '@shared/config';
import { ARMOR_COLOR_MAP, BADGE_ICONS, WEAPON_STYLES } from '@shared/cosmetics';
import { CosmeticLoadout, RobotSnapshot, RobotType } from '@shared/types';

export interface RobotRig3D {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  type: RobotType;
  sawblade?: THREE.Object3D;
  wedgeArm?: THREE.Object3D;
  railBarrel?: THREE.Object3D;
  teamRing: THREE.Mesh;
  armorMats: THREE.MeshStandardMaterial[];
  weaponMats: THREE.MeshStandardMaterial[];
  nameplateSprite: THREE.Sprite;
  hpFillMesh: THREE.Mesh;
  lastHpRatio: number;
  lastAngle: number;
  lastNameKey: string;
}

const sharedMetalCache = new Map<string, THREE.MeshStandardMaterial>();
function getSharedMat(
  key: string,
  factory: () => THREE.MeshStandardMaterial
): THREE.MeshStandardMaterial {
  let m = sharedMetalCache.get(key);
  if (!m) {
    m = factory();
    sharedMetalCache.set(key, m);
  }
  return m;
}

function createNameplateTexture(label: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 48);
  ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(label, 128, 24);
  ctx.fillStyle = color;
  ctx.fillText(label, 128, 24);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

function addTreadPods(
  parent: THREE.Group,
  r: number,
  treadMat: THREE.MeshStandardMaterial,
  darkMat: THREE.MeshStandardMaterial
): void {
  for (const side of [-1, 1]) {
    const pod = new THREE.Group();
    pod.name = side < 0 ? 'part_treads_l' : 'part_treads_r';
    pod.position.set(0, 10, side * r * 0.78);

    const track = new THREE.Mesh(
      new THREE.BoxGeometry(r * 1.48, 13, 11),
      treadMat
    );
    track.castShadow = true;
    track.receiveShadow = true;
    pod.add(track);

    // Front & rear drive sprockets
    for (const wx of [-r * 0.58, 0, r * 0.58]) {
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(7.2, 7.2, 12.5, 10),
        darkMat
      );
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, -1, 0);
      pod.add(wheel);
    }
    parent.add(pod);
  }
}

export function buildProceduralRobotRig(
  robotType: RobotType,
  cosmetics?: CosmeticLoadout
): RobotRig3D {
  const cfg = ROBOT_CONFIGS[robotType];
  const r = cfg.radius;
  const armorCfg = cosmetics?.armorColor
    ? ARMOR_COLOR_MAP[cosmetics.armorColor] ?? ARMOR_COLOR_MAP.gunmetal
    : ARMOR_COLOR_MAP.gunmetal;
  const weaponGlow = cosmetics?.weaponStyle
    ? WEAPON_STYLES[cosmetics.weaponStyle]?.glow ?? null
    : null;
  const accentHex = weaponGlow ?? cfg.accentColor;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'part_chassis';
  root.add(bodyGroup);

  const armorMat = new THREE.MeshStandardMaterial({
    color: armorCfg.body,
    metalness: 0.82,
    roughness: 0.34,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: armorCfg.trim,
    metalness: 0.75,
    roughness: 0.38,
  });
  const weaponMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.32,
    metalness: 0.85,
    roughness: 0.22,
  });
  const darkMat = getSharedMat('dark_steel', () =>
    new THREE.MeshStandardMaterial({ color: '#111620', metalness: 0.7, roughness: 0.55 })
  );
  const treadMat = getSharedMat('tread_rubber', () =>
    new THREE.MeshStandardMaterial({ color: '#1a202c', metalness: 0.35, roughness: 0.8 })
  );
  const chromeMat = getSharedMat('chrome', () =>
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.95, roughness: 0.16 })
  );

  addTreadPods(bodyGroup, r, treadMat, darkMat);

  let sawblade: THREE.Object3D | undefined;
  let wedgeArm: THREE.Object3D | undefined;
  let railBarrel: THREE.Object3D | undefined;

  if (robotType === 'spinner') {
    const bladeR = cfg.bladeRadius ?? 41;

    // Heavy octagonal industrial core
    const hull = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.82, r * 0.9, 18, 8),
      armorMat
    );
    hull.position.y = 14;
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.48, r * 0.6, 8, 8),
      trimMat
    );
    cap.position.y = 25;
    cap.castShadow = true;
    bodyGroup.add(cap);

    // Outer spinning titanium sawblade ring + 12 teeth
    const bladeGroup = new THREE.Group();
    bladeGroup.name = 'part_sawblade';
    bladeGroup.position.y = 14;

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(bladeR - 4, 3.2, 8, 28),
      chromeMat
    );
    ring.rotation.x = Math.PI / 2;
    ring.castShadow = true;
    bladeGroup.add(ring);

    const toothGeom = new THREE.ConeGeometry(4.2, 9, 4);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tooth = new THREE.Mesh(toothGeom, weaponMat);
      tooth.position.set(Math.cos(a) * (bladeR - 1), 0, Math.sin(a) * (bladeR - 1));
      tooth.rotation.z = -Math.PI / 2;
      tooth.rotation.y = -a + 0.35;
      bladeGroup.add(tooth);
    }

    // Cross spokes
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(bladeR * 1.85, 3, 4), trimMat);
      spoke.rotation.y = (i * Math.PI) / 3;
      bladeGroup.add(spoke);
    }

    bodyGroup.add(bladeGroup);
    sawblade = bladeGroup;
  } else if (robotType === 'flipper') {
    // Heavy armored juggernaut hull
    const hull = new THREE.Mesh(new THREE.BoxGeometry(r * 1.7, 20, r * 1.35), armorMat);
    hull.position.set(-2, 15, 0);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);

    const topPlate = new THREE.Mesh(new THREE.BoxGeometry(r * 1.1, 8, r * 0.95), trimMat);
    topPlate.position.set(-5, 27, 0);
    topPlate.castShadow = true;
    bodyGroup.add(topPlate);

    // Hydraulic twin exhausts
    for (const side of [-1, 1]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4, 14, 8), darkMat);
      stack.position.set(-r * 0.72, 26, side * r * 0.42);
      bodyGroup.add(stack);
    }

    // Articulated front pneumatic wedge arm
    const wedgePivot = new THREE.Group();
    wedgePivot.name = 'part_wedge_arm';
    wedgePivot.position.set(r * 0.42, 8, 0);

    const wedgePlate = new THREE.Mesh(new THREE.BoxGeometry(r * 1.05, 5, r * 1.25), weaponMat);
    wedgePlate.position.set(r * 0.45, 2, 0);
    wedgePlate.rotation.z = -0.18;
    wedgePlate.castShadow = true;
    wedgePivot.add(wedgePlate);

    // Chrome hydraulic pistons
    for (const side of [-1, 1]) {
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 18, 8), chromeMat);
      piston.rotation.z = Math.PI / 3;
      piston.position.set(r * 0.25, 8, side * r * 0.35);
      wedgePivot.add(piston);
    }

    bodyGroup.add(wedgePivot);
    wedgeArm = wedgePivot;
  } else {
    // Rail-MK4 Shooter: agile hexagonal striker + twin railgun turret
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.88, r * 0.98, 15, 6), armorMat);
    hull.position.y = 12;
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);

    const turret = new THREE.Group();
    turret.name = 'part_rail_turret';
    turret.position.set(0, 22, 0);

    const turretBase = new THREE.Mesh(new THREE.BoxGeometry(r * 1.0, 10, r * 0.85), trimMat);
    turretBase.castShadow = true;
    turret.add(turretBase);

    const barrelGroup = new THREE.Group();
    barrelGroup.name = 'part_rail_barrel';
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(r * 1.45, 4.5, 4.5), chromeMat);
      rail.position.set(r * 0.72, 1, side * 6.5);
      rail.castShadow = true;
      barrelGroup.add(rail);

      const coil = new THREE.Mesh(new THREE.BoxGeometry(r * 0.9, 5.5, 5.5), weaponMat);
      coil.position.set(r * 0.45, 1, side * 6.5);
      barrelGroup.add(coil);
    }
    turret.add(barrelGroup);
    bodyGroup.add(turret);
    railBarrel = barrelGroup;
  }

  // Team / Local ring on ground
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#ff7b00',
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
  });
  const teamRing = new THREE.Mesh(new THREE.RingGeometry(r + 6, r + 10, 28), ringMat);
  teamRing.rotation.x = -Math.PI / 2;
  teamRing.position.y = 1.8;
  root.add(teamRing);

  // Overhead Nameplate Sprite
  const spMat = new THREE.SpriteMaterial({
    map: createNameplateTexture('Player', '#e2e8f0'),
    transparent: true,
    depthTest: false,
  });
  const nameplateSprite = new THREE.Sprite(spMat);
  nameplateSprite.position.set(0, 58, 0);
  nameplateSprite.scale.set(110, 21, 1);
  root.add(nameplateSprite);

  // Overhead 3D HP bar
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 6),
    new THREE.MeshBasicMaterial({ color: '#0b0e14', side: THREE.DoubleSide })
  );
  hpBg.position.set(0, 44, 0);
  hpBg.rotation.x = -Math.PI / 4;
  root.add(hpBg);

  const hpFillMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(50, 4.5),
    new THREE.MeshBasicMaterial({ color: '#22c55e', side: THREE.DoubleSide })
  );
  hpFillMesh.position.set(0, 44.2, 0.3);
  hpFillMesh.rotation.x = -Math.PI / 4;
  root.add(hpFillMesh);

  return {
    root,
    bodyGroup,
    type: robotType,
    sawblade,
    wedgeArm,
    railBarrel,
    teamRing,
    armorMats: [armorMat, trimMat],
    weaponMats: [weaponMat],
    nameplateSprite,
    hpFillMesh,
    lastHpRatio: 1,
    lastAngle: 0,
    lastNameKey: '',
  };
}

export function updateRobotRigAnimation(
  rig: RobotRig3D,
  r: RobotSnapshot,
  isFocused: boolean,
  serverNow: number,
  clientNow: number,
  dtSec: number
): void {
  // Position & yaw (server +Y maps to Three.js +Z, angle maps to -Y rotation)
  const airborneLift = r.airborne * 56;
  rig.root.position.set(r.x, airborneLift, r.y);
  rig.bodyGroup.rotation.y = -r.angle;

  // Movement pitch & turning roll
  const speed = Math.hypot(r.vx, r.vy);
  const speedNorm = Math.min(1, speed / 340);
  const idleBob = Math.sin(clientNow * 0.006 + r.x * 0.01) * 0.8;
  rig.bodyGroup.position.y = idleBob;
  rig.bodyGroup.rotation.z = -speedNorm * 0.045;

  let dAngle = r.angle - rig.lastAngle;
  while (dAngle > Math.PI) dAngle -= Math.PI * 2;
  while (dAngle < -Math.PI) dAngle += Math.PI * 2;
  rig.lastAngle = r.angle;
  rig.bodyGroup.rotation.x = THREE.MathUtils.clamp(dAngle * 1.8, -0.14, 0.14);

  // Weapon-specific animations
  const sinceAttack = Math.max(0, serverNow - r.lastAttackAt);
  if (rig.type === 'spinner' && rig.sawblade) {
    rig.sawblade.rotation.y += dtSec * 14 * (r.bladeSpin || 0.85);
    for (const wm of rig.weaponMats) {
      wm.emissiveIntensity = r.surgeActive ? 1.35 : 0.32;
    }
  } else if (rig.type === 'flipper' && rig.wedgeArm) {
    const flipProgress = sinceAttack < 240 ? Math.sin((sinceAttack / 240) * Math.PI) : 0;
    rig.wedgeArm.rotation.z = flipProgress * 0.65;
  } else if (rig.type === 'shooter' && rig.railBarrel) {
    const recoil = sinceAttack < 160 ? Math.sin((sinceAttack / 160) * Math.PI) * 9 : 0;
    rig.railBarrel.position.x = -recoil;
  }

  // Damage hit flash
  const hitFlash = serverNow - r.lastHitAt < 110;
  for (const am of rig.armorMats) {
    am.emissive.set(hitFlash ? '#ffffff' : '#000000');
    am.emissiveIntensity = hitFlash ? 0.65 : 0;
  }

  // Team / Local ring
  const ringMat = rig.teamRing.material as THREE.MeshBasicMaterial;
  if (r.team === 'red') {
    ringMat.color.set('#ef4444');
    ringMat.opacity = isFocused ? 0.85 : 0.55;
  } else if (r.team === 'blue') {
    ringMat.color.set('#38bdf8');
    ringMat.opacity = isFocused ? 0.85 : 0.55;
  } else if (isFocused) {
    ringMat.color.set('#ff7b00');
    ringMat.opacity = 0.7;
  } else {
    ringMat.opacity = 0.0;
  }

  // Update HP bar only when changed
  const hpRatio = Math.max(0, Math.min(1, r.health / r.maxHealth));
  if (Math.abs(hpRatio - rig.lastHpRatio) > 0.005) {
    rig.lastHpRatio = hpRatio;
    rig.hpFillMesh.scale.x = Math.max(0.001, hpRatio);
    rig.hpFillMesh.position.x = -(1 - hpRatio) * 25;
    const hpMat = rig.hpFillMesh.material as THREE.MeshBasicMaterial;
    hpMat.color.set(hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#f59e0b' : '#ef4444');
  }

  // Update Nameplate only if nickname/team/focus changed
  const badgeSym = r.cosmetics?.badge ? BADGE_ICONS[r.cosmetics.badge]?.symbol ?? '' : '';
  const label = badgeSym ? `${badgeSym} ${r.nickname}` : r.nickname;
  const nameColor = isFocused
    ? '#ff942e'
    : r.team === 'red'
    ? '#fca5a5'
    : r.team === 'blue'
    ? '#7dd3fc'
    : '#e2e8f0';
  const nameKey = `${label}|${nameColor}`;
  if (nameKey !== rig.lastNameKey) {
    rig.lastNameKey = nameKey;
    const spMat = rig.nameplateSprite.material as THREE.SpriteMaterial;
    spMat.map?.dispose();
    spMat.map = createNameplateTexture(label, nameColor);
    spMat.needsUpdate = true;
  }
}
