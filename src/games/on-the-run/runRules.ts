/**
 * On the Run — the rules of the three-lane runner, as plain data with no Phaser.
 * The runner stays at z = 0 and everything else slides towards them. Obstacles come in rows
 * that always leave at least one lane open, and switching lanes is instant, so every row can
 * be passed. The three getaways differ only in the numbers in `MODES`.
 *
 * Called by: ./OnTheRunScene.ts, ../horror-hub/horrorChase.ts
 * Tested by: ./runRules.test.ts
 */

export const MODE_IDS = ['shop', 'electronics', 'jewels'] as const;
export type ModeId = (typeof MODE_IDS)[number];

export const POWER_IDS = ['shield', 'magnet', 'double'] as const;
export type PowerId = (typeof POWER_IDS)[number];

/** `crate` must be dodged; `barrier` is low and can also be jumped. */
export type ItemKind = 'crate' | 'barrier' | 'loot' | PowerId;

export interface ModeSpec {
  readonly lives: number;
  /** Metres between rows of obstacles: smaller is busier. */
  readonly gap: number;
  /** Chance that a row blocks two lanes instead of one. */
  readonly twoBlocked: number;
  /** Chance that a row carries a power-up. */
  readonly power: number;
  /** Metres a second at the start, and the most it climbs to. */
  readonly speed: number;
  readonly maxSpeed: number;
}

export const MODES: Record<ModeId, ModeSpec> = {
  // The owner's order of speeds: Crown Jewels fastest, Electronics second, Shop slowest. The gap
  // grows with the speed so that rows never come too quickly to react to (see the pace test):
  // at the start they are 0.75 s apart in Shop, 0.5 s in Electronics and 0.4 s in Crown Jewels.
  shop: { lives: 3, gap: 30, twoBlocked: 0.28, power: 0.25, speed: 40, maxSpeed: 58 },
  electronics: { lives: 2, gap: 27, twoBlocked: 0.58, power: 0.13, speed: 54, maxSpeed: 78 },
  jewels: { lives: 1, gap: 27.5, twoBlocked: 0.97, power: 0.03, speed: 68, maxSpeed: 90 },
};

export const LANES = 3;
/** How far ahead new rows appear, in metres. */
export const SPAWN_Z = 90;
/** Seconds in the air. */
export const JUMP_TIME = 0.55;
export const POWER_TIME = 8;
export const LOOT_POINTS = 10;
const ACCEL = 0.12;
const BARRIER_SHARE = 0.35;
const LOOT_CHANCE = 0.6;
/** Seconds nothing can hurt the runner after a knock. */
const SAFE_TIME = 1.5;
/** Things already passed are kept this far behind, so they slide off the screen instead of vanishing. */
const GONE_Z = -8;

export interface Item {
  kind: ItemKind;
  lane: number;
  /** Metres ahead of the runner. */
  z: number;
  /** True once it has reached the runner and been dealt with. */
  passed: boolean;
}

export interface Run {
  mode: ModeId;
  lives: number;
  lane: number;
  /** Seconds of the jump left; 0 on the ground. */
  jump: number;
  speed: number;
  dist: number;
  loot: number;
  /** Points from loot, on top of the metres run. */
  bonus: number;
  items: Item[];
  /** Metres until the next row appears. */
  nextRow: number;
  shield: boolean;
  /** Seconds left of each timed power-up. */
  magnet: number;
  double: number;
  safe: number;
  over: boolean;
}

export type RunEvent = 'loot' | 'power' | 'shield' | 'hit' | 'over';

export function createRun(mode: ModeId): Run {
  return {
    mode,
    lives: MODES[mode].lives,
    lane: 1,
    jump: 0,
    speed: MODES[mode].speed,
    dist: 0,
    loot: 0,
    bonus: 0,
    items: [],
    nextRow: 0,
    shield: false,
    magnet: 0,
    double: 0,
    safe: 0,
    over: false,
  };
}

export const scoreOf = (run: Run): number => Math.floor(run.dist) + run.bonus;

export function moveLane(run: Run, dir: -1 | 1): void {
  run.lane = Math.max(0, Math.min(LANES - 1, run.lane + dir));
}

export function jump(run: Run): boolean {
  if (run.jump > 0 || run.over) return false;
  run.jump = JUMP_TIME;
  return true;
}

/** One row at `z`: one or two blocked lanes, and loot or a power-up in the open ones. */
export function makeRow(mode: ModeId, z: number, rng: () => number): Item[] {
  const spec = MODES[mode];
  const pick = Math.floor(rng() * LANES);
  // With two blocked, `pick` is the open lane; with one, it is the blocked lane.
  const two = rng() < spec.twoBlocked;
  const items: Item[] = [];
  let power = rng() < spec.power;
  for (let lane = 0; lane < LANES; lane++) {
    if ((lane === pick) !== two) {
      items.push({ kind: rng() < BARRIER_SHARE ? 'barrier' : 'crate', lane, z, passed: false });
    } else if (power) {
      power = false;
      items.push({ kind: POWER_IDS[Math.floor(rng() * POWER_IDS.length)], lane, z, passed: false });
    } else if (rng() < LOOT_CHANCE) {
      // A short trail, pointing at the way through.
      for (let i = 0; i < 3; i++) items.push({ kind: 'loot', lane, z: z + i * 3, passed: false });
    }
  }
  return items;
}

function reach(run: Run, item: Item, events: RunEvent[]): void {
  const here = item.lane === run.lane;
  if (item.kind === 'loot') {
    if (!here && run.magnet <= 0) return;
    run.loot++;
    run.bonus += run.double > 0 ? LOOT_POINTS * 2 : LOOT_POINTS;
    events.push('loot');
  } else if (item.kind === 'crate' || item.kind === 'barrier') {
    if (!here || run.safe > 0 || (item.kind === 'barrier' && run.jump > 0)) return;
    run.safe = SAFE_TIME;
    if (run.shield) {
      run.shield = false;
      events.push('shield');
    } else if (--run.lives <= 0) {
      run.over = true;
      events.push('over');
    } else {
      events.push('hit');
    }
  } else if (here) {
    if (item.kind === 'shield') run.shield = true;
    else run[item.kind] = POWER_TIME;
    events.push('power');
  } else {
    return;
  }
  // Taken or hit: nothing left to draw.
  item.z = GONE_Z - 1;
}

/** Move the run on by `dt` seconds. */
export function stepRun(run: Run, dt: number, rng: () => number): RunEvent[] {
  const events: RunEvent[] = [];
  if (run.over) return events;
  const spec = MODES[run.mode];
  run.speed = Math.min(spec.maxSpeed, run.speed + ACCEL * dt);
  const moved = run.speed * dt;
  run.dist += moved;
  for (const key of ['jump', 'magnet', 'double', 'safe'] as const) run[key] = Math.max(0, run[key] - dt);

  run.nextRow -= moved;
  if (run.nextRow <= 0) {
    run.items.push(...makeRow(run.mode, SPAWN_Z, rng));
    run.nextRow += spec.gap;
  }

  for (const item of run.items) {
    item.z -= moved;
    if (item.z <= 0 && !item.passed) {
      item.passed = true;
      reach(run, item, events);
      if (run.over) break;
    }
  }
  run.items = run.items.filter((item) => item.z > GONE_Z);
  return events;
}
