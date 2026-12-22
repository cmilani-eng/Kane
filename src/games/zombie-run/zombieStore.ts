/**
 * Zombie Run — what the device remembers: the furthest wave and best score, which kinds of
 * zombie have been met (they fill in the Zombie Index and join the practice range) and how many
 * of each have been popped. One JSON value under `kane.zombieRun.v1`; everything read back is
 * checked, so an older or hand-edited value can never break the game.
 *
 * Called by: ./ZombieRunScene.ts
 * Tested by: ./zombieStore.test.ts
 */
import { loadJson, saveJson, type StorageLike } from '../../storage/deviceJsonStore';
import { KIND_IDS, isKindId, type KindId } from './zombieKinds';

export const STORAGE_KEY = 'kane.zombieRun.v1';
const MAX_COUNT = 9_999_999;

export interface Progress {
  bestWave: number;
  bestScore: number;
  /** Kinds met, in index order. The first kind is known from the start. */
  seen: KindId[];
  popped: Partial<Record<KindId, number>>;
  /** Longest run of hits without a miss on the practice range. */
  practiceStreak: number;
}

export function emptyProgress(): Progress {
  return { bestWave: 0, bestScore: 0, seen: [KIND_IDS[0]], popped: {}, practiceStreak: 0 };
}

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.min(MAX_COUNT, Math.floor(value)) : 0;

function clean(raw: unknown): Progress {
  if (!raw || typeof raw !== 'object') return emptyProgress();
  const r = raw as Record<string, unknown>;
  const seen = new Set<KindId>([KIND_IDS[0]]);
  if (Array.isArray(r.seen)) for (const kind of r.seen) if (isKindId(kind)) seen.add(kind);
  const popped: Partial<Record<KindId, number>> = {};
  if (r.popped && typeof r.popped === 'object') {
    for (const kind of KIND_IDS) {
      const n = count((r.popped as Record<string, unknown>)[kind]);
      if (n > 0) popped[kind] = n;
    }
  }
  return {
    bestWave: count(r.bestWave),
    bestScore: count(r.bestScore),
    seen: KIND_IDS.filter((kind) => seen.has(kind)),
    popped,
    practiceStreak: count(r.practiceStreak),
  };
}

export function loadProgress(storage?: StorageLike | null): Progress {
  return loadJson(STORAGE_KEY, emptyProgress, clean, storage);
}

export function saveProgress(progress: Progress, storage?: StorageLike | null): void {
  saveJson(STORAGE_KEY, progress, storage);
}

/** Add newly met kinds. Returns the same object when there is nothing new, so the caller can skip a save. */
export function meetKinds(progress: Progress, kinds: readonly KindId[]): Progress {
  if (kinds.every((kind) => progress.seen.includes(kind))) return progress;
  return { ...progress, seen: KIND_IDS.filter((kind) => progress.seen.includes(kind) || kinds.includes(kind)) };
}

export interface RunResult {
  readonly mode: 'waves' | 'practice';
  /** The wave the run ended in. */
  readonly wave: number;
  readonly score: number;
  readonly seen: readonly KindId[];
  readonly popped: Readonly<Partial<Record<KindId, number>>>;
  readonly bestStreak: number;
}

/** Bank a run, finished or left early. Practice counts for the streak only: its zombies are cardboard. */
export function bankRun(progress: Progress, result: RunResult): Progress {
  if (result.mode === 'practice') {
    return { ...progress, practiceStreak: Math.max(progress.practiceStreak, count(result.bestStreak)) };
  }
  const popped = { ...progress.popped };
  for (const kind of KIND_IDS) {
    const n = count(result.popped[kind]);
    if (n > 0) popped[kind] = Math.min(MAX_COUNT, (popped[kind] ?? 0) + n);
  }
  return {
    ...meetKinds(progress, result.seen),
    bestWave: Math.max(progress.bestWave, count(result.wave)),
    bestScore: Math.max(progress.bestScore, count(result.score)),
    popped,
  };
}
