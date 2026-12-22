/** The eruption, on the real Matter.js: five seconds, and a quarter of the health, once. */
import { describe, expect, it } from 'vitest';
import { BOSS_SKIN } from './ragdollDummies';
import { makeStandingWorld, pinGap, run } from './ragdollTestkit.testkit';

describe('the eruption', () => {
  it('lasts five seconds, throws everyone up and takes exactly a quarter of their health', () => {
    const world = makeStandingWorld(1300, 600);
    const figures = [200, 500, 1000].map((x) => world.addFigure(x, 520)!);
    run(world, 60);
    const height = figures[0].rig.parts.chest.position.y;
    const highest = figures.map(() => Infinity);
    expect(world.eruption.start()).toBe(true);
    expect(world.eruption.start()).toBe(false);
    const watch = (): void =>
      figures.forEach((figure, i) => {
        highest[i] = Math.min(highest[i], figure.rig.parts.chest.position.y);
        expect(pinGap(figure)).toBeLessThan(12);
      });
    run(world, 297, watch);
    expect(world.eruption.left).toBeGreaterThan(0);
    run(world, 183, watch);
    expect(world.eruption.left).toBe(0);
    expect(world.eruption.spouts).toHaveLength(0);
    figures.forEach((figure, i) => {
      expect(figure.health).toBe(75);
      expect(highest[i]).toBeLessThan(height - 100);
    });
    expect(world.eruption.start()).toBe(true);
  });

  it('takes a quarter of the big health of the boss too, but nothing from a dummy in your hand', () => {
    const world = makeStandingWorld(1300, 600);
    const boss = world.addFigure(300, 400, BOSS_SKIN)!;
    const held = world.addFigure(1000, 300)!;
    const { chest } = held.rig.parts;
    world.grab(1, held, chest, { ...chest.position }, 0);
    world.eruption.start();
    run(world, 330);
    expect(boss.health).toBe(750);
    expect(held.health).toBe(100);
  });

  it('stops when the room is cleared', () => {
    const world = makeStandingWorld();
    world.eruption.start();
    world.clear();
    expect(world.eruption.left).toBe(0);
  });
});
