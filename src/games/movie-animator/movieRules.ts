/**
 * Movie Animator — pure rules: modes, cast, scenes, objects, keyframes and playback.
 * No Phaser or Three.js here. The scene and art layers read this model and draw it.
 *
 * Called by: MovieAnimatorScene.ts, movieArt.ts, movieWorld3d.ts, movieStore.ts
 * Tested by: movieRules.test.ts
 */

export const MODES = ['2d', '3d'] as const;
export type MovieMode = (typeof MODES)[number];

export const STICK_COLORS = ['ink', 'blue', 'red', 'green', 'yellow', 'purple', 'orange', 'pink'] as const;
export type StickColor = (typeof STICK_COLORS)[number];

export const BODY_TYPES = ['strong', 'fat', 'normal', 'skinny', 'kid', 'robot', 'ninja', 'royal'] as const;
export type BodyType = (typeof BODY_TYPES)[number];

/** Characters that both casts have. Not in STICK_COLORS: that list is also what a profile avatar may be. */
export const STAR_CAST = ['owner', 'superhero', 'dragon', 'sloth', 'tall'] as const;
export type StarId = (typeof STAR_CAST)[number];

export const OBJECT_KINDS = [
  'ball', 'crate', 'tree', 'car', 'star', 'bench',
  'house', 'rocket', 'cake', 'balloon', 'guitar', 'dog',
] as const;
export type ObjectKind = (typeof OBJECT_KINDS)[number];

export const SCENE_IDS = ['park', 'city', 'beach', 'studio', 'castle', 'space', 'snow', 'sea'] as const;
export type SceneId = (typeof SCENE_IDS)[number];

export const POSES = [
  'idle',
  'walk',
  'run',
  'wave',
  'jump',
  'sit',
  'dance',
  'look',
  'cheer',
  'clap',
  'point',
  'kick',
  'punch',
  'think',
  'sneak',
  'bow',
  'moonwalk',
  'breakdance',
  'floss',
  'dab',
  'flip',
  'faint',
  'fly',
  'zombie',
] as const;
export type PoseId = (typeof POSES)[number];

export const MOVIE_DURATIONS = [8, 16, 24] as const;
export type MovieDuration = (typeof MOVIE_DURATIONS)[number];
export const MOVIE_DURATION: MovieDuration = 8;
export const MAX_ACTORS = 12;
export const MAX_KEYFRAMES = 48;

export type ActorKind = 'character' | 'object';

/** Backing tracks. A movie without one plays to its sound effects alone. */
export const MUSIC_IDS = ['funk', 'chase', 'spooky', 'love'] as const;
export type MusicId = (typeof MUSIC_IDS)[number];
/** The dock cell that switches the music off. */
export const MUSIC_NONE = 'none';
export const MUSIC_BPM: Record<MusicId, number> = { funk: 112, chase: 150, spooky: 84, love: 96 };

/** Effects stamped on the timeline: each one is a picture on the stage and a sound. */
export const EFFECT_IDS = [
  'confetti',
  'boom',
  'hearts',
  'zap',
  'pow',
  'shake',
  'disco',
  'boing',
  'scratch',
  'applause',
  'toot',
] as const;
export type EffectId = (typeof EFFECT_IDS)[number];
/** The dock cell that removes the effects going off at the playhead. */
export const EFFECT_CLEAR = 'clear';
/** How long each effect stays on the stage. */
export const EFFECT_SECONDS: Record<EffectId, number> = {
  confetti: 2.2,
  boom: 1.1,
  hearts: 2,
  zap: 0.7,
  pow: 0.9,
  shake: 0.8,
  disco: 3,
  boing: 0.9,
  scratch: 0.9,
  applause: 2.4,
  toot: 1.3,
};
export const MAX_CUES = 24;

/** A cut: from time t on, the movie is set in another scene. */
export interface Cut {
  readonly t: number;
  readonly scene: SceneId;
}
export const MAX_CUTS = 8;
/** Picking a scene this close to the start changes the opening scene instead of cutting. */
const CUT_SNAP = 0.25;

/** One effect going off at time t, at a point of the stage (0..1 each way). */
export interface Cue {
  readonly t: number;
  readonly x: number;
  readonly y: number;
  readonly fx: EffectId;
}

/** How long a line stays in the air after the keyframe that says it. */
export const SPEECH_HOLD = 2.5;

/** Dock phrase ids. The spoken text is looked up through i18n at draw time. */
export const SPEECH_IDS = [
  'hi',
  'bye',
  'wow',
  'help',
  'yes',
  'no',
  'oops',
  'hey',
  'love',
  'go',
] as const;
export type SpeechId = (typeof SPEECH_IDS)[number];
/** Clears whatever the character is saying. */
export const SPEECH_MUTE = 'mute';
/** The dock cell that records a line with the microphone. */
export const SPEECH_RECORD = 'record';
/** The dock cell that opens the box for typing a line of your own. */
export const SPEECH_TYPE = 'type';
/** The longest line a player can type. */
export const SPEECH_TEXT_MAX = 560;

/** How long a keyframe's line stays in the air: a long typed line gets time to be read. */
function lineHold(key: Keyframe): number {
  return Math.max(SPEECH_HOLD, (key.text?.length ?? 0) / 14);
}

/** What a keyframe says: a dock phrase, or words the player typed (already checked by movieWords.ts). */
export type Line = SpeechId | { readonly text: string } | { readonly voice: string };

export interface Keyframe {
  readonly t: number;
  readonly x: number;
  readonly y: number;
  readonly pose: PoseId;
  /** Phrase id spoken from this keyframe for SPEECH_HOLD seconds. */
  readonly say?: SpeechId;
  /** A typed line spoken instead of a dock phrase. */
  readonly text?: string;
  /** The id of a recorded voice clip played instead of either. */
  readonly voice?: string;
  /** The way the player turned the character here (1 right, -1 left); unset, it faces the way it walks. */
  readonly face?: 1 | -1;
}

export interface Actor {
  readonly id: string;
  readonly kind: ActorKind;
  /** Stick color, body type, star of either cast, or object kind. */
  readonly variant: string;
  readonly keys: readonly Keyframe[];
}

export type MovieVisibility = 'draft' | 'private' | 'posted';

export interface Movie {
  readonly id: string;
  readonly title: string;
  readonly mode: MovieMode;
  readonly scene: SceneId;
  readonly duration: number;
  readonly actors: readonly Actor[];
  readonly visibility: MovieVisibility;
  readonly createdAt: number;
  /** Backing track; left out for a silent movie. */
  readonly music?: MusicId;
  /** Effects on the timeline, in time order; left out when there are none. */
  readonly cues?: readonly Cue[];
  /** Scene changes after the opening scene, in time order; left out when there are none. */
  readonly cuts?: readonly Cut[];
}

export interface ActorSample {
  readonly id: string;
  readonly kind: ActorKind;
  readonly variant: string;
  readonly x: number;
  readonly y: number;
  readonly pose: PoseId;
  /** 0..1 cycle phase for walk/wave/jump motion (driven by time, not keyframe blend). */
  readonly phase: number;
  /** Phrase id in the air right now, if this character is speaking. */
  readonly say?: SpeechId;
  /** A typed line in the air right now, instead of a phrase id. */
  readonly text?: string;
  /** True while a recorded voice is in the air. */
  readonly voice?: boolean;
  /** Squash and stretch: above 1 is taller and thinner, below 1 is squashed. 1 when left out. */
  readonly stretch?: number;
  /** Which way the actor last travelled: 1 right, -1 left. Right when left out. */
  readonly facing?: 1 | -1;
  /** The player turned the actor this way, so it shows even in a pose that otherwise faces the camera. */
  readonly turned?: true;
  /** True while the actor is travelling across the stage. */
  readonly moving?: boolean;
}

let serial = 0;

export function nextActorId(prefix = 'a'): string {
  serial += 1;
  return `${prefix}${serial}`;
}

export function resetActorSerialForTests(): void {
  serial = 0;
}

export function emptyMovie(mode: MovieMode, scene: SceneId = 'park'): Movie {
  return {
    id: `movie-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    title: '',
    mode,
    scene,
    duration: MOVIE_DURATION,
    actors: [],
    visibility: 'draft',
    createdAt: Date.now(),
  };
}

export function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export function clampTime(t: number, duration: number): number {
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.min(duration, t));
}

export function isStickColor(value: string): value is StickColor {
  return (STICK_COLORS as readonly string[]).includes(value);
}

export function isBodyType(value: string): value is BodyType {
  return (BODY_TYPES as readonly string[]).includes(value);
}

export function isStar(value: string): value is StarId {
  return (STAR_CAST as readonly string[]).includes(value);
}

export function isObjectKind(value: string): value is ObjectKind {
  return (OBJECT_KINDS as readonly string[]).includes(value);
}

export function isSceneId(value: string): value is SceneId {
  return (SCENE_IDS as readonly string[]).includes(value);
}

export function isPoseId(value: string): value is PoseId {
  return (POSES as readonly string[]).includes(value);
}

export function isSpeechId(value: string): value is SpeechId {
  return (SPEECH_IDS as readonly string[]).includes(value);
}

export function isMusicId(value: string): value is MusicId {
  return (MUSIC_IDS as readonly string[]).includes(value);
}

export function isEffectId(value: string): value is EffectId {
  return (EFFECT_IDS as readonly string[]).includes(value);
}

export function characterVariantFor(mode: MovieMode, variant: string): string {
  if (isStar(variant)) return variant;
  if (mode === '2d') return isStickColor(variant) ? variant : 'ink';
  return isBodyType(variant) ? variant : 'normal';
}

export function cleanSpeech(say: string | undefined | null): SpeechId | undefined {
  if (say == null || say === '' || say === SPEECH_MUTE) return undefined;
  return isSpeechId(say) ? say : undefined;
}

/** What a keyframe is saying, in the form `makeKeyframe` takes. */
export function keyLine(key: Keyframe): Line | undefined {
  return key.voice ? { voice: key.voice } : key.text ? { text: key.text } : key.say;
}

export function makeKeyframe(
  t: number,
  x: number,
  y: number,
  pose: PoseId = 'idle',
  line?: Line | string | null,
  face?: 1 | -1,
): Keyframe {
  const key: Keyframe = {
    t: Math.max(0, t),
    x: clamp01(x),
    y: clamp01(y),
    pose,
    ...(face ? { face } : {}),
  };
  if (line && typeof line === 'object' && 'voice' in line) return line.voice ? { ...key, voice: line.voice } : key;
  if (line && typeof line === 'object') {
    const text = line.text.trim().slice(0, SPEECH_TEXT_MAX);
    return text ? { ...key, text } : key;
  }
  const say = cleanSpeech(line);
  return say ? { ...key, say } : key;
}

/** The words a sampled actor is saying: its typed line, or its phrase in the player's language. */
export function spokenLine(
  sample: Pick<ActorSample, 'kind' | 'say' | 'text' | 'voice'>,
  phrase: (id: string) => string | null,
): string | null {
  if (sample.kind !== 'character') return null;
  if (sample.voice) return '♪ ♪';
  if (sample.text) return sample.text;
  return sample.say ? phrase(sample.say) : null;
}

/** Place a new actor at (x, y) with a single keyframe at t=0. */
export function addActor(
  movie: Movie,
  kind: ActorKind,
  variant: string,
  x: number,
  y: number,
  id: string = nextActorId(),
): Movie | null {
  if (movie.actors.length >= MAX_ACTORS) return null;
  const v =
    kind === 'character' ? characterVariantFor(movie.mode, variant) : isObjectKind(variant) ? variant : 'ball';
  const actor: Actor = {
    id,
    kind,
    variant: v,
    keys: [makeKeyframe(0, x, y, 'idle')],
  };
  return { ...movie, actors: [...movie.actors, actor] };
}

export function removeActor(movie: Movie, actorId: string): Movie {
  return { ...movie, actors: movie.actors.filter((a) => a.id !== actorId) };
}

export function setScene(movie: Movie, scene: SceneId): Movie {
  return { ...movie, scene };
}

export function movieCuts(movie: Movie): readonly Cut[] {
  return movie.cuts ?? [];
}

/** The scene the movie is set in at time t. */
export function sceneAt(movie: Movie, t: number): SceneId {
  let scene = movie.scene;
  for (const cut of movieCuts(movie)) if (cut.t <= t) scene = cut.scene;
  return scene;
}

function withCuts(movie: Movie, cuts: readonly Cut[]): Movie {
  const { cuts: _old, ...rest } = movie;
  // A cut to the scene already showing is no cut at all.
  const kept: Cut[] = [];
  let showing = movie.scene;
  for (const cut of [...cuts].sort((a, b) => a.t - b.t)) {
    if (cut.scene === showing) continue;
    kept.push(cut);
    showing = cut.scene;
  }
  return kept.length ? { ...rest, cuts: kept } : rest;
}

/**
 * Sets the scene from time t on. At the very start it changes the opening scene; later it cuts
 * to the scene there. Picking the scene from before a cut removes that cut. Null when the movie
 * already holds `MAX_CUTS`.
 */
export function setSceneAt(movie: Movie, t: number, scene: SceneId): Movie | null {
  const time = clampTime(t, movie.duration);
  if (time < CUT_SNAP) return withCuts({ ...movie, scene }, movieCuts(movie));
  const cuts = movieCuts(movie);
  // Whichever cut started the shot under the playhead is the one being changed.
  const current = [...cuts].reverse().find((cut) => cut.t <= time);
  const here = current && time - current.t < CUT_SNAP ? current : undefined;
  const next = withCuts(movie, [...cuts.filter((cut) => cut !== here), { t: here?.t ?? time, scene }]);
  return movieCuts(next).length > MAX_CUTS ? null : next;
}

export function setDuration(movie: Movie, duration: number): Movie {
  const next = (MOVIE_DURATIONS as readonly number[]).includes(duration)
    ? (duration as MovieDuration)
    : MOVIE_DURATION;
  const actors = movie.actors.map((actor) => {
    // Trim the film: keys past the new end go, and one key at the end holds where the actor was
    // at that moment. Squashing them all onto the end stacked several keys on one beat.
    const kept = actor.keys.filter((k) => k.t <= next);
    if (kept.length < actor.keys.length && !kept.some((k) => next - k.t < 0.08)) {
      const at = sampleActor(actor, next);
      kept.push(makeKeyframe(next, at.x, at.y, at.pose));
    }
    return {
      ...actor,
      keys: sortKeys(kept.map((k) => makeKeyframe(k.t, k.x, k.y, k.pose, keyLine(k), k.face))),
    };
  });
  const cues = movieCues(movie).filter((cue) => cue.t <= next);
  const cuts = movieCuts(movie).filter((cut) => cut.t < next);
  return withCuts(withCues({ ...movie, duration: next, actors }, cues), cuts);
}

// ---------------------------------------------------------------- music and effects

export function setMusic(movie: Movie, music: MusicId | typeof MUSIC_NONE | null): Movie {
  const { music: _old, ...rest } = movie;
  return music && music !== MUSIC_NONE && isMusicId(music) ? { ...rest, music } : rest;
}

/** Pose cycles a second. With music on, a cycle lasts two beats, so the cast dances in time. */
export function poseTempo(movie: Movie): number {
  return movie.music ? MUSIC_BPM[movie.music] / 120 : POSE_TEMPO;
}

export function movieCues(movie: Movie): readonly Cue[] {
  return movie.cues ?? [];
}

function withCues(movie: Movie, cues: readonly Cue[]): Movie {
  const { cues: _old, ...rest } = movie;
  return cues.length ? { ...rest, cues: [...cues].sort((a, b) => a.t - b.t) } : rest;
}

/** Stamp an effect at time t. Null when the timeline already holds `MAX_CUES`. */
export function addCue(movie: Movie, fx: EffectId, t: number, x: number, y: number): Movie | null {
  const cues = movieCues(movie);
  if (cues.length >= MAX_CUES) return null;
  const cue: Cue = { t: clampTime(t, movie.duration), x: clamp01(x), y: clamp01(y), fx };
  return withCues(movie, [...cues, cue]);
}

/** The effects on the stage at time t, each with how long it has been going. */
export function activeCues(movie: Movie, t: number): readonly { cue: Cue; age: number }[] {
  const out: { cue: Cue; age: number }[] = [];
  for (const cue of movieCues(movie)) {
    const age = t - cue.t;
    if (age >= 0 && age < EFFECT_SECONDS[cue.fx]) out.push({ cue, age });
  }
  return out;
}

/** Removes every effect going off at time t. */
export function clearCuesAt(movie: Movie, t: number): Movie {
  const live = new Set(activeCues(movie, t).map((entry) => entry.cue));
  if (live.size === 0) return movie;
  return withCues(movie, movieCues(movie).filter((cue) => !live.has(cue)));
}

/** Recorded voices that start in [from, to), for playing them as the playhead passes. */
export function voicesBetween(movie: Movie, from: number, to: number): readonly string[] {
  const out: string[] = [];
  for (const actor of movie.actors) {
    for (const key of actor.keys) if (key.voice && key.t >= from && key.t < to) out.push(key.voice);
  }
  return out;
}

/** Effects that start in [from, to), for firing their sounds as the playhead passes. */
export function cuesBetween(movie: Movie, from: number, to: number): readonly Cue[] {
  return movieCues(movie).filter((cue) => cue.t >= from && cue.t < to);
}

export function setTitle(movie: Movie, title: string): Movie {
  return { ...movie, title: title.trim().slice(0, 40) };
}

export function setVisibility(movie: Movie, visibility: MovieVisibility): Movie {
  return { ...movie, visibility };
}

/** Unique keyframe times across the cast, for timeline markers. */
export function movieKeyframeTimes(movie: Movie): readonly number[] {
  const times = new Set<number>();
  for (const actor of movie.actors) {
    for (const key of actor.keys) times.add(key.t);
  }
  return [...times].sort((a, b) => a - b);
}

/** Keyframe count for one actor (0 if missing). */
export function actorKeyframeCount(movie: Movie, actorId: string | null): number {
  if (!actorId) return 0;
  return movie.actors.find((a) => a.id === actorId)?.keys.length ?? 0;
}

function sortKeys(keys: readonly Keyframe[]): Keyframe[] {
  return [...keys].sort((a, b) => a.t - b.t || a.x - b.x);
}

/** Move the actor at the given time: updates the nearest keyframe or inserts one. */
export function setActorAt(
  movie: Movie,
  actorId: string,
  t: number,
  x: number,
  y: number,
  pose?: PoseId,
): Movie {
  const time = clampTime(t, movie.duration);
  return {
    ...movie,
    actors: movie.actors.map((actor) => {
      if (actor.id !== actorId) return actor;
      const keys = sortKeys(actor.keys);
      const near = keys.find((k) => Math.abs(k.t - time) < 0.08);
      if (near) {
        return {
          ...actor,
          keys: keys.map((k) =>
            k === near
              ? makeKeyframe(near.t, x, y, pose ?? near.pose, keyLine(near), near.face)
              : k,
          ),
        };
      }
      if (keys.length >= MAX_KEYFRAMES) {
        // Replace the closest keyframe instead of growing forever.
        let best = 0;
        let bestDist = Math.abs(keys[0]!.t - time);
        for (let i = 1; i < keys.length; i++) {
          const d = Math.abs(keys[i]!.t - time);
          if (d < bestDist) {
            best = i;
            bestDist = d;
          }
        }
        const next = keys.slice();
        // A replaced keyframe keeps its old line; a brand-new beat starts silent.
        next[best] = makeKeyframe(time, x, y, pose ?? keys[best]!.pose, keyLine(keys[best]!), keys[best]!.face);
        return { ...actor, keys: sortKeys(next) };
      }
      return {
        ...actor,
        keys: sortKeys([...keys, makeKeyframe(time, x, y, pose ?? sampleActor(actor, time).pose)]),
      };
    }),
  };
}

export function setActorPose(movie: Movie, actorId: string, t: number, pose: PoseId): Movie {
  const sample = movie.actors.find((a) => a.id === actorId);
  if (!sample) return movie;
  const at = sampleActor(sample, clampTime(t, movie.duration));
  return setActorAt(movie, actorId, t, at.x, at.y, pose);
}

/**
 * Put a line on the selected character at time t. Pass SPEECH_MUTE (or null) to clear the
 * nearest speaking keyframe; otherwise stamps the phrase on a keyframe at the playhead.
 */
export function setActorSpeech(
  movie: Movie,
  actorId: string,
  t: number,
  say: SpeechId | typeof SPEECH_MUTE | { readonly text: string } | { readonly voice: string } | null,
): Movie {
  const actor = movie.actors.find((a) => a.id === actorId);
  if (!actor || actor.kind !== 'character') return movie;
  const time = clampTime(t, movie.duration);
  const keys = sortKeys(actor.keys);
  const line: Line | undefined =
    say && typeof say === 'object' ? ('voice' in say || say.text.trim() ? say : undefined) : cleanSpeech(say);

  if (!line) {
    // Mute: strip speech from the keyframe that is currently holding the air, or the nearest one.
    const speaking = keys
      .filter((k) => keyLine(k) && k.t <= time && time < k.t + lineHold(k))
      .sort((a, b) => b.t - a.t)[0];
    const near = speaking ?? keys.find((k) => Math.abs(k.t - time) < 0.08);
    if (!near || !keyLine(near)) return movie;
    return patchActorKeys(movie, actorId, keys, near, null);
  }

  const near = keys.find((k) => Math.abs(k.t - time) < 0.08);
  if (near) return patchActorKeys(movie, actorId, keys, near, line);

  // No keyframe here yet: place one at the playhead, then stamp the line on it.
  const at = sampleActor(actor, time);
  const withKey = setActorAt(movie, actorId, time, at.x, at.y, at.pose);
  const stamped = withKey.actors.find((a) => a.id === actorId);
  if (!stamped) return withKey;
  const nextKeys = sortKeys(stamped.keys);
  const target = nextKeys.find((k) => Math.abs(k.t - time) < 0.08) ?? nextKeys[nextKeys.length - 1]!;
  return patchActorKeys(withKey, actorId, nextKeys, target, line);
}

function patchActorKeys(
  movie: Movie,
  actorId: string,
  keys: readonly Keyframe[],
  target: Keyframe,
  say: Line | null,
): Movie {
  return {
    ...movie,
    actors: movie.actors.map((a) =>
      a.id !== actorId
        ? a
        : {
            ...a,
            keys: keys.map((k) =>
              k === target ? makeKeyframe(k.t, k.x, k.y, k.pose, say, k.face) : k,
            ),
          },
    ),
  };
}

/** The keyframe whose line is still holding the air at time t, if any. */
function speakingKey(keys: readonly Keyframe[], t: number): Keyframe | undefined {
  let best: Keyframe | undefined;
  for (const k of keys) {
    if (!keyLine(k)) continue;
    if (k.t <= t && t < k.t + lineHold(k) && (!best || k.t >= best.t)) best = k;
  }
  return best;
}

/** The most recent dock phrase still holding the air at time t, if any. */
export function speechAt(keys: readonly Keyframe[], t: number): SpeechId | undefined {
  return speakingKey(keys, t)?.say;
}

/** Pose cycles a second when no music sets the tempo. */
export const POSE_TEMPO = 1.25;

function posePhase(t: number, tempo: number): number {
  const scaled = Math.max(0, t) * tempo;
  return scaled - Math.floor(scaled);
}

type Axis = 'x' | 'y';

/**
 * The speed an actor passes through keyframe i at, along one axis. Zero at the first and last
 * keyframe and wherever the actor turns round or holds still, so a move eases out of rest and
 * back into it, and an actor parked between two equal keyframes never drifts.
 */
function slope(keys: readonly Keyframe[], i: number, axis: Axis): number {
  if (i <= 0 || i >= keys.length - 1) return 0;
  const before = keys[i - 1]!;
  const here = keys[i]!;
  const after = keys[i + 1]!;
  const d0 = here[axis] - before[axis];
  const d1 = after[axis] - here[axis];
  if (d0 * d1 <= 0) return 0;
  const h0 = Math.max(1e-6, here.t - before.t);
  const h1 = Math.max(1e-6, after.t - here.t);
  const through = (after[axis] - before[axis]) / (h0 + h1);
  // Capped so the curve never swings past either keyframe.
  const cap = 3 * Math.min(Math.abs(d0 / h0), Math.abs(d1 / h1));
  return Math.sign(through) * Math.min(Math.abs(through), cap);
}

/** Position and speed along one axis between keyframes i and i + 1, on a smooth curve. */
function glide(keys: readonly Keyframe[], i: number, axis: Axis, u: number): [number, number] {
  const a = keys[i]!;
  const b = keys[i + 1]!;
  const h = Math.max(1e-6, b.t - a.t);
  const m0 = slope(keys, i, axis) * h;
  const m1 = slope(keys, i + 1, axis) * h;
  const u2 = u * u;
  const u3 = u2 * u;
  const at =
    (2 * u3 - 3 * u2 + 1) * a[axis] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * b[axis] + (u3 - u2) * m1;
  const speed =
    ((6 * u2 - 6 * u) * a[axis] + (3 * u2 - 4 * u + 1) * m0 + (-6 * u2 + 6 * u) * b[axis] + (3 * u2 - 2 * u) * m1) / h;
  return [at, speed];
}

/** How far an actor has to travel before its arrival earns a landing wobble. */
const LANDING_TRAVEL = 0.04;
const LANDING_SECONDS = 0.6;

/** The squash that follows a stop: a quick dip, a rebound, then still. 1 means no change. */
function landing(keys: readonly Keyframe[], i: number, t: number): number {
  if (i <= 0) return 1;
  const here = keys[i]!;
  const since = t - here.t;
  if (since < 0 || since >= LANDING_SECONDS) return 1;
  if (slope(keys, i, 'x') !== 0 || slope(keys, i, 'y') !== 0) return 1;
  const before = keys[i - 1]!;
  if (Math.hypot(here.x - before.x, here.y - before.y) < LANDING_TRAVEL) return 1;
  return 1 - 0.2 * Math.exp(-since * 7) * Math.sin(since * 22);
}

/**
 * Which way the actor faces at time t: the way it last travelled sideways, unless the player
 * turned it at a keyframe. A turn holds through the move that starts there (so it can walk
 * backwards) and until the next move from a keyframe that has no turn of its own.
 */
function facingAt(keys: readonly Keyframe[], t: number): { facing: 1 | -1; turned?: true } {
  let facing: 1 | -1 = 1;
  let turned = false;
  for (let i = 0; i < keys.length && keys[i]!.t <= t; i++) {
    const key = keys[i]!;
    const next = keys[i + 1];
    if (key.face) {
      facing = key.face;
      turned = true;
    } else if (next && key.t < t && Math.abs(next.x - key.x) > 0.01) {
      facing = next.x > key.x ? 1 : -1;
      turned = false;
    }
  }
  return turned ? { facing, turned } : { facing };
}

/** Turn a character to face the other way from time t on, at a keyframe there (made if need be). */
export function turnActor(movie: Movie, actorId: string, t: number): Movie {
  const actor = movie.actors.find((a) => a.id === actorId);
  if (!actor || actor.kind !== 'character') return movie;
  const time = clampTime(t, movie.duration);
  const at = sampleActor(actor, time);
  const face = at.facing === -1 ? 1 : -1;
  const keyed = setActorAt(movie, actorId, time, at.x, at.y);
  const keys = sortKeys(keyed.actors.find((a) => a.id === actorId)!.keys);
  // The keyframe just made or found; when the actor is full of keyframes it is the nearest one.
  const target = keys.reduce((best, k) => (Math.abs(k.t - time) < Math.abs(best.t - time) ? k : best));
  return {
    ...keyed,
    actors: keyed.actors.map((a) =>
      a.id !== actorId ? a : { ...a, keys: keys.map((k) => (k === target ? { ...k, face } : k)) },
    ),
  };
}

/**
 * Sample an actor at time t. It glides between keyframes on a curve that eases out of rest and
 * back into it, stretches a little with its speed and squashes when it lands.
 */
export function sampleActor(actor: Actor, t: number, tempo: number = POSE_TEMPO): ActorSample {
  const keys = sortKeys(actor.keys);
  const phase = posePhase(t, tempo);
  const speaking = speakingKey(keys, t);
  const base = { id: actor.id, kind: actor.kind, variant: actor.variant, phase };
  const withSay = (sample: Omit<ActorSample, 'say' | 'text' | 'voice'>): ActorSample =>
    speaking?.voice ? { ...sample, voice: true } : speaking?.text ? { ...sample, text: speaking.text } : speaking?.say ? { ...sample, say: speaking.say } : sample;

  if (keys.length === 0) return withSay({ ...base, x: 0.5, y: 0.7, pose: 'idle' });
  const facing = facingAt(keys, t);
  // `facing` below spreads both the way faced and whether the player chose it.
  if (t <= keys[0]!.t) {
    const k = keys[0]!;
    return withSay({ ...base, x: k.x, y: k.y, pose: k.pose, ...facing });
  }
  const lastIndex = keys.length - 1;
  const last = keys[lastIndex]!;
  if (t >= last.t) {
    return withSay({ ...base, x: last.x, y: last.y, pose: last.pose, ...facing, stretch: landing(keys, lastIndex, t) });
  }
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1]!.t < t) i += 1;
  const a = keys[i]!;
  const b = keys[i + 1]!;
  const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
  const [x, vx] = glide(keys, i, 'x', u);
  const [y, vy] = glide(keys, i, 'y', u);
  const speed = Math.hypot(vx, vy);
  return withSay({
    ...base,
    x: clamp01(x),
    y: clamp01(y),
    pose: u < 0.5 ? a.pose : b.pose,
    ...facing,
    moving: speed > 0.02,
    stretch: (1 + Math.min(0.14, speed * 0.3)) * landing(keys, i, t),
  });
}

export function sampleMovie(movie: Movie, t: number): readonly ActorSample[] {
  const time = clampTime(t, movie.duration);
  const tempo = poseTempo(movie);
  return movie.actors.map((actor) => sampleActor(actor, time, tempo));
}

/** True when the movie has at least one actor and can be finished. */
export function canFinish(movie: Movie): boolean {
  return movie.actors.length > 0;
}

export function defaultTitle(movie: Movie): string {
  if (movie.title.trim()) return movie.title.trim();
  const mode = movie.mode === '2d' ? '2D' : '3D';
  return `${mode} ${movie.scene} short`;
}
