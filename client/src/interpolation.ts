import { GAME_CONFIG } from '@shared/config';
import {
  GameStateSnapshot,
  ProjectileSnapshot,
  RobotSnapshot,
} from '@shared/types';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export interface InterpolatedState {
  robots: RobotSnapshot[];
  projectiles: ProjectileSnapshot[];
  latestSnapshot: GameStateSnapshot | null;
  estimatedServerNow: number;
}

/**
 * Buffers authoritative server snapshots and interpolates entity positions
 * at a slight delay (`INTERPOLATION_DELAY_MS`) for smooth 60fps+ rendering.
 */
export class SnapshotBuffer {
  private snapshots: GameStateSnapshot[] = [];
  private clockOffsetMs: number | null = null;

  public clear(): void {
    this.snapshots = [];
    this.clockOffsetMs = null;
  }

  public push(snapshot: GameStateSnapshot): void {
    const sampleOffset = snapshot.serverTime - Date.now();
    if (this.clockOffsetMs === null) {
      this.clockOffsetMs = sampleOffset;
    } else {
      // Gently track clock drift without jitter
      this.clockOffsetMs = lerp(this.clockOffsetMs, sampleOffset, 0.1);
    }

    this.snapshots.push(snapshot);
    if (this.snapshots.length > GAME_CONFIG.MAX_SNAPSHOT_HISTORY) {
      this.snapshots.shift();
    }
  }

  public getInterpolatedState(): InterpolatedState {
    if (this.snapshots.length === 0) {
      return {
        robots: [],
        projectiles: [],
        latestSnapshot: null,
        estimatedServerNow: Date.now(),
      };
    }

    const latest = this.snapshots[this.snapshots.length - 1];
    const estimatedServerNow = Date.now() + (this.clockOffsetMs ?? 0);
    const renderTime = estimatedServerNow - GAME_CONFIG.INTERPOLATION_DELAY_MS;

    if (this.snapshots.length === 1 || renderTime >= latest.serverTime) {
      return {
        robots: latest.robots,
        projectiles: latest.projectiles,
        latestSnapshot: latest,
        estimatedServerNow,
      };
    }

    // Find bracketing snapshots [prev, next] around renderTime
    let prev = this.snapshots[0];
    let next = latest;

    for (let i = 0; i < this.snapshots.length - 1; i++) {
      const a = this.snapshots[i];
      const b = this.snapshots[i + 1];
      if (a.serverTime <= renderTime && renderTime <= b.serverTime) {
        prev = a;
        next = b;
        break;
      }
    }

    const span = next.serverTime - prev.serverTime;
    const t = span > 0 ? Math.max(0, Math.min(1, (renderTime - prev.serverTime) / span)) : 1;

    const prevRobots = new Map(prev.robots.map((r) => [r.id, r]));
    const robots: RobotSnapshot[] = next.robots.map((nr) => {
      const pr = prevRobots.get(nr.id);
      if (!pr || !pr.alive || !nr.alive) {
        return nr;
      }
      return {
        ...nr,
        x: lerp(pr.x, nr.x, t),
        y: lerp(pr.y, nr.y, t),
        vx: lerp(pr.vx, nr.vx, t),
        vy: lerp(pr.vy, nr.vy, t),
        angle: lerpAngle(pr.angle, nr.angle, t),
        bladeSpin: lerp(pr.bladeSpin, nr.bladeSpin, t),
        airborne: lerp(pr.airborne, nr.airborne, t),
      };
    });

    const prevProjs = new Map(prev.projectiles.map((p) => [p.id, p]));
    const projectiles: ProjectileSnapshot[] = next.projectiles.map((np) => {
      const pp = prevProjs.get(np.id);
      if (!pp) return np;
      return {
        ...np,
        x: lerp(pp.x, np.x, t),
        y: lerp(pp.y, np.y, t),
      };
    });

    return {
      robots,
      projectiles,
      latestSnapshot: latest,
      estimatedServerNow,
    };
  }
}
