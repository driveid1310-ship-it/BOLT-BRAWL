import * as THREE from 'three';
import { CombatEvent } from '@shared/types';

interface Particle3D {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

interface Shockwave3D {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxRadius: number;
}

const MAX_PARTICLES = 240;
const MAX_DECALS = 36;

/**
 * Pooled 3D particle, shockwave, and scorch-decal manager driven by authoritative CombatEvents.
 */
export class Effects3DManager {
  public readonly group = new THREE.Group();
  private particles: Particle3D[] = [];
  private instancedParticles: THREE.InstancedMesh;
  private shockwaves: Shockwave3D[] = [];
  private decals: THREE.Mesh[] = [];
  private dummy = new THREE.Object3D();

  private readonly shockGeom = new THREE.RingGeometry(0.75, 1, 28);
  private readonly decalGeom = new THREE.CircleGeometry(36, 18);
  private readonly decalMat = new THREE.MeshBasicMaterial({
    color: '#07090d',
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });

  constructor() {
    const geom = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.instancedParticles = new THREE.InstancedMesh(geom, mat, MAX_PARTICLES);
    this.instancedParticles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.instancedParticles.frustumCulled = false;

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const white = new THREE.Color('#ffffff');
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 3,
        color: new THREE.Color('#ffffff'),
      });
      this.instancedParticles.setMatrixAt(i, zeroMat);
      this.instancedParticles.setColorAt(i, white);
    }
    this.group.add(this.instancedParticles);
  }

  public clear(): void {
    for (const p of this.particles) p.active = false;
    for (const s of this.shockwaves) this.group.remove(s.mesh);
    this.shockwaves = [];
    for (const d of this.decals) this.group.remove(d);
    this.decals = [];
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    colorHex: string,
    count: number,
    speed: number,
    size = 3.5,
    life = 0.42
  ): void {
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      const theta = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.8);
      p.vx = Math.cos(theta) * spd;
      p.vy = 70 + Math.random() * speed * 0.65;
      p.vz = Math.sin(theta) * spd;
      p.life = life * (0.7 + Math.random() * 0.5);
      p.maxLife = p.life;
      p.size = size * (0.7 + Math.random() * 0.6);
      p.color.set(colorHex);
      spawned++;
    }
  }

  private spawnShockwave(x: number, z: number, colorHex: string, maxRadius: number, life = 0.3): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.shockGeom, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 2.5, z);
    this.group.add(mesh);
    this.shockwaves.push({ mesh, life, maxLife: life, maxRadius });
  }

  private spawnScorchDecal(x: number, z: number): void {
    if (this.decals.length >= MAX_DECALS) {
      const oldest = this.decals.shift()!;
      this.group.remove(oldest);
    }
    const decal = new THREE.Mesh(this.decalGeom, this.decalMat);
    decal.rotation.x = -Math.PI / 2;
    decal.position.set(x, 0.8, z);
    this.group.add(decal);
    this.decals.push(decal);
  }

  public processEvents(events: CombatEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'hit') {
        this.spawnBurst(ev.x, 18, ev.y, ev.color ?? '#ff7b00', 12, 260, 3.6, 0.36);
      } else if (ev.type === 'wall_hit') {
        this.spawnBurst(ev.x, 16, ev.y, ev.color ?? '#fbbf24', 7, 200, 3, 0.3);
      } else if (ev.type === 'clash') {
        this.spawnBurst(ev.x, 16, ev.y, '#f8fafc', 10, 240, 3.2, 0.32);
      } else if (ev.type === 'bumper') {
        this.spawnShockwave(ev.x, ev.y, '#38bdf8', 58, 0.25);
        this.spawnBurst(ev.x, 20, ev.y, '#38bdf8', 10, 220, 3.5, 0.35);
      } else if (ev.type === 'hazard') {
        this.spawnBurst(ev.x, 10, ev.y, ev.color ?? '#f97316', 8, 170, 3.5, 0.35);
      } else if (ev.type === 'shoot') {
        this.spawnBurst(ev.x, 20, ev.y, ev.color ?? '#a3e635', 6, 150, 2.8, 0.22);
      } else if (ev.type === 'flip') {
        this.spawnShockwave(ev.x, ev.y, ev.color ?? '#00e5ff', 96, 0.32);
        this.spawnBurst(ev.x, 14, ev.y, ev.color ?? '#00e5ff', 10, 220, 3.5, 0.35);
      } else if (ev.type === 'death') {
        this.spawnShockwave(ev.x, ev.y, ev.color ?? '#ff7b00', 125, 0.45);
        this.spawnBurst(ev.x, 22, ev.y, ev.color ?? '#ff7b00', 26, 360, 5.2, 0.65);
        this.spawnBurst(ev.x, 22, ev.y, '#fde047', 12, 240, 4.0, 0.48);
        this.spawnScorchDecal(ev.x, ev.y);
      }
    }
  }

  public update(dtSec: number): void {
    let anyParticle = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyParticle = true;
      p.life -= dtSec;
      if (p.life <= 0) {
        p.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.instancedParticles.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      p.vy -= 480 * dtSec;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.z += p.vz * dtSec;
      if (p.y < 1.5) {
        p.y = 1.5;
        p.vy *= -0.35;
      }

      const scale = p.size * (p.life / p.maxLife);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.scale.set(scale, scale, scale);
      this.dummy.rotation.set(p.life * 6, p.life * 4, 0);
      this.dummy.updateMatrix();
      this.instancedParticles.setMatrixAt(i, this.dummy.matrix);
      this.instancedParticles.setColorAt(i, p.color);
    }

    if (anyParticle) {
      this.instancedParticles.instanceMatrix.needsUpdate = true;
      if (this.instancedParticles.instanceColor) {
        this.instancedParticles.instanceColor.needsUpdate = true;
      }
    }

    const aliveShock: Shockwave3D[] = [];
    for (const s of this.shockwaves) {
      s.life -= dtSec;
      if (s.life <= 0) {
        this.group.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        continue;
      }
      const prog = 1 - s.life / s.maxLife;
      const rad = 10 + prog * s.maxRadius;
      s.mesh.scale.set(rad, rad, 1);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.8;
      aliveShock.push(s);
    }
    this.shockwaves = aliveShock;
  }
}
