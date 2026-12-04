import type { WeaponId } from '../lib/gameCatalog';
import type { SoundEvents } from './types';

class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    jitter = 0.08,
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const pitchFactor = 1 + (Math.random() * 2 - 1) * jitter;
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freqStart * pitchFactor), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd * pitchFactor), now + duration);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  public playEvents(events: SoundEvents): void {
    if (this.muted) return;
    if (events.shoot) this.playShoot(events.shoot);
    if (events.hit) this.playTone(320, 140, 0.055, 'triangle', 0.08);
    if (events.kill) {
      if (events.kill === 'heavy') {
        this.playTone(180, 42, 0.28, 'sawtooth', 0.16);
        this.playTone(540, 120, 0.2, 'square', 0.09);
      } else {
        this.playTone(260, 65, 0.14, 'sawtooth', 0.11);
      }
    }
    if (events.dash) this.playTone(360, 880, 0.14, 'sine', 0.12);
    if (events.pickup) this.playTone(620, 980, 0.11, 'sine', 0.09);
    if (events.playerHurt) this.playTone(160, 52, 0.25, 'sawtooth', 0.18);
    if (events.waveClear) {
      this.playTone(440, 660, 0.16, 'triangle', 0.12, 0);
      setTimeout(() => this.playTone(660, 880, 0.22, 'triangle', 0.12, 0), 110);
    }
    if (events.gameOver) {
      this.playTone(280, 90, 0.45, 'sawtooth', 0.18, 0);
    }
  }

  private playShoot(weapon: WeaponId): void {
    if (weapon === 'plasma') {
      this.playTone(760, 260, 0.075, 'triangle', 0.065);
    } else if (weapon === 'scatter') {
      this.playTone(420, 110, 0.12, 'sawtooth', 0.09);
    } else {
      this.playTone(580, 390, 0.09, 'sine', 0.075);
    }
  }
}

export const gameAudio = new GameAudioEngine();
