/**
 * On the Run — the rules of the three-lane runner, as plain data with no Phaser.
 * The runner stays at z = 0 and everything else slides towards them. Obstacles come in rows
 * that always leave at least one lane open, or are a row of lasers that can be jumped, and
 * switching lanes is instant, so every row can be passed. The three getaways differ only in
 * the numbers in `MODES`.
 *
 * Called by: ./OnTheRunScene.ts, ../horror-hub/horrorChase.ts
 * Tested by: ./runRules.test.ts
 */

export const MODE_IDS = ['shop', 'electronics', 'jewels'] as const;
export type ModeId = (typeof MODE_IDS)[number];

export const POWER_IDS = ['shield', 'magnet', 'double'] as const;
export type PowerId = (typeof POWER_IDS)[number];

/**
 * `crate` must be dodged; `barrier` is low and can also be jumped. `cart` is a trolley that rolls
 * in from the lane beside it and must be dodged; `laser` crosses every lane and must be jumped.
 * `axe` swings between its own lane and the one beside it, is over its own as it reaches the
 * runner, and must be dodged.
 */
export type ItemKind = 'crate' | 'barrier' | 'cart' | 'axe' | 'laser' | 'loot' | PowerId;
const OBSTACLES: readonly ItemKind[] = ['crate', 'barrier', 'cart', 'axe', 'laser'];
const LOW: readonly ItemKind[] = ['barrier', 'laser'];
export const isObstacle = (item: { kind: ItemKind }): boolean => OBSTACLES.includes(item.kind);

export interface ModeSpec {
  readonly lives: number;
  /** Metres between rows of obstacles: smaller is busier. */
  readonly gap: number;
  /** Chance that a row blocks two lanes instead of one. */
  readonly twoBlocked: number;
  /** Chance that a row carries a power-up. */
  readonly power: number;
  /** Chance that a row is lasers across every lane, and that a row has a rolling trolley or a swinging axe in it. */
  readonly laser: number;
  readonly cart: number;
  readonly axe: number;
  /** Metres a second at the start, and the most it climbs to. */
  readonly speed: number;
  readonly maxSpeed: number;
}

export const MODES: Record<ModeId, ModeSpec> = {
  // The owner's order of speeds: Crown Jewels fastest, Electronics second, Shop slowest. The gap
  // grows with the speed so that rows never come too quickly to react to (see the pace test):
  // at the start they are 0.65 s apart in Shop, 0.42 s in Electronics and 0.4 s in Crown Jewels.
  shop: { lives: 3, gap: 30, twoBlocked: 0.3, power: 0.25, laser: 0.06, cart: 0.22, axe: 0.05, speed: 46, maxSpeed: 64 },
  electronics: { lives: 2, gap: 27, twoBlocked: 0.62, power: 0.13, laser: 0.12, cart: 0.32, axe: 0.12, speed: 64, maxSpeed: 88 },
  jewels: { lives: 1, gap: 27.7, twoBlocked: 0.97, power: 0.03, laser: 0.23, cart: 0.45, axe: 0.22, speed: 69, maxSpeed: 96 },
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
/** A trolley rolls from the lane it starts in to its own between these distances ahead, in metres. */
const ROLL_FROM_Z = 65;
const ROLL_TO_Z = 35;
/** An axe swings there and back once in this many metres. */
const AXE_SWING_Z = 60;
/** Things already passed are kept this far behind, so they slide off the screen instead of vanishing. */
const GONE_Z = -8;

export interface Item {
  kind: ItemKind;
  /** For a trolley, the lane it ends in: where it is when it reaches the runner. */
  lane: number;
  /** The lane a trolley starts in, or the other lane an axe swings over. */
  from?: number;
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

/** Where to draw it, in lanes: a trolley is on its way from the lane it started in, an axe is mid-swing. */
export function shownLane({ kind, lane, from, z }: Item): number {
  if (from === undefined) return lane;
  // The swing is tied to the distance, so the axe is always over its own lane as it reaches the runner.
  if (kind === 'axe') return (lane + from) / 2 + ((lane - from) / 2) * Math.cos((2 * Math.PI * Math.max(0, z)) / AXE_SWING_Z);
  return from + (lane - from) * Math.max(0, Math.min(1, (ROLL_FROM_Z - z) / (ROLL_FROM_Z - ROLL_TO_Z)));
}

/**
 * One row at `z`: lasers across every lane, or one or two blocked lanes with loot or a power-up
 * in the open ones. `lasers` false leaves the lasers out.
 */
export function makeRow(mode: ModeId, z: number, rng: () => number, lasers = true): Item[] {
  const spec = MODES[mode];
  if (rng() < spec.laser && lasers) return Array.from({ length: LANES }, (_, lane): Item => ({ kind: 'laser', lane, z, passed: false }));
  const pick = Math.floor(rng() * LANES);
  // With two blocked, `pick` is the open lane; with one, it is the blocked lane.
  const two = rng() < spec.twoBlocked;
  const blocked = (lane: number): boolean => (lane === pick) !== two;
  const items: Item[] = [];
  let power = rng() < spec.power;
  for (let lane = 0; lane < LANES; lane++) {
    if (blocked(lane)) {
      items.push({ kind: rng() < BARRIER_SHARE ? 'barrier' : 'crate', lane, z, passed: false });
    } else if (power) {
      power = false;
      items.push({ kind: POWER_IDS[Math.floor(rng() * POWER_IDS.length)], lane, z, passed: false });
    } else if (rng() < LOOT_CHANCE) {
      // A short trail, pointing at the way through.
      for (let i = 0; i < 3; i++) items.push({ kind: 'loot', lane, z: z + i * 3, passed: false });
    }
  }
  const mover = rng();
  if (mover < spec.cart + spec.axe) {
    // One obstacle becomes a trolley or an axe that starts over an open lane beside it, so it never passes through another.
    const rolls = items.flatMap((item) =>
      isObstacle(item) ? [item.lane - 1, item.lane + 1].filter((from) => from >= 0 && from < LANES && !blocked(from)).map((from) => ({ item, from })) : [],
    );
    const { item, from } = rolls[Math.floor(rng() * rolls.length)];
    item.kind = mover < spec.cart ? 'cart' : 'axe';
    item.from = from;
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
  } else if (isObstacle(item)) {
    if (!here || run.safe > 0 || (LOW.includes(item.kind) && run.jump > 0)) return;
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
    else if (item.kind === 'magnet' || item.kind === 'double') run[item.kind] = POWER_TIME;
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
    // Never two rows of lasers running: one jump could not be timed for both at every speed.
    const afterLasers = run.items.some((item) => item.kind === 'laser' && item.z > SPAWN_Z - spec.gap * 1.5);
    run.items.push(...makeRow(run.mode, SPAWN_Z, rng, !afterLasers));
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
