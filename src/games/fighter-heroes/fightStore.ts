/**
 * Fighter Heroes — what the device remembers: the points won so far, which unlock Kung-Fu. One JSON
 * value under `kane.fighterHeroes.v1`; whatever is read back is checked.
 *
 * Called by: ./FighterHeroesScene.ts
 * Tested by: ./fightRules.test.ts
 */
import { loadJson, saveJson, type StorageLike } from '../../storage/deviceJsonStore';

export const STORAGE_KEY = 'kane.fighterHeroes.v1';

function clean(raw: unknown): number {
  const n = raw && typeof raw === 'object' ? (raw as { points?: unknown }).points : 0;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function loadPoints(storage?: StorageLike | null): number {
  return loadJson(STORAGE_KEY, () => 0, clean, storage);
}

export function savePoints(points: number, storage?: StorageLike | null): void {
  saveJson(STORAGE_KEY, { points }, storage);
}
