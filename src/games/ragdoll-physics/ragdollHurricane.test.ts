/** The hurricane, on the real Matter.js: round and round, and three quarters of the health, once. */
import { describe, expect, it } from 'vitest';
import { BOSS_SKIN } from './ragdollDummies';
import { HURRICANE } from './ragdollHurricane';
import { makeStandingWorld, pinGap, run } from './ragdollTestkit.testkit';

describe('the hurricane', () => {
  it('carries everyone right round the room and takes exactly three quarters of their health', () => {
    const world = makeStandingWorld(1300, 600);
    const figures = [200, 500, 1000].map((x) => world.addFigure(x, 520)!);
    const crate = world.addThing('crate', 800, 570)!;
    run(world, 60);
    const seen = figures.map(() => ({ left: Infinity, right: 0, top: Infinity }));
    let crateTop = Infinity;
    expect(world.hurricane.start()).toBe(true);
    expect(world.hurricane.start()).toBe(false);
    run(world, 480, () => {
      crateTop = Math.min(crateTop, crate.body.position.y);
      figures.forEach((figure, i) => {
        const { x, y } = figure.rig.parts.chest.position;
        seen[i] = { left: Math.min(seen[i].left, x), right: Math.max(seen[i].right, x), top: Math.min(seen[i].top, y) };
        expect(pinGap(figure)).toBeLessThan(12);
      });
    });
    expect(world.hurricane.left).toBe(0);
    figures.forEach((figure, i) => {
      expect(figure.health).toBe(25);
      expect(seen[i].left).toBeLessThan(600);
      expect(seen[i].right).toBeGreaterThan(700);
      expect(seen[i].top).toBeLessThan(300);
    });
    expect(crateTop).toBeLessThan(400);
    expect(world.hurricane.start()).toBe(true);
  });

  it('takes three quarters from the boss too, nothing from a dummy in your hand, and leaves gadgets be', () => {
    const world = makeStandingWorld(1300, 600);
    const boss = world.addFigure(300, 400, BOSS_SKIN)!;
    const fan = world.addThing('fan', 700, 200)!;
    const { x } = fan.body.position;
    const held = world.addFigure(1000, 300)!;
    const { chest } = held.rig.parts;
    world.grab(1, held, chest, { ...chest.position }, 0);
    world.hurricane.start();
    run(world, 60);
    expect(boss.health).toBe(boss.full * (1 - HURRICANE.share));
    expect(held.health).toBe(100);
    expect(fan.body.position.x).toBe(x);
    world.clear();
    expect(world.hurricane.left).toBe(0);
  });
});
