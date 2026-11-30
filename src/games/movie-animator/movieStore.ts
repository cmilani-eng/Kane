/**
 * Movie Animator — private shelf and posted gallery in localStorage.
 * One JSON blob under `kane.movieAnimator.v1`. Everything read back is checked.
 *
 * Called by: MovieAnimatorScene.ts
 * Tested by: movieStore.test.ts
 */
import {
  BODY_TYPES,
  MOVIE_DURATION,
  OBJECT_KINDS,
  POSES,
  SCENE_IDS,
  STICK_COLORS,
  type Actor,
  type Keyframe,
  type Movie,
  type MovieMode,
  type MovieVisibility,
  type PoseId,
  type SceneId,
} from './movieRules';

export const STORAGE_KEY = 'kane.movieAnimator.v1';

export interface MovieLibrary {
  readonly privateMovies: readonly Movie[];
  readonly postedMovies: readonly Movie[];
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function deviceStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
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

function cleanKeyframe(raw: unknown): Keyframe | null {
  if (!raw || typeof raw !== 'object') return null;
  const k = raw as Record<string, unknown>;
  const t = whole(k.t);
  const x = whole(k.x, 0.5);
  const y = whole(k.y, 0.7);
  if (t < 0 || x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { t, x, y, pose: cleanPose(k.pose) };
}

function cleanActor(raw: unknown, mode: MovieMode): Actor | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const id = typeof a.id === 'string' && a.id ? a.id.slice(0, 32) : null;
  const kind = a.kind === 'character' || a.kind === 'object' ? a.kind : null;
  if (!id || !kind) return null;
  let variant = typeof a.variant === 'string' ? a.variant : '';
  if (kind === 'character') {
    if (mode === '2d') {
      if (!(STICK_COLORS as readonly string[]).includes(variant)) variant = 'ink';
    } else if (!(BODY_TYPES as readonly string[]).includes(variant)) {
      variant = 'normal';
    }
  } else if (!(OBJECT_KINDS as readonly string[]).includes(variant)) {
    variant = 'ball';
  }
  const keys = (Array.isArray(a.keys) ? a.keys : [])
    .map(cleanKeyframe)
    .filter((k): k is Keyframe => k !== null)
    .slice(0, 24);
  if (keys.length === 0) return null;
  return { id, kind, variant, keys };
}

function cleanMovie(raw: unknown): Movie | null {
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
  return {
    id,
    title: typeof m.title === 'string' ? m.title.trim().slice(0, 40) : '',
    mode,
    scene,
    duration: Math.max(1, Math.min(30, whole(m.duration, MOVIE_DURATION))),
    actors,
    visibility,
    createdAt: Math.max(0, whole(m.createdAt, Date.now())),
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

export function loadLibrary(storage: StorageLike | null = deviceStorage()): MovieLibrary {
  if (!storage) return emptyLibrary();
  try {
    const text = storage.getItem(STORAGE_KEY);
    return text ? cleanLibrary(JSON.parse(text)) : emptyLibrary();
  } catch {
    return emptyLibrary();
  }
}

/** Returns false when the store is missing or refused the write. */
export function saveLibrary(library: MovieLibrary, storage: StorageLike | null = deviceStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        privateMovies: library.privateMovies.slice(0, MAX_SAVED),
        postedMovies: library.postedMovies.slice(0, MAX_SAVED),
      }),
    );
    return storage.getItem(STORAGE_KEY) != null;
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
