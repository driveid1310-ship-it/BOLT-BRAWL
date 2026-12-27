import { CombatEvent } from '@shared/types';

/**
 * Procedural Web Audio API sound synthesizer.
 * Generates all mechanical, weapon, collision, explosion, and UI sounds
 * with zero external audio files and full mute/volume control.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private volume = 0.55;
  private muted = false;
  private lastSoundTime = new Map<string, number>();

  private canPlaySound(key: string, minIntervalMs = 40): boolean {
    const now = performance.now();
    const last = this.lastSoundTime.get(key) ?? 0;
    if (now - last < minIntervalMs) return false;
    this.lastSoundTime.set(key, now);
    return true;
  }

  constructor() {
    const savedVol = localStorage.getItem('boltbrawl_vol');
    const savedMute = localStorage.getItem('boltbrawl_mute');
    if (savedVol !== null) {
      const parsed = Number(savedVol);
      if (Number.isFinite(parsed)) this.volume = Math.max(0, Math.min(1, parsed));
    }
    if (savedMute === 'true') {
      this.muted = true;
    }
  }

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate 1 second white noise buffer for explosions/hisses
    const sampleRate = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, sampleRate, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < sampleRate; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Continuous low engine hum
    this.engineOsc = this.ctx.createOscillator();
    this.engineGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;

    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 52;
    this.engineGain.gain.value = 0;

    this.engineOsc.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineOsc.start();
  }

  public getVolume(): number {
    return this.volume;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(val: number): void {
    this.volume = Math.max(0, Math.min(1, val));
    localStorage.setItem('boltbrawl_vol', String(this.volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    localStorage.setItem('boltbrawl_mute', String(this.muted));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.02
      );
    }
    return this.muted;
  }

  public updateEngineHum(active: boolean, speedRatio: number, bladeSpin: number): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc) return;
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const targetFreq = 48 + speedRatio * 34 + bladeSpin * 18;
    const targetGain = 0.03 + speedRatio * 0.045;
    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.06);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.06);
  }

  public processEvents(events: CombatEvent[], localPlayerId: string | null): void {
    for (const ev of events) {
      const isMine = ev.attackerId === localPlayerId || ev.targetId === localPlayerId;
      const gainScale = isMine ? 1 : 0.42;

      if (ev.type === 'shoot' && this.canPlaySound('shoot', 45)) this.playShoot(gainScale);
      else if (ev.type === 'flip' && this.canPlaySound('flip', 60)) this.playFlip(gainScale);
      else if (ev.type === 'hit' && this.canPlaySound('hit', 40)) this.playHit(gainScale);
      else if ((ev.type === 'clash' || ev.type === 'wall_hit') && this.canPlaySound('clash', 55)) this.playMetalClash(gainScale * 0.75);
      else if (ev.type === 'bumper' && this.canPlaySound('bumper', 60)) this.playBumper(0.65);
      else if (ev.type === 'death' && this.canPlaySound('death', 80)) this.playExplosion(isMine ? 1 : 0.6);
    }
  }

  public playUiClick(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.05);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playCountdownBeep(isGo: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.35 : 0.18));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.36 : 0.2));
  }

  public playMatchEnd(victory: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const notes = victory ? [523.25, 659.25, 783.99, 1046.5] : [392, 349.23, 311.13];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const start = this.ctx.currentTime + idx * 0.11;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.2, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.32);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.34);
    });
  }

  private playShoot(scale: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(780, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.12);
    g.gain.setValueAtTime(0.18 * scale, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  private playFlip(scale: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Pneumatic hiss
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22 * scale, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      noise.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.19);
    }

    // Hydraulic thump
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.14);
    og.gain.setValueAtTime(0.28 * scale, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  private playHit(scale: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.08);
    g.gain.setValueAtTime(0.16 * scale, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  private playMetalClash(scale: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.09);
    g.gain.setValueAtTime(0.15 * scale, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  private playBumper(scale: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.12);
    g.gain.setValueAtTime(0.2 * scale, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private playExplosion(scale: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(110, now + 0.45);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.36 * scale, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      noise.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.5);
    }

    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.4);
    sg.gain.setValueAtTime(0.35 * scale, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.44);
  }
}
