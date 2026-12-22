/**
 * Ragdoll Physics — every sound made on the spot with Web Audio (no sound files): soft thuds that
 * deepen with weight, boings, pops, whooshes, a toy cannon and the chimes for stars and goals.
 * It follows the site's volume and mute, plus the game's own sound switch.
 *
 * Called by: RagdollPhysicsScene.ts, ragdollShow.ts
 */
import { getAudioContext, getMasterVolume, isSfxMuted } from '../../presentation/audio/audioContext';

interface ToneSpec {
  from: number;
  to?: number;
  seconds: number;
  gain: number;
  wave?: OscillatorType;
  after?: number;
}

interface NoiseSpec {
  seconds: number;
  gain: number;
  /** The filter's pitch at the start and end: low is a thump, high is a hiss. */
  from: number;
  to?: number;
  filter?: BiquadFilterType;
  after?: number;
}

/** At most this many knocks a second, or a heap of dummies sounds like rain on a roof. */
const THUD_GAP_MS = 70;
const BOING_GAP_MS = 110;

export class RagdollSounds {
  enabled = true;
  private noise: AudioBuffer | null = null;
  private lastThud = 0;
  private lastBoing = 0;
  private lastDing = 0;
  private lastChime = 0;

  private audio(): { ac: AudioContext; volume: number } | null {
    if (!this.enabled || isSfxMuted()) return null;
    const volume = getMasterVolume();
    if (volume <= 0) return null;
    const ac = getAudioContext();
    return ac ? { ac, volume } : null;
  }

  private tone(spec: ToneSpec): void {
    const out = this.audio();
    if (!out) return;
    try {
      const { ac, volume } = out;
      const start = ac.currentTime + (spec.after ?? 0);
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = spec.wave ?? 'sine';
      osc.frequency.setValueAtTime(spec.from, start);
      if (spec.to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, spec.to), start + spec.seconds);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, spec.gain * volume), start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + spec.seconds);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(start);
      osc.stop(start + spec.seconds + 0.02);
    } catch {
      // Sound must never break the game.
    }
  }

  private hiss(spec: NoiseSpec): void {
    const out = this.audio();
    if (!out) return;
    try {
      const { ac, volume } = out;
      if (!this.noise || this.noise.sampleRate !== ac.sampleRate) {
        this.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      const start = ac.currentTime + (spec.after ?? 0);
      const source = ac.createBufferSource();
      source.buffer = this.noise;
      const filter = ac.createBiquadFilter();
      filter.type = spec.filter ?? 'lowpass';
      filter.frequency.setValueAtTime(spec.from, start);
      if (spec.to !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(30, spec.to), start + spec.seconds);
      const gain = ac.createGain();
      gain.gain.setValueAtTime(Math.max(0.0002, spec.gain * volume), start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + spec.seconds);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(ac.destination);
      source.start(start, Math.random() * 0.4);
      source.stop(start + spec.seconds + 0.02);
    } catch {
      // Sound must never break the game.
    }
  }

  /** A knock: `speed` sets how loud, `weight` how deep. */
  thud(speed: number, weight: number): void {
    const now = performance.now();
    if (now - this.lastThud < THUD_GAP_MS) return;
    this.lastThud = now;
    const hard = Math.min(1, Math.max(0, (speed - 2) / 14));
    const deep = Math.min(1, weight / 18);
    const pitch = (165 - 95 * deep) * (0.9 + Math.random() * 0.2);
    this.tone({ from: pitch, to: pitch * 0.55, seconds: 0.09 + 0.14 * deep, gain: 0.03 + 0.16 * hard });
    this.hiss({ seconds: 0.05 + 0.05 * hard, gain: 0.02 + 0.09 * hard, from: 900 - 500 * deep, to: 180 });
  }

  boing(speed: number): void {
    const now = performance.now();
    if (now - this.lastBoing < BOING_GAP_MS) return;
    this.lastBoing = now;
    const strength = Math.min(1, speed / 15);
    this.tone({ from: 150 + 60 * strength, to: 430 + 200 * strength, seconds: 0.2, gain: 0.03 + 0.07 * strength, wave: 'triangle' });
  }

  /** A pinball bumper's little bell. */
  ding(): void {
    const now = performance.now();
    if (now - this.lastDing < BOING_GAP_MS) return;
    this.lastDing = now;
    this.tone({ from: 1175, seconds: 0.18, gain: 0.05, wave: 'triangle' });
    this.tone({ from: 1760, seconds: 0.24, gain: 0.03 });
  }

  /** A dummy has died: a soft slide down, then two little notes going up and away. */
  farewell(): void {
    this.tone({ from: 620, to: 230, seconds: 0.5, gain: 0.07, wave: 'triangle' });
    this.tone({ from: 784, seconds: 0.3, gain: 0.035, after: 0.5 });
    this.tone({ from: 1175, seconds: 0.55, gain: 0.03, after: 0.68 });
  }

  pop(): void {
    this.hiss({ seconds: 0.07, gain: 0.22, from: 3200, to: 900, filter: 'bandpass' });
    this.tone({ from: 520, to: 180, seconds: 0.07, gain: 0.06 });
  }

  whoosh(): void {
    this.hiss({ seconds: 0.55, gain: 0.1, from: 300, to: 2600, filter: 'bandpass' });
  }

  fizz(): void {
    this.hiss({ seconds: 0.5, gain: 0.04, from: 4200, to: 5600, filter: 'highpass' });
  }

  cannon(): void {
    this.tone({ from: 190, to: 48, seconds: 0.32, gain: 0.2 });
    this.hiss({ seconds: 0.28, gain: 0.16, from: 1400, to: 120 });
    this.tone({ from: 500, to: 1100, seconds: 0.28, gain: 0.035, wave: 'triangle', after: 0.05 });
  }

  boom(): void {
    this.tone({ from: 120, to: 36, seconds: 0.5, gain: 0.22 });
    this.hiss({ seconds: 0.45, gain: 0.2, from: 1800, to: 90 });
  }

  /** The tsunami: a long roar that swells and draws away. */
  wave(): void {
    this.hiss({ seconds: 2.4, gain: 0.24, from: 260, to: 1500 });
    this.hiss({ seconds: 1.8, gain: 0.08, from: 900, to: 3200, filter: 'bandpass', after: 0.3 });
    this.tone({ from: 70, to: 38, seconds: 1.6, gain: 0.16 });
  }

  /** The eruption: a deep growl for as long as it goes on. */
  rumble(): void {
    for (const after of [0, 1.6, 3.2]) {
      this.hiss({ seconds: 2, gain: 0.18, from: 420, to: 120, after });
      this.tone({ from: 58, to: 34, seconds: 2, gain: 0.15, after });
    }
  }

  /** The hurricane: wind that howls up and down for as long as it blows. */
  gale(): void {
    for (const after of [0, 1.6, 3.2]) {
      this.hiss({ seconds: 1.1, gain: 0.16, from: 500, to: 1500, after });
      this.hiss({ seconds: 1.1, gain: 0.16, from: 1500, to: 450, after: after + 0.8 });
    }
  }

  /** The black hole: a deep hum that climbs until it lets go. */
  suck(): void {
    this.tone({ from: 45, to: 190, seconds: 4.8, gain: 0.13 });
    this.hiss({ seconds: 4.8, gain: 0.12, from: 200, to: 1300 });
  }

  spout(): void {
    this.hiss({ seconds: 0.35, gain: 0.1, from: 300, to: 1700 });
  }

  punch(): void {
    this.hiss({ seconds: 0.09, gain: 0.2, from: 1500, to: 300 });
    this.tone({ from: 210, to: 80, seconds: 0.12, gain: 0.13 });
  }

  /** The DJ's music: a drum and a note. */
  beat(): void {
    this.tone({ from: 120, to: 50, seconds: 0.12, gain: 0.07 });
    this.tone({ from: 440 + 110 * Math.floor(Math.random() * 4), seconds: 0.14, gain: 0.02, wave: 'triangle', after: 0.1 });
  }

  /** The boss swallows: a crunch and a deep gulp. */
  gulp(): void {
    this.hiss({ seconds: 0.08, gain: 0.16, from: 2400, to: 700, filter: 'bandpass' });
    this.tone({ from: 130, to: 330, seconds: 0.16, gain: 0.14, after: 0.1 });
    this.tone({ from: 300, to: 90, seconds: 0.2, gain: 0.12, after: 0.26 });
  }

  splash(): void {
    this.hiss({ seconds: 0.35, gain: 0.14, from: 2600, to: 500, filter: 'bandpass' });
  }

  /** Stars earned: a small rising blip. */
  chime(): void {
    const now = performance.now();
    if (now - this.lastChime < 120) return;
    this.lastChime = now;
    this.tone({ from: 880, seconds: 0.09, gain: 0.03, wave: 'triangle' });
    this.tone({ from: 1320, seconds: 0.12, gain: 0.025, wave: 'triangle', after: 0.05 });
  }

  fanfare(): void {
    [523, 659, 784, 1047].forEach((note, i) =>
      this.tone({ from: note, seconds: i === 3 ? 0.4 : 0.14, gain: 0.07, wave: 'triangle', after: i * 0.09 }),
    );
  }

  place(): void {
    this.tone({ from: 330, to: 540, seconds: 0.09, gain: 0.05, wave: 'triangle' });
  }

  click(): void {
    this.tone({ from: 640, seconds: 0.04, gain: 0.025, wave: 'square' });
  }

  tie(): void {
    this.tone({ from: 480, to: 900, seconds: 0.13, gain: 0.045 });
  }

  vanish(): void {
    this.tone({ from: 700, to: 220, seconds: 0.18, gain: 0.045, wave: 'triangle' });
    this.hiss({ seconds: 0.16, gain: 0.04, from: 2400, to: 500, filter: 'bandpass' });
  }

  refuse(): void {
    this.tone({ from: 200, to: 150, seconds: 0.16, gain: 0.05, wave: 'square' });
  }
}
