/**
 * Horror Hub — the sound of being scared, made in the browser with no sound files: a low hum for
 * each building, television snow or wind that grows as he comes near, his footsteps from the
 * side he is on, and a heartbeat that follows the scare meter. Short clicks use the shared playSfx.
 * Follows the site's volume and mute.
 *
 * Called by: ./HorrorHubScene.ts
 */
import { effectiveMasterGain, getAudioContext, onMuteChange, onVolumeChange } from '../../presentation/audio/audioContext';
import type { StoryId } from './horrorRules';

/** The hum's two notes, a little out of tune with each other, and the pitch of the hiss. */
const HUM: Record<StoryId, readonly [number, number, number]> = {
  static: [98, 147.6, 3200],
  inside: [49, 52.2, 420],
  watching: [65.4, 92.8, 900],
  unknown: [41.2, 58.9, 260],
};

export class HorrorAudio {
  private readonly ac = getAudioContext();
  private out: GainNode | null = null;
  private hiss: GainNode | null = null;
  private playing: AudioScheduledSourceNode[] = [];
  private untilBeat = 0;
  private untilStep = 0;
  private readonly unsubscribe = [onMuteChange(() => this.level()), onVolumeChange(() => this.level())];

  private level(): void {
    if (this.ac) this.out?.gain.setTargetAtTime(effectiveMasterGain(), this.ac.currentTime, 0.05);
  }

  start(id: StoryId): void {
    this.stop();
    const { ac } = this;
    if (!ac) return;
    const out = ac.createGain();
    out.gain.value = effectiveMasterGain();
    out.connect(ac.destination);
    const [low, high, pitch] = HUM[id];
    for (const freq of [low, high]) {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.value = 0.035;
      osc.connect(gain).connect(out);
      osc.start();
      this.playing.push(osc);
    }
    const noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ac.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const band = ac.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = pitch;
    this.hiss = ac.createGain();
    this.hiss.gain.value = 0;
    source.connect(band).connect(this.hiss).connect(out);
    source.start();
    this.playing.push(source);
    this.out = out;
  }

  /** `near` is 0..1, how close he is; `side` -1..1, from the left or the right; `scare` 0..1. */
  update(dt: number, scare: number, near: number, side: number, walking: boolean): void {
    if (!this.ac || !this.hiss) return;
    this.hiss.gain.setTargetAtTime(0.012 + near * 0.12, this.ac.currentTime, 0.15);
    this.untilBeat -= dt;
    if (scare > 0.12 && this.untilBeat <= 0) {
      this.untilBeat = 1.05 - scare * 0.6;
      this.thud(58, 0.1 + scare * 0.3, 0, 0);
      this.thud(50, 0.07 + scare * 0.22, 0, 0.17);
    }
    this.untilStep -= dt;
    if (walking && near > 0 && this.untilStep <= 0) {
      this.untilStep = 0.42;
      this.thud(95, near * 0.3, side, 0);
    }
  }

  private thud(freq: number, volume: number, side: number, delay: number): void {
    const { ac, out } = this;
    if (!ac || !out) return;
    const at = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    const pan = ac.createStereoPanner();
    pan.pan.value = side;
    osc.frequency.setValueAtTime(freq * 1.6, at);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.6, at + 0.12);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
    osc.connect(gain).connect(pan).connect(out);
    osc.start(at);
    osc.stop(at + 0.22);
  }

  /** He has caught you: a shriek, or for the youngest only the television switching off. */
  caught(jump: boolean): void {
    const { ac, out } = this;
    if (!ac || !out) return;
    const at = ac.currentTime;
    for (const freq of jump ? [311, 330, 466, 932, 988] : [660]) {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = jump ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(freq, at);
      osc.frequency.exponentialRampToValueAtTime(freq * (jump ? 1.25 : 0.1), at + 0.7);
      gain.gain.setValueAtTime(jump ? 0.09 : 0.12, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.9);
      osc.connect(gain).connect(out);
      osc.start(at);
      osc.stop(at + 0.95);
    }
  }

  stop(): void {
    for (const node of this.playing) node.stop();
    this.playing = [];
    this.out?.disconnect();
    this.out = this.hiss = null;
  }

  dispose(): void {
    this.stop();
    for (const off of this.unsubscribe) off();
  }
}
