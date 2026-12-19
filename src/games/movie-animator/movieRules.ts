/**
 * Movie Animator — pure rules: modes, cast, scenes, objects, keyframes and playback.
 * No Phaser or Three.js here. The scene and art layers read this model and draw it.
 *
 * Called by: MovieAnimatorScene.ts, movieArt.ts, movieWorld3d.ts, movieStore.ts
 * Tested by: movieRules.test.ts
 */

export const MODES = ['2d', '3d'] as const;
export type MovieMode = (typeof MODES)[number];

export const STICK_COLORS = ['ink', 'blue', 'red', 'green'] as const;
export type StickColor = (typeof STICK_COLORS)[number];

export const BODY_TYPES = ['strong', 'fat', 'normal', 'skinny'] as const;
export type BodyType = (typeof BODY_TYPES)[number];

export const OBJECT_KINDS = ['ball', 'crate', 'tree', 'car', 'star', 'bench'] as const;
export type ObjectKind = (typeof OBJECT_KINDS)[number];

export const SCENE_IDS = ['park', 'city', 'beach', 'studio', 'castle'] as const;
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
] as const;
export type PoseId = (typeof POSES)[number];

export const MOVIE_DURATIONS = [8, 16, 24] as const;
export type MovieDuration = (typeof MOVIE_DURATIONS)[number];
export const MOVIE_DURATION: MovieDuration = 8;
export const MAX_ACTORS = 12;
export const MAX_KEYFRAMES = 48;

export type ActorKind = 'character' | 'object';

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

export interface Keyframe {
  readonly t: number;
  readonly x: number;
  readonly y: number;
  readonly pose: PoseId;
  /** Phrase id spoken from this keyframe for SPEECH_HOLD seconds. */
  readonly say?: SpeechId;
}

export interface Actor {
  readonly id: string;
  readonly kind: ActorKind;
  /** Stick color, body type, or object kind. */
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

export function characterVariantFor(mode: MovieMode, variant: string): string {
  if (mode === '2d') return isStickColor(variant) ? variant : 'ink';
  return isBodyType(variant) ? variant : 'normal';
}

export function cleanSpeech(say: string | undefined | null): SpeechId | undefined {
  if (say == null || say === '' || say === SPEECH_MUTE) return undefined;
  return isSpeechId(say) ? say : undefined;
}

export function makeKeyframe(
  t: number,
  x: number,
  y: number,
  pose: PoseId = 'idle',
  say?: SpeechId | null,
): Keyframe {
  const line = cleanSpeech(say);
  const key: Keyframe = {
    t: Math.max(0, t),
    x: clamp01(x),
    y: clamp01(y),
    pose,
  };
  return line ? { ...key, say: line } : key;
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
      keys: sortKeys(kept.map((k) => makeKeyframe(k.t, k.x, k.y, k.pose, k.say))),
    };
  });
  return { ...movie, duration: next, actors };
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
              ? makeKeyframe(near.t, x, y, pose ?? near.pose, near.say)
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
        next[best] = makeKeyframe(time, x, y, pose ?? keys[best]!.pose, keys[best]!.say);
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
  say: SpeechId | typeof SPEECH_MUTE | null,
): Movie {
  const actor = movie.actors.find((a) => a.id === actorId);
  if (!actor || actor.kind !== 'character') return movie;
  const time = clampTime(t, movie.duration);
  const keys = sortKeys(actor.keys);
  const line = cleanSpeech(say);

  if (!line) {
    // Mute: strip speech from the keyframe that is currently holding the air, or the nearest one.
    const speaking = keys
      .filter((k) => k.say && k.t <= time && time < k.t + SPEECH_HOLD)
      .sort((a, b) => b.t - a.t)[0];
    const near = speaking ?? keys.find((k) => Math.abs(k.t - time) < 0.08);
    if (!near?.say) return movie;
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
  say: SpeechId | null,
): Movie {
  return {
    ...movie,
    actors: movie.actors.map((a) =>
      a.id !== actorId
        ? a
        : {
            ...a,
            keys: keys.map((k) =>
              k === target ? makeKeyframe(k.t, k.x, k.y, k.pose, say) : k,
            ),
          },
    ),
  };
}

/** The most recent phrase still holding the air at time t, if any. */
export function speechAt(keys: readonly Keyframe[], t: number): SpeechId | undefined {
  let best: Keyframe | undefined;
  for (const k of keys) {
    if (!k.say) continue;
    if (k.t <= t && t < k.t + SPEECH_HOLD && (!best || k.t >= best.t)) best = k;
  }
  return best?.say;
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

/** Cycle phase for poses that loop (about 1.25 Hz). */
function posePhase(t: number): number {
  const scaled = Math.max(0, t) * 1.25;
  return scaled - Math.floor(scaled);
}

/** Sample an actor's transform at time t by lerping neighbouring keyframes. */
export function sampleActor(actor: Actor, t: number): ActorSample {
  const keys = sortKeys(actor.keys);
  const phase = posePhase(t);
  const say = speechAt(keys, t);
  const withSay = <S extends Omit<ActorSample, 'say'>>(sample: S): ActorSample =>
    say ? { ...sample, say } : sample;

  if (keys.length === 0) {
    return withSay({
      id: actor.id,
      kind: actor.kind,
      variant: actor.variant,
      x: 0.5,
      y: 0.7,
      pose: 'idle',
      phase,
    });
  }
  if (t <= keys[0]!.t) {
    const k = keys[0]!;
    return withSay({
      id: actor.id,
      kind: actor.kind,
      variant: actor.variant,
      x: k.x,
      y: k.y,
      pose: k.pose,
      phase,
    });
  }
  const last = keys[keys.length - 1]!;
  if (t >= last.t) {
    return withSay({
      id: actor.id,
      kind: actor.kind,
      variant: actor.variant,
      x: last.x,
      y: last.y,
      pose: last.pose,
      phase,
    });
  }
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1]!.t < t) i += 1;
  const a = keys[i]!;
  const b = keys[i + 1]!;
  const span = Math.max(1e-6, b.t - a.t);
  const u = (t - a.t) / span;
  return withSay({
    id: actor.id,
    kind: actor.kind,
    variant: actor.variant,
    x: lerp(a.x, b.x, u),
    y: lerp(a.y, b.y, u),
    pose: u < 0.5 ? a.pose : b.pose,
    phase,
  });
}

export function sampleMovie(movie: Movie, t: number): readonly ActorSample[] {
  const time = clampTime(t, movie.duration);
  return movie.actors.map((actor) => sampleActor(actor, time));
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
