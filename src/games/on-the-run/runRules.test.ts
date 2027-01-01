import { describe, expect, it } from 'vitest';
import {
  LANES,
  LOOT_POINTS,
  MODES,
  MODE_IDS,
  POWER_IDS,
  SPAWN_Z,
  createRun,
  isObstacle,
  jump,
  makeRow,
  moveLane,
  scoreOf,
  shownLane,
  stepRun,
  type Item,
  type ItemKind,
  type ModeId,
  type Run,
} from './runRules';
import { STORAGE_KEY, loadBests, saveBests } from './runStore';

/** A repeatable stand-in for Math.random. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

const isPower = (item: Item): boolean => (POWER_IDS as readonly string[]).includes(item.kind);

function rows(mode: ModeId, n: number): Item[][] {
  const rng = seeded(7);
  return Array.from({ length: n }, () => makeRow(mode, 90, rng));
}

/** A run with one thing about to reach the runner; nothing new spawns during the step. */
function facing(mode: ModeId, kind: ItemKind, lane = 1): Run {
  const run = createRun(mode);
  run.nextRow = 1000;
  run.items.push({ kind, lane, z: 0.1, passed: false });
  return run;
}
const step = (run: Run) => stepRun(run, 1 / 60, seeded(1));

describe('On the Run modes', () => {
  it('gives 3, 2 and 1 lives', () => {
    expect(MODE_IDS.map((id) => MODES[id].lives)).toEqual([3, 2, 1]);
  });

  it('gets busier and stingier from Shop to Crown Jewels', () => {
    // Counted for each second of running at the starting speed: that is what the player meets.
    const perSecond = MODE_IDS.map((id) => {
      const made = rows(id, 2000);
      const count = (test: (item: Item) => boolean) => made.flat().filter(test).length / ((2000 * MODES[id].gap) / MODES[id].speed);
      return { obstacles: count(isObstacle), powers: count(isPower) };
    });
    expect(perSecond[0].obstacles).toBeLessThan(perSecond[1].obstacles);
    expect(perSecond[1].obstacles).toBeLessThan(perSecond[2].obstacles);
    expect(perSecond[0].powers).toBeGreaterThan(perSecond[1].powers);
    expect(perSecond[1].powers).toBeGreaterThan(perSecond[2].powers);
    // "A truckload" and "very few": Crown Jewels against Shop.
    expect(perSecond[2].obstacles).toBeGreaterThan(perSecond[0].obstacles * 2.5);
    expect(perSecond[2].powers).toBeLessThan(perSecond[0].powers / 3);
  });

  it('runs fastest in Crown Jewels, then Electronics, and slowest in Shop', () => {
    for (const key of ['speed', 'maxSpeed'] as const) {
      const [shop, electronics, jewels] = MODE_IDS.map((id) => MODES[id][key]);
      expect(shop).toBeLessThan(electronics);
      expect(electronics).toBeLessThan(jewels);
    }
  });

  it('keeps every getaway playable: rows come into sight early and far enough apart to react to', () => {
    for (const id of MODE_IDS) {
      const { gap, speed } = MODES[id];
      expect(SPAWN_Z / speed).toBeGreaterThan(1.3);
      expect(gap / speed).toBeGreaterThanOrEqual(0.4);
    }
  });

  it('always leaves a lane open, unless the row is lasers to jump', () => {
    for (const id of MODE_IDS) {
      for (const row of rows(id, 500)) {
        const blocked = new Set(row.filter(isObstacle).map((item) => item.lane));
        expect(blocked.size).toBeGreaterThan(0);
        if (row[0].kind === 'laser') expect(row.map((item) => `${item.kind}${item.lane}`)).toEqual(['laser0', 'laser1', 'laser2']);
        else expect(blocked.size).toBeLessThan(LANES);
      }
    }
  });

  it('has more lasers, trolleys and axes the harder the getaway', () => {
    const counts = MODE_IDS.map((id) => {
      const made = rows(id, 2000);
      const of = (kind: ItemKind): number => made.flat().filter((item) => item.kind === kind).length;
      return { lasers: made.filter((row) => row[0].kind === 'laser').length, carts: of('cart'), axes: of('axe') };
    });
    for (const key of ['lasers', 'carts', 'axes'] as const) {
      expect(counts[0][key]).toBeGreaterThan(0);
      expect(counts[0][key]).toBeLessThan(counts[1][key]);
      expect(counts[1][key]).toBeLessThan(counts[2][key]);
    }
  });

  it('moves a trolley or an axe over an open lane beside its own, at most one a row', () => {
    for (const id of MODE_IDS) {
      for (const row of rows(id, 500)) {
        const movers = row.filter((item) => item.kind === 'cart' || item.kind === 'axe');
        expect(movers.length).toBeLessThanOrEqual(1);
        for (const mover of movers) {
          const { from, lane } = mover;
          expect(Math.abs(from! - lane)).toBe(1);
          expect(row.some((item) => isObstacle(item) && item.lane === from)).toBe(false);
          const at = (z: number): number => shownLane({ ...mover, z });
          if (mover.kind === 'cart') {
            // Far away it is still in the lane it started in; near the runner it is in its own.
            expect(at(SPAWN_Z)).toBe(from);
            expect(at(50)).toBeCloseTo((from! + lane) / 2);
            expect(at(20)).toBe(lane);
          } else {
            // There and back, never outside its two lanes, and over its own lane as it reaches the runner.
            expect(at(SPAWN_Z)).toBeCloseTo(from!);
            expect(at(60)).toBeCloseTo(lane);
            expect(at(30)).toBeCloseTo(from!);
            expect(at(0)).toBe(lane);
            expect(at(-5)).toBe(lane);
            for (let z = 0; z <= SPAWN_Z; z += 3) {
              expect(at(z)).toBeGreaterThanOrEqual(Math.min(from!, lane) - 1e-9);
              expect(at(z)).toBeLessThanOrEqual(Math.max(from!, lane) + 1e-9);
            }
          }
        }
      }
    }
  });

  it('never sends two rows of lasers running', () => {
    const run = createRun('jewels');
    run.lives = 1e9;
    const rng = seeded(11);
    let lasers = 0;
    for (let i = 0; i < 60 * 120; i++) {
      stepRun(run, 1 / 60, rng);
      const rowsAhead = [...new Set(run.items.filter((item) => item.z > 0 && isObstacle(item)).map((item) => Math.round(item.z * 10)))].sort((a, b) => a - b);
      const isLaser = (z10: number): boolean => run.items.some((item) => item.kind === 'laser' && Math.round(item.z * 10) === z10);
      rowsAhead.forEach((z10, at) => {
        if (at > 0 && isLaser(z10)) expect(isLaser(rowsAhead[at - 1])).toBe(false);
      });
      lasers += run.items.filter((item) => item.kind === 'laser' && item.z > SPAWN_Z - 2).length;
    }
    expect(lasers).toBeGreaterThan(0);
  });
});

describe('On the Run rules', () => {
  it('a crate costs a life, and the last life ends the run', () => {
    const shop = facing('shop', 'crate');
    expect(step(shop)).toEqual(['hit']);
    expect(shop.lives).toBe(2);
    expect(shop.over).toBe(false);

    const jewels = facing('jewels', 'crate');
    expect(step(jewels)).toEqual(['over']);
    expect(jewels.over).toBe(true);
    expect(step(jewels)).toEqual([]);
  });

  it('a crate in another lane is no trouble', () => {
    const run = facing('jewels', 'crate', 0);
    expect(step(run)).toEqual([]);
    expect(run.lives).toBe(1);
  });

  it('a barrier can be jumped, a crate cannot', () => {
    const barrier = facing('jewels', 'barrier');
    expect(jump(barrier)).toBe(true);
    expect(jump(barrier)).toBe(false);
    expect(step(barrier)).toEqual([]);

    const crate = facing('jewels', 'crate');
    jump(crate);
    expect(step(crate)).toEqual(['over']);
  });

  it('an axe must be dodged', () => {
    const axe = facing('jewels', 'axe');
    jump(axe);
    expect(step(axe)).toEqual(['over']);
    expect(step(facing('jewels', 'axe', 0))).toEqual([]);
  });

  it('a laser must be jumped, and a trolley must be dodged', () => {
    const laser = facing('jewels', 'laser');
    jump(laser);
    expect(step(laser)).toEqual([]);
    expect(step(facing('jewels', 'laser'))).toEqual(['over']);

    const cart = facing('jewels', 'cart');
    jump(cart);
    expect(step(cart)).toEqual(['over']);
    expect(step(facing('jewels', 'cart', 0))).toEqual([]);
  });

  it('a shield takes one knock', () => {
    const run = facing('jewels', 'shield');
    expect(step(run)).toEqual(['power']);
    run.items.push({ kind: 'crate', lane: 1, z: 0.1, passed: false });
    expect(step(run)).toEqual(['shield']);
    expect(run.lives).toBe(1);
    expect(run.shield).toBe(false);
  });

  it('the magnet pulls loot from other lanes and double doubles it', () => {
    const plain = facing('shop', 'loot', 0);
    step(plain);
    expect(plain.loot).toBe(0);

    const run = facing('shop', 'loot', 0);
    run.magnet = 5;
    run.double = 5;
    expect(step(run)).toEqual(['loot']);
    expect(run.bonus).toBe(LOOT_POINTS * 2);
    expect(scoreOf(run)).toBe(LOOT_POINTS * 2 + Math.floor(run.dist));
  });

  it('stays inside the three lanes', () => {
    const run = createRun('shop');
    moveLane(run, -1);
    moveLane(run, -1);
    expect(run.lane).toBe(0);
    for (let i = 0; i < 4; i++) moveLane(run, 1);
    expect(run.lane).toBe(LANES - 1);
  });

  it('speeds up to the mode limit and keeps the road stocked', () => {
    const run = createRun('electronics');
    run.lives = 1e9;
    const rng = seeded(3);
    run.speed = MODES.electronics.maxSpeed - 1;
    for (let i = 0; i < 60 * 20; i++) stepRun(run, 1 / 60, rng);
    expect(run.speed).toBe(MODES.electronics.maxSpeed);
    expect(run.items.length).toBeGreaterThan(3);
    expect(run.items.length).toBeLessThan(80);
  });
});

describe('On the Run store', () => {
  it('keeps bests and ignores rubbish', () => {
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    expect(loadBests(storage)).toEqual({ shop: 0, electronics: 0, jewels: 0 });
    saveBests({ shop: 120, electronics: 0, jewels: 45 }, storage);
    expect(loadBests(storage)).toEqual({ shop: 120, electronics: 0, jewels: 45 });
    data.set(STORAGE_KEY, '{"shop":"lots","jewels":-4,"electronics":12.9}');
    expect(loadBests(storage)).toEqual({ shop: 0, electronics: 12, jewels: 0 });
  });
});
