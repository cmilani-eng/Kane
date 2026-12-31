/**
 * Fighter Heroes — what the device remembers: the points won and not yet spent, and the fighters
 * bought with them. One JSON value under `kane.fighterHeroes.v1`; whatever is read back is checked.
 *
 * Called by: ./FighterHeroesScene.ts
 * Tested by: ./fightRules.test.ts
 */
import { loadJson, saveJson, type StorageLike } from '../../storage/deviceJsonStore';
import { FIGHTER_IDS, priceOf, type Progress } from './fightRules';

export const STORAGE_KEY = 'kane.fighterHeroes.v1';

function clean(raw: unknown): Progress {
  const { points: n, bought } = (raw && typeof raw === 'object' ? raw : {}) as { points?: unknown; bought?: unknown };
  return {
    points: typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0,
    bought: Array.isArray(bought) ? FIGHTER_IDS.filter((id) => priceOf(id) > 0 && bought.includes(id)) : [],
  };
}

export function loadProgress(storage?: StorageLike | null): Progress {
  return loadJson(STORAGE_KEY, () => clean(null), clean, storage);
}

export function saveProgress(progress: Progress, storage?: StorageLike | null): void {
  saveJson(STORAGE_KEY, progress, storage);
}
