/** The tsunami, on the real Matter.js: half the health, once, and everyone goes flying. */
import { describe, expect, it } from 'vitest';
import { HEALTH, isDead } from './ragdollHealth';
import { makeStandingWorld, pinGap, run } from './ragdollTestkit.testkit';

describe('the tsunami', () => {
  it('takes exactly half the health of every dummy and sends each one flying', () => {
    const world = makeStandingWorld(1300, 600);
    // Close enough that the first is flung into the second before the wave gets there.
    const figures = [200, 420, 1000].map((x) => world.addFigure(x, 520)!);
    run(world, 60);
    const start = figures.map((figure) => figure.rig.parts.chest.position.x);
    const height = figures[0].rig.parts.chest.position.y;
    const highest = figures.map(() => Infinity);
    expect(world.tsunami.start()).toBe(true);
    run(world, 240, () =>
      figures.forEach((figure, i) => {
        highest[i] = Math.min(highest[i], figure.rig.parts.chest.position.y);
        expect(pinGap(figure)).toBeLessThan(12);
      }),
    );
    figures.forEach((figure, i) => {
      expect(figure.health).toBe(HEALTH.full / 2);
      expect(highest[i]).toBeLessThan(height - 100);
    });
    expect(figures[0].rig.parts.chest.position.x).toBeGreaterThan(start[0] + 400);
    expect(world.tsunami.front).toBeNull();
    expect(world.figures.size).toBe(3);
  });

  it('comes one at a time, and a second one finishes a dummy', () => {
    const world = makeStandingWorld();
    const figure = world.addFigure(400, 520)!;
    world.tsunami.start();
    expect(world.tsunami.start()).toBe(false);
    run(world, 300);
    expect(isDead(figure)).toBe(false);
    expect(world.tsunami.start()).toBe(true);
    run(world, 120);
    expect(isDead(figure)).toBe(true);
    expect(world.drain().filter((event) => event.type === 'wave')).toHaveLength(2);
  });

  it('sweeps loose objects along, but not gadgets or a dummy in your hand', () => {
    const world = makeStandingWorld();
    const crate = world.addThing('crate', 200, 570)!;
    const fan = world.addThing('fan', 300, 400)!;
    const held = world.addFigure(450, 400)!;
    const { chest } = held.rig.parts;
    world.grab(1, held, chest, { ...chest.position }, 0);
    const { x } = fan.body.position;
    world.tsunami.start();
    run(world, 90);
    expect(crate.body.position.x).toBeGreaterThan(400);
    expect(fan.body.position.x).toBe(x);
    expect(held.health).toBe(HEALTH.full);
  });

  it('goes when the room is cleared', () => {
    const world = makeStandingWorld();
    world.tsunami.start();
    world.clear();
    expect(world.tsunami.front).toBeNull();
  });
});
