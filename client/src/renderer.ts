import {
  ARENA_BUMPERS,
  ARENA_HAZARDS,
  ARENA_WALLS,
  GAME_CONFIG,
  ROBOT_CONFIGS,
} from '@shared/config';
import { ProjectileSnapshot, RobotSnapshot, RobotType } from '@shared/types';
import { EffectsManager } from './effects';

/**
 * Draws a detailed mechanical robot chassis at (0, 0) facing +X (angle = 0).
 */
export function drawRobotChassis(
  ctx: CanvasRenderingContext2D,
  robotType: RobotType,
  timeMs: number,
  options: {
    surgeActive?: boolean;
    hitFlash?: boolean;
    thrustOffset?: number;
    bladeSpin?: number;
    treadPhase?: number;
    hpRatio?: number;
    chargeRatio?: number;
  } = {}
): void {
  const cfg = ROBOT_CONFIGS[robotType];
  const r = cfg.radius;
  const accent = options.hitFlash ? '#ffffff' : cfg.accentColor;
  const bodyColor = options.hitFlash ? '#cbd5e1' : '#252f3f';
  const darkMetal = '#121720';
  const treadPhase = options.treadPhase ?? 0;
  const hpRatio = options.hpRatio ?? 1;

  // Articulated side treads with animated cleats
  for (const side of [-1, 1]) {
    const ty = side * (r * 0.74) - 5.5;
    ctx.fillStyle = '#0d1118';
    ctx.strokeStyle = '#3b485e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-r * 0.72, ty, r * 1.44, 11, 3);
    ctx.fill();
    ctx.stroke();

    // Animated tread cleats
    ctx.fillStyle = '#475569';
    const cleatSpacing = 7;
    const offset = ((treadPhase % cleatSpacing) + cleatSpacing) % cleatSpacing;
    for (let cx = -r * 0.62 + offset; cx < r * 0.62; cx += cleatSpacing) {
      ctx.fillRect(cx, ty + 2, 2.5, 7);
    }
  }

  if (robotType === 'spinner') {
    const bladeR = cfg.bladeRadius ?? 41;
    const spinRate = options.bladeSpin ?? 0.9;
    const bladeAngle = timeMs * 0.015 * spinRate;

    // Outer spinning titanium sawblade ring
    ctx.save();
    ctx.rotate(bladeAngle);

    // Motion blur ring when surging
    if (options.surgeActive) {
      ctx.strokeStyle = 'rgba(255, 165, 0, 0.35)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, 0, bladeR - 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = options.surgeActive ? '#fde047' : '#94a3b8';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, bladeR - 4, 0, Math.PI * 2);
    ctx.stroke();

    // Spokes connecting core to blade ring
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (bladeR - 5), Math.sin(a) * (bladeR - 5));
      ctx.stroke();
    }

    // Saw teeth
    const teeth = 12;
    ctx.fillStyle = accent;
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(bladeR - 8, -4.5);
      ctx.lineTo(bladeR + 4, 0);
      ctx.lineTo(bladeR - 8, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Octagonal armored core
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(a) * r * 0.86;
      const py = Math.sin(a) * r * 0.86;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cooling vents & glowing turbine core
    ctx.fillStyle = darkMetal;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();

    // Forward nose pointer
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(r * 0.74, 0);
    ctx.lineTo(r * 0.4, -4.5);
    ctx.lineTo(r * 0.4, 4.5);
    ctx.closePath();
    ctx.fill();
  } else if (robotType === 'flipper') {
    const thrust = options.thrustOffset ?? 0;

    // Articulated hydraulic cylinders + pneumatic lifting wedge
    ctx.save();
    ctx.translate(thrust, 0);

    // Piston rods
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(r * 0.25, -12, 16, 4.5);
    ctx.fillRect(r * 0.25, 7.5, 16, 4.5);

    // Lifting wedge plate
    ctx.fillStyle = accent;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r * 0.58, -r * 0.84);
    ctx.lineTo(r * 1.32, -r * 0.48);
    ctx.lineTo(r * 1.32, r * 0.48);
    ctx.lineTo(r * 0.58, r * 0.84);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hazard stripe on wedge
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(r * 0.82, -r * 0.32, 5, r * 0.64);
    ctx.restore();

    // Heavy armored hull
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-r * 0.88, -r * 0.78, r * 1.65, r * 1.56, 7);
    ctx.fill();
    ctx.stroke();

    // Top armor plate & rivets
    ctx.fillStyle = darkMetal;
    ctx.beginPath();
    ctx.roundRect(-r * 0.52, -r * 0.46, r * 0.92, r * 0.92, 4);
    ctx.fill();

    ctx.fillStyle = accent;
    ctx.fillRect(-5, -10, 9, 20);
  } else {
    // Rail-MK4 Shooter
    const recoil = options.thrustOffset ?? 0;
    const charge = options.chargeRatio ?? 1;

    // Sleek hexagonal hull
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(r * 0.96, 0);
    ctx.lineTo(r * 0.35, -r * 0.82);
    ctx.lineTo(-r * 0.82, -r * 0.64);
    ctx.lineTo(-r * 0.96, 0);
    ctx.lineTo(-r * 0.82, r * 0.64);
    ctx.lineTo(r * 0.35, r * 0.82);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rear capacitor coils (glow brighter as weapon finishes cooldown)
    ctx.fillStyle = charge >= 0.98 ? accent : '#475569';
    ctx.fillRect(-r * 0.62, -r * 0.42, 6, 6);
    ctx.fillRect(-r * 0.62, r * 0.42 - 6, 6, 6);

    // Twin-rail electromagnetic barrel with kickback recoil
    ctx.save();
    ctx.translate(-recoil, 0);
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.fillRect(4, -7.5, r * 1.24, 4.5);
    ctx.strokeRect(4, -7.5, r * 1.24, 4.5);
    ctx.fillRect(4, 3, r * 1.24, 4.5);
    ctx.strokeRect(4, 3, r * 1.24, 4.5);

    // Glowing plasma channel between rails
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.45 + 0.55 * charge;
    ctx.fillRect(8, -2, r * 0.96, 4);
    ctx.globalAlpha = 1;
    ctx.restore();

    // Turret cap
    ctx.fillStyle = darkMetal;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-2, 0, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Armor damage cracks when HP < 65%
  if (hpRatio < 0.65 && !options.hitFlash) {
    ctx.strokeStyle = hpRatio < 0.35 ? '#ef4444' : '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, -r * 0.4);
    ctx.lineTo(0, -r * 0.1);
    ctx.lineTo(-r * 0.15, r * 0.25);
    if (hpRatio < 0.35) {
      ctx.moveTo(r * 0.1, -r * 0.3);
      ctx.lineTo(r * 0.35, r * 0.15);
    }
    ctx.stroke();
  }
}

export function drawRobotPreview(canvas: HTMLCanvasElement, robotType: RobotType): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(0.52, 0.52);
  ctx.rotate(-Math.PI / 6);
  drawRobotChassis(ctx, robotType, 0);
  ctx.restore();
}

export class ArenaRenderer {
  private cameraX = GAME_CONFIG.ARENA_WIDTH / 2;
  private cameraY = GAME_CONFIG.ARENA_HEIGHT / 2;
  private cameraZoom = 1;
  private treadPhases = new Map<string, number>();

  public render(
    ctx: CanvasRenderingContext2D,
    canvasWidth: number,
    canvasHeight: number,
    robots: RobotSnapshot[],
    projectiles: ProjectileSnapshot[],
    localPlayerId: string | null,
    effects: EffectsManager,
    serverNow: number,
    dtSec: number
  ): void {
    const localPlayer = robots.find((r) => r.id === localPlayerId);
    let targetZoom = 1;

    if (localPlayer) {
      // Smooth camera follow with subtle velocity lookahead
      const leadX = localPlayer.x + localPlayer.vx * 0.14;
      const leadY = localPlayer.y + localPlayer.vy * 0.14;
      this.cameraX += (leadX - this.cameraX) * 0.15;
      this.cameraY += (leadY - this.cameraY) * 0.15;

      const spd = Math.hypot(localPlayer.vx, localPlayer.vy);
      targetZoom = Math.max(0.9, 1 - (spd / 900) * 0.08);
    }

    this.cameraZoom += (targetZoom - this.cameraZoom) * 0.08;

    const shake = effects.getShakeOffset();
    const viewW = canvasWidth / this.cameraZoom;
    const viewH = canvasHeight / this.cameraZoom;
    const camLeft = this.cameraX - viewW / 2 + shake.x;
    const camTop = this.cameraY - viewH / 2 + shake.y;

    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    ctx.save();
    ctx.scale(this.cameraZoom, this.cameraZoom);
    ctx.translate(-camLeft, -camTop);

    const clientNow = performance.now();
    this.drawFloor(ctx, camLeft, camTop, viewW, viewH, clientNow);
    effects.renderDecals(ctx);
    this.drawHazards(ctx, clientNow);
    this.drawBumpers(ctx, clientNow);
    this.drawWalls(ctx);
    this.drawProjectiles(ctx, projectiles);
    this.drawRobots(ctx, robots, localPlayerId, serverNow, clientNow, dtSec);
    effects.render(ctx);

    ctx.restore();
  }

  private drawFloor(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    viewW: number,
    viewH: number,
    clientNow: number
  ): void {
    const w = GAME_CONFIG.ARENA_WIDTH;
    const h = GAME_CONFIG.ARENA_HEIGHT;

    ctx.fillStyle = '#11151e';
    ctx.fillRect(0, 0, w, h);

    // Industrial steel floor plates
    const gridSize = 120;
    const startX = Math.max(0, Math.floor(camLeft / gridSize) * gridSize);
    const endX = Math.min(w, camLeft + viewW + gridSize);
    const startY = Math.max(0, Math.floor(camTop / gridSize) * gridSize);
    const endY = Math.min(h, camTop + viewH + gridSize);

    ctx.strokeStyle = '#1a2130';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += gridSize) {
      ctx.moveTo(x, startY);
      ctx.lineTo(x, endY);
    }
    for (let y = startY; y <= endY; y += gridSize) {
      ctx.moveTo(startX, y);
      ctx.lineTo(endX, y);
    }
    ctx.stroke();

    // Subtle animated ventilation grates at fixed facility coordinates
    const grates = [
      { x: 760, y: 500 },
      { x: 1640, y: 500 },
      { x: 760, y: 1300 },
      { x: 1640, y: 1300 },
    ];
    for (const g of grates) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.fillStyle = '#0b0e14';
      ctx.strokeStyle = '#242d3d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Rotating turbine blades underneath grate
      ctx.rotate(clientNow * 0.0018);
      ctx.fillStyle = '#171d29';
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.fillRect(-4, 4, 8, 34);
      }
      ctx.restore();
    }

    // Center pit markings
    ctx.strokeStyle = 'rgba(255, 123, 0, 0.16)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 185, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 123, 0, 0.08)';
    ctx.lineWidth = 2;
    ctx.setLineDash([16, 12]);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 330, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Outer boundary steel frame
    const t = GAME_CONFIG.WALL_THICKNESS;
    ctx.fillStyle = '#202734';
    ctx.fillRect(0, 0, w, t);
    ctx.fillRect(0, h - t, w, t);
    ctx.fillRect(0, 0, t, h);
    ctx.fillRect(w - t, 0, t, h);

    ctx.strokeStyle = '#ff7b00';
    ctx.lineWidth = 3;
    ctx.strokeRect(t, t, w - t * 2, h - t * 2);
  }

  private drawHazards(ctx: CanvasRenderingContext2D, clientNow: number): void {
    for (const haz of ARENA_HAZARDS) {
      const isPlasma = haz.kind === 'plasma_vent';
      const color = isPlasma ? '#38bdf8' : '#f97316';
      const pulse = 0.65 + 0.35 * Math.sin(clientNow * 0.006);

      ctx.save();
      ctx.translate(haz.x, haz.y);

      // Outer warning ring
      ctx.fillStyle = isPlasma ? 'rgba(56, 189, 248, 0.12)' : 'rgba(249, 115, 22, 0.14)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, haz.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner mechanical hazard core
      ctx.rotate(clientNow * (isPlasma ? -0.003 : 0.008));
      ctx.strokeStyle = color;
      ctx.globalAlpha = pulse;
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
        ctx.lineTo(Math.cos(a) * (haz.radius - 10), Math.sin(a) * (haz.radius - 10));
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0b0e14';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawBumpers(ctx: CanvasRenderingContext2D, clientNow: number): void {
    const pulse = 0.75 + 0.25 * Math.sin(clientNow * 0.005);
    for (const bmp of ARENA_BUMPERS) {
      ctx.save();
      ctx.translate(bmp.x, bmp.y);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.arc(3, 5, bmp.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, bmp.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.globalAlpha = pulse;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, 0, bmp.radius * 0.42, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawWalls(ctx: CanvasRenderingContext2D): void {
    for (const wall of ARENA_WALLS) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      ctx.fillRect(wall.x + 7, wall.y + 9, wall.width, wall.height);

      ctx.fillStyle = '#212834';
      ctx.fillRect(wall.x, wall.y, wall.width, wall.height);

      ctx.strokeStyle = '#3c485e';
      ctx.lineWidth = 2;
      ctx.strokeRect(wall.x + 1, wall.y + 1, wall.width - 2, wall.height - 2);

      // Corner rivets
      ctx.fillStyle = '#52607a';
      const inset = 8;
      const corners = [
        [wall.x + inset, wall.y + inset],
        [wall.x + wall.width - inset, wall.y + inset],
        [wall.x + inset, wall.y + wall.height - inset],
        [wall.x + wall.width - inset, wall.y + wall.height - inset],
      ];
      for (const [cx, cy] of corners) {
        ctx.beginPath();
        ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawProjectiles(
    ctx: CanvasRenderingContext2D,
    projectiles: ProjectileSnapshot[]
  ): void {
    for (const p of projectiles) {
      const angle = Math.atan2(p.vy, p.vx);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);

      ctx.fillStyle = p.color;
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.ellipse(-10, 0, p.radius * 2.5, p.radius * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  private drawRobots(
    ctx: CanvasRenderingContext2D,
    robots: RobotSnapshot[],
    localPlayerId: string | null,
    serverNow: number,
    clientNow: number,
    dtSec: number
  ): void {
    // Prune stale tread phases for disconnected players
    if (this.treadPhases.size > robots.length + 4) {
      const activeIds = new Set(robots.map((r) => r.id));
      for (const id of this.treadPhases.keys()) {
        if (!activeIds.has(id)) this.treadPhases.delete(id);
      }
    }

    for (const r of robots) {
      if (!r.alive) continue;

      const cfg = ROBOT_CONFIGS[r.robotType];
      const sinceHit = serverNow - r.lastHitAt;
      const hitFlash = sinceHit >= 0 && sinceHit < 90;

      const sinceAttack = serverNow - r.lastAttackAt;
      let thrustOffset = 0;
      if (sinceAttack >= 0 && sinceAttack < 200) {
        const p = 1 - sinceAttack / 200;
        thrustOffset = r.robotType === 'flipper' ? p * 16 : p * 7;
      }

      const speed = Math.hypot(r.vx, r.vy);
      const prevPhase = this.treadPhases.get(r.id) ?? 0;
      const nextPhase = prevPhase + speed * dtSec * 0.12;
      this.treadPhases.set(r.id, nextPhase);

      const liftScale = 1 + r.airborne * 0.24;
      const shadowOffset = 5 + r.airborne * 18;

      // Ground shadow (separates when airborne)
      ctx.fillStyle = `rgba(0, 0, 0, ${0.46 - r.airborne * 0.18})`;
      ctx.beginPath();
      ctx.ellipse(
        r.x + shadowOffset * 0.6,
        r.y + shadowOffset,
        cfg.radius * 1.05,
        cfg.radius * 0.95,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Local player indicator ring
      if (r.id === localPlayerId) {
        ctx.strokeStyle = 'rgba(255, 123, 0, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(r.x, r.y, cfg.radius + 11, 0, Math.PI * 2);
        ctx.stroke();
      }

      const chargeRatio = Math.min(1, Math.max(0, sinceAttack / cfg.cooldownMs));

      // Draw oriented chassis
      ctx.save();
      ctx.translate(r.x, r.y - r.airborne * 10);
      ctx.scale(liftScale, liftScale);
      ctx.rotate(r.angle);
      drawRobotChassis(ctx, r.robotType, clientNow, {
        surgeActive: r.surgeActive,
        hitFlash,
        thrustOffset,
        bladeSpin: r.bladeSpin,
        treadPhase: nextPhase,
        hpRatio: r.health / r.maxHealth,
        chargeRatio,
      });
      ctx.restore();

      // Overhead Nameplate & Health Bar
      const barW = 54;
      const barH = 6;
      const barX = r.x - barW / 2;
      const barY = r.y - cfg.radius - 24 - r.airborne * 12;

      ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = r.id === localPlayerId ? '#ff942e' : '#e2e8f0';
      ctx.fillText(r.nickname, r.x, barY - 6);

      ctx.fillStyle = '#0b0e14';
      ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);

      const hpRatio = Math.max(0, Math.min(1, r.health / r.maxHealth));
      ctx.fillStyle =
        hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(barX, barY, barW * hpRatio, barH);
    }
  }

  public renderMinimap(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    robots: RobotSnapshot[],
    localPlayerId: string | null,
    viewW: number,
    viewH: number
  ): void {
    const scaleX = width / GAME_CONFIG.ARENA_WIDTH;
    const scaleY = height / GAME_CONFIG.ARENA_HEIGHT;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#0c1017';
    ctx.fillRect(0, 0, width, height);

    // Hazards
    for (const haz of ARENA_HAZARDS) {
      ctx.fillStyle =
        haz.kind === 'plasma_vent'
          ? 'rgba(56, 189, 248, 0.35)'
          : 'rgba(249, 115, 22, 0.35)';
      ctx.beginPath();
      ctx.arc(haz.x * scaleX, haz.y * scaleY, Math.max(3, haz.radius * scaleX), 0, Math.PI * 2);
      ctx.fill();
    }

    // Walls
    ctx.fillStyle = '#334155';
    for (const wall of ARENA_WALLS) {
      ctx.fillRect(
        wall.x * scaleX,
        wall.y * scaleY,
        Math.max(2, wall.width * scaleX),
        Math.max(2, wall.height * scaleY)
      );
    }

    // Viewport rectangle
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      (this.cameraX - viewW / 2) * scaleX,
      (this.cameraY - viewH / 2) * scaleY,
      viewW * scaleX,
      viewH * scaleY
    );

    // Robots
    for (const r of robots) {
      if (!r.alive) continue;
      const isMe = r.id === localPlayerId;
      ctx.fillStyle = isMe ? '#ff7b00' : r.isBot ? '#94a3b8' : '#00e5ff';
      ctx.beginPath();
      ctx.arc(r.x * scaleX, r.y * scaleY, isMe ? 4 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
