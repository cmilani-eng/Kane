/**
 * How much a dummy can take, on the real Matter.js: ordinary play leaves it be, repeated hard
 * knocks finish it, and one that is finished stays down and earns nothing.
 */
import { describe, expect, it } from 'vitest';
import { COLOURS } from './ragdollDummies';
import { CAPS, type FigureEntity, type Owner } from './ragdollEntities';
import { FIGURE_BOTTOM, poseFigure } from './ragdollFigure';
import { HEALTH, damageFrom, harm, isDead } from './ragdollHealth';
import { Referee } from './ragdollReferee';
import { GOAL_IDS } from './ragdollRules';
import { LONG_RUN_MS, makeStandingWorld, makeWorld, run } from './ragdollTestkit.testkit';
import type { RagdollWorld } from './ragdollWorld';

const floor: Owner = { kind: 'room', side: 'floor' };

/** Throws the whole dummy straight at the floor from just above it. */
function slam(world: RagdollWorld, figure: FigureEntity, speed: number): void {
  poseFigure(world.M, figure.rig, { x: figure.rig.parts.chest.position.x, y: world.height - 120 }, 0);
  for (const body of figure.rig.list) world.M.Body.setVelocity(body, { x: 0, y: speed });
  run(world, 90);
}

describe('what harms a dummy', () => {
  it('is never anything soft, however fast', () => {
    const world = makeWorld();
    for (const item of ['trampoline', 'spring', 'bumper', 'ball', 'foam'] as const) {
      expect(damageFrom(world.addThing(item, 450, 300)!, 27), item).toBe(0);
    }
  });

  it('is the floor and walls only at a good speed', () => {
    expect(damageFrom(floor, HEALTH.safe.hard)).toBe(0);
    expect(damageFrom(floor, 20)).toBeGreaterThan(20);
    expect(damageFrom(floor, 20)).toBeLessThan(HEALTH.full);
  });

  it('is heavy things at lower speeds, and the heavier the worse', () => {
    const world = makeWorld();
    const weight = world.addThing('weight', 200, 300)!;
    const bowling = world.addThing('bowling', 400, 300)!;
    const crate = world.addThing('crate', 600, 300)!;
    expect(damageFrom(crate, 11)).toBe(0);
    expect(damageFrom(bowling, 11)).toBeGreaterThan(12);
    expect(damageFrom(weight, 11)).toBeGreaterThan(damageFrom(bowling, 11));
  });

  it('counts parts that land together as one knock, the worst of them', () => {
    const world = makeWorld();
    const figure = world.addFigure(450, 300)!;
    expect(harm(figure, 30, 1000)).toBe(false);
    harm(figure, 20, 1010);
    expect(figure.health).toBe(70);
    harm(figure, 45, 1020);
    expect(figure.health).toBe(55);
    harm(figure, 30, 1000 + HEALTH.againMs + 40);
    expect(figure.health).toBe(25);
    expect(harm(figure, 60, 5000)).toBe(true);
    expect(isDead(figure)).toBe(true);
    // There is nothing left to take.
    expect(harm(figure, 60, 9000)).toBe(false);
  });
});

describe('ordinary play', () => {
  it.each([
    ['from the middle of the room', 250],
    ['from the very top', 50],
  ])('leaves a dummy dropped %s in good shape', (_name, y) => {
    const world = makeStandingWorld();
    const figure = world.addFigure(450, y)!;
    run(world, 420);
    expect(figure.health).toBeGreaterThanOrEqual(70);
    expect(world.balance.stance(figure.id)).toBe('up');
  });

  it('does not finish anyone in a crowd getting up among falling crates', () => {
    const world = makeStandingWorld();
    const figures = Array.from({ length: CAPS.figure }, (_, i) => world.addFigure(380 + (i % 3) * 60, 60 + i * 40, i % COLOURS)!);
    for (let i = 0; i < 6; i++) world.addThing('crate', 300 + i * 60, 40);
    run(world, 1800);
    for (const figure of figures) expect(figure.health).toBeGreaterThan(40);
  }, LONG_RUN_MS);

  it('can bounce on a trampoline all day', () => {
    const world = makeWorld();
    world.addThing('trampoline', 450, 480);
    const figure = world.addFigure(450, 260)!;
    run(world, 900);
    expect(figure.health).toBeGreaterThanOrEqual(90);
  });

  it('takes several flat-out throws without finishing a dummy', () => {
    const world = makeStandingWorld(1000, 600);
    const figure = world.addFigure(500, 480)!;
    run(world, 150);
    for (const angle of [-2.3, -0.8, -1.6, -2.8]) {
      const from = { ...figure.rig.parts.chest.position };
      world.grab(1, figure, figure.rig.parts.chest, from, 0);
      run(world, 6, (frame) => {
        const part = (frame + 1) / 6;
        world.dragTo(1, { x: from.x + Math.cos(angle) * 400 * part, y: from.y + Math.sin(angle) * 400 * part }, (frame + 1) * 16, false);
      });
      world.release(1, 96, true);
      run(world, 300);
    }
    expect(isDead(figure)).toBe(false);
  });

  it('cannot harm a dummy that is in your hand, however it is swung about', () => {
    const world = makeStandingWorld();
    const figure = world.addFigure(450, 300)!;
    const hand = figure.rig.parts.armLL;
    world.grab(1, figure, hand, { ...hand.position }, 0);
    run(world, 600, (frame) => {
      world.dragTo(1, { x: 450 + Math.sin(frame / 6) * 440, y: 300 + Math.cos(frame / 4) * 290 }, frame * 16.7, false);
    });
    expect(figure.health).toBe(HEALTH.full);
  });
});

describe('dying', () => {
  it('takes more than one very hard knock, and is reported once', () => {
    const world = makeStandingWorld();
    const figure = world.addFigure(450, 300)!;
    slam(world, figure, 20);
    expect(isDead(figure)).toBe(false);
    expect(figure.health).toBeLessThan(HEALTH.full);
    world.drain();
    for (let i = 0; i < 5; i++) slam(world, figure, 24);
    expect(isDead(figure)).toBe(true);
    expect(world.drain().filter((event) => event.type === 'died')).toHaveLength(1);
  });

  it('can be done with the heavy weight dropped from the top', () => {
    const world = makeStandingWorld();
    const figure = world.addFigure(450, world.height - FIGURE_BOTTOM - 2)!;
    run(world, 120);
    for (let i = 0; i < 3 && !isDead(figure); i++) {
      const weight = world.addThing('weight', figure.rig.parts.chest.position.x, 30)!;
      run(world, 150);
      world.remove(weight);
      run(world, 240);
    }
    expect(isDead(figure)).toBe(true);
  });

  it('is for good: it stays limp, even stood upright again', () => {
    const world = makeStandingWorld();
    const figure = world.addFigure(450, 300)!;
    for (let i = 0; i < 6; i++) slam(world, figure, 26);
    expect(isDead(figure)).toBe(true);
    poseFigure(world.M, figure.rig, { x: 450, y: world.height - FIGURE_BOTTOM - 1 }, 0);
    let rose = false;
    run(world, 480, () => (rose ||= world.balance.stance(figure.id) !== 'down'));
    expect(rose).toBe(false);
    expect(figure.rig.parts.chest.position.y).toBeGreaterThan(world.height - 55);
  });

  it.each([230, 300, 450, 520, 640])('crumples to the floor at once, even dying while stood still (at %i)', (x) => {
    const world = makeStandingWorld();
    const figure = world.addFigure(x, world.height - FIGURE_BOTTOM - 2)!;
    run(world, 150);
    world.hurt(figure, HEALTH.full);
    run(world, 70);
    expect(world.height - figure.rig.parts.chest.position.y).toBeLessThan(48);
    expect(world.drain().filter((event) => event.type === 'died')).toHaveLength(1);
  });

  it('earns nothing afterwards and counts for no goal', () => {
    const world = makeStandingWorld(1400, 600);
    const figures = Array.from({ length: 5 }, (_, i) => world.addFigure(150 + i * 270, 480, i % COLOURS)!);
    harm(figures[0], HEALTH.full, 0);
    expect(world.observe().figures.map((view) => view.id)).not.toContain(figures[0].id);
    const referee = new Referee();
    const goals = referee.judge([], world.observe(), 16, 1).map((award) => award.goal);
    expect(goals).not.toContain('crowd');

    const paid = new Referee(GOAL_IDS);
    const knock = {
      type: 'impact' as const,
      at: { x: 0, y: 0 },
      speed: 20,
      mass: 5,
      a: { kind: 'figure' as const, id: figures[0].id },
      b: { kind: 'room' as const, side: 'floor' as const },
    };
    expect(paid.judge([knock], world.observe(), 16, 1)).toEqual([]);
  });

  it('still takes up a place until it is binned', () => {
    const world = makeWorld(1400, 600);
    const figures = Array.from({ length: CAPS.figure }, (_, i) => world.addFigure(100 + i * 160, 300)!);
    harm(figures[0], HEALTH.full, 0);
    expect(world.addFigure(500, 100)).toBeNull();
    world.remove(figures[0]);
    expect(world.addFigure(500, 100)).not.toBeNull();
  });
});
