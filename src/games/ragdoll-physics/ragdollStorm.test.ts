/** The hurricane and the black hole, on the real Matter.js: each takes its share of the health, once. */
import { describe, expect, it } from 'vitest';
import { BOSS_SKIN } from './ragdollDummies';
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
    expect(boss.health).toBe(250);
    expect(held.health).toBe(100);
    expect(fan.body.position.x).toBe(x);
    world.clear();
    expect(world.hurricane.left).toBe(0);
  });
});

describe('the black hole', () => {
  it('sucks everything into the middle, takes five sixths of the health and spits everyone out alive', () => {
    const world = makeStandingWorld(1300, 600);
    const figures = [60, 250, 500, 800, 1000, 1240].map((x) => world.addFigure(x, 520)!);
    const weight = world.addThing('weight', 150, 560)!;
    const seesaw = world.addThing('seesaw', 1100, 560)!;
    run(world, 60);
    const pin = { ...seesaw.body.position };
    const far = (at: { x: number; y: number }): number => Math.hypot(at.x - 650, at.y - 300);
    expect(world.hole.start()).toBe(true);
    expect(world.hole.start()).toBe(false);
    run(world, 280, () => figures.forEach((figure) => expect(pinGap(figure)).toBeLessThan(12)));
    for (const figure of figures) expect(far(figure.rig.parts.chest.position)).toBeLessThan(170);
    expect(far(weight.body.position)).toBeLessThan(200);
    expect(Math.hypot(seesaw.body.position.x - pin.x, seesaw.body.position.y - pin.y)).toBeLessThan(12);
    run(world, 200);
    expect(world.hole.left).toBe(0);
    for (const figure of figures) {
      expect(figure.health).toBeCloseTo(100 / 6, 6);
      expect(figure.rig.parts.chest.position.y).toBeGreaterThan(300);
    }
  }, 30_000);
});
