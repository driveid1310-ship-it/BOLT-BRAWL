import * as THREE from 'three';
import { getArena } from '@shared/arenas';
import { GAME_CONFIG } from '@shared/config';
import {
  ArenaDefinition,
  ArenaId,
  CombatEvent,
  KotaState,
  ProjectileSnapshot,
  RobotSnapshot,
} from '@shared/types';
import { EffectsManager } from '../effects';
import { AssetPipeline } from './assetPipeline';
import { Effects3DManager } from './effects3d';
import {
  buildProceduralRobotRig,
  RobotRig3D,
  updateRobotRigAnimation,
} from './robotModels3d';
import { SceneManager } from './sceneManager';

/**
 * Coordinates 3D arena geometry, robot meshes, projectiles, lighting, and effects in Three.js.
 */
export class ArenaRenderer3D {
  public readonly sceneManager: SceneManager;
  public readonly assetPipeline = new AssetPipeline();
  public readonly effects3d = new Effects3DManager();

  private arenaGroup = new THREE.Group();
  private robotsGroup = new THREE.Group();
  private projectilesGroup = new THREE.Group();
  private currentArenaId: ArenaId | null = null;
  private animatedHazards: THREE.Object3D[] = [];
  private animatedBumpers: THREE.Mesh[] = [];
  private kotaRingMesh: THREE.Mesh | null = null;

  private robotVisuals = new Map<string, RobotRig3D>();
  private projectileMeshes = new Map<string, THREE.Mesh>();

  private readonly projGeom = new THREE.SphereGeometry(7, 10, 10);
  private readonly projMatCache = new Map<string, THREE.MeshStandardMaterial>();

  constructor(canvas: HTMLCanvasElement) {
    this.sceneManager = new SceneManager(canvas);
    this.sceneManager.scene.add(this.arenaGroup);
    this.sceneManager.scene.add(this.robotsGroup);
    this.sceneManager.scene.add(this.projectilesGroup);
    this.sceneManager.scene.add(this.effects3d.group);
    this.buildArena('foundry');
  }

  public processEvents(events: CombatEvent[]): void {
    this.effects3d.processEvents(events);
  }

  public clearEffects(): void {
    this.effects3d.clear();
  }

  public resize(width: number, height: number): void {
    this.sceneManager.resize(width, height);
  }

  public getCameraPosition(): { x: number; y: number } {
    const t = this.sceneManager.getCameraTarget();
    return { x: t.x, y: t.z };
  }

  public screenToAimAngle(
    clientX: number,
    clientY: number,
    robotX: number,
    robotY: number
  ): number {
    const pt = this.sceneManager.screenToArenaPoint(clientX, clientY);
    if (!pt) {
      return Math.atan2(clientY - window.innerHeight / 2, clientX - window.innerWidth / 2);
    }
    return Math.atan2(pt.z - robotY, pt.x - robotX);
  }

  protected buildArena(arenaId: ArenaId): void {
    if (this.currentArenaId === arenaId) return;
    this.currentArenaId = arenaId;
    this.animatedHazards = [];
    this.animatedBumpers = [];
    this.kotaRingMesh = null;

    while (this.arenaGroup.children.length > 0) {
      this.arenaGroup.remove(this.arenaGroup.children[0]);
    }

    const arena: ArenaDefinition = getArena(arenaId);
    const w = arena.width;
    const h = arena.height;

    // Arena-specific atmosphere & lighting
    this.sceneManager.scene.background = new THREE.Color(arena.theme.floorColor);
    this.sceneManager.scene.fog = new THREE.FogExp2(arena.theme.floorColor, 0.00038);
    if (arenaId === 'foundry') {
      this.sceneManager.sunLight.color.set('#ffedd5');
      this.sceneManager.fillLight.color.set('#f97316');
    } else if (arenaId === 'factory') {
      this.sceneManager.sunLight.color.set('#ecfccb');
      this.sceneManager.fillLight.color.set('#84cc16');
    } else if (arenaId === 'plasma_lab') {
      this.sceneManager.sunLight.color.set('#e0f2fe');
      this.sceneManager.fillLight.color.set('#00e5ff');
    } else {
      this.sceneManager.sunLight.color.set('#ffe4e6');
      this.sceneManager.fillLight.color.set('#a855f7');
    }

    // Ground plane
    const floorGeom = new THREE.PlaneGeometry(w, h);
    const floorMat = new THREE.MeshStandardMaterial({
      color: arena.theme.floorColor,
      roughness: 0.72,
      metalness: 0.35,
    });
    const floor = new THREE.Mesh(floorGeom, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(w / 2, 0, h / 2);
    floor.receiveShadow = true;
    this.arenaGroup.add(floor);

    // Subtle industrial grid helper
    const grid = new THREE.GridHelper(Math.max(w, h), 20, arena.theme.accentColor, '#1e293b');
    grid.position.set(w / 2, 0.5, h / 2);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.2;
    this.arenaGroup.add(grid);

    // Outer boundary walls + glowing accent trim
    const t = GAME_CONFIG.WALL_THICKNESS;
    const wallMat = new THREE.MeshStandardMaterial({
      color: arena.theme.wallFill,
      roughness: 0.48,
      metalness: 0.74,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: arena.theme.accentColor,
      emissive: arena.theme.accentColor,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.6,
    });

    const wallH = 68;
    const borders: Array<[number, number, number, number]> = [
      [w / 2, t / 2, w, t],
      [w / 2, h - t / 2, w, t],
      [t / 2, h / 2, t, h],
      [w - t / 2, h / 2, t, h],
    ];
    for (const [bx, bz, bw, bd] of borders) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, wallH, bd), wallMat);
      m.position.set(bx, wallH / 2, bz);
      m.castShadow = true;
      m.receiveShadow = true;
      this.arenaGroup.add(m);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(bw, 5, bd), trimMat);
      cap.position.set(bx, wallH + 2.5, bz);
      this.arenaGroup.add(cap);
    }

    // Interior collision walls (aligned to server AABB)
    for (const wall of arena.walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(wall.width, 58, wall.height), wallMat);
      m.position.set(wall.x + wall.width / 2, 29, wall.y + wall.height / 2);
      m.castShadow = true;
      m.receiveShadow = true;
      this.arenaGroup.add(m);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(wall.width + 4, 4, wall.height + 4), trimMat);
      cap.position.set(wall.x + wall.width / 2, 60, wall.y + wall.height / 2);
      this.arenaGroup.add(cap);
    }

    // Arena-specific environmental props outside play bounds (atmosphere)
    if (arenaId === 'combat_dome') {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1380, 22, 8, 36),
        trimMat
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(w / 2, 160, h / 2);
      this.arenaGroup.add(ring);
    } else if (arenaId === 'plasma_lab') {
      for (const [px, pz] of [[240, 240], [w - 240, 240], [240, h - 240], [w - 240, h - 240]]) {
        const pylon = new THREE.Mesh(new THREE.CylinderGeometry(18, 22, 120, 12), trimMat);
        pylon.position.set(px, 60, pz);
        this.arenaGroup.add(pylon);
      }
    }

    // Kinetic bumpers
    const bumperBodyMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.85,
      roughness: 0.25,
    });
    for (const bmp of arena.bumpers) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(bmp.radius, bmp.radius * 1.05, 42, 20), bumperBodyMat);
      base.position.set(bmp.x, 21, bmp.y);
      base.castShadow = true;
      base.receiveShadow = true;
      this.arenaGroup.add(base);

      const coreMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#38bdf8',
        emissiveIntensity: 0.85,
      });
      const core = new THREE.Mesh(new THREE.CylinderGeometry(bmp.radius * 0.55, bmp.radius * 0.55, 46, 16), coreMat);
      core.position.set(bmp.x, 23, bmp.y);
      this.arenaGroup.add(core);
      this.animatedBumpers.push(core);
    }

    // Animated Floor Hazards (Grinder Pits & Plasma Vents)
    for (const haz of arena.hazards) {
      const isPlasma = haz.kind === 'plasma_vent';
      const col = isPlasma ? '#38bdf8' : '#f97316';
      const hazGroup = new THREE.Group();
      hazGroup.position.set(haz.x, 1.5, haz.y);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(haz.radius - 6, haz.radius, 28),
        new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      hazGroup.add(ring);

      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(haz.radius - 6, 24),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
        })
      );
      disc.rotation.x = -Math.PI / 2;
      hazGroup.add(disc);

      // Rotating hazard blades
      const rotor = new THREE.Group();
      const bladeMat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.65,
      });
      for (let i = 0; i < 4; i++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(haz.radius * 1.5, 2.5, 5), bladeMat);
        bar.rotation.y = (i * Math.PI) / 4;
        rotor.add(bar);
      }
      hazGroup.add(rotor);
      this.animatedHazards.push(rotor);
      this.arenaGroup.add(hazGroup);
    }

    // King of the Arena Floor Control Ring
    const kotaMat = new THREE.MeshBasicMaterial({
      color: '#94a3b8',
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
    });
    this.kotaRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(arena.controlZone.radius - 8, arena.controlZone.radius, 48),
      kotaMat
    );
    this.kotaRingMesh.rotation.x = -Math.PI / 2;
    this.kotaRingMesh.position.set(arena.controlZone.x, 2, arena.controlZone.y);
    this.kotaRingMesh.visible = false;
    this.arenaGroup.add(this.kotaRingMesh);
  }

  public render(
    robots: RobotSnapshot[],
    projectiles: ProjectileSnapshot[],
    localPlayerId: string | null,
    effects: EffectsManager,
    serverNow: number,
    dtSec: number,
    arenaId: ArenaId = 'foundry',
    _kota?: KotaState,
    spectatorCamera?: { followId: string | null; freeX: number; freeY: number; isFree: boolean }
  ): void {
    this.buildArena(arenaId);

    const clientNow = performance.now();
    this.effects3d.update(dtSec);

    // Animate hazards & bumpers
    for (const rotor of this.animatedHazards) {
      rotor.rotation.y += dtSec * 2.4;
    }
    const pulse = 0.65 + 0.35 * Math.sin(clientNow * 0.005);
    for (const core of this.animatedBumpers) {
      (core.material as THREE.MeshStandardMaterial).emissiveIntensity = pulse;
    }

    if (this.kotaRingMesh) {
      this.kotaRingMesh.visible = Boolean(_kota);
      if (_kota) {
        const km = this.kotaRingMesh.material as THREE.MeshBasicMaterial;
        km.color.set(
          _kota.contested
            ? '#facc15'
            : _kota.controllerTeam === 'red'
            ? '#ef4444'
            : _kota.controllerTeam === 'blue'
            ? '#38bdf8'
            : _kota.controllerId
            ? '#22c55e'
            : '#94a3b8'
        );
      }
    }
    const focusId =
      spectatorCamera && !spectatorCamera.isFree ? spectatorCamera.followId : localPlayerId;

    const activeIds = new Set<string>();
    for (const r of robots) {
      if (!r.alive) continue;
      activeIds.add(r.id);

      let vis = this.robotVisuals.get(r.id);
      if (!vis || vis.type !== r.robotType) {
        if (vis) this.robotsGroup.remove(vis.root);
        vis = buildProceduralRobotRig(r.robotType, r.cosmetics);
        this.robotsGroup.add(vis.root);
        this.robotVisuals.set(r.id, vis);
      }

      updateRobotRigAnimation(vis, r, r.id === focusId, serverNow, clientNow, dtSec);
    }

    for (const [id, vis] of this.robotVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.robotsGroup.remove(vis.root);
        const spMat = vis.nameplateSprite.material as THREE.SpriteMaterial;
        spMat.map?.dispose();
        this.robotVisuals.delete(id);
      }
    }

    // Projectiles
    const activeProjIds = new Set<string>();
    for (const p of projectiles) {
      activeProjIds.add(p.id);
      let mesh = this.projectileMeshes.get(p.id);
      if (!mesh) {
        let mat = this.projMatCache.get(p.color);
        if (!mat) {
          mat = new THREE.MeshStandardMaterial({
            color: p.color,
            emissive: p.color,
            emissiveIntensity: 0.9,
          });
          this.projMatCache.set(p.color, mat);
        }
        mesh = new THREE.Mesh(this.projGeom, mat);
        this.projectilesGroup.add(mesh);
        this.projectileMeshes.set(p.id, mesh);
      }
      mesh.position.set(p.x, 18, p.y);
    }

    for (const [id, mesh] of this.projectileMeshes.entries()) {
      if (!activeProjIds.has(id)) {
        this.projectilesGroup.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }

    // Camera follow
    const focusRobot = focusId ? robots.find((r) => r.id === focusId) : undefined;
    const shake = effects.getShakeOffset();

    if (spectatorCamera?.isFree) {
      this.sceneManager.updateCamera({
        targetX: spectatorCamera.freeX,
        targetZ: spectatorCamera.freeY,
        zoomScale: 1.25,
        shakeX: shake.x,
        shakeY: shake.y,
      });
    } else if (focusRobot) {
      const spd = Math.hypot(focusRobot.vx, focusRobot.vy);
      this.sceneManager.updateCamera({
        targetX: focusRobot.x,
        targetZ: focusRobot.y,
        vx: focusRobot.vx,
        vz: focusRobot.vy,
        zoomScale: 1 + (spd / 1000) * 0.08,
        shakeX: shake.x,
        shakeY: shake.y,
      });
    }

    this.sceneManager.render();
  }

  public dispose(): void {
    this.sceneManager.dispose();
  }
}
