/**
 * Prison Escape — what the device remembers: the index of tactics, as the steps found so far and the
 * ways out that worked. One JSON value under `kane.prisonEscape.v1`; whatever is read back is checked.
 *
 * Called by: ./PrisonEscapeScene.ts
 * Tested by: ./escapeRules.test.ts
 */
import { loadJson, saveJson, type StorageLike } from '../../storage/deviceJsonStore';
import { TACTIC_IDS, TACTICS, type TacticId } from './escapeRules';

export const STORAGE_KEY = 'kane.prisonEscape.v1';

export interface Found {
  /** The steps of this tactic that have ever been done, as numbers from 0, in order. */
  steps: number[];
  escaped: boolean;
}
export type Index = Record<TacticId, Found>;

function clean(raw: unknown): Index {
  const all = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(
    TACTIC_IDS.map((id) => {
      const one = (all[id] && typeof all[id] === 'object' ? all[id] : {}) as Partial<Record<keyof Found, unknown>>;
      const stored = Array.isArray(one.steps) ? one.steps : [];
      return [id, { steps: Array.from({ length: TACTICS[id] }, (_, step) => step).filter((step) => stored.includes(step)), escaped: one.escaped === true }];
    }),
  ) as Index;
}

export function loadIndex(storage?: StorageLike | null): Index {
  return loadJson(STORAGE_KEY, () => clean(null), clean, storage);
}

/** Writes a step into the index and saves it. Returns whether the tactic is new, the step is new, or neither. */
export function findStep(index: Index, tactic: TacticId, step: number, storage?: StorageLike | null): 'tactic' | 'step' | null {
  const found = index[tactic];
  const last = step === TACTICS[tactic] - 1;
  if (found.steps.includes(step) && (!last || found.escaped)) return null;
  const fresh = found.steps.length === 0;
  found.steps = [...new Set([...found.steps, step])].sort((a, b) => a - b);
  if (last) found.escaped = true;
  saveJson(STORAGE_KEY, index, storage);
  return fresh ? 'tactic' : 'step';
}
