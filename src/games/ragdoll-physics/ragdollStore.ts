/**
 * Ragdoll Physics — saved progress (stars, unlocked objects, finished goals, sound on or off) in
 * localStorage. Stored as one JSON value under `kane.ragdollPhysics.v1`, like the other Kane
 * prefs; everything read back is checked, so a hand-edited or older value can never break the game.
 *
 * Called by: RagdollPhysicsScene.ts
 * Tested by: ragdollStore.test.ts
 */
import { GOAL_IDS, ITEM_IDS, PRICES, emptyProgress, type Progress } from './ragdollRules';

export const STORAGE_KEY = 'kane.ragdollPhysics.v1';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function deviceStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const wholeNumber = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.min(Math.floor(value), Number.MAX_SAFE_INTEGER)
    : 0;

function clean(raw: unknown): Progress {
  if (!raw || typeof raw !== 'object') return emptyProgress();
  const saved = raw as Record<string, unknown>;
  const listed = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  const unlocked = listed(saved.unlocked);
  const goals = listed(saved.goals);
  const stars = wholeNumber(saved.stars);
  return {
    stars,
    total: Math.max(stars, wholeNumber(saved.total)),
    unlocked: ITEM_IDS.filter((id) => PRICES[id] > 0 && unlocked.includes(id)),
    goals: GOAL_IDS.filter((id) => goals.includes(id)),
    sound: saved.sound !== false,
  };
}

export function loadProgress(storage: StorageLike | null = deviceStorage()): Progress {
  if (!storage) return emptyProgress();
  try {
    const text = storage.getItem(STORAGE_KEY);
    return text ? clean(JSON.parse(text)) : emptyProgress();
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(progress: Progress, storage: StorageLike | null = deviceStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // A full or blocked store: progress just will not outlast the page.
  }
}
