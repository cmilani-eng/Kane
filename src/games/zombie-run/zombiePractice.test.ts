import { describe, expect, it } from 'vitest';
import { seeded } from './zombieBot.testkit';
import { boardOf, figureOf } from './zombieField';
import { FENCE_MAX, accuracy, createRun, shoot, stepRun, type Run } from './zombieRules';

const STEP = 1 / 60;

function practice(seed = 5, kinds: Parameters<typeof createRun>[2] = ['green', 'blue', 'yellow']): { run: Run; rng: () => number } {
  const rng = seeded(seed);
  return { run: createRun('practice', rng, kinds), rng };
}

function pass(run: Run, rng: () => number, seconds: number): void {
  for (let t = 0; t < seconds; t += STEP) stepRun(run, STEP, rng);
}

describe('the practice range', () => {
  it('opens with three boards: near, middle and far', () => {
    const { run } = practice();
    expect(run.targets.map((target) => target.band)).toEqual([0, 1, 2]);
    const [near, middle, far] = run.targets;
    expect(near.d).toBeLessThan(middle.d);
    expect(middle.d).toBeLessThan(far.d);
    expect(near.vx).toBe(0);
    expect(middle.vx).not.toBe(0);
  });

  it('scores a bullseye above the ring, and stands a fresh board up afterwards', () => {
    const { run, rng } = practice();
    const first = run.targets[0];
    const board = boardOf(first.x, first.d);
    expect(shoot(run, board.x, board.y, rng)).toEqual(expect.arrayContaining(['head', 'pop']));
    const bullseye = run.score;
    expect(run.targets).toHaveLength(2);
    pass(run, rng, 1.4);
    expect(run.targets).toHaveLength(3);
    const again = run.targets.find((target) => target.band === 0);
    if (!again) throw new Error('the near board did not come back');
    const next = boardOf(again.x, again.d);
    shoot(run, next.x + next.r * 0.8, next.y, rng);
    expect(run.score - bullseye).toBeLessThan(bullseye);
    expect(run.headshots).toBe(1);
  });

  it('keeps a moving board on the range', () => {
    const { run, rng } = practice();
    for (let i = 0; i < 40; i++) {
      pass(run, rng, 0.5);
      for (const target of run.targets) expect(Math.abs(target.x)).toBeLessThanOrEqual(0.85);
    }
  });

  it('sends cardboard copies of the kinds the player has met, and only those', () => {
    const { run, rng } = practice(9, ['green', 'purple']);
    const types = new Set<string>();
    for (let i = 0; i < 120; i++) {
      pass(run, rng, 0.5);
      for (const zombie of run.zombies) {
        expect(zombie.cardboard).toBe(true);
        types.add(zombie.type);
      }
    }
    expect([...types].sort()).toEqual(['green', 'purple']);
  });

  it('has nothing that bites: the fence stays whole and the run never ends', () => {
    const { run, rng } = practice();
    pass(run, rng, 180);
    expect(run.fence).toBe(FENCE_MAX);
    expect(run.over).toBe(false);
    // The cardboard ones walk off the end instead of piling up at the fence.
    expect(run.zombies.every((zombie) => zombie.d > 0)).toBe(true);
    expect(run.zombies.length).toBeLessThanOrEqual(5);
  });

  it('never floats a repair kit past: there is no fence to mend', () => {
    const { run, rng } = practice(21);
    const powers = new Set<string>();
    for (let i = 0; i < 600; i++) {
      pass(run, rng, 0.5);
      for (const balloon of run.balloons) powers.add(balloon.power);
    }
    expect(powers.size).toBeGreaterThan(2);
    expect(powers.has('repair')).toBe(false);
  });

  it('does not count cardboard zombies as popped, or as met', () => {
    const { run, rng } = practice(3, ['red']);
    pass(run, rng, 3);
    const dummy = run.zombies[0];
    const figure = figureOf(dummy.type, dummy.x, dummy.d);
    shoot(run, figure.headX, figure.headY, rng);
    pass(run, rng, 0.6);
    shoot(run, figure.headX, figure.headY, rng);
    expect(run.popped).toEqual({});
    expect(run.seen).toEqual([]);
  });

  it('keeps count of shots and hits for the accuracy readout', () => {
    const { run, rng } = practice();
    expect(accuracy(run)).toBe(0);
    const board = boardOf(run.targets[0].x, run.targets[0].d);
    shoot(run, board.x, board.y, rng);
    pass(run, rng, 0.6);
    shoot(run, 5, 5, rng);
    expect(run).toMatchObject({ shots: 2, hits: 1 });
    expect(accuracy(run)).toBe(50);
  });
});
