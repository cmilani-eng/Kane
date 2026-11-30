/**
 * Ragdoll Physics — saved progress (stars, unlocked objects, finished goals, sound on or off) in
 * localStorage. Stored as one JSON value under `kane.ragdollPhysics.v1`, like the other Kane
 * prefs; everything read back is checked, so a hand-edited or older value can never break the game.
 *
 * Called by: RagdollPhysicsScene.ts
 * Tested by: ragdollStore.test.ts
 */
import { loadJson, saveJson, type StorageLike } from '../../storage/deviceJsonStore';
import { GOAL_IDS, ITEM_IDS, PRICES, emptyProgress, type Progress } from './ragdollRules';

export const STORAGE_KEY = 'kane.ragdollPhysics.v1';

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

export function loadProgress(storage?: StorageLike | null): Progress {
  return loadJson(STORAGE_KEY, emptyProgress, clean, storage);
}

export function saveProgress(progress: Progress, storage?: StorageLike | null): void {
  saveJson(STORAGE_KEY, progress, storage);
}
