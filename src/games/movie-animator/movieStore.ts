/**
 * Movie Animator — private shelf and posted gallery in localStorage.
 * One JSON blob under `kane.movieAnimator.v1`. Everything read back is checked.
 *
 * Called by: MovieAnimatorScene.ts
 * Tested by: movieStore.test.ts
 */
import { deviceStorage, loadJson, type StorageLike } from '../../storage/deviceJsonStore';
import {
  EFFECT_IDS,
  MAX_CUES,
  MAX_CUTS,
  MOVIE_DURATION,
  MUSIC_IDS,
  OBJECT_KINDS,
  POSES,
  SCENE_IDS,
  SPEECH_IDS,
  characterVariantFor,
  setTitle,
  type Actor,
  type Cue,
  type Cut,
  type EffectId,
  type Keyframe,
  type Movie,
  type MovieMode,
  type MovieVisibility,
  type MusicId,
  type PoseId,
  type SceneId,
  type SpeechId,
} from './movieRules';
import { cleanLine } from './movieWords';

export const STORAGE_KEY = 'kane.movieAnimator.v1';

export interface MovieLibrary {
  readonly privateMovies: readonly Movie[];
  readonly postedMovies: readonly Movie[];
}

export function emptyLibrary(): MovieLibrary {
  return { privateMovies: [], postedMovies: [] };
}

const MAX_SAVED = 24;

function whole(n: unknown, fallback = 0): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
}

function cleanPose(value: unknown): PoseId {
  return typeof value === 'string' && (POSES as readonly string[]).includes(value)
    ? (value as PoseId)
    : 'idle';
}

function cleanSpeech(value: unknown): SpeechId | undefined {
  return typeof value === 'string' && (SPEECH_IDS as readonly string[]).includes(value)
    ? (value as SpeechId)
    : undefined;
}

function cleanKeyframe(raw: unknown): Keyframe | null {
  if (!raw || typeof raw !== 'object') return null;
  const k = raw as Record<string, unknown>;
  const t = whole(k.t);
  const x = whole(k.x, 0.5);
  const y = whole(k.y, 0.7);
  if (t < 0 || x < 0 || x > 1 || y < 0 || y > 1) return null;
  const say = cleanSpeech(k.say);
  const key: Keyframe = { t, x, y, pose: cleanPose(k.pose), ...(k.face === 1 || k.face === -1 ? { face: k.face } : {}) };
  // A typed line is checked again on the way back in: the saved file is not trusted.
  if (typeof k.voice === 'string' && /^[a-z0-9-]{1,40}$/.test(k.voice)) return { ...key, voice: k.voice };
  const text = cleanLine(k.text);
  if (text) return { ...key, text };
  return say ? { ...key, say } : key;
}

function cleanCue(raw: unknown): Cue | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  if (typeof c.fx !== 'string' || !(EFFECT_IDS as readonly string[]).includes(c.fx)) return null;
  const t = whole(c.t, -1);
  const x = whole(c.x, -1);
  const y = whole(c.y, -1);
  if (t < 0 || x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { t, x, y, fx: c.fx as EffectId };
}

function cleanActor(raw: unknown, mode: MovieMode): Actor | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const id = typeof a.id === 'string' && a.id ? a.id.slice(0, 32) : null;
  const kind = a.kind === 'character' || a.kind === 'object' ? a.kind : null;
  if (!id || !kind) return null;
  let variant = typeof a.variant === 'string' ? a.variant : '';
  if (kind === 'character') {
    variant = characterVariantFor(mode, variant);
  } else if (!(OBJECT_KINDS as readonly string[]).includes(variant)) {
    variant = 'ball';
  }
  const keys = (Array.isArray(a.keys) ? a.keys : [])
    .map(cleanKeyframe)
    .filter((k): k is Keyframe => k !== null)
    .slice(0, 48);
  if (keys.length === 0) return null;
  return { id, kind, variant, keys };
}

/** A movie from a saved file or a shared link, with everything in it checked; null when it is not one. */
export function cleanMovie(raw: unknown): Movie | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  const id = typeof m.id === 'string' && m.id ? m.id.slice(0, 48) : null;
  const mode: MovieMode | null = m.mode === '2d' || m.mode === '3d' ? m.mode : null;
  const scene = typeof m.scene === 'string' && (SCENE_IDS as readonly string[]).includes(m.scene)
    ? (m.scene as SceneId)
    : null;
  if (!id || !mode || !scene) return null;
  const visibility: MovieVisibility =
    m.visibility === 'private' || m.visibility === 'posted' || m.visibility === 'draft'
      ? m.visibility
      : 'private';
  const actors = (Array.isArray(m.actors) ? m.actors : [])
    .map((a) => cleanActor(a, mode))
    .filter((a): a is Actor => a !== null)
    .slice(0, 12);
  const duration = Math.max(1, Math.min(30, whole(m.duration, MOVIE_DURATION)));
  const cues = (Array.isArray(m.cues) ? m.cues : [])
    .map(cleanCue)
    .filter((c): c is Cue => c !== null && c.t <= duration)
    .slice(0, MAX_CUES)
    .sort((a, b) => a.t - b.t);
  const cuts: Cut[] = [];
  for (const raw of Array.isArray(m.cuts) ? m.cuts : []) {
    const c = (raw ?? {}) as Record<string, unknown>;
    const t = whole(c.t, -1);
    if (t <= 0 || t >= duration || typeof c.scene !== 'string' || !(SCENE_IDS as readonly string[]).includes(c.scene)) continue;
    cuts.push({ t, scene: c.scene as SceneId });
    if (cuts.length >= MAX_CUTS) break;
  }
  cuts.sort((a, b) => a.t - b.t);
  const music =
    typeof m.music === 'string' && (MUSIC_IDS as readonly string[]).includes(m.music) ? (m.music as MusicId) : null;
  return {
    id,
    // A title can arrive from a link or the shared board, so it meets the word filter too.
    title: cleanLine(m.title)?.slice(0, 40) ?? '',
    mode,
    scene,
    duration,
    actors,
    visibility,
    createdAt: Math.max(0, whole(m.createdAt, Date.now())),
    ...(music ? { music } : {}),
    ...(cues.length ? { cues } : {}),
    ...(cuts.length ? { cuts } : {}),
  };
}

function cleanList(raw: unknown): Movie[] {
  if (!Array.isArray(raw)) return [];
  const out: Movie[] = [];
  for (const item of raw) {
    const movie = cleanMovie(item);
    if (movie) out.push(movie);
    if (out.length >= MAX_SAVED) break;
  }
  return out;
}

function cleanLibrary(raw: unknown): MovieLibrary {
  if (!raw || typeof raw !== 'object') return emptyLibrary();
  const data = raw as Record<string, unknown>;
  return {
    privateMovies: cleanList(data.privateMovies),
    postedMovies: cleanList(data.postedMovies),
  };
}

export function loadLibrary(storage?: StorageLike | null): MovieLibrary {
  return loadJson(STORAGE_KEY, emptyLibrary, cleanLibrary, storage);
}

/** Returns false when the store is missing or refused the write. */
export function saveLibrary(library: MovieLibrary, storage?: StorageLike | null): boolean {
  const store = storage === undefined ? deviceStorage() : storage;
  if (!store) return false;
  try {
    store.setItem(
      STORAGE_KEY,
      JSON.stringify({
        privateMovies: library.privateMovies.slice(0, MAX_SAVED),
        postedMovies: library.postedMovies.slice(0, MAX_SAVED),
      }),
    );
    return store.getItem(STORAGE_KEY) != null;
  } catch {
    // Full or blocked store: the movie just will not outlast the page.
    return false;
  }
}

/** Private shelf entries that were not also posted (so the gallery does not list them twice). */
export function privateOnly(library: MovieLibrary): readonly Movie[] {
  const posted = new Set(library.postedMovies.map((m) => m.id));
  return library.privateMovies.filter((m) => !posted.has(m.id));
}

/** Keep for yourself: lands on the private shelf (replaces an older copy with the same id). */
export function keepPrivate(library: MovieLibrary, movie: Movie): MovieLibrary {
  const saved: Movie = { ...movie, visibility: 'private' };
  const without = library.privateMovies.filter((m) => m.id !== saved.id);
  return {
    ...library,
    privateMovies: [saved, ...without].slice(0, MAX_SAVED),
  };
}

/**
 * Gives a saved movie a new name. A posted movie's posted copy stays as it went to the board,
 * because that is how the owner's own posts are found there (`shelveOwnPosts`).
 * shortcut: the posted name is back once 24 newer movies push the renamed copy out, keep names apart if that matters.
 */
export function renameMovie(library: MovieLibrary, id: string, title: string): MovieLibrary {
  const shelf = library.privateMovies.some((m) => m.id === id) ? 'privateMovies' : 'postedMovies';
  return { ...library, [shelf]: library[shelf].map((m) => (m.id === id ? setTitle(m, title) : m)) };
}

/** Post to the shared gallery on this device (and keep a private copy). */
export function postMovie(library: MovieLibrary, movie: Movie): MovieLibrary {
  const saved: Movie = { ...movie, visibility: 'posted' };
  const privateWithout = library.privateMovies.filter((m) => m.id !== saved.id);
  const postedWithout = library.postedMovies.filter((m) => m.id !== saved.id);
  return {
    privateMovies: [saved, ...privateWithout].slice(0, MAX_SAVED),
    postedMovies: [saved, ...postedWithout].slice(0, MAX_SAVED),
  };
}
