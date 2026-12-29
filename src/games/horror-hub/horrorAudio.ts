/**
 * Horror Hub — the sound of being scared, made in the browser with no sound files: a sour hum for
 * each building, his breathing and his footsteps from the side he is on, a heartbeat that follows
 * the scare meter, and a shock when he turns up. While all is well there is a cheerful tune, and
 * afterwards the same tune, slow and far too low. Short clicks use the shared playSfx.
 * Follows the site's volume and mute, through a limiter, so no scare is louder than it should be.
 *
 * Called by: ./HorrorHubScene.ts
 */
import { effectiveMasterGain, getAudioContext, onMuteChange, onVolumeChange } from '../../presentation/audio/audioContext';
import type { Noise, StoryId } from './horrorRules';

interface Voice {
  /** Two notes close enough together to grate. */
  readonly hum: readonly [number, number];
  /** His breath: the pitch of the hiss and of the growl, and breaths a second. Static Man's is a garble. */
  readonly hiss: number;
  readonly growl: number;
  readonly breaths: number;
  /** What you hear when he has you. The youngest get it lower and softer. */
  readonly cry: readonly number[];
  readonly cryVolume: number;
  /** The tune, in steps of a piano key from middle C, with null for a rest, and seconds for each note. */
  readonly tune: readonly (number | null)[];
  readonly beat: number;
  /** Whether the tune goes on, slow and low, once it has all gone wrong. */
  readonly warps: boolean;
}

const VOICE: Record<StoryId, Voice> = {
  static: { hum: [55, 58.3], hiss: 2600, growl: 92, breaths: 7.5, cry: [185, 196, 277, 554], cryVolume: 0.07, tune: [], beat: 1, warps: false },
  inside: {
    hum: [49, 52.2],
    hiss: 520,
    growl: 58,
    breaths: 0.42,
    cry: [311, 330, 466, 932, 988],
    cryVolume: 0.1,
    tune: [7, null, 4, 7, 9, null, 7, null, 5, null, 2, 5, 7, null, null, null],
    beat: 0.42,
    warps: false,
  },
  watching: {
    hum: [65.4, 92.8],
    hiss: 1500,
    growl: 73,
    breaths: 2.6,
    cry: [349, 370, 523, 1047, 1109],
    cryVolume: 0.1,
    tune: [0, 7, 4, 7, 0, 7, 4, 7, 2, 7, 5, 7, 2, 7, 5, 7, 4, 12, 9, 12, 7, 4, 2, 0],
    beat: 0.2,
    warps: true,
  },
  unknown: {
    hum: [41.2, 43.9],
    hiss: 300,
    growl: 44,
    breaths: 0.3,
    cry: [147, 311, 330, 622, 988, 1047],
    cryVolume: 0.1,
    tune: [12, 16, 19, 16, 12, 16, 19, null, 14, 17, 21, 17, 14, 17, 21, null],
    beat: 0.27,
    warps: true,
  },
};
/** At least this long between shocks, or they stop being one. */
const SHOCK_EVERY = 3;
/** Your own feet, where he can hear them: seconds between steps, and how loud. */
const STEPS: Record<Noise, readonly [number, number]> = { silent: [0, 0], quiet: [0.62, 0.05], hearable: [0.44, 0.13], loud: [0.27, 0.32] };

export interface Heard {
  /** 0..1. */
  readonly scare: number;
  /** 0..1, how close he is, and -1..1, from the left or the right. */
  readonly near: number;
  readonly side: number;
  readonly walking: boolean;
  readonly calm: boolean;
  readonly noise: Noise;
  /** Whether there are feet running about all over the building. */
  readonly haunted: boolean;
  /** Whether it is an old wet place, that drips and groans. */
  readonly damp: boolean;
}

/**
 * A throat that is not a person's: three voices that do not agree, one of them far too low, torn up
 * seventy times a second, which is what tells an ear that a scream is a real one.
 */
function shriek(ac: BaseAudioContext, seconds: number): AudioBuffer {
  const rate = ac.sampleRate;
  const made = ac.createBuffer(1, Math.ceil(seconds * rate), rate);
  const out = made.getChannelData(0);
  const turns = [0, 0, 0];
  // Two hollows for the breath to ring in: how much of the last two samples each keeps.
  const hollows = [[1150, 0.985], [2900, 0.975]].map(([freq, keep]) => ({ one: 2 * keep! * Math.cos((2 * Math.PI * freq!) / rate), two: -keep! * keep!, a: 0, b: 0 }));
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const pitch = (430 + 420 * Math.min(1, t / 0.07) - 330 * (t / seconds) ** 2) * (1 + 0.035 * Math.sin(t * 47) + 0.02 * Math.sin(t * 113));
    let voice = 0;
    [[1, 0.5], [1.414, 0.4], [0.093, 0.9]].forEach(([times, loud], n) => {
      turns[n] = (turns[n]! + (pitch * times!) / rate) % 1;
      voice += (turns[n]! * 2 - 1) * loud!;
    });
    let air = 0;
    for (const hollow of hollows) {
      const rings = (Math.random() * 2 - 1) * 0.16 + hollow.one * hollow.a + hollow.two * hollow.b;
      [hollow.b, hollow.a] = [hollow.a, rings];
      air += rings;
    }
    const torn = 0.35 + 0.65 * Math.abs(Math.sin(Math.PI * 71 * t + Math.sin(t * 19)));
    out[i] = Math.tanh((voice * 0.8 + air * 0.8) * torn * 2.6) * Math.min(1, t / 0.004) * Math.min(1, (seconds - t) / 0.03);
  }
  return made;
}

export class HorrorAudio {
  private readonly ac = getAudioContext();
  private voice: Voice = VOICE.static;
  private out: GainNode | null = null;
  private limit: DynamicsCompressorNode | null = null;
  private hum: GainNode | null = null;
  private breath: GainNode | null = null;
  private from: StereoPannerNode | null = null;
  private noise: AudioBuffer | null = null;
  private playing: AudioScheduledSourceNode[] = [];
  private untilBeat = 0;
  private untilStep = 0;
  private untilNote = 0;
  private untilShock = 0;
  private untilMine = 0;
  private untilFeet = 0;
  private untilDrip = 0;
  /** Until then, not a sound. */
  private hushed = 0;
  /** His scream, made before it is needed: it takes longer than a frame. */
  private scream: AudioBuffer | null = null;
  private note = 0;
  private readonly unsubscribe = [onMuteChange(() => this.level()), onVolumeChange(() => this.level())];

  private level(): void {
    if (this.ac) this.out?.gain.setTargetAtTime(effectiveMasterGain(), this.ac.currentTime, 0.05);
  }

  start(id: StoryId): void {
    this.stop();
    const { ac } = this;
    if (!ac) return;
    const voice = (this.voice = VOICE[id]);
    if (id === 'unknown') this.scream ??= shriek(ac, 1.6);
    const out = (this.out = ac.createGain());
    out.gain.value = effectiveMasterGain();
    const limit = (this.limit = ac.createDynamicsCompressor());
    limit.threshold.value = -14;
    limit.ratio.value = 14;
    limit.attack.value = 0.003;
    limit.connect(out).connect(ac.destination);

    // A param takes a connection just as a node does, but the types keep the two apart.
    const gain = (value: number, to: AudioNode | AudioParam): GainNode => {
      const made = ac.createGain();
      made.gain.value = value;
      made.connect(to as AudioNode);
      return made;
    };
    const run = <T extends AudioScheduledSourceNode>(node: T): T => {
      node.start();
      this.playing.push(node);
      return node;
    };
    const tone = (type: OscillatorType, freq: number, to: AudioNode): void => {
      const osc = run(ac.createOscillator());
      osc.type = type;
      osc.frequency.value = freq;
      osc.connect(to);
    };
    const filter = (type: BiquadFilterType, freq: number, to: AudioNode): BiquadFilterNode => {
      const made = ac.createBiquadFilter();
      made.type = type;
      made.frequency.value = freq;
      made.connect(to);
      return made;
    };

    this.hum = gain(0, limit);
    for (const freq of voice.hum) tone('triangle', freq, this.hum);

    // Hiss and growl go in and out together, as one breath.
    this.from = ac.createStereoPanner();
    this.from.connect(limit);
    this.breath = gain(0, this.from);
    const swell = gain(0.5, this.breath);
    tone('sine', voice.breaths, gain(0.5, swell.gain));
    this.noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const air = run(ac.createBufferSource());
    air.buffer = this.noise;
    air.loop = true;
    air.connect(filter('bandpass', voice.hiss, gain(0.8, swell)));
    const throat = filter('lowpass', voice.growl * 7, gain(0.45, swell));
    tone('sawtooth', voice.growl, throat);
    tone('sawtooth', voice.growl * 1.06, throat);
  }

  update(dt: number, { scare, near, side, walking, calm, noise, haunted, damp }: Heard): void {
    if (!this.ac || !this.breath || !this.hum || !this.from) return;
    const now = this.ac.currentTime;
    if (now < this.hushed) {
      for (const one of [this.hum, this.breath]) one.gain.setTargetAtTime(0, now, 0.015);
      return;
    }
    this.hum.gain.setTargetAtTime(calm ? 0 : 0.045 + scare * 0.05, now, 0.4);
    this.breath.gain.setTargetAtTime(calm ? 0 : near ** 1.5 * 0.42, now, 0.15);
    this.from.pan.setTargetAtTime(side * 0.8, now, 0.1);
    this.untilShock -= dt;
    this.untilBeat -= dt;
    if (scare > 0.12 && this.untilBeat <= 0) {
      this.untilBeat = 1.05 - scare * 0.6;
      this.thud(58, 0.14 + scare * 0.36, 0, 0);
      this.thud(50, 0.1 + scare * 0.26, 0, 0.17);
    }
    this.untilStep -= dt;
    if (walking && near > 0 && this.untilStep <= 0) {
      this.untilStep = 0.36;
      this.thud(95, near * 0.4, side, 0);
    }
    const [every, loud] = STEPS[noise];
    this.untilMine = loud ? this.untilMine - dt : 0.1;
    if (loud && this.untilMine <= 0) {
      this.untilMine = every;
      this.thud(120 + Math.random() * 20, loud, 0, 0);
    }
    this.untilFeet -= dt;
    if (haunted && this.untilFeet <= 0) {
      this.untilFeet = 0.5 + Math.random() * 0.9;
      this.feet();
    }
    this.untilDrip -= dt;
    if (damp && this.untilDrip <= 0) {
      this.untilDrip = 0.35 + Math.random() * 2.4;
      const where = Math.random() * 2 - 1;
      if (Math.random() < 0.8) this.tone('sine', 900 + Math.random() * 900, 2100, 0.015 + Math.random() * 0.03, 0.09, where, 0);
      else this.groan(where);
    }
    this.untilNote -= dt;
    const { tune, beat, warps } = this.voice;
    if (!tune.length || this.untilNote > 0 || (!calm && !warps)) return;
    const step = tune[this.note++ % tune.length];
    this.untilNote = calm ? beat : beat * 3.4;
    if (step != null) this.ring(261.6 * 2 ** ((step - (calm ? 0 : 13.4)) / 12), calm ? 0.07 : 0.05, calm ? 0.5 : 1.6);
  }

  /** One note of a music box. */
  private ring(freq: number, volume: number, seconds: number): void {
    this.tone('triangle', freq, freq, volume, seconds, 0, 0);
    this.tone('sine', freq * 3.01, freq * 3.01, volume * 0.3, seconds * 0.5, 0, 0);
  }

  /** Somebody runs from one side of you to the other. There is nobody there. */
  private feet(): void {
    const [from, to] = [Math.random() * 2 - 1, Math.random() * 2 - 1];
    const [steps, beat, loud, pitch] = [4 + Math.random() * 6, 0.16 + Math.random() * 0.28, 0.07 + Math.random() * 0.2, 70 + Math.random() * 50];
    for (let i = 0; i < steps; i++) this.thud(pitch, loud * (0.5 + i / steps / 2), from + ((to - from) * i) / steps, i * beat);
  }

  /** Old iron, a long way off, taking a weight. */
  private groan(side: number): void {
    const pitch = 62 + Math.random() * 60;
    for (const [part, volume] of [[1, 0.05], [2.76, 0.028], [5.4, 0.012]] as const) this.tone('triangle', pitch * part, pitch * part * (0.8 + Math.random() * 0.12), volume, 1.6 + Math.random() * 1.4, side, Math.random() * 0.1);
  }

  /** Something big goes by under the floor. */
  rumble(seconds: number): void {
    this.gust(0, 0.7, seconds, 95);
    for (let i = 0; i < seconds * 9; i++) this.thud(34 + Math.random() * 22, 0.12 + 0.3 * Math.sin((i / (seconds * 9)) * Math.PI), Math.random() - 0.5, i / 9);
    this.groan(0);
  }

  /** Everything stops, for this many seconds. What comes after it is twice as loud. */
  hush(seconds: number): void {
    this.hushed = Math.max(this.hushed, (this.ac?.currentTime ?? 0) + seconds);
  }

  /** He screams in your face, `delay` seconds from now and for `hold` seconds. Then his mouth closes on you, and it is quiet. */
  attack(delay: number, hold: number): void {
    const { ac, limit, scream } = this;
    if (!ac || !limit || !scream) return;
    this.untilShock = SHOCK_EVERY;
    this.hush(delay + hold + 0.5);
    const at = ac.currentTime + delay;
    const cry = ac.createBufferSource();
    cry.buffer = scream;
    // His mouth closing.
    const mouth = ac.createBiquadFilter();
    mouth.type = 'lowpass';
    mouth.frequency.setValueAtTime(15000, at + hold);
    mouth.frequency.exponentialRampToValueAtTime(110, at + hold + 0.16);
    const level = ac.createGain();
    level.gain.value = 0.5;
    cry.connect(mouth).connect(level).connect(limit);
    cry.start(at);
    cry.stop(at + hold + 0.3);
    this.tone('sine', 120, 29, 0.5, 0.7, 0, delay);
    this.tone('sine', 74, 24, 0.5, 0.45, 0, delay + hold + 0.08);
  }

  private thud(freq: number, volume: number, side: number, delay: number): void {
    this.tone('sine', freq * 1.6, freq * 0.6, volume, 0.2, side, delay);
  }

  /** A sound that slides from one pitch to another as it dies away. */
  private tone(type: OscillatorType, from: number, to: number, volume: number, seconds: number, side: number, delay: number): void {
    const { ac, limit } = this;
    if (!ac || !limit) return;
    const at = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    const pan = ac.createStereoPanner();
    pan.pan.value = side;
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + seconds * 0.7);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    osc.connect(gain).connect(pan).connect(limit);
    osc.start(at);
    osc.stop(at + seconds + 0.05);
  }

  /** A rush of air, or of static: he has just gone from one place to another. */
  gust(side: number, volume: number, seconds: number, pitch = this.voice.hiss): void {
    const { ac, limit, noise } = this;
    if (!ac || !limit || !noise) return;
    const at = ac.currentTime;
    const air = ac.createBufferSource();
    const band = ac.createBiquadFilter();
    const gain = ac.createGain();
    const pan = ac.createStereoPanner();
    air.buffer = noise;
    pan.pan.value = side;
    band.type = 'bandpass';
    band.frequency.setValueAtTime(pitch * 1.6, at);
    band.frequency.exponentialRampToValueAtTime(pitch * 0.5, at + seconds);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    air.connect(band).connect(gain).connect(pan).connect(limit);
    air.start(at);
    air.stop(at + seconds);
  }

  /** He is suddenly there. `how` is 0..1. */
  shock(how: number): void {
    if (this.untilShock > 0) return;
    this.untilShock = SHOCK_EVERY;
    for (const freq of this.voice.cry) this.tone('sawtooth', freq * 1.5, freq * 1.42, 0.02 + how * 0.035, 1.3, 0, 0);
    this.thud(44, 0.25 + how * 0.35, 0, 0);
  }

  /** The lights going, or the whole place changing at once. */
  slam(): void {
    this.thud(38, 0.7, 0, 0);
    this.tone('sawtooth', 220, 28, 0.12, 1.4, 0, 0.02);
    this.gust(0, 0.35, 0.5);
  }

  /** Every window in the house at once: the smash, and then the pieces landing. */
  shatter(): void {
    this.gust(-0.6, 0.5, 0.45, 4200);
    this.gust(0.6, 0.5, 0.7, 5600);
    for (let i = 0; i < 34; i++) {
      const [pitch, late] = [2100 + Math.random() * 4600, Math.random() ** 2 * 1.3];
      this.tone('triangle', pitch, pitch * 0.97, 0.02 + Math.random() * 0.045, 0.12 + Math.random() * 0.4, Math.random() * 2 - 1, late);
    }
  }

  caught(): void {
    const { cry, cryVolume } = this.voice;
    for (const freq of cry) this.tone('sawtooth', freq, freq * 1.25, cryVolume, 1.2, 0, 0.05);
    this.tone('square', 74, 31, cryVolume * 1.5, 1.3, 0, 0);
    this.gust(0, cryVolume * 6, 1.1);
    this.breath?.gain.setTargetAtTime(0, this.ac?.currentTime ?? 0, 0.2);
  }

  stop(): void {
    for (const node of this.playing) node.stop();
    this.playing = [];
    this.out?.disconnect();
    this.out = this.limit = this.hum = this.breath = this.from = null;
    this.untilBeat = this.untilStep = this.untilNote = this.untilShock = this.untilFeet = this.untilDrip = this.hushed = 0;
  }

  dispose(): void {
    this.stop();
    for (const off of this.unsubscribe) off();
  }
}
