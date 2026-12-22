import { describe, expect, it } from 'vitest';
import {
  LANES,
  LOOT_POINTS,
  MODES,
  MODE_IDS,
  POWER_IDS,
  SPAWN_Z,
  createRun,
  jump,
  makeRow,
  moveLane,
  scoreOf,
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

const isObstacle = (item: Item): boolean => item.kind === 'crate' || item.kind === 'barrier';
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

  it('always leaves a lane open', () => {
    for (const id of MODE_IDS) {
      for (const row of rows(id, 500)) {
        const blocked = new Set(row.filter(isObstacle).map((item) => item.lane));
        expect(blocked.size).toBeGreaterThan(0);
        expect(blocked.size).toBeLessThan(LANES);
      }
    }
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
