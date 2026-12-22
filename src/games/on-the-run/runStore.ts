/**
 * On the Run — what the device remembers: the best score in each getaway. One JSON value under
 * `kane.onTheRun.v1`; whatever is read back is checked, so a hand-edited value cannot break the game.
 *
 * Called by: ./OnTheRunScene.ts
 * Tested by: ./runRules.test.ts
 */
import { loadJson, saveJson, type StorageLike } from '../../storage/deviceJsonStore';
import { MODE_IDS, type ModeId } from './runRules';

export const STORAGE_KEY = 'kane.onTheRun.v1';

export type Bests = Record<ModeId, number>;

function clean(raw: unknown): Bests {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(
    MODE_IDS.map((id) => {
      const n = r[id];
      return [id, typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0];
    }),
  ) as Bests;
}

export function loadBests(storage?: StorageLike | null): Bests {
  return loadJson(STORAGE_KEY, () => clean(null), clean, storage);
}

export function saveBests(bests: Bests, storage?: StorageLike | null): void {
  saveJson(STORAGE_KEY, bests, storage);
}
