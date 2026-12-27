import * as THREE from 'three';
import { getArena } from '@shared/arenas';
import { GAME_CONFIG, ROBOT_CONFIGS } from '@shared/config';
import {
  ArenaDefinition,
  ArenaId,
  KotaState,
  ProjectileSnapshot,
  RobotSnapshot,
  RobotType,
} from '@shared/types';
import { EffectsManager } from '../effects';
import { AssetPipeline } from './assetPipeline';
import { SceneManager } from './sceneManager';

interface RobotVisual3D {
  root: THREE.Group;
  type: RobotType;
}

/**
 * Coordinates 3D arena geometry, robot meshes, projectiles, and camera in Three.js.
 */
export class ArenaRenderer3D {
  public readonly sceneManager: SceneManager;
  public readonly assetPipeline = new AssetPipeline();

  private arenaGroup = new THREE.Group();
  private robotsGroup = new THREE.Group();
  private projectilesGroup = new THREE.Group();
  private currentArenaId: ArenaId | null = null;

  private robotVisuals = new Map<string, RobotVisual3D>();
  private projectileMeshes = new Map<string, THREE.Mesh>();

  private readonly projGeom = new THREE.SphereGeometry(7, 10, 10);
  private readonly projMatCache = new Map<string, THREE.MeshStandardMaterial>();

  constructor(canvas: HTMLCanvasElement) {
    this.sceneManager = new SceneManager(canvas);
    this.sceneManager.scene.add(this.arenaGroup);
    this.sceneManager.scene.add(this.robotsGroup);
    this.sceneManager.scene.add(this.projectilesGroup);
    this.buildArena('foundry');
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

    while (this.arenaGroup.children.length > 0) {
      this.arenaGroup.remove(this.arenaGroup.children[0]);
    }

    const arena: ArenaDefinition = getArena(arenaId);
    const w = arena.width;
    const h = arena.height;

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
    (grid.material as THREE.Material).opacity = 0.18;
    this.arenaGroup.add(grid);

    // Outer boundary walls
    const t = GAME_CONFIG.WALL_THICKNESS;
    const wallMat = new THREE.MeshStandardMaterial({
      color: arena.theme.wallFill,
      roughness: 0.5,
      metalness: 0.7,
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
    }

    // Interior collision walls
    for (const wall of arena.walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(wall.width, 58, wall.height), wallMat);
      m.position.set(wall.x + wall.width / 2, 29, wall.y + wall.height / 2);
      m.castShadow = true;
      m.receiveShadow = true;
      this.arenaGroup.add(m);
    }

    // Kinetic bumpers
    const bumperMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.45,
      metalness: 0.6,
      roughness: 0.3,
    });
    for (const bmp of arena.bumpers) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(bmp.radius, bmp.radius, 46, 20), bumperMat);
      m.position.set(bmp.x, 23, bmp.y);
      m.castShadow = true;
      m.receiveShadow = true;
      this.arenaGroup.add(m);
    }

    // Floor hazard rings
    for (const haz of arena.hazards) {
      const col = haz.kind === 'plasma_vent' ? '#38bdf8' : '#f97316';
      const hazMat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.55,
        roughness: 0.4,
      });
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(haz.radius, haz.radius, 3, 24), hazMat);
      ring.position.set(haz.x, 1.5, haz.y);
      this.arenaGroup.add(ring);
    }
  }

  private createFallbackRobotMesh(robotType: RobotType): THREE.Group {
    const cfg = ROBOT_CONFIGS[robotType];
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(cfg.radius, cfg.radius * 1.05, 28, 16),
      new THREE.MeshStandardMaterial({
        color: '#252f3f',
        metalness: 0.8,
        roughness: 0.35,
      })
    );
    body.position.y = 16;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.radius * 0.7, 8, cfg.radius * 0.6),
      new THREE.MeshStandardMaterial({
        color: cfg.accentColor,
        emissive: cfg.accentColor,
        emissiveIntensity: 0.5,
      })
    );
    visor.position.set(cfg.radius * 0.5, 26, 0);
    group.add(visor);
    return group;
  }

  public render(
    robots: RobotSnapshot[],
    projectiles: ProjectileSnapshot[],
    localPlayerId: string | null,
    effects: EffectsManager,
    _serverNow: number,
    _dtSec: number,
    arenaId: ArenaId = 'foundry',
    _kota?: KotaState,
    spectatorCamera?: { followId: string | null; freeX: number; freeY: number; isFree: boolean }
  ): void {
    this.buildArena(arenaId);

    const activeIds = new Set<string>();
    for (const r of robots) {
      if (!r.alive) continue;
      activeIds.add(r.id);

      let vis = this.robotVisuals.get(r.id);
      if (!vis || vis.type !== r.robotType) {
        if (vis) this.robotsGroup.remove(vis.root);
        const root = this.createFallbackRobotMesh(r.robotType);
        this.robotsGroup.add(root);
        vis = { root, type: r.robotType };
        this.robotVisuals.set(r.id, vis);
      }

      vis.root.position.set(r.x, r.airborne * 55, r.y);
      vis.root.rotation.y = -r.angle;
    }

    for (const [id, vis] of this.robotVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.robotsGroup.remove(vis.root);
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
    const focusId =
      spectatorCamera && !spectatorCamera.isFree ? spectatorCamera.followId : localPlayerId;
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
