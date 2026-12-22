/**
 * Zombie Run — who comes in each wave. Wave 1 is green zombies only; every wave after it adds
 * the next kind from the Zombie Index until all of them are in, and the waves keep growing.
 *
 * Called by: ./zombieRules.ts, ./ZombieRunScene.ts
 * Tested by: ./zombieWaves.test.ts
 */
import { KINDS, KIND_IDS, type KindId } from './zombieKinds';

export interface Spawn {
  /** Seconds after the wave begins. */
  readonly at: number;
  readonly type: KindId;
  /** Where across the field, -1 to 1. */
  readonly x: number;
}

type Rng = () => number;

/** A boss comes every `BOSS_EVERY` waves, starting on wave `BOSS_WAVE`: a different one each time, in index order, then round again. */
export const BOSS_EVERY = 5;
export const BOSS_WAVE = BOSS_EVERY;
export const BOSS_IDS: readonly KindId[] = KIND_IDS.filter((id) => KINDS[id].boss);
const MAX_WAVE_SIZE = 46;

/** Every kind that can turn up in this wave. */
export function kindsInWave(wave: number): KindId[] {
  return KIND_IDS.slice(0, Math.max(1, Math.min(wave, KIND_IDS.length)));
}

/** The kind this wave introduces, or null once all of them are in. */
export function newKindInWave(wave: number): KindId | null {
  return wave >= 1 && wave <= KIND_IDS.length ? KIND_IDS[wave - 1] : null;
}

export function isBossWave(wave: number): boolean {
  return wave >= BOSS_WAVE && wave % BOSS_EVERY === 0;
}

/** The boss a boss wave sends. */
export function bossOfWave(wave: number): KindId {
  return BOSS_IDS[(wave / BOSS_EVERY - 1) % BOSS_IDS.length];
}

/** A boss grows: half its full health on wave 5, all of it on wave 10, and on up from there. */
export function bossGrowth(wave: number): number {
  return wave / (2 * BOSS_EVERY);
}

export function waveSize(wave: number): number {
  return Math.min(MAX_WAVE_SIZE, 4 + 2 * wave);
}

/** Seconds between arrivals, on average. */
export function waveGap(wave: number): number {
  return Math.max(0.85, 2.7 - 0.13 * wave);
}

/** Past the last new kind, zombies toughen instead: 8% more health a wave. */
export function waveToughness(wave: number): number {
  return 1 + 0.08 * Math.max(0, wave - KIND_IDS.length);
}

function pickWeighted(kinds: readonly KindId[], counts: ReadonlyMap<KindId, number>, rng: Rng): KindId {
  const open = kinds.filter((id) => KINDS[id].weight > 0 && (counts.get(id) ?? 0) < KINDS[id].cap);
  const total = open.reduce((sum, id) => sum + KINDS[id].weight, 0);
  let roll = rng() * total;
  for (const id of open) {
    roll -= KINDS[id].weight;
    if (roll < 0) return id;
  }
  return open[open.length - 1] ?? 'green';
}

/** The whole wave, in the order it arrives. The same `rng` gives the same wave. */
export function buildWave(wave: number, rng: Rng): Spawn[] {
  const kinds = kindsInWave(wave);
  const size = waveSize(wave);
  const counts = new Map<KindId, number>();
  const add = (list: KindId[], id: KindId): void => {
    list.push(id);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  };

  // The new kind's first few, so the wave that introduces a zombie is sure to show it.
  const fresh: KindId[] = [];
  const debut = newKindInWave(wave);
  if (debut) for (let i = 0; i < Math.min(KINDS[debut].debut, size); i++) add(fresh, debut);
  else if (isBossWave(wave)) add(fresh, bossOfWave(wave));

  const rest: KindId[] = [];
  while (fresh.length + rest.length < size) add(rest, pickWeighted(kinds, counts, rng));

  // Shuffle the ordinary ones, then drop the new kind in: its first near the front, the others spread out.
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const order = [...rest];
  fresh.forEach((id, index) => {
    // A boss comes in the middle. Any other new kind: its first is second in line, the rest spread out.
    const slot = KINDS[id].boss ? Math.round(order.length / 2) : Math.round((index / fresh.length) * size) + 1;
    order.splice(Math.min(order.length, slot), 0, id);
  });

  const gap = waveGap(wave);
  let at = 1;
  return order.map((type) => {
    const spawn: Spawn = { at, type, x: (rng() * 2 - 1) * 0.9 };
    at += gap * (0.65 + rng() * 0.7);
    return spawn;
  });
}
