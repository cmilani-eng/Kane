/**
 * Squad Showdown — the sound of an explosion, made on the spot with Web Audio (no sound files):
 * a sharp crack, a deep thump, a roar of noise that sinks as it dies, and a rumble after it.
 * A far blast is quieter and duller, and it comes from the side it is on.
 * It follows the site's volume and mute.
 *
 * Called by: ShowdownScene.ts
 */
import { getAudioContext, getMasterVolume, isSfxMuted } from '../../presentation/audio/audioContext';

let noise: AudioBuffer | null = null;

/** Two seconds of hiss, made once for each sound device. */
function noiseOf(ac: BaseAudioContext): AudioBuffer {
  if (!noise || noise.sampleRate !== ac.sampleRate) {
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noise;
}

/** From `gain` down to a thirtieth of it over `seconds`, then out: a tail that can still be heard half way. */
function fade(level: AudioParam, gain: number, at: number, seconds: number): void {
  level.setValueAtTime(gain, at);
  level.exponentialRampToValueAtTime(gain / 30, at + seconds);
  level.linearRampToValueAtTime(0, at + seconds + 0.08);
}

/**
 * One explosion into `ac`, starting now. `near`: 1 beside the listener, towards 0 far away.
 * `pan`: -1 to the left, 1 to the right. Separate from `playBoom` so that it can be rendered
 * and measured without a loudspeaker.
 */
export function blast(ac: BaseAudioContext, volume: number, near: number, pan: number): void {
  const at = ac.currentTime;
  const out = ac.createStereoPanner();
  out.pan.value = Math.max(-1, Math.min(1, pan));
  // A limiter: two blasts at once must not crackle.
  const limit = ac.createDynamicsCompressor();
  out.connect(limit).connect(ac.destination);
  const loud = volume * (0.2 + 0.8 * near * near);

  const hiss = (gain: number, seconds: number, from: number, to: number, type: BiquadFilterType, after = 0): void => {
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
  };

  // The crack of the blast itself: only close by, distance swallows it.
  hiss(0.5 * near, 0.09, 3000, 1200, 'highpass');
  // The roar: bright at first when near, and sinking to a growl.
  hiss(0.6, 1.3, 500 + 3200 * near, 70, 'lowpass');
  // The rumble that rolls on after it.
  hiss(0.3, 2, 240, 50, 'lowpass', 0.12);
  // The thump in the chest.
  const thump = ac.createOscillator();
  thump.frequency.setValueAtTime(120, at);
  thump.frequency.exponentialRampToValueAtTime(30, at + 0.6);
  const level = ac.createGain();
  fade(level.gain, 0.7 * loud, at, 0.8);
  thump.connect(level).connect(out);
  thump.start(at);
  thump.stop(at + 0.9);
}

/** An explosion, as heard by this player. Silent when the site is muted. */
export function playBoom(near: number, pan: number): void {
  if (isSfxMuted()) return;
  const volume = getMasterVolume();
  const ac = volume > 0 ? getAudioContext() : null;
  if (!ac) return;
  try {
    blast(ac, volume, near, pan);
  } catch {
    // Sound must never break the game.
  }
}
