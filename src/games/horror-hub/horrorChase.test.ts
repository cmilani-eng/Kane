import { describe, expect, it } from 'vitest';
import { jump, moveLane } from '../on-the-run/runRules';
import { along, createChase, CUT, DOOR_IN, inScene, skipScene, stepChase, type Chase, type ChaseEvent } from './horrorChase';

const DT = 1 / 60;

function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

/** Runs it to the end, and lets `play` steer before each step. */
function runOn(chase: Chase, play: (chase: Chase) => void, seed = 7): ChaseEvent[] {
  const random = seeded(seed);
  const events: ChaseEvent[] = [];
  for (let t = 0; t < 120 && chase.outcome === 'running'; t += DT) {
    play(chase);
    events.push(...stepChase(chase, DT, random));
  }
  return events;
}

/** A player who sees what is coming: over it if it is low, or into the lane with nothing in it. */
function careful({ run }: Chase): void {
  const next = run.items.filter((item) => !item.passed && item.z < 12);
  const here = next.find((item) => item.lane === run.lane);
  if (!here) return;
  if (here.kind === 'barrier') {
    if (here.z < 6) jump(run);
    return;
  }
  const free = [0, 1, 2].find((lane) => !next.some((item) => item.lane === lane))!;
  moveLane(run, free < run.lane ? -1 : 1);
}

describe('the chase after ???', () => {
  it('tells its scene in order, with them far away until they come for you', () => {
    const chase = createChase();
    const events: ChaseEvent[] = [];
    while (inScene(chase)) {
      if (chase.time < CUT.charge) expect(chase.behind).toBeGreaterThan(10);
      events.push(...stepChase(chase, DT));
    }
    expect(events).toEqual(['whisper', 'turn', 'charge', 'run']);
    expect(chase.run.dist).toBe(0);
    expect(chase.behind).toBeLessThan(5);
  });

  it('can skip the scene, and starts in the same place without it', () => {
    const [skipped, again] = [createChase(), createChase(true)];
    skipScene(skipped);
    expect(stepChase(skipped, DT)).toEqual(['run']);
    expect(inScene(again)).toBe(false);
    expect(along(skipped)).toBeCloseTo(along(again));
    expect(skipped.behind).toBeCloseTo(again.behind, 1);
  });

  it('can be won without a scratch by a player who looks where they are going', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const chase = createChase(true);
      expect(runOn(chase, careful, seed)).toEqual(['out']);
      expect(along(chase)).toBeCloseTo(DOOR_IN, 0);
      expect(chase.time - CUT.run).toBeGreaterThan(30);
      expect(chase.time - CUT.run).toBeLessThan(60);
    }
  });

  it('lets you stumble twice, and brings them nearer each time', () => {
    const chase = createChase(true);
    const near: number[] = [];
    const events = runOn(chase, ({ behind, run }) => (near[run.lives] = behind));
    expect(events).toEqual(['hit', 'hit', 'caught']);
    expect(near[3]).toBeGreaterThan(near[2]!);
    expect(near[2]).toBeGreaterThan(near[1]!);
    expect(stepChase(chase, DT)).toEqual([]);
  });

  it('has only things to dodge in it, and nothing in front of the door', () => {
    const chase = createChase(true);
    runOn(chase, (now) => {
      careful(now);
      for (const { kind } of now.run.items) expect(['crate', 'barrier']).toContain(kind);
    });
    expect(chase.run.items.filter((item) => !item.passed)).toEqual([]);
  });
});
