/**
 * Movie Animator — the soundtrack, made on the spot with Web Audio (no sound files): four
 * backing tracks played from short step patterns, and a sound for every timeline effect. It
 * follows the site's volume and mute. The patterns are plain data, so a movie time always maps
 * to the same notes: playback, a scrub-then-play and the video export all hear the same tune.
 *
 * Called by: MovieAnimatorScene.ts
 * Tested by: movieSounds.test.ts
 */
import { effectiveMasterGain, getAudioContext } from '../../presentation/audio/audioContext';
import { MUSIC_BPM, cuesBetween, voicesBetween, type EffectId, type Movie, type MusicId } from './movieRules';

export type Voice = 'kick' | 'snare' | 'hat' | 'bass' | 'lead';

export interface MusicEvent {
  /** Seconds from the start of the movie. */
  readonly t: number;
  readonly voice: Voice;
  /** MIDI note for the bass and lead. */
  readonly note?: number;
  /** How long the note rings, in seconds. */
  readonly len: number;
}

/** Notes by step. A step is a sixteenth note and every pattern is two bars (32 steps) long. */
type Steps = Readonly<Record<number, number | readonly number[]>>;

interface Pattern {
  readonly kick: readonly number[];
  readonly snare: readonly number[];
  readonly hat: readonly number[];
  readonly bass: Steps;
  readonly lead: Steps;
  /** How many steps a bass and a lead note ring for. */
  readonly bassLen: number;
  readonly leadLen: number;
}

const EVERY_OTHER = Array.from({ length: 16 }, (_, i) => i * 2);
const OFFBEATS = Array.from({ length: 8 }, (_, i) => i * 4 + 2);

const PATTERNS: Record<MusicId, Pattern> = {
  funk: {
    kick: [0, 6, 8, 11, 16, 22, 24, 27],
    snare: [4, 12, 20, 28, 31],
    hat: [...EVERY_OTHER, 7, 15, 23, 29],
    bass: { 0: 40, 3: 40, 6: 43, 8: 45, 10: 43, 12: 40, 14: 47, 16: 40, 19: 40, 22: 43, 24: 45, 26: 47, 28: 50, 30: 47 },
    lead: { 2: [64, 67, 71], 7: [64, 67, 71], 13: [62, 66, 69], 18: [64, 67, 71], 23: [64, 67, 71], 26: [67, 71, 74], 29: [66, 69, 73] },
    bassLen: 1.6,
    leadLen: 1,
  },
  chase: {
    kick: [0, 4, 8, 12, 16, 20, 24, 28],
    snare: [4, 12, 20, 28, 30],
    hat: OFFBEATS,
    bass: Object.fromEntries(
      [45, 45, 57, 45, 48, 45, 55, 45, 43, 43, 55, 43, 47, 43, 52, 50].map((note, i) => [i * 2, note]),
    ),
    lead: { 0: 69, 3: 72, 6: 76, 8: 74, 12: 72, 16: 67, 19: 71, 22: 74, 24: 76, 28: 79 },
    bassLen: 1.4,
    leadLen: 2.4,
  },
  spooky: {
    kick: [0, 3, 16, 19],
    snare: [],
    hat: [14, 30],
    bass: { 0: 38, 8: 41, 16: 37, 24: 36 },
    lead: { 0: 62, 4: 65, 6: 68, 8: 69, 12: 68, 16: 61, 20: 65, 24: 62 },
    bassLen: 7.5,
    leadLen: 3.6,
  },
  love: {
    kick: [],
    snare: [],
    hat: [4, 12, 20, 28],
    bass: { 0: 36, 8: 45, 16: 41, 24: 43 },
    lead: Object.fromEntries(
      [72, 76, 79, 84, 72, 76, 81, 84, 72, 77, 81, 84, 74, 79, 83, 86].map((note, i) => [i * 2, note]),
    ),
    bassLen: 7.5,
    leadLen: 3,
  },
};

export const LOOP_STEPS = 32;

/** Seconds in one sixteenth note of a track. */
export function stepSeconds(music: MusicId): number {
  return 60 / MUSIC_BPM[music] / 4;
}

/** Every note of a backing track that starts in [from, to). */
export function musicEvents(music: MusicId, from: number, to: number): MusicEvent[] {
  const pattern = PATTERNS[music];
  const step = stepSeconds(music);
  const out: MusicEvent[] = [];
  for (let n = Math.max(0, Math.ceil(from / step - 1e-9)); n * step < to; n++) {
    const at = n % LOOP_STEPS;
    const t = n * step;
    if (pattern.kick.includes(at)) out.push({ t, voice: 'kick', len: 0.2 });
    if (pattern.snare.includes(at)) out.push({ t, voice: 'snare', len: 0.15 });
    if (pattern.hat.includes(at)) out.push({ t, voice: 'hat', len: 0.05 });
    const bass = pattern.bass[at];
    if (typeof bass === 'number') out.push({ t, voice: 'bass', note: bass, len: pattern.bassLen * step });
    const lead = pattern.lead[at];
    for (const note of lead === undefined ? [] : typeof lead === 'number' ? [lead] : lead) {
      out.push({ t, voice: 'lead', note, len: pattern.leadLen * step });
    }
  }
  return out;
}

const hertz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

interface ToneSpec {
  from: number;
  to?: number;
  seconds: number;
  gain: number;
  wave?: OscillatorType;
  /** Seconds after the sound's start. */
  after?: number;
  /** A wobble in pitch: how fast and how many hertz either way. */
  wobble?: { rate: number; depth: number };
  /** Cuts the top off a buzzy wave. */
  lowpass?: number;
  /** Seconds to reach full loudness; a soft note takes longer. */
  attack?: number;
}

interface NoiseSpec {
  seconds: number;
  gain: number;
  from: number;
  to?: number;
  filter?: BiquadFilterType;
  after?: number;
}

/** How far ahead of the playhead notes are handed to the audio clock. */
const LOOKAHEAD = 0.2;

export class MovieSounds {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private tap: MediaStreamAudioDestinationNode | null = null;
  /** Movie time up to which the backing track has been scheduled. */
  private musicUntil = -1;
  /** Recorded voice clips by id, ready to play. */
  private voices = new Map<string, AudioBuffer>();

  /** Makes a recorded clip playable under `id`. False when it could not be read. */
  async addVoice(id: string, clip: Blob): Promise<boolean> {
    const out = this.out();
    if (!out) return false;
    try {
      this.voices.set(id, await out.ac.decodeAudioData(await clip.arrayBuffer()));
      return true;
    } catch {
      return false;
    }
  }

  playVoice(id: string): void {
    const out = this.out();
    const clip = this.voices.get(id);
    if (!out || !clip) return;
    try {
      const source = out.ac.createBufferSource();
      source.buffer = clip;
      const gain = out.ac.createGain();
      // A voice sits well above the backing track.
      gain.gain.value = 1.3;
      source.connect(gain).connect(out.master);
      source.start();
    } catch {
      // Sound must never break the studio.
    }
  }

  /** The mixer everything plays through, or null when sound is off or unavailable. */
  private out(): { ac: AudioContext; master: GainNode } | null {
    const ac = getAudioContext();
    if (!ac) return null;
    try {
      if (!this.master || this.ac !== ac) {
        this.ac = ac;
        this.master = ac.createGain();
        this.master.connect(ac.destination);
        this.musicBus = null;
        this.tap = null;
      }
      this.master.gain.value = effectiveMasterGain();
      return { ac, master: this.master };
    } catch {
      return null;
    }
  }

  private music(ac: AudioContext, master: GainNode): GainNode {
    if (!this.musicBus) {
      this.musicBus = ac.createGain();
      this.musicBus.gain.value = 0.55;
      this.musicBus.connect(master);
    }
    return this.musicBus;
  }

  private tone(ac: AudioContext, into: AudioNode, at: number, spec: ToneSpec): void {
    const start = at + (spec.after ?? 0);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = spec.wave ?? 'sine';
    osc.frequency.setValueAtTime(spec.from, start);
    if (spec.to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, spec.to), start + spec.seconds);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, spec.gain), start + (spec.attack ?? 0.008));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + spec.seconds);
    if (spec.wobble) {
      const lfo = ac.createOscillator();
      const depth = ac.createGain();
      lfo.frequency.value = spec.wobble.rate;
      depth.gain.value = spec.wobble.depth;
      lfo.connect(depth);
      depth.connect(osc.frequency);
      lfo.start(start);
      lfo.stop(start + spec.seconds + 0.02);
    }
    if (spec.lowpass) {
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = spec.lowpass;
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(into);
    osc.start(start);
    osc.stop(start + spec.seconds + 0.02);
  }

  private hiss(ac: AudioContext, into: AudioNode, at: number, spec: NoiseSpec): void {
    if (!this.noise || this.noise.sampleRate !== ac.sampleRate) {
      this.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const start = at + (spec.after ?? 0);
    const source = ac.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = ac.createBiquadFilter();
    filter.type = spec.filter ?? 'lowpass';
    filter.frequency.setValueAtTime(spec.from, start);
    if (spec.to !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(20, spec.to), start + spec.seconds);
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, spec.gain), start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + spec.seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(into);
    source.start(start, Math.random() * 0.5);
    source.stop(start + spec.seconds + 0.02);
  }

  private note(ac: AudioContext, into: AudioNode, at: number, music: MusicId, event: MusicEvent): void {
    switch (event.voice) {
      case 'kick':
        this.tone(ac, into, at, { from: music === 'spooky' ? 90 : 150, to: 42, seconds: 0.2, gain: music === 'spooky' ? 0.5 : 0.8 });
        break;
      case 'snare':
        this.hiss(ac, into, at, { from: 2200, to: 1400, seconds: 0.14, gain: 0.4, filter: 'bandpass' });
        this.tone(ac, into, at, { from: 210, to: 130, seconds: 0.09, gain: 0.25, wave: 'triangle' });
        break;
      case 'hat':
        this.hiss(ac, into, at, { from: 7500, seconds: music === 'love' ? 0.12 : 0.045, gain: music === 'love' ? 0.07 : 0.14, filter: 'highpass' });
        break;
      case 'bass': {
        const f = hertz(event.note ?? 40);
        if (music === 'funk' || music === 'chase') {
          this.tone(ac, into, at, { from: f, seconds: event.len, gain: 0.5, wave: 'sawtooth', lowpass: music === 'funk' ? 520 : 700 });
        } else {
          this.tone(ac, into, at, { from: f, seconds: event.len, gain: 0.42, wave: 'triangle', attack: 0.08 });
        }
        break;
      }
      case 'lead': {
        const f = hertz(event.note ?? 64);
        if (music === 'funk') {
          this.tone(ac, into, at, { from: f, seconds: event.len, gain: 0.13, wave: 'square', lowpass: 2400 });
        } else if (music === 'chase') {
          this.tone(ac, into, at, { from: f, seconds: event.len, gain: 0.16, wave: 'sawtooth', lowpass: 3000 });
        } else if (music === 'spooky') {
          this.tone(ac, into, at, { from: f, seconds: event.len, gain: 0.22, attack: 0.09, wobble: { rate: 5.5, depth: f * 0.02 } });
        } else {
          this.tone(ac, into, at, { from: f, seconds: event.len, gain: 0.22, wave: 'triangle' });
          this.tone(ac, into, at, { from: f * 2, seconds: event.len * 0.6, gain: 0.06 });
        }
        break;
      }
    }
  }

  /** The sound of one effect, starting `at` on the audio clock. */
  private effect(ac: AudioContext, into: AudioNode, at: number, fx: EffectId): void {
    const tone = (spec: ToneSpec): void => this.tone(ac, into, at, spec);
    const hiss = (spec: NoiseSpec): void => this.hiss(ac, into, at, spec);
    switch (fx) {
      case 'confetti':
        hiss({ from: 3000, to: 900, seconds: 0.1, gain: 0.5, filter: 'bandpass' });
        tone({ from: 520, to: 780, seconds: 0.16, gain: 0.22, wave: 'square', lowpass: 2600, after: 0.05 });
        tone({ from: 780, to: 1040, seconds: 0.28, gain: 0.2, wave: 'square', lowpass: 2600, after: 0.2 });
        break;
      case 'boom':
        hiss({ from: 900, to: 60, seconds: 0.9, gain: 0.95 });
        tone({ from: 110, to: 30, seconds: 0.6, gain: 0.8 });
        break;
      case 'hearts':
        [880, 1175, 1568, 1760].forEach((f, i) => tone({ from: f, seconds: 0.5, gain: 0.2, after: i * 0.11, wave: 'triangle' }));
        break;
      case 'zap':
        hiss({ from: 5000, to: 700, seconds: 0.3, gain: 0.6, filter: 'bandpass' });
        tone({ from: 1500, to: 70, seconds: 0.26, gain: 0.3, wave: 'sawtooth' });
        hiss({ from: 300, to: 60, seconds: 0.5, gain: 0.5, after: 0.08 });
        break;
      case 'pow':
        hiss({ from: 1600, to: 200, seconds: 0.12, gain: 0.8 });
        tone({ from: 240, to: 60, seconds: 0.16, gain: 0.6, wave: 'square', lowpass: 900 });
        break;
      case 'shake':
        hiss({ from: 160, to: 70, seconds: 0.8, gain: 0.95 });
        tone({ from: 55, to: 38, seconds: 0.8, gain: 0.7, wobble: { rate: 17, depth: 9 } });
        break;
      case 'disco':
        [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) =>
          tone({ from: f, seconds: 0.14, gain: 0.16, after: i * 0.085, wave: 'square', lowpass: 3200 }),
        );
        break;
      case 'boing':
        tone({ from: 160, to: 520, seconds: 0.09, gain: 0.5 });
        tone({ from: 520, to: 190, seconds: 0.6, gain: 0.45, after: 0.09, wobble: { rate: 13, depth: 60 } });
        break;
      case 'scratch':
        hiss({ from: 700, to: 3200, seconds: 0.16, gain: 0.5, filter: 'bandpass' });
        tone({ from: 260, to: 900, seconds: 0.16, gain: 0.25, wave: 'sawtooth', lowpass: 2500 });
        hiss({ from: 3200, to: 500, seconds: 0.2, gain: 0.5, filter: 'bandpass', after: 0.18 });
        tone({ from: 900, to: 180, seconds: 0.2, gain: 0.25, wave: 'sawtooth', lowpass: 2500, after: 0.18 });
        hiss({ from: 900, to: 2600, seconds: 0.12, gain: 0.4, filter: 'bandpass', after: 0.42 });
        break;
      case 'applause': {
        hiss({ from: 1800, seconds: 2.2, gain: 0.12, filter: 'bandpass' });
        // A crowd is a great many single claps, thick at first and thinning out.
        for (let i = 0; i < 46; i++) {
          const when = ((i * 0.6180339) % 1) * 2.1;
          hiss({ from: 1200 + ((i * 397) % 1800), seconds: 0.035, gain: 0.3 * (1 - when / 2.6), filter: 'bandpass', after: when });
        }
        break;
      }
      case 'toot':
        tone({ from: 120, to: 72, seconds: 0.5, gain: 0.5, wave: 'sawtooth', lowpass: 420, wobble: { rate: 31, depth: 22 } });
        tone({ from: 95, to: 130, seconds: 0.14, gain: 0.35, wave: 'sawtooth', lowpass: 420, after: 0.52, wobble: { rate: 37, depth: 20 } });
        break;
    }
  }

  /** Plays an effect's sound now: placing one in the studio. */
  playEffect(fx: EffectId): void {
    const out = this.out();
    if (!out) return;
    try {
      this.effect(out.ac, out.master, out.ac.currentTime, fx);
    } catch {
      // Sound must never break the studio.
    }
  }

  /**
   * The movie moved from `from` to `to` seconds while playing. Fires the effects it passed and
   * keeps the backing track scheduled a little way ahead of the playhead.
   */
  advance(movie: Movie, from: number, to: number): void {
    const out = this.out();
    if (!out) return;
    try {
      const { ac, master } = out;
      const now = ac.currentTime;
      for (const cue of cuesBetween(movie, from, to)) this.effect(ac, master, now, cue.fx);
      for (const id of voicesBetween(movie, from, to)) this.playVoice(id);
      if (!movie.music) return;
      // A fresh start or a jump: begin the tune from where the playhead is.
      if (this.musicUntil < from || this.musicUntil > to + LOOKAHEAD * 2) this.musicUntil = from;
      const horizon = Math.min(movie.duration, to + LOOKAHEAD);
      if (horizon <= this.musicUntil) return;
      const bus = this.music(ac, master);
      for (const event of musicEvents(movie.music, this.musicUntil, horizon)) {
        this.note(ac, bus, now + Math.max(0, event.t - to), movie.music, event);
      }
      this.musicUntil = horizon;
    } catch {
      // Sound must never break the studio.
    }
  }

  /** A couple of bars of a backing track, for picking one in the dock. */
  previewMusic(music: MusicId): void {
    this.stop();
    const out = this.out();
    if (!out) return;
    try {
      const bus = this.music(out.ac, out.master);
      const seconds = stepSeconds(music) * LOOP_STEPS * (music === 'chase' ? 1 : 0.5);
      for (const event of musicEvents(music, 0, seconds)) this.note(out.ac, bus, out.ac.currentTime + 0.03 + event.t, music, event);
    } catch {
      // Sound must never break the studio.
    }
  }

  /** Playback paused or the playhead jumped: let go of the notes already queued. */
  stop(): void {
    this.musicUntil = -1;
    const bus = this.musicBus;
    this.musicBus = null;
    if (!bus || !this.ac) return;
    try {
      const now = this.ac.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(bus.gain.value, now);
      bus.gain.linearRampToValueAtTime(0, now + 0.06);
      window.setTimeout(() => {
        try {
          bus.disconnect();
        } catch {
          // Already gone.
        }
      }, 1500);
    } catch {
      // Sound must never break the studio.
    }
  }

  /** An audio track carrying everything the studio plays, for the video recorder. */
  recordingTrack(): MediaStreamTrack | null {
    const out = this.out();
    if (!out) return null;
    try {
      if (!this.tap) {
        this.tap = out.ac.createMediaStreamDestination();
        out.master.connect(this.tap);
      }
      return this.tap.stream.getAudioTracks()[0] ?? null;
    } catch {
      return null;
    }
  }
}
