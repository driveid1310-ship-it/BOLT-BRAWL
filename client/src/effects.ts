import { CombatEvent, RobotSnapshot } from '@shared/types';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  shape: 'spark' | 'scrap' | 'smoke';
  rotation: number;
  rotSpeed: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  angle?: number;
  isCone?: boolean;
}

interface FloorDecal {
  x: number;
  y: number;
  radius: number;
  angle: number;
  kind: 'scorch' | 'skid';
  alpha: number;
}

const MAX_DECALS = 90;
const MAX_PARTICLES = 260;

/**
 * Manages client-side visual feedback: hit sparks, smoke, metal scrap,
 * persistent floor scorch/skid marks, shockwaves, and directional screen shake.
 */
export class EffectsManager {
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private decals: FloorDecal[] = [];
  private shakeIntensity = 0;
  private smokeTimer = 0;

  public clear(): void {
    this.particles = [];
    this.shockwaves = [];
    this.decals = [];
    this.shakeIntensity = 0;
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(24, Math.max(this.shakeIntensity, amount));
  }

  public processEvents(events: CombatEvent[], localPlayerId: string | null): void {
    for (const ev of events) {
      if (ev.type === 'hit') {
        this.spawnSparks(ev.x, ev.y, ev.color ?? '#ff7b00', 11, 280);
        if (ev.targetId === localPlayerId || ev.attackerId === localPlayerId) {
          this.addShake(6.5);
        }
      } else if (ev.type === 'wall_hit') {
        const count = Math.max(4, Math.round((ev.intensity ?? 0.6) * 10));
        this.spawnSparks(ev.x, ev.y, ev.color ?? '#fbbf24', count, 210);
      } else if (ev.type === 'clash') {
        this.spawnSparks(ev.x, ev.y, '#f8fafc', 9, 250);
        this.addShake(3.5);
      } else if (ev.type === 'bumper') {
        this.shockwaves.push({
          x: ev.x,
          y: ev.y,
          radius: 10,
          maxRadius: 54,
          life: 0.22,
          maxLife: 0.22,
          color: '#38bdf8',
        });
        this.spawnSparks(ev.x, ev.y, '#38bdf8', 8, 220);
        this.addShake(4);
      } else if (ev.type === 'hazard') {
        this.spawnSparks(ev.x, ev.y, ev.color ?? '#f97316', 7, 170);
      } else if (ev.type === 'shoot') {
        this.spawnSparks(ev.x, ev.y, ev.color ?? '#a3e635', 5, 160, ev.angle);
        if (ev.attackerId === localPlayerId) {
          this.addShake(3);
        }
      } else if (ev.type === 'flip') {
        this.shockwaves.push({
          x: ev.x,
          y: ev.y,
          radius: 18,
          maxRadius: 104,
          life: 0.25,
          maxLife: 0.25,
          color: ev.color ?? '#00e5ff',
          angle: ev.angle,
          isCone: true,
        });
        if (ev.attackerId === localPlayerId) {
          this.addShake(5.5);
        }
      } else if (ev.type === 'death') {
        this.spawnDeathExplosion(ev.x, ev.y, ev.color ?? '#ff7b00');
        this.addDecal({
          x: ev.x,
          y: ev.y,
          radius: 38 + Math.random() * 14,
          angle: Math.random() * Math.PI * 2,
          kind: 'scorch',
          alpha: 0.55,
        });
        if (ev.targetId === localPlayerId || ev.attackerId === localPlayerId) {
          this.addShake(16);
        } else {
          this.addShake(4.5);
        }
      }
    }
  }

  /**
   * Emits subtle smoke from heavily damaged robots and tire skids during high-speed slides.
   */
  public sampleRobotEffects(robots: RobotSnapshot[], dtSec: number): void {
    this.smokeTimer += dtSec;
    const emitSmoke = this.smokeTimer >= 0.14;
    if (emitSmoke) this.smokeTimer = 0;

    for (const r of robots) {
      if (!r.alive) continue;
      const hpRatio = r.health / r.maxHealth;

      if (emitSmoke && hpRatio < 0.55 && this.particles.length < MAX_PARTICLES) {
        this.particles.push({
          x: r.x + (Math.random() - 0.5) * 14,
          y: r.y + (Math.random() - 0.5) * 14,
          vx: (Math.random() - 0.5) * 28,
          vy: -18 - Math.random() * 24,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7,
          size: hpRatio < 0.3 ? 8 : 5,
          color: hpRatio < 0.3 ? '#334155' : '#475569',
          shape: 'smoke',
          rotation: 0,
          rotSpeed: 0,
        });
      }

      const speed = Math.hypot(r.vx, r.vy);
      if (emitSmoke && speed > 360 && r.airborne < 0.15) {
        this.addDecal({
          x: r.x,
          y: r.y,
          radius: 14,
          angle: Math.atan2(r.vy, r.vx),
          kind: 'skid',
          alpha: 0.22,
        });
      }
    }
  }

  private addDecal(decal: FloorDecal): void {
    this.decals.push(decal);
    if (this.decals.length > MAX_DECALS) {
      this.decals.shift();
    }
  }

  private spawnSparks(
    x: number,
    y: number,
    color: string,
    count: number,
    speed: number,
    baseAngle?: number
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const angle =
        baseAngle !== undefined
          ? baseAngle + (Math.random() - 0.5) * 0.9
          : Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      const life = 0.18 + Math.random() * 0.22;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life,
        maxLife: life,
        size: 2.5 + Math.random() * 2.5,
        color: i % 3 === 0 ? '#ffffff' : color,
        shape: 'spark',
        rotation: angle,
        rotSpeed: 0,
      });
    }
  }

  private spawnDeathExplosion(x: number, y: number, color: string): void {
    this.shockwaves.push({
      x,
      y,
      radius: 12,
      maxRadius: 135,
      life: 0.45,
      maxLife: 0.45,
      color,
    });

    this.spawnSparks(x, y, color, 24, 380);

    for (let i = 0; i < 14; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const angle = Math.random() * Math.PI * 2;
      const spd = 95 + Math.random() * 240;
      const life = 0.5 + Math.random() * 0.35;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life,
        maxLife: life,
        size: 5 + Math.random() * 5,
        color: i % 2 === 0 ? '#64748b' : color,
        shape: 'scrap',
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 15,
      });
    }
  }

  public update(dtSec: number): void {
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dtSec * 38);

    const aliveParticles: Particle[] = [];
    for (const p of this.particles) {
      p.life -= dtSec;
      if (p.life <= 0) continue;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.vx *= 0.92;
      p.vy *= 0.92;
      p.rotation += p.rotSpeed * dtSec;
      aliveParticles.push(p);
    }
    this.particles = aliveParticles;

    const aliveWaves: Shockwave[] = [];
    for (const w of this.shockwaves) {
      w.life -= dtSec;
      if (w.life <= 0) continue;
      const progress = 1 - w.life / w.maxLife;
      w.radius = 12 + (w.maxRadius - 12) * progress;
      aliveWaves.push(w);
    }
    this.shockwaves = aliveWaves;

    // Fade floor decals very slowly
    const aliveDecals: FloorDecal[] = [];
    for (const d of this.decals) {
      d.alpha -= dtSec * 0.015;
      if (d.alpha > 0.02) aliveDecals.push(d);
    }
    this.decals = aliveDecals;
  }

  public getShakeOffset(): { x: number; y: number } {
    if (this.shakeIntensity <= 0.2) return { x: 0, y: 0 };
    return {
      x: (Math.random() - 0.5) * this.shakeIntensity * 2,
      y: (Math.random() - 0.5) * this.shakeIntensity * 2,
    };
  }

  public renderDecals(ctx: CanvasRenderingContext2D): void {
    for (const d of this.decals) {
      ctx.save();
      ctx.globalAlpha = d.alpha;
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle);

      if (d.kind === 'scorch') {
        const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, d.radius);
        grad.addColorStop(0, 'rgba(8, 10, 14, 0.95)');
        grad.addColorStop(0.6, 'rgba(20, 24, 32, 0.6)');
        grad.addColorStop(1, 'rgba(20, 24, 32, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#090b10';
        ctx.fillRect(-10, -10, 20, 4);
        ctx.fillRect(-10, 6, 20, 4);
      }
      ctx.restore();
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    for (const w of this.shockwaves) {
      const alpha = Math.max(0, w.life / w.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = w.isCone ? 5 : 4;
      ctx.beginPath();
      if (w.isCone && w.angle !== undefined) {
        ctx.arc(w.x, w.y, w.radius, w.angle - 0.88, w.angle + 0.88);
      } else {
        ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.restore();
    }

    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = p.shape === 'smoke' ? alpha * 0.45 : alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;

      if (p.shape === 'smoke') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (1.4 - alpha * 0.4), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'spark') {
        ctx.fillRect(-p.size * 1.4, -p.size * 0.45, p.size * 2.8, p.size * 0.9);
      } else {
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
      }
      ctx.restore();
    }
  }
}
