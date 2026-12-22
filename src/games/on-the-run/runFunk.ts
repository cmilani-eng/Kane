/**
 * On the Run — the funk loop that plays during a run: kick, clap, hi-hat and a bass line, made
 * with Web Audio (no sound files). `funkStep` says what sounds on each sixteenth note, as plain
 * data; `FunkBeat` schedules it and tells the scene where the beat is, so the picture can move
 * in time. With sound muted or blocked it plays nothing and still keeps time.
 *
 * Called by: ./OnTheRunScene.ts
 * Tested by: ./runFunk.test.ts
 */
import { effectiveMasterGain, getAudioContext } from '../../presentation/audio/audioContext';

/** One bar of sixteenth notes. Bass notes are semitones above E2 (E minor pentatonic); -1 is a rest. */
const KICK = [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0];
const CLAP = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1];
const BASS = [0, -1, 0, -1, -1, 12, -1, 10, -1, 0, -1, 3, 5, -1, 7, 10];
/** How loud the whole loop is next to the game's beeps. */
const LEVEL = 0.5;

export interface FunkStep {
  kick: boolean;
  clap: boolean;
  /** Hi-hat loudness: every sixteenth, louder off the beat. */
  hat: number;
  /** Bass frequency in hertz, or 0 for a rest. */
  bass: number;
}

export function funkStep(step: number): FunkStep {
  const i = ((step % 16) + 16) % 16;
  return {
    kick: KICK[i] === 1,
    clap: CLAP[i] === 1,
    hat: i % 4 === 2 ? 1 : 0.5,
    bass: BASS[i] < 0 ? 0 : 82.41 * 2 ** (BASS[i] / 12),
  };
}

let noise: AudioBuffer | null = null;

/** A short burst of filtered hiss: the clap and the hi-hat. */
function hiss(ac: AudioContext, at: number, dur: number, gain: number, type: BiquadFilterType, freq: number): void {
  if (!noise || noise.sampleRate !== ac.sampleRate) {
    noise = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.2), ac.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource();
  const filter = ac.createBiquadFilter();
  const amp = ac.createGain();
  src.buffer = noise;
  filter.type = type;
  filter.frequency.value = freq;
  amp.gain.setValueAtTime(gain, at);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(at);
  src.stop(at + dur);
}

/** A note that slides from `from` to `to` hertz and dies away: the kick and the bass. */
function note(ac: AudioContext, at: number, dur: number, gain: number, type: OscillatorType, from: number, to: number): void {
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + dur);
  amp.gain.setValueAtTime(gain, at);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(at);
  osc.stop(at + dur);
}

export class FunkBeat {
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  /** Audio-clock time of the next sixteenth to schedule. */
  private nextAt = 0;
  private startedMs = 0;
  private stepSec = 0.14;

  start(bpm: number): void {
    this.stop();
    this.stepSec = 60 / bpm / 4;
    this.step = 0;
    this.startedMs = performance.now();
    this.nextAt = (getAudioContext()?.currentTime ?? 0) + 0.05;
    this.timer = setInterval(this.schedule, 25);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  /** Quarter-note beats since the loop started; 0 while it is stopped. */
  beat(): number {
    return this.timer === null ? 0 : (performance.now() - this.startedMs) / 1000 / (this.stepSec * 4);
  }

  /** Queue the sixteenths that fall in the next tenth of a second. */
  private readonly schedule = (): void => {
    const ac = getAudioContext();
    if (!ac) return;
    const vol = effectiveMasterGain() * LEVEL;
    // After a stall (a hidden tab), skip ahead instead of playing the backlog all at once.
    if (this.nextAt < ac.currentTime) {
      const missed = Math.ceil((ac.currentTime - this.nextAt) / this.stepSec);
      this.step += missed;
      this.nextAt += missed * this.stepSec;
    }
    while (this.nextAt < ac.currentTime + 0.1) {
      if (vol > 0) {
        const { kick, clap, hat, bass } = funkStep(this.step);
        try {
          if (kick) note(ac, this.nextAt, 0.14, 0.5 * vol, 'sine', 150, 45);
          if (clap) hiss(ac, this.nextAt, 0.13, 0.22 * vol, 'bandpass', 1800);
          hiss(ac, this.nextAt, 0.03, 0.05 * hat * vol, 'highpass', 7000);
          if (bass > 0) note(ac, this.nextAt, this.stepSec * 0.9, 0.2 * vol, 'sawtooth', bass, bass * 0.98);
        } catch {
          // Sound is a nicety: a blocked or closed audio context must not stop the game.
        }
      }
      this.step++;
      this.nextAt += this.stepSec;
    }
  };
}
