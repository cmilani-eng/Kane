/**
 * Zombie Run — who comes in each wave. Wave 1 is green zombies only; every wave after it adds
 * the next normal kind from the Zombie Index until all of them are in, and the waves keep growing.
 * On top of that, every wave has an even chance of one special zombie.
 *
 * Called by: ./zombieRules.ts, ./ZombieRunScene.ts
 * Tested by: ./zombieWaves.test.ts
 */
import { BOSS_EVERY, BOSS_IDS, KINDS, KIND_IDS, NORMAL_IDS, SPECIAL_IDS, type KindId } from './zombieKinds';

export { BOSS_EVERY, BOSS_IDS };

export interface Spawn {
  /** Seconds after the wave begins. */
  readonly at: number;
  readonly type: KindId;
  /** Where across the field, -1 to 1. */
  readonly x: number;
}

type Rng = () => number;

/** A boss comes every `BOSS_EVERY` waves, starting on wave `BOSS_WAVE`: a different one each time, in index order, then round again. */
export const BOSS_WAVE = BOSS_EVERY;
/** The wave that brings in the last normal kind. Past it, zombies toughen instead. */
const LAST_NEW_WAVE = KINDS[NORMAL_IDS[NORMAL_IDS.length - 1]].wave;
const MAX_WAVE_SIZE = 46;
/** Every wave has this chance of one special zombie, on top of its usual line-up. */
export const SPECIAL_CHANCE = 0.5;

/** Every normal kind that can turn up in this wave. */
export function kindsInWave(wave: number): KindId[] {
  return NORMAL_IDS.filter((id) => KINDS[id].wave <= Math.max(1, wave));
}

/** The kind this wave introduces (a normal one, or a boss on its first visit), or null if none. */
export function newKindInWave(wave: number): KindId | null {
  return KIND_IDS.find((id) => !KINDS[id].special && KINDS[id].wave === wave) ?? null;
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

/** A special zombie comes at part strength in the first waves, so a knight does not end wave 1: full health from wave 6. */
export function specialGrowth(wave: number): number {
  return Math.min(1, (wave + 2) / 8);
}

export function waveSize(wave: number): number {
  return Math.min(MAX_WAVE_SIZE, 4 + 2 * wave);
}

/** Seconds between arrivals, on average. */
export function waveGap(wave: number): number {
  return Math.max(0.85, 2.7 - 0.13 * wave);
}

/** Past the last new normal kind, zombies toughen instead: 8% more health a wave. */
export function waveToughness(wave: number): number {
  return 1 + 0.08 * Math.max(0, wave - LAST_NEW_WAVE);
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
  const spawns = order.map((type) => {
    const spawn: Spawn = { at, type, x: (rng() * 2 - 1) * 0.9 };
    at += gap * (0.65 + rng() * 0.7);
    return spawn;
  });

  // Rolled last, so a wave's usual line-up is the same whether or not a special one joins it.
  if (rng() < SPECIAL_CHANCE) {
    const type = SPECIAL_IDS[Math.floor(rng() * SPECIAL_IDS.length)];
    // Half way through, between two arrivals: the nearest gap is never shorter than 0.65 of `gap`.
    const slot = Math.ceil(spawns.length / 2);
    spawns.splice(slot, 0, { at: spawns[slot - 1].at + gap / 2, type, x: (rng() * 2 - 1) * 0.9 });
  }
  return spawns;
}
