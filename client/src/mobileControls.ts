import { PlayerInput } from '@shared/types';

export interface TouchVector {
  x: number;
  y: number;
  magnitude: number;
  angle: number;
  active: boolean;
}

/**
 * Pure-math virtual joystick with deadzone, clamping, and exponential smoothing.
 * Testable in both Node and browser environments.
 */
export class VirtualJoystick {
  public touchId: number | null = null;
  public originX = 0;
  public originY = 0;
  public currentX = 0;
  public currentY = 0;
  private smoothX = 0;
  private smoothY = 0;

  constructor(
    public readonly maxRadius = 56,
    public readonly deadzone = 0.16,
    public readonly smoothing = 0.35
  ) {}

  public start(touchId: number, x: number, y: number): void {
    this.touchId = touchId;
    this.originX = x;
    this.originY = y;
    this.currentX = x;
    this.currentY = y;
  }

  public move(x: number, y: number): void {
    if (this.touchId === null) return;
    this.currentX = x;
    this.currentY = y;
  }

  public end(): void {
    this.touchId = null;
    this.currentX = this.originX;
    this.currentY = this.originY;
  }

  public sample(): TouchVector {
    let rawX = 0;
    let rawY = 0;

    if (this.touchId !== null) {
      const dx = this.currentX - this.originX;
      const dy = this.currentY - this.originY;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.001) {
        const norm = Math.min(1, dist / this.maxRadius);
        if (norm > this.deadzone) {
          const scaled = (norm - this.deadzone) / (1 - this.deadzone);
          rawX = (dx / dist) * scaled;
          rawY = (dy / dist) * scaled;
        }
      }
    }

    this.smoothX += (rawX - this.smoothX) * this.smoothing;
    this.smoothY += (rawY - this.smoothY) * this.smoothing;

    if (Math.abs(this.smoothX) < 0.02) this.smoothX = 0;
    if (Math.abs(this.smoothY) < 0.02) this.smoothY = 0;

    const mag = Math.min(1, Math.hypot(this.smoothX, this.smoothY));
    return {
      x: this.smoothX,
      y: this.smoothY,
      magnitude: mag,
      angle: Math.atan2(this.smoothY, this.smoothX),
      active: this.touchId !== null,
    };
  }
}

/**
 * Converts a virtual joystick vector + aim vector + button states into a standard PlayerInput.
 */
export function buildMobilePlayerInput(
  moveVec: TouchVector,
  aimVec: TouchVector,
  attackHeld: boolean,
  specialHeld: boolean,
  fallbackAimAngle: number,
  seq: number
): PlayerInput {
  const aimAngle =
    aimVec.active && aimVec.magnitude > 0.15
      ? aimVec.angle
      : moveVec.active && moveVec.magnitude > 0.25
      ? moveVec.angle
      : fallbackAimAngle;

  return {
    up: moveVec.y < -0.22,
    down: moveVec.y > 0.22,
    left: moveVec.x < -0.22,
    right: moveVec.x > 0.22,
    aimAngle,
    attacking: attackHeld || specialHeld || (aimVec.active && aimVec.magnitude > 0.72),
    special: specialHeld,
    seq,
  };
}

export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)
  );
}

/**
 * DOM controller for multi-touch mobile controls (virtual move stick, aim pad, attack & special buttons).
 */
export class MobileControlsManager {
  public readonly moveStick = new VirtualJoystick(54, 0.16, 0.4);
  public readonly aimStick = new VirtualJoystick(48, 0.14, 0.45);
  public attackHeld = false;
  public specialHeld = false;
  public lastAimAngle = 0;
  private attackTouchId: number | null = null;
  private specialTouchId: number | null = null;
  private enabled = false;

  constructor(
    private rootEl: HTMLElement,
    private moveZoneEl: HTMLElement,
    private moveKnobEl: HTMLElement,
    private aimZoneEl: HTMLElement,
    private aimKnobEl: HTMLElement,
    private attackBtnEl: HTMLElement,
    private specialBtnEl: HTMLElement
  ) {
    this.bindEvents();
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.rootEl.hidden = !enabled;
    if (!enabled) {
      this.reset();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public reset(): void {
    this.moveStick.end();
    this.aimStick.end();
    this.attackHeld = false;
    this.specialHeld = false;
    this.attackTouchId = null;
    this.specialTouchId = null;
    this.updateVisuals();
  }

  private bindEvents(): void {
    this.moveZoneEl.addEventListener(
      'touchstart',
      (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        const t = e.changedTouches[0];
        if (t && this.moveStick.touchId === null) {
          const rect = this.moveZoneEl.getBoundingClientRect();
          this.moveStick.start(t.identifier, rect.left + rect.width / 2, rect.top + rect.height / 2);
          this.moveStick.move(t.clientX, t.clientY);
          this.updateVisuals();
        }
      },
      { passive: false }
    );

    this.aimZoneEl.addEventListener(
      'touchstart',
      (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        const t = e.changedTouches[0];
        if (t && this.aimStick.touchId === null) {
          const rect = this.aimZoneEl.getBoundingClientRect();
          this.aimStick.start(t.identifier, rect.left + rect.width / 2, rect.top + rect.height / 2);
          this.aimStick.move(t.clientX, t.clientY);
          this.updateVisuals();
        }
      },
      { passive: false }
    );

    this.attackBtnEl.addEventListener(
      'touchstart',
      (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        const t = e.changedTouches[0];
        if (t) {
          this.attackTouchId = t.identifier;
          this.attackHeld = true;
          this.attackBtnEl.classList.add('pressed');
        }
      },
      { passive: false }
    );

    this.specialBtnEl.addEventListener(
      'touchstart',
      (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        const t = e.changedTouches[0];
        if (t) {
          this.specialTouchId = t.identifier;
          this.specialHeld = true;
          this.specialBtnEl.classList.add('pressed');
        }
      },
      { passive: false }
    );

    window.addEventListener(
      'touchmove',
      (e) => {
        if (!this.enabled) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.moveStick.touchId) {
            this.moveStick.move(t.clientX, t.clientY);
          } else if (t.identifier === this.aimStick.touchId) {
            this.aimStick.move(t.clientX, t.clientY);
          }
        }
        this.updateVisuals();
      },
      { passive: true }
    );

    const handleEnd = (e: TouchEvent) => {
      if (!this.enabled) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.moveStick.touchId) {
          this.moveStick.end();
        } else if (t.identifier === this.aimStick.touchId) {
          this.aimStick.end();
        } else if (t.identifier === this.attackTouchId) {
          this.attackTouchId = null;
          this.attackHeld = false;
          this.attackBtnEl.classList.remove('pressed');
        } else if (t.identifier === this.specialTouchId) {
          this.specialTouchId = null;
          this.specialHeld = false;
          this.specialBtnEl.classList.remove('pressed');
        }
      }
      this.updateVisuals();
    };

    window.addEventListener('touchend', handleEnd, { passive: true });
    window.addEventListener('touchcancel', handleEnd, { passive: true });
  }

  private updateVisuals(): void {
    const mv = this.moveStick.sample();
    const av = this.aimStick.sample();

    this.moveKnobEl.style.transform = `translate(${mv.x * 38}px, ${mv.y * 38}px)`;
    this.aimKnobEl.style.transform = `translate(${av.x * 34}px, ${av.y * 34}px)`;
  }

  public getInput(seq: number): PlayerInput | null {
    if (!this.enabled) return null;
    const mv = this.moveStick.sample();
    const av = this.aimStick.sample();
    const anyTouch = mv.active || av.active || this.attackHeld || this.specialHeld;
    if (!anyTouch) return null;

    const input = buildMobilePlayerInput(
      mv,
      av,
      this.attackHeld,
      this.specialHeld,
      this.lastAimAngle,
      seq
    );
    this.lastAimAngle = input.aimAngle;
    this.updateVisuals();
    return input;
  }
}
