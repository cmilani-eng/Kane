/**
 * Horror Hub — the sound of being scared, made in the browser with no sound files: a sour hum for
 * each building, his breathing and his footsteps from the side he is on, a heartbeat that follows
 * the scare meter, and a shock when he turns up. While all is well there is a cheerful tune, and
 * afterwards the same tune, slow and far too low. Short clicks use the shared playSfx.
 * Follows the site's volume and mute, through a limiter, so no scare is louder than it should be.
 *
 * Called by: ./HorrorHubScene.ts
 */
import { getLocale, type LocaleId } from '../../i18n';
import { effectiveMasterGain, getAudioContext, onMuteChange, onVolumeChange } from '../../presentation/audio/audioContext';
import { CLOWN, FACE, SCREEN, SONG, STAB, type Noise, type StoryId } from './horrorRules';

interface Voice {
  /** Two notes close enough together to grate. */
  readonly hum: readonly [number, number];
  /** His breath: the pitch of the hiss and of the growl, and breaths a second. Static Man's is a garble. */
  readonly hiss: number;
  readonly growl: number;
  readonly breaths: number;
  /** The notes of a shock, and how fast his scream is played: below 1 comes out of a bigger throat. */
  readonly cry: readonly number[];
  readonly deep: number;
  /** The tune, in steps of a piano key from middle C, with null for a rest, and seconds for each note. */
  readonly tune: readonly (number | null)[];
  readonly beat: number;
  /** Whether the tune goes on, slow and low, once it has all gone wrong. */
  readonly warps: boolean;
}

const VOICE: Record<StoryId, Voice> = {
  static: { hum: [55, 58.3], hiss: 2600, growl: 92, breaths: 7.5, cry: [185, 196, 277, 554], deep: 0.84, tune: [], beat: 1, warps: false },
  inside: {
    hum: [49, 52.2],
    hiss: 520,
    growl: 58,
    breaths: 0.42,
    cry: [311, 330, 466, 932, 988],
    deep: 0.66,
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
    deep: 1,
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
    deep: 0.88,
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

/** A man screams "AAAAH" with all he has: one wide open mouth, and a throat so strained that every second push of it is weaker. */
function aaah(ac: BaseAudioContext, seconds: number): AudioBuffer {
  const rate = ac.sampleRate;
  const made = ac.createBuffer(1, Math.ceil(seconds * rate), rate);
  const out = made.getChannelData(0);
  const throat = mouth(rate, [[950, 0.989, 1], [1400, 0.989, 1.3], [2550, 0.98, 0.2], [3450, 0.97, 0.14]]);
  let [turn, shake, last, push] = [0, 0, 0, 1];
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    shake += (Math.random() * 2 - 1 - shake) * 0.004;
    const pitch = (200 + 130 * Math.min(1, t / 0.068) - 81 * Math.max(0, t / seconds - 0.6)) * (1 + 0.41 * shake);
    turn += pitch / rate;
    if (turn >= 1) [turn, push] = [turn - 1, push === 1 ? 0.55 : 1];
    const torn = 0.85 + 0.15 * Math.abs(Math.sin(Math.PI * 38 * t + Math.sin(t * 23)));
    const source = (1 - turn * 2) * push + (Math.random() * 2 - 1) * 0.4;
    // Without the low part of the voice, or it is a car horn.
    out[i] = Math.tanh(throat((source - 0.98 * last) * 0.05) * torn * 10.8) * Math.min(1, t / 0.006) * Math.min(1, (seconds - t) / 0.05);
    last = source;
  }
  return made;
}

/** A mouth: hollows for a sound to ring in, each with its pitch, how much of the last sample it keeps, and how loud it is. */
function mouth(rate: number, shape: readonly (readonly [number, number, number])[]): (source: number) => number {
  const hollows = shape.map(([freq, keep, loud]) => ({ one: 2 * keep * Math.cos((2 * Math.PI * freq) / rate), two: -keep * keep, loud, a: 0, b: 0 }));
  return (source) => {
    let voice = 0;
    for (const hollow of hollows) {
      const rings = source + hollow.one * hollow.a + hollow.two * hollow.b;
      [hollow.b, hollow.a] = [hollow.a, rings];
      voice += rings * hollow.loud;
    }
    return voice;
  };
}

/**
 * The noise the man in the house makes: a throat that has forgotten how to talk. One wet click after
 * another, faster and faster, and then slower, with the breath going in and never out.
 */
function croak(ac: BaseAudioContext, seconds: number): AudioBuffer {
  const rate = ac.sampleRate;
  const made = ac.createBuffer(1, Math.ceil(seconds * rate), rate);
  const out = made.getChannelData(0);
  const throat = mouth(rate, [[230, 0.994, 1], [640, 0.99, 0.8], [1180, 0.986, 0.5], [2550, 0.97, 0.3]]);
  let [next, push] = [0, 0];
  for (let i = 0; i < out.length; i++) {
    const spent = i / out.length;
    const swell = Math.sin(spent * Math.PI);
    if (i >= next) {
      push = 0.5 + Math.random() * 0.6;
      next = i + (rate / (9 + 27 * swell ** 1.5)) * (0.75 + Math.random() * 0.5);
    }
    push *= 0.93;
    out[i] = Math.tanh(throat((push + (Math.random() * 2 - 1) * (0.012 + 0.03 * push)) * 0.055) * 2.2) * Math.min(1, swell * 4);
  }
  return made;
}

/**
 * A laugh that runs down like a toy: a voice in short breaths, each lower than the last, and
 * further and further apart. `pitch` is where it starts, in Hz.
 */
function laugh(ac: BaseAudioContext, seconds: number, pitch: number): AudioBuffer {
  const rate = ac.sampleRate;
  const made = ac.createBuffer(1, Math.ceil(seconds * rate), rate);
  const out = made.getChannelData(0);
  // The hollows of a mouth that says "ha".
  const throat = mouth(rate, [[890, 0.988, 1], [1380, 0.984, 0.7], [2900, 0.978, 0.35]]);
  let [turn, breath] = [0, 0];
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const spent = t / seconds;
    breath += (6.4 - 3.8 * spent) / rate;
    const p = breath % 1;
    turn = (turn + (pitch * (1 - 0.34 * spent) * (1.12 - 0.3 * p) * (1 + 0.02 * Math.sin(t * 61))) / rate) % 1;
    const push = Math.min(1, p / 0.06) * Math.exp(-p * 4.6);
    const air = Math.random() * 2 - 1;
    const source = ((turn < 0.4 ? Math.sin((turn / 0.4) * Math.PI) : 0) - 0.25 + air * (0.18 + 0.5 * Math.exp(-p * 26))) * push * 0.05;
    out[i] = Math.tanh(throat(source) * 1.5) * Math.min(1, (seconds - t) / 0.1);
  }
  return made;
}

/**
 * The sounds of a whisper. Each has the three hollows of the mouth, in Hz, how long it lasts, in s,
 * how much breath comes through the throat, and the pitch and the loudness of the hiss at the teeth.
 */
const SOUNDS: Readonly<Record<string, readonly [number, number, number, number, number, number, number]>> = {
  a: [800, 1350, 2550, 0.16, 1, 0, 0],
  b: [300, 850, 2300, 0.08, 0.25, 900, 0.5],
  d: [300, 1700, 2600, 0.08, 0.3, 3800, 0.5],
  e: [500, 2000, 2650, 0.14, 1, 0, 0],
  f: [330, 1000, 2300, 0.2, 0, 7500, 0.3],
  g: [280, 1600, 2100, 0.09, 0.2, 1700, 0.8],
  i: [330, 2250, 3000, 0.12, 0.8, 0, 0],
  j: [300, 2250, 3000, 0.07, 0.5, 0, 0],
  k: [330, 1500, 2300, 0.09, 0, 1700, 0.9],
  l: [380, 1250, 2700, 0.08, 0.6, 0, 0],
  m: [280, 1000, 2200, 0.1, 0.32, 0, 0],
  n: [300, 1550, 2500, 0.09, 0.32, 0, 0],
  o: [500, 950, 2500, 0.15, 1, 0, 0],
  p: [330, 850, 2300, 0.1, 0, 900, 0.7],
  r: [450, 1400, 2300, 0.06, 0.45, 0, 0],
  s: [320, 1700, 2600, 0.17, 0, 6200, 0.8],
  t: [330, 1800, 2650, 0.1, 0, 4500, 1],
  u: [360, 850, 2350, 0.12, 0.9, 0, 0],
  v: [330, 1150, 2300, 0.08, 0.3, 5200, 0.12],
  w: [320, 700, 2200, 0.08, 0.5, 0, 0],
  z: [320, 1700, 2600, 0.12, 0.35, 6200, 0.35],
  // As in "watch", and in "measure", and the vowel of "am".
  S: [320, 1750, 2500, 0.13, 0, 3000, 0.7],
  Z: [320, 1750, 2500, 0.11, 0.35, 3000, 0.3],
  '&': [720, 1700, 2500, 0.15, 1, 0, 0],
  // As in "your", "never" and the end of "never".
  O: [520, 900, 2550, 0.2, 1, 0, 0],
  E: [640, 1850, 2550, 0.15, 1, 0, 0],
  '@': [560, 1350, 2450, 0.13, 0.8, 0, 0],
  ' ': [500, 1500, 2500, 0.09, 0, 0, 0],
};
/** "You're never safe", sound by sound. */
const NEVER_SAFE: Record<LocaleId, string> = { 'en-GB': 'jO nEv@ seif', 'pt-BR': 'vose nunka esta a salvu', es: 'nunka estas a salbo' };
/** "Never sleep". */
const NEVER_SLEEP: Record<LocaleId, string> = { 'en-GB': 'nEv@ sliip', 'pt-BR': 'nunka durma', es: 'nunka duermas' };

/** Its lullaby, sound by sound: as many syllables as there are notes. "Go to sleep, close your eyes, I am watching, all is well. Were you naughty? I can tell. So be good now, or I'll" */
export const LULLABY: Record<LocaleId, string> = {
  'en-GB': 'gou tu sliip klouz jO aiz ai &m wOt Sin Ol iz wEl w@ ju nO ti ai k&n tEl sou bi gud nau O ail',
  'pt-BR': 'dOr mi Za meu be be eu tSi ve Zu tu du bein feis mau da dZeu sei tan bein si kon pOr tSi ou eu',
  es: 'duEr me ja sin jo rar jo te mi ro to do bien as men ti do lo se bien por ta te bien o jo',
};
/** Brahms's, which is nobody's any more: each note in steps of a piano key from the lowest C, and how many beats it lasts. It breaks off one note before the end. */
export const NOTES: readonly (readonly [number, number])[] = [
  ...([[4, 0.5], [4, 0.5], [7, 1.5], [4, 0.5], [4, 1], [7, 2]] as const),
  ...([[4, 0.5], [7, 0.5], [12, 1], [11, 1.5], [9, 0.5], [9, 1], [7, 1]] as const),
  ...([[2, 0.5], [4, 0.5], [5, 1], [2, 1], [2, 0.5], [4, 0.5], [5, 2]] as const),
  ...([[2, 0.5], [5, 0.5], [11, 0.5], [9, 0.5], [7, 1], [11, 0.8]] as const),
];
const BEAT = 0.55;
const VOWELS = 'aeiouOE@&';

/** One sound for its mouth to make, and for how long, in s. */
interface Said {
  readonly sound: (typeof SOUNDS)[string];
  readonly stop: boolean;
  readonly long: number;
}
const say = (letter: string, long = SOUNDS[letter]![3]): Said => ({ sound: SOUNDS[letter]!, stop: 'kptbdg'.includes(letter), long });

const whisper = (ac: BaseAudioContext, words: string): AudioBuffer => speak(ac, [...words].map((letter) => say(letter)), ac.sampleRate, 0.25);

/** A soft voice sings, with a music box, and stops in the middle of a word. */
function lullaby(ac: BaseAudioContext, words: string): AudioBuffer {
  // Half the work, and nobody misses the top of so soft a voice.
  const rate = 24000;
  const said = words.split(' ').flatMap((syllable, n) => {
    const long = NOTES[n]![1] * BEAT;
    // It takes a breath after a long note.
    const letters = [...syllable, ...(NOTES[n]![1] === 2 ? '  ' : '')];
    const short = letters.filter((letter) => !VOWELS.includes(letter)).reduce((sum, letter) => sum + SOUNDS[letter]![3], 0);
    const squeeze = Math.min(1, (long * 0.55) / short);
    const sung = letters.filter((letter) => VOWELS.includes(letter)).length;
    const left = long - short * squeeze;
    // The first vowel is the one it holds.
    const glide = sung > 1 ? Math.min(0.12, left / (sung + 1)) : 0;
    let first = true;
    return letters.map((letter) => {
      if (!VOWELS.includes(letter)) return say(letter, SOUNDS[letter]![3] * squeeze);
      const held = first ? left - glide * (sung - 1) : glide;
      first = false;
      return say(letter, held);
    });
  });
  let [turn, pitch, note, since] = [0, 0, 0, 0];
  const made = speak(ac, said, rate, 0, () => {
    since += 1 / rate;
    if (since > NOTES[note]![1] * BEAT && note < NOTES.length - 1) [note, since] = [note + 1, 0];
    const aim = 130.8 * 2 ** (NOTES[note]![0] / 12);
    pitch += (aim - pitch) * (pitch ? 1 / (rate * 0.025) : 1);
    turn = (turn + (pitch * (1 + 0.012 * Math.min(1, since * 2) * Math.sin(since * 33))) / rate) % 1;
    return (1 - turn * 2) * 0.9 + (Math.random() * 2 - 1) * 0.12;
  });
  const out = made.getChannelData(0);
  let from = 0;
  for (const [step, beats] of NOTES) {
    const turns = (2 * Math.PI * 523.3 * 2 ** (step / 12)) / rate;
    for (let k = 0; k < rate * 1.4 && from + k < out.length; k++) out[from + k] = out[from + k]! * (k < beats * BEAT * rate ? 0.8 : 1) + 0.13 * Math.exp((-k / rate) * 3.4) * Math.min(1, k / 60) * (Math.sin(k * turns) + 0.3 * Math.sin(k * turns * 3.01));
    from += Math.round(beats * BEAT * rate);
  }
  return made;
}

/** Breath, or the voice that `sung` gives sample by sample, through a mouth that moves from one sound to the next. */
function speak(ac: BaseAudioContext, said: readonly Said[], rate: number, after: number, sung?: () => number): AudioBuffer {
  const made = ac.createBuffer(1, Math.ceil((said.reduce((sum, { long }) => sum + long, 0) + after) * rate), rate);
  const out = made.getChannelData(0);
  const hollow = (loud: number, wide: number): { loud: number; wide: number; one: number; two: number; gain: number; a: number; b: number } => ({ loud, wide, one: 0, two: 0, gain: 0, a: 0, b: 0 });
  const throat = [hollow(0.55, 130), hollow(-1, 170), hollow(0.75, 240)];
  const teeth = hollow(1, 0);
  const tune = (one: typeof teeth, pitch: number): void => {
    const keep = Math.exp((-Math.PI * one.wide) / rate);
    const turn = (2 * Math.PI * pitch) / rate;
    // As loud at any pitch.
    Object.assign(one, { one: 2 * keep * Math.cos(turn), two: -keep * keep, gain: Math.sqrt((1 - keep) * (1 - 2 * keep * Math.cos(2 * turn) + keep * keep)) });
  };
  const ring = (one: typeof teeth, breath: number, voice = Math.random() * 2 - 1): number => {
    const rings = voice * one.gain * breath + one.one * one.a + one.two * one.b;
    [one.b, one.a] = [one.a, rings];
    return rings * one.loud;
  };
  // Where the mouth is now, how much breath comes through it, and how much hisses at the teeth.
  const now = [500, 1500, 2500, 0, 0];
  const EVERY = 16;
  let i = 0;
  let top = 0;
  for (const { sound, stop, long: seconds } of said) {
    const long = Math.floor(seconds * rate);
    for (let k = 0; k < long; k++, i++) {
      if (k % EVERY === 0) {
        // A "k" or a "b" is shut first, and then goes off.
        const open = Number(!stop || k > long * 0.55);
        const aim = [sound[0], sound[1], sound[2], sound[4], sound[6] * open];
        aim.forEach((value, n) => (now[n]! += (value - now[n]!) * (1 - Math.exp(-EVERY / (rate * (n < 3 ? 0.018 : stop ? 0.003 : 0.014))))));
        throat.forEach((one, n) => tune(one, now[n]!));
        if (sound[5]) tune(Object.assign(teeth, { wide: sound[5] > 5000 ? 2600 : 900 }), sound[5]);
      }
      const voice = sung?.();
      out[i] = throat.reduce((sum, one) => sum + ring(one, now[3]!, voice), 0) + ring(teeth, now[4]!);
      top = Math.max(top, Math.abs(out[i]!));
    }
  }
  for (let k = 0; k < i; k++) out[k]! /= top;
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
  private untilCroak = 0;
  /** Until then, not a sound. */
  private hushed = 0;
  /** His scream, made before it is needed: it takes longer than a frame. */
  private scream: AudioBuffer | null = null;
  /** The clown's laugh, made then too. */
  private laughter: AudioBuffer | null = null;
  /** And the noise the man in the house makes. */
  private croaking: AudioBuffer | null = null;
  /** What the last creature whispers, and what it whispers after the second easy job. */
  private whispering: AudioBuffer | null = null;
  private sleepless: AudioBuffer | null = null;
  /** And what it sings after the last one, and how it screams. */
  private song: AudioBuffer | null = null;
  private aaah: AudioBuffer | null = null;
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
    this.scream ??= shriek(ac, 1.6);
    if (id === 'watching') this.laughter ??= laugh(ac, 2.4, 390);
    if (id === 'inside') this.croaking ??= croak(ac, 2.6);
    if (id === 'unknown') {
      this.whispering ??= whisper(ac, NEVER_SAFE[getLocale()]);
      this.sleepless ??= whisper(ac, NEVER_SLEEP[getLocale()]);
      this.song ??= lullaby(ac, LULLABY[getLocale()]);
      this.aaah ??= aaah(ac, FACE.gone);
    }
    this.untilCroak = 2;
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

  /** Three of them at once, each with his own voice. */
  chase(): void {
    this.start('unknown');
    if (!this.ac) return;
    this.laughter ??= laugh(this.ac, 2.4, 390);
    this.croaking ??= croak(this.ac, 2.6);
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
    this.untilCroak -= dt;
    if (haunted && this.untilCroak <= 0) {
      // From wherever he is: dull through the walls, and clear when he is in the room.
      this.untilCroak = 4 + Math.random() * 4.5;
      this.croak(side, 0.2 + near * 0.42, near);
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
  attack(delay: number, hold: number, loud = 0.3): void {
    const { ac, limit } = this;
    const scream = this.voice === VOICE.unknown ? this.aaah : this.scream;
    if (!ac || !limit || !scream) return;
    this.untilShock = SHOCK_EVERY;
    this.hush(delay + hold + 0.5);
    const at = ac.currentTime + delay;
    // His mouth closing.
    const mouth = ac.createBiquadFilter();
    mouth.type = 'lowpass';
    // Wide open until then: a filter that is told nothing starts at 350.
    mouth.frequency.value = 15000;
    mouth.frequency.setValueAtTime(15000, at + hold);
    mouth.frequency.exponentialRampToValueAtTime(110, at + hold + 0.16);
    const level = ac.createGain();
    level.gain.value = loud;
    mouth.connect(level).connect(limit);
    const cry = ac.createBufferSource();
    cry.buffer = scream;
    cry.playbackRate.value = this.voice.deep;
    // Out of breath, it screams again.
    cry.loop = true;
    cry.connect(mouth);
    cry.start(at);
    cry.stop(at + hold + 0.3);
    this.tone('sine', 120, 29, 0.5, 0.7, 0, delay);
    this.tone('sine', 74, 24, 0.5, 0.45, 0, delay + hold + 0.08);
  }

  /** He laughs, from this side. `slow` below 1 is a bigger and more tired throat, and through a door there is less of it. */
  giggle(side: number, volume: number, slow = 1, delay = 0, door = false): void {
    this.throat(this.laughter, side, volume, slow, delay, door ? 700 : 9000);
  }

  /** The man in the house, from this side. `near` 0..1 is how clear it is. */
  croak(side: number, volume: number, near: number): void {
    this.untilCroak = Math.max(this.untilCroak, 3);
    this.throat(this.croaking, side, volume, 0.86 + Math.random() * 0.2, 0, 420 + near * 6000);
  }

  /** "You're never safe", or "Never sleep", in your ear, and again from the other side of you, lower down. */
  whisper(sleep = false): void {
    const said = sleep ? this.sleepless : this.whispering;
    const side = Math.random() < 0.5 ? -0.7 : 0.7;
    this.hush(2.2);
    this.throat(said, side, 0.85, 0.94, 0.15, 14000);
    this.throat(said, -side, 0.16, 0.66, 0.75, 5000);
  }

  /** It sings you home, and nothing else makes a sound. `since` is how long ago, in s, you finished the last easy job. */
  sing(since: number): void {
    const { ac, limit, song } = this;
    if (!ac || !limit || !song || since > SONG.cut) return;
    this.hush(SONG.dark - since);
    const voice = ac.createBufferSource();
    voice.buffer = song;
    const level = ac.createGain();
    level.gain.value = 0.7;
    voice.connect(level).connect(limit);
    const late = SONG.lines[0] - since;
    voice.start(ac.currentTime + Math.max(0, late), Math.max(0, -late));
    this.playing.push(voice);
  }

  /** The door of a closet. An old hinge sticks and slips just as his throat does, only faster. */
  creak(): void {
    this.throat(this.croaking, 0, 0.3, 3.2 + Math.random() * 0.6, 0, 9000);
    this.thud(110, 0.5, 0, 0.7);
  }

  private throat(sound: AudioBuffer | null, side: number, volume: number, slow: number, delay: number, clear: number): void {
    const { ac, limit } = this;
    if (!ac || !limit || !sound) return;
    const voice = ac.createBufferSource();
    voice.buffer = sound;
    voice.playbackRate.value = slow;
    const muffle = ac.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = clear;
    const level = ac.createGain();
    level.gain.value = volume;
    const pan = ac.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, side));
    voice.connect(muffle).connect(level).connect(pan).connect(limit);
    voice.start(ac.currentTime + delay);
  }

  /** Both fists on the door of the locked room. */
  knock(side: number): void {
    for (const [late, loud] of [[0, 0.7], [0.21, 0.55], [0.46, 0.8]] as const) {
      this.thud(62, loud, side, late);
      this.tone('triangle', 310, 90, loud * 0.16, 0.09, side, late);
    }
    this.giggle(side, 0.3, 0.8, 0.9, true);
  }

  /** A clock on the wall. Near the end it is all you hear. */
  tick(late: boolean, even: boolean): void {
    this.tone('square', even ? 1900 : 1500, 700, late ? 0.06 : 0.018, 0.035, 0, 0);
    if (late) this.thud(70, 0.2, 0, 0);
  }

  /** The music box stops in the middle of a note, and nobody breathes. */
  windDown(): void {
    this.hush(2.6);
    for (const [i, step] of [7, 5, 2].entries()) this.tone('triangle', 261.6 * 2 ** (step / 12), 261.6 * 2 ** ((step - 3) / 12), 0.06, 0.6, 0, i * 0.24);
  }

  /** The clown has you: a note or two in the dark, a laugh going round you, his jaw, nothing at all, and then his scream. */
  private byClown(): void {
    const { dark, looks, has, end } = CLOWN;
    this.slam();
    this.hush(end);
    this.giggle(-0.9, 0.34, 0.74, 0.35);
    this.ringAt(dark + 0.1, 4);
    this.ringAt(dark + 0.75, -1);
    // His neck, click by click, and then his jaw coming loose.
    for (const at of [0.36, 0.46, 0.56]) this.tone('square', 190, 70, 0.16, 0.03, 0, dark + at * (looks - dark));
    const creak = dark + 0.62 * (looks - dark);
    for (let i = 0; i < 16; i++) this.tone('sawtooth', 74 + i * 3.4, 60, 0.05 + i * 0.002, 0.05, 0, creak + (i / 16) ** 0.8 * 0.6);
    this.attack(looks, has - looks);
    this.giggle(0.7, 0.3, 0.58, has + 0.12);
  }

  /** Whoever has you, all of it from beginning to end. */
  caught(id: StoryId): void {
    this.breath?.gain.setTargetAtTime(0, this.ac?.currentTime ?? 0, 0.1);
    if (id === 'watching') this.byClown();
    else if (id === 'unknown') this.byFace();
    else if (id === 'inside') this.byClaws();
    else this.byStatic();
  }

  /** The set goes off with a click, and there is nothing. Then he comes back, and so does all the noise. */
  private byStatic(): void {
    const { off, back, gone, end } = SCREEN;
    this.hush(end);
    this.attack(0, 0.35);
    this.gust(0, 0.5, off, 2600);
    this.tone('square', 1900, 60, 0.3, 0.05, 0, off);
    this.tone('sine', 9000, 5200, 0.05, back - off, 0, off);
    this.gust(0, 1.5, gone - back, 3400, back);
    for (const freq of this.voice.cry) this.tone('sawtooth', freq, freq * 1.25, 0.08, gone - back, 0, back);
    this.attack(back, gone - back - 0.1);
  }

  /** His throat, and every nail he has, coming up past your ears. Then nothing, while he holds them there. Then one hand, and the other. */
  private byClaws(): void {
    const { comes, shows, drawn, first, last, end } = STAB;
    this.hush(end);
    this.attack(0, comes);
    // As long as it takes him, and not a moment longer.
    this.throat(this.croaking, 0, 0.24, 2.6 / (drawn - comes), comes, 9000);
    for (let i = 0; i < 10; i++) {
      const [side, at] = [i % 2 ? 0.8 : -0.8, shows + (i / 10) * (drawn - shows)];
      this.tone('triangle', 2300 + i * 210, 3100 + i * 260, 0.05, 0.2, side, at);
      this.gust(side, 0.14, 0.08, 5200, at);
    }
    for (const [side, at] of [[-0.3, first], [0, last]] as const) {
      this.gust(side, 1, 0.13, 3800, at - 0.1);
      this.tone('sawtooth', 2600, 160, 0.3, 0.14, side, at - 0.05);
      this.thud(48, 0.8, side, at);
      this.thud(95, 0.6, side, at);
      this.gust(side, 1.2, 0.22, 420, at);
    }
    this.attack(first, last - first);
  }

  /** No warning: it screams with all it has. */
  private byFace(): void {
    this.slam();
    this.hush(FACE.end);
    this.attack(0, FACE.gone, 0.5);
  }

  /** In the dark, somebody comes up behind you, from one side and then from the other. */
  behindYou(): void {
    if (this.croaking) this.throat(this.croaking, -0.8, 0.55, 0.8, 0.5, 6000);
    for (let i = 0; i < 6; i++) {
      this.thud(64, 0.16 + i * 0.07, i % 2 ? 0.7 : -0.7, 0.35 + i * 0.36);
      this.gust(i % 2 ? 0.7 : -0.7, 0.06 + i * 0.035, 0.28, undefined, 0.4 + i * 0.36);
    }
  }

  private ringAt(delay: number, step: number): void {
    this.tone('triangle', 261.6 * 2 ** (step / 12), 261.6 * 2 ** ((step - 0.4) / 12), 0.07, 1.1, 0, delay);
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
  gust(side: number, volume: number, seconds: number, pitch = this.voice.hiss, delay = 0): void {
    const { ac, limit, noise } = this;
    if (!ac || !limit || !noise) return;
    const at = ac.currentTime + delay;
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
    // The part of it a small speaker can play.
    this.thud(105, 0.7, 0, 0);
    this.tone('sawtooth', 220, 28, 0.2, 1.4, 0, 0.02);
    this.gust(0, 0.8, 0.4, 900);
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
