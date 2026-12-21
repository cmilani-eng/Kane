/** The white dummy with the headband, on the real Matter.js. */
import { describe, expect, it } from 'vitest';
import { SKINS } from './ragdollArt';
import { DUMMY_CHOICES, THROWER_SKIN } from './ragdollDummies';
import { makeStandingWorld, pinGap, run } from './ragdollTestkit.testkit';
import type { RagdollWorld } from './ragdollWorld';

const hurls = (world: RagdollWorld) => world.drain().filter((event) => event.type === 'hurled');

describe('the white dummy', () => {
  it('is the last to choose from, and the only one with a headband', () => {
    expect(DUMMY_CHOICES[DUMMY_CHOICES.length - 1]).toBe(THROWER_SKIN);
    expect(SKINS.map((skin) => !!skin.headband)).toEqual(SKINS.map((_, i) => i === THROWER_SKIN));
  });

  it.each([
    ['left', 200, 280, 1],
    ['right', 1100, 1020, -1],
  ])('throws a neighbour across the map from the %s', (_side, x, near, way) => {
    const world = makeStandingWorld(1300, 600);
    const white = world.addFigure(x, 520, THROWER_SKIN)!;
    const other = world.addFigure(near, 520, 0)!;
    const group = other.rig.list[0].collisionFilter.group;
    let furthest = 0;
    let thrown = 0;
    run(world, 240, () => {
      thrown += hurls(world).length;
      furthest = Math.max(furthest, (other.rig.parts.chest.position.x - x) * way);
      expect(pinGap(other)).toBeLessThan(12);
    });
    expect(thrown).toBeGreaterThanOrEqual(1);
    expect(furthest).toBeGreaterThan(800);
    expect(white.health).toBeGreaterThan(0);
    run(world, 60);
    expect(other.rig.list[0].collisionFilter.group).toBe(group);
  });

  it('walks across the room to get to someone', () => {
    const world = makeStandingWorld(1300, 600);
    const white = world.addFigure(150, 520, THROWER_SKIN)!;
    world.addFigure(800, 520, 0);
    let thrown = 0;
    let furthest = 0;
    run(world, 600, () => {
      thrown += hurls(world).length;
      furthest = Math.max(furthest, white.rig.parts.chest.position.x);
    });
    expect(furthest).toBeGreaterThan(650);
    expect(thrown).toBeGreaterThanOrEqual(1);
  });

  it('does not walk off the edge of a shelf', () => {
    const world = makeStandingWorld(1300, 600);
    world.addThing('plank', 300, 400);
    const white = world.addFigure(300, 310, THROWER_SKIN)!;
    world.addFigure(700, 380, 0);
    run(world, 300);
    expect(white.rig.parts.chest.position.y).toBeLessThan(400);
  });

  it('leaves everyone alone while dummies are floppy, and plain dummies never throw', () => {
    const world = makeStandingWorld();
    world.setStanding(false);
    world.addFigure(300, 520, THROWER_SKIN);
    world.addFigure(360, 520, 0);
    run(world, 240);
    expect(hurls(world)).toHaveLength(0);
    const plain = makeStandingWorld();
    plain.addFigure(300, 520, 1);
    plain.addFigure(360, 520, 0);
    run(plain, 240);
    expect(hurls(plain)).toHaveLength(0);
  });

  it('lets go when it is taken away, and copes when the one it holds is', () => {
    const world = makeStandingWorld();
    const white = world.addFigure(300, 520, THROWER_SKIN)!;
    const other = world.addFigure(370, 520, 0)!;
    const group = other.rig.list[0].collisionFilter.group;
    let lifted = false;
    for (let i = 0; i < 200 && !lifted; i++) {
      run(world, 1);
      lifted = other.rig.list[0].collisionFilter.group !== group;
    }
    expect(lifted).toBe(true);
    world.remove(white);
    run(world, 60);
    expect(other.rig.list[0].collisionFilter.group).toBe(group);

    const again = world.addFigure(other.rig.parts.chest.position.x > 450 ? 200 : 700, 520, THROWER_SKIN)!;
    run(world, 30);
    world.remove(other);
    run(world, 120);
    expect(world.figures.has(again.id)).toBe(true);
  });

  it('keeps a full room in one piece for a good while', () => {
    const world = makeStandingWorld(1300, 600);
    for (let i = 0; i < 8; i++) world.addFigure(100 + i * 155, 520, i % 4 === 0 ? THROWER_SKIN : i % 6);
    let thrown = 0;
    run(world, 900, (frame) => {
      if (frame === 400) world.tsunami.start();
      thrown += hurls(world).length;
    });
    expect(thrown).toBeGreaterThan(3);
    expect(world.figures.size).toBe(8);
  }, 30_000);
});
