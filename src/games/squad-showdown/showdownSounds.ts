/**
 * Squad Showdown — the sounds of the weapons, made on the spot with Web Audio (no sound files):
 * the crack and rolling echo of the sniper, the hammering of the minigun, the twang of the
 * slingshot, the rocket leaving its tube, the sword through the air, and the explosion.
 * A far sound is quieter and duller, and it comes from the side it is on.
 * They follow the site's volume and mute.
 *
 * Called by: ShowdownScene.ts
 */
import { getAudioContext, getMasterVolume, isSfxMuted } from '../../presentation/audio/audioContext';
import type { WeaponId } from './showdownRules';

let noise: AudioBuffer | null = null;
let bus: { ac: BaseAudioContext; node: AudioNode } | null = null;

/** Two seconds of hiss, made once for each sound device. */
function noiseOf(ac: BaseAudioContext): AudioBuffer {
  if (!noise || noise.sampleRate !== ac.sampleRate) {
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noise;
}

/** Where every sound goes: one limiter, so that a firefight or two blasts at once do not crackle. */
function busOf(ac: BaseAudioContext): AudioNode {
  if (bus?.ac !== ac) {
    const node = ac.createDynamicsCompressor();
    node.connect(ac.destination);
    bus = { ac, node };
  }
  return bus.node;
}

/** From `gain` down to a thirtieth of it over `seconds`, then out: a tail that can still be heard half way. */
function fade(level: AudioParam, gain: number, at: number, seconds: number): void {
  level.setValueAtTime(gain, at);
  level.exponentialRampToValueAtTime(gain / 30, at + seconds);
  level.linearRampToValueAtTime(0, at + seconds + 0.08);
}

/** The two things every sound here is built from, at one loudness and on one side. */
interface Voices {
  /** Filtered hiss. The filter slides from `from` to `to`: low is a thump, high is a crack. */
  hiss(gain: number, seconds: number, from: number, to: number, type: BiquadFilterType, after?: number): void;
  /** A note that slides from `from` to `to`. */
  tone(gain: number, seconds: number, from: number, to: number, wave?: OscillatorType): void;
}

function voices(ac: BaseAudioContext, loud: number, pan: number): Voices {
  const at = ac.currentTime;
  const out = ac.createStereoPanner();
  out.pan.value = Math.max(-1, Math.min(1, pan));
  out.connect(busOf(ac));
  return {
    hiss(gain, seconds, from, to, type, after = 0) {
      const source = ac.createBufferSource();
      source.buffer = noiseOf(ac);
      const filter = ac.createBiquadFilter();
      filter.type = type;
      filter.frequency.setValueAtTime(from, at + after);
      filter.frequency.exponentialRampToValueAtTime(to, at + after + seconds);
      const level = ac.createGain();
      fade(level.gain, Math.max(0.0002, gain * loud), at + after, seconds);
      source.connect(filter).connect(level).connect(out);
      source.start(at + after, Math.random() * 0.4);
      source.stop(at + after + seconds + 0.1);
    },
    tone(gain, seconds, from, to, wave = 'sine') {
      const note = ac.createOscillator();
      note.type = wave;
      note.frequency.setValueAtTime(from, at);
      note.frequency.exponentialRampToValueAtTime(to, at + seconds);
      const level = ac.createGain();
      fade(level.gain, Math.max(0.0002, gain * loud), at, seconds);
      note.connect(level).connect(out);
      note.start(at);
      note.stop(at + seconds + 0.1);
    },
  };
}

/**
 * One explosion into `ac`, starting now. `near`: 1 beside the listener, towards 0 far away.
 * `pan`: -1 to the left, 1 to the right. Separate from `playBoom` so that it can be rendered
 * and measured without a loudspeaker.
 */
export function blast(ac: BaseAudioContext, volume: number, near: number, pan: number): void {
  const { hiss, tone } = voices(ac, volume * (0.2 + 0.8 * near * near), pan);
  // The crack of the blast itself: only close by, distance swallows it.
  hiss(0.5 * near, 0.09, 3000, 1200, 'highpass');
  // The roar: bright at first when near, and sinking to a growl.
  hiss(0.6, 1.3, 500 + 3200 * near, 70, 'lowpass');
  // The rumble that rolls on after it.
  hiss(0.3, 2, 240, 50, 'lowpass', 0.12);
  // The thump in the chest.
  tone(0.7, 0.7, 120, 30);
}

/** One shot of `weapon` into `ac`, starting now. `near` and `pan` as for `blast`. */
export function shot(ac: BaseAudioContext, volume: number, weapon: WeaponId, near: number, pan: number): void {
  const { hiss, tone } = voices(ac, volume * (0.15 + 0.85 * near * near), pan);
  // No two shots are quite alike.
  const vary = 0.92 + Math.random() * 0.16;
  if (weapon === 'sniper') {
    // A crack like a whip, the punch of the rifle, and the report rolling away across the yard.
    hiss(0.7 * near, 0.05, 5000, 1800, 'highpass');
    hiss(0.55, 0.3, (900 + 2600 * near) * vary, 180, 'lowpass');
    tone(0.5, 0.16, 190 * vary, 50);
    hiss(0.16, 1.1, 1100, 140, 'lowpass', 0.07);
  } else if (weapon === 'minigun') {
    // Short and hard: at fourteen a second, the shots themselves make the roar.
    hiss(0.22 * near, 0.03, 4200, 2200, 'highpass');
    hiss(0.25, 0.07, (700 + 1500 * near) * vary, 260, 'lowpass');
    tone(0.19, 0.05, 150 * vary, 70, 'square');
  } else if (weapon === 'slingshot') {
    // Rubber snapping forward, and the stone whipping off.
    tone(0.34, 0.13, 560 * vary, 170, 'triangle');
    hiss(0.22, 0.05, 2600, 1400, 'bandpass');
    hiss(0.13, 0.16, 1200, 3200, 'bandpass', 0.02);
  } else if (weapon === 'rpg') {
    // The charge kicks the rocket out of the tube, and its motor catches with a rush.
    tone(0.5, 0.22, 110 * vary, 42);
    hiss(0.4, 0.14, 1800, 300, 'lowpass');
    hiss(0.3, 0.6, 500, 2600, 'bandpass', 0.05);
  } else {
    // A blade through the air.
    hiss(0.34, 0.17, 800 * vary, 3400, 'bandpass');
    hiss(0.13, 0.1, 3000, 6000, 'highpass', 0.04);
  }
}

/** Plays what `make` builds, unless the site is muted or has no sound. */
function heard(make: (ac: AudioContext, volume: number) => void): void {
  if (isSfxMuted()) return;
  const volume = getMasterVolume();
  const ac = volume > 0 ? getAudioContext() : null;
  if (!ac) return;
  try {
    make(ac, volume);
  } catch {
    // Sound must never break the game.
  }
}

/** An explosion, as heard by this player. */
export function playBoom(near: number, pan: number): void {
  heard((ac, volume) => blast(ac, volume, near, pan));
}

/** A shot of `weapon`, as heard by this player. */
export function playShot(weapon: WeaponId, near: number, pan: number): void {
  heard((ac, volume) => shot(ac, volume, weapon, near, pan));
}
