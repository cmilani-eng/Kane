/**
 * Standing up, on the real Matter.js: a dummy left alone gets back on its feet and stays there,
 * anything stronger than its toy muscles makes it floppy again, and none of that earns stars.
 */
import { describe, expect, it } from 'vitest';
import { BALANCE } from './ragdollBalance';
import { COLOURS } from './ragdollDummies';
import { CAPS, type FigureEntity } from './ragdollEntities';
import { FIGURE_BOTTOM, poseFigure } from './ragdollFigure';
import { groundAt, topAt } from './ragdollGround';
import { Referee } from './ragdollReferee';
import { GOAL_IDS } from './ragdollRules';
import { LONG_RUN_MS, highest, lowest, makeStandingWorld, pinGap, run } from './ragdollTestkit.testkit';
import { STEP_MS, type RagdollWorld } from './ragdollWorld';

const stance = (world: RagdollWorld, figure: FigureEntity) => world.balance.stance(figure.id);

/** Feet on `ground`, head on top, upright. */
function expectStanding(world: RagdollWorld, figure: FigureEntity, ground = world.height): void {
  const { head, chest, legLL, legLR } = figure.rig.parts;
  expect(stance(world, figure)).toBe('up');
  expect(Math.abs(lowest(figure) - ground)).toBeLessThan(4);
  expect(Math.abs(chest.position.y - (ground - FIGURE_BOTTOM))).toBeLessThan(7);
  expect(Math.cos(chest.angle)).toBeGreaterThan(0.98);
  expect(head.position.y).toBeLessThan(chest.position.y - 20);
  expect(legLL.position.y).toBeGreaterThan(chest.position.y + 45);
  expect(legLR.position.y).toBeGreaterThan(chest.position.y + 45);
}

/** A dummy already on its feet. */
function standing(world: RagdollWorld, x = 450): FigureEntity {
  const figure = world.addFigure(x, world.height - FIGURE_BOTTOM - 2)!;
  run(world, 150);
  expect(stance(world, figure)).toBe('up');
  return figure;
}

/** Runs the room and reports whether the dummy was ever in one of these stances. */
function everIn(world: RagdollWorld, figure: FigureEntity, frames: number, ...wanted: string[]): boolean {
  let seen = false;
  run(world, frames, () => (seen ||= wanted.includes(stance(world, figure))));
  return seen;
}

describe('getting up', () => {
  it('happens by itself after a drop, and the dummy then keeps its feet', () => {
    const world = makeStandingWorld();
    const figure = world.addFigure(450, 100)!;
    run(world, 360);
    expectStanding(world, figure);
    const before = figure.rig.parts.chest.position.x;
    let gap = 0;
    run(world, 600, () => (gap = Math.max(gap, pinGap(figure))));
    expectStanding(world, figure);
    expect(Math.abs(figure.rig.parts.chest.position.x - before)).toBeLessThan(5);
    expect(gap).toBeLessThan(4);
  });

  it.each([
    ['flat on one side', -Math.PI / 2],
    ['flat on the other', Math.PI / 2],
    ['upside down', Math.PI],
    ['turned many times round', Math.PI / 2 + Math.PI * 6],
  ])('works from lying %s', (_name, angle) => {
    const world = makeStandingWorld();
    const figure = world.addFigure(450, 300)!;
    poseFigure(world.M, figure.rig, { x: 450, y: world.height - 50 }, angle);
    run(world, 360);
    expectStanding(world, figure);
  });

  it('works again after being flung about', () => {
    const world = makeStandingWorld();
    const figure = standing(world);
    for (const body of figure.rig.list) world.M.Body.setVelocity(body, { x: 18, y: -14 });
    world.balance.topple(figure.id);
    run(world, 600);
    expectStanding(world, figure);
  });

  it('works against a wall', () => {
    const world = makeStandingWorld();
    const figure = world.addFigure(10, 420)!;
    run(world, 480);
    expectStanding(world, figure);
  });

  it('happens for a whole roomful without anyone being launched', () => {
    const world = makeStandingWorld(1200, 600);
    const figures = Array.from({ length: CAPS.figure }, (_, i) => world.addFigure(180 + i * 120, 300 + (i % 2) * 90, i % COLOURS)!);
    let quickest = 0;
    run(world, 900, () => {
      for (const figure of figures) {
        const v = world.M.Body.getVelocity(figure.rig.parts.chest);
        quickest = Math.max(quickest, Math.hypot(v.x, v.y));
      }
    });
    expect(quickest).toBeLessThan(14);
    for (const figure of figures) expectStanding(world, figure);
  });

  it('sorts out a heap: most get to their feet side by side', () => {
    const world = makeStandingWorld(1000, 600);
    const figures = Array.from({ length: 5 }, (_, i) => world.addFigure(500, 80 + i * 90, i % COLOURS)!);
    run(world, 1500);
    expect(figures.filter((figure) => stance(world, figure) === 'up').length).toBeGreaterThanOrEqual(4);
  });
});

describe('a new dummy', () => {
  it('stands straight away when put down with its feet by the floor', () => {
    const world = makeStandingWorld();
    const figure = world.addFigure(450, world.height - FIGURE_BOTTOM - 3)!;
    run(world, 2);
    expect(stance(world, figure)).toBe('rising');
  });

  it('crumples first when dropped from higher up', () => {
    const world = makeStandingWorld();
    const figure = world.addFigure(450, 300)!;
    expect(everIn(world, figure, 60, 'rising', 'up')).toBe(false);
  });
});

describe('standing about', () => {
  it('waves now and then without ever toppling itself', () => {
    const world = makeStandingWorld(1200, 600);
    const figures = [300, 600, 900, 1050].map((x) => standing(world, x));
    let highestHand = Infinity;
    let fell = false;
    run(world, 60 * 25, () => {
      for (const figure of figures) {
        fell ||= stance(world, figure) !== 'up';
        const { chest, armLL, armLR } = figure.rig.parts;
        highestHand = Math.min(highestHand, Math.min(armLL.position.y, armLR.position.y) - chest.position.y);
      }
    });
    expect(fell).toBe(false);
    // A hand went up above the middle of the chest.
    expect(highestHand).toBeLessThan(-8);
  });

  // A crowded pile is chaotic: a hair's difference, or another machine, and it falls out another
  // way, so one pile now and then misses these limits by luck. Three slightly different ones are
  // run and the middle result is judged. This only shows that piles settle; the faults that once
  // kept them toppling have their own tests, under "a crate" and "the end of a rise".
  it('leaves a crowd among crates to get up and, as a rule, stay up', () => {
    const results = [0, 1, 2].map((version) => {
      const world = makeStandingWorld();
      const figures = Array.from({ length: CAPS.figure }, (_, i) =>
        world.addFigure(380 + (i % 3) * 60 + ((version * (i + 3)) % 7) * 0.9, 60 + i * 40, i % COLOURS)!,
      );
      for (let i = 0; i < 6; i++) world.addThing('crate', 300 + i * 60 + ((version * (i + 1)) % 5) * 0.8, 40);
      run(world, 60 * 30);
      let falls = 0;
      const was = figures.map((figure) => stance(world, figure));
      run(world, 60 * 20, () => {
        figures.forEach((figure, i) => {
          const now = stance(world, figure);
          if (now === 'down' && was[i] !== 'down') falls++;
          was[i] = now;
        });
      });
      return { falls, up: figures.filter((figure) => stance(world, figure) === 'up').length };
    });
    const middle = (values: number[]): number => [...values].sort((x, y) => x - y)[1];
    expect(middle(results.map((result) => result.falls))).toBeLessThanOrEqual(1);
    expect(middle(results.map((result) => result.up))).toBeGreaterThanOrEqual(6);
  }, LONG_RUN_MS * 3);
});

describe('what knocks a dummy over', () => {
  it('a ball thrown at it, after which it gets up again', () => {
    const world = makeStandingWorld();
    const figure = standing(world);
    const ball = world.addThing('ball', 330, figure.rig.parts.chest.position.y)!;
    world.M.Body.setVelocity(ball.body, { x: 14, y: -1 });
    expect(everIn(world, figure, 40, 'down')).toBe(true);
    world.remove(ball);
    run(world, 480);
    expectStanding(world, figure);
  });

  it('a heavy weight pushed slowly into it', () => {
    const world = makeStandingWorld();
    const figure = standing(world);
    const weight = world.addThing('weight', 380, world.height - 30)!;
    let down = false;
    run(world, 90, () => {
      world.M.Body.setVelocity(weight.body, { x: 2, y: 0 });
      down ||= stance(world, figure) === 'down';
    });
    expect(down).toBe(true);
  });

  it('being picked up: it hangs floppy for as long as it is held', () => {
    const world = makeStandingWorld();
    const figure = standing(world);
    const head = figure.rig.parts.head;
    world.grab(1, figure, head, { ...head.position }, 0);
    expect(stance(world, figure)).toBe('down');
    let up = false;
    run(world, 240, (frame) => {
      world.dragTo(1, { x: 450, y: 250 }, frame * 16.7, false);
      up ||= stance(world, figure) !== 'down';
    });
    expect(up).toBe(false);
  });

  it('a boom puff', () => {
    const world = makeStandingWorld();
    const figure = standing(world);
    world.boom({ x: 400, y: world.height - 40 });
    expect(stance(world, figure)).toBe('down');
  });

  it('being fired from the cannon', () => {
    const world = makeStandingWorld();
    const figure = standing(world);
    const cannon = world.addThing('cannon', 360, world.height - 40)!;
    world.fire(cannon);
    expect(stance(world, figure)).toBe('down');
  });
});

describe('when a dummy cannot stand', () => {
  it('in zero gravity', () => {
    const world = makeStandingWorld();
    world.setGravity(0);
    const figure = world.addFigure(450, 300)!;
    expect(everIn(world, figure, 360, 'rising', 'up')).toBe(false);
  });

  it.each([
    ['on the moon', 0.3],
    ['in heavy gravity', 1.8],
  ])('but it can %s', (_name, gravity) => {
    const world = makeStandingWorld();
    world.setGravity(gravity);
    const figure = world.addFigure(450, 420)!;
    run(world, 480);
    expectStanding(world, figure);
  });

  it('in the wind of a fan', () => {
    const world = makeStandingWorld();
    const figure = standing(world);
    world.addThing('fan', 300, world.height - 70, 0);
    expect(everIn(world, figure, 2, 'down')).toBe(true);
  });

  it('next to a magnet that is pulling it, until the magnet is switched off', () => {
    const world = makeStandingWorld();
    const figure = standing(world);
    const magnet = world.addThing('magnet', 560, world.height - 160)!;
    expect(everIn(world, figure, 20, 'down')).toBe(true);
    world.tapThing(magnet);
    run(world, 480);
    expectStanding(world, figure);
  });

  it('with enough balloons to lift it', () => {
    const world = makeStandingWorld();
    const figure = standing(world);
    for (let i = 0; i < 4; i++) world.addBalloon({ body: figure.rig.parts.chest, at: { x: 0, y: -10 } }, i);
    run(world, 240);
    expect(stance(world, figure)).toBe('down');
    expect(lowest(figure)).toBeLessThan(world.height - 40);
  });

  it('on a trampoline, which bounces it instead', () => {
    const world = makeStandingWorld();
    world.addThing('trampoline', 450, 500);
    const figure = world.addFigure(450, 380)!;
    expect(everIn(world, figure, 120, 'up')).toBe(false);
  });

  it('hanging from a hook, and it does not keep twitching to try', () => {
    const world = makeStandingWorld();
    const figure = world.addFigure(450, 300)!;
    world.addRope({ body: figure.rig.parts.legLL, at: { x: 0, y: 12 } }, { body: null, at: { x: 450, y: 330 } });
    run(world, 240);
    expect(everIn(world, figure, 360, 'rising', 'up')).toBe(false);
  });

  it('under a low lid: nothing rises through it', () => {
    const world = makeStandingWorld();
    world.addThing('ice', 450, world.height - 60);
    const figure = world.addFigure(450, 300)!;
    poseFigure(world.M, figure.rig, { x: 450, y: world.height - 16 }, Math.PI / 2);
    expect(everIn(world, figure, 300, 'rising', 'up')).toBe(false);
    expect(highest(figure)).toBeGreaterThan(world.height - 56);
  });
});

describe('standing on things', () => {
  it('works on top of the heavy weight, and ends when it is taken away', () => {
    const world = makeStandingWorld();
    const weight = world.addThing('weight', 450, world.height - 23)!;
    run(world, 30);
    const top = Math.min(...weight.body.vertices.map((v) => v.y));
    const figure = world.addFigure(450, top - FIGURE_BOTTOM - 2)!;
    run(world, 240);
    expectStanding(world, figure, top);
    world.remove(weight);
    run(world, 8);
    expect(stance(world, figure)).toBe('down');
    run(world, 480);
    expectStanding(world, figure);
  });

  it('works on a moving belt, which carries the dummy off the end', () => {
    const world = makeStandingWorld();
    const belt = world.addThing('conveyor', 300, 420)!;
    expect(belt.dir).toBe(1);
    const figure = world.addFigure(240, 420 - 10 - FIGURE_BOTTOM - 2)!;
    let rode = 0;
    let from: number | null = null;
    run(world, 300, () => {
      if (stance(world, figure) !== 'up') return;
      from ??= figure.rig.parts.chest.position.x;
      rode = Math.max(rode, figure.rig.parts.chest.position.x - from);
    });
    expect(rode).toBeGreaterThan(80);
    run(world, 420);
    expectStanding(world, figure);
  });
});

describe('the end of a rise', () => {
  // Stepping off to one side, the body trails behind. It used to be held to standing's tighter
  // limits as soon as the time was up, and flop.
  it('waits for a body still catching up, rather than letting it flop', () => {
    const world = makeStandingWorld();
    const figure = world.addFigure(450, 300)!;
    poseFigure(world.M, figure.rig, { x: 450, y: world.height - 16 }, Math.PI / 2);
    // One sub-step at a time, so that the nudge lands just where it is meant to.
    for (let i = 0; i < 1200 && stance(world, figure) !== 'rising'; i++) world.step(1);
    expect(stance(world, figure)).toBe('rising');
    world.step(Math.round(BALANCE.riseMs / STEP_MS) - 2);
    expect(stance(world, figure)).toBe('rising');
    // Two sub-steps short of the end, left further behind than a standing dummy may be.
    for (const body of figure.rig.list) world.M.Body.setPosition(body, { x: body.position.x + 38, y: body.position.y }, false);
    expect(everIn(world, figure, 120, 'down')).toBe(false);
    expect(stance(world, figure)).toBe('up');
  });
});

describe('a crate', () => {
  // It is lighter than a dummy, whose own feet would shove it out from underneath, again and again.
  it('is not something to stand on', () => {
    const world = makeStandingWorld();
    world.addThing('crate', 450, world.height - 22);
    expect(groundAt(world, 450, 200)).toEqual({ y: world.height, thing: null });
  });

  it.each([300, 450, 610])('is stepped round: a dummy landing on it gets up on the floor beside it (at %i)', (x) => {
    const world = makeStandingWorld();
    const crate = world.addThing('crate', x, world.height - 22)!;
    const figure = world.addFigure(x, 300)!;
    // Time for a second try: a crate can catch a leg on the first.
    run(world, 720);
    expectStanding(world, figure);
    expect(Math.abs(figure.rig.parts.chest.position.x - crate.body.position.x)).toBeGreaterThan(30);
  });

  // Gravity a hair stronger or weaker stands in for another machine's arithmetic. With a limit
  // too tight on the way up, most of these needed several tries and some were still down.
  it('does not leave a dummy stuck beside it, however finely the numbers fall', () => {
    let firstTry = 0;
    const cases = [-9, -5, -1, 0, 1, 5, 9].flatMap((hair) => [-15, 0, 12].map((offset) => ({ hair, offset })));
    for (const { hair, offset } of cases) {
      const world = makeStandingWorld();
      world.engine.gravity.scale *= 1 + hair * 1e-4;
      world.addThing('crate', 450, world.height - 22);
      const figure = world.addFigure(450 + offset, 300)!;
      let tries = 0;
      let was = 'down';
      run(world, 720, () => {
        const now = stance(world, figure);
        if (now === 'rising' && was === 'down') tries++;
        was = now;
      });
      expect(stance(world, figure), `gravity ${hair}, offset ${offset}`).toBe('up');
      if (tries === 1) firstTry++;
    }
    // About seven in ten here; the old limit managed fewer than two.
    expect(firstTry / cases.length).toBeGreaterThan(0.4);
  }, LONG_RUN_MS);
});

describe('standing on ice', () => {
  it('slides downhill on a tilted slab without falling over on the way', () => {
    const world = makeStandingWorld(1400, 600);
    world.addThing('ice', 300, 500, 0.26);
    const figure = world.addFigure(240, 500 - 24 - FIGURE_BOTTOM)!;
    let slid = 0;
    let from: number | null = null;
    run(world, 200, () => {
      if (stance(world, figure) !== 'up') return;
      from ??= figure.rig.parts.chest.position.x;
      slid = Math.max(slid, figure.rig.parts.chest.position.x - from);
    });
    expect(slid).toBeGreaterThan(60);
  });

  it('stays put on a level one', () => {
    const world = makeStandingWorld();
    world.addThing('ice', 450, 500);
    const figure = world.addFigure(450, 500 - 9 - FIGURE_BOTTOM)!;
    run(world, 400);
    expectStanding(world, figure, 493);
    expect(Math.abs(figure.rig.parts.chest.position.x - 450)).toBeLessThan(6);
  });
});

describe('the switch', () => {
  it('off leaves dummies floppy, and turning it off drops one that is standing', () => {
    const world = makeStandingWorld();
    const figure = standing(world);
    world.setStanding(false);
    expect(stance(world, figure)).toBe('down');
    expect(everIn(world, figure, 360, 'rising', 'up')).toBe(false);
    expect(figure.rig.parts.chest.position.y).toBeGreaterThan(world.height - 50);
    world.setStanding(true);
    run(world, 360);
    expectStanding(world, figure);
  });
});

describe('stars', () => {
  it.each([
    ['for a new player', [] as typeof GOAL_IDS],
    ['with every goal done', GOAL_IDS],
  ])('are never paid for getting up, %s', (_name, done) => {
    const world = makeStandingWorld();
    const figure = world.addFigure(450, 300)!;
    poseFigure(world.M, figure.rig, { x: 450, y: world.height - 16 }, Math.PI / 2);
    const referee = new Referee(done);
    const awards: unknown[] = [];
    run(world, 600, () => awards.push(...referee.judge(world.drain(), world.observe(), 1000 / 60, 1)));
    expectStanding(world, figure);
    expect(awards).toEqual([]);
  });
});

describe('the ground', () => {
  it('is the top of an outline above or below a spot, if it is there at all', () => {
    const box = [
      { x: 0, y: 10 },
      { x: 20, y: 10 },
      { x: 20, y: 30 },
      { x: 0, y: 30 },
    ];
    expect(topAt(box, 5)).toBe(10);
    expect(topAt(box, 25)).toBeNull();
  });

  it('is the floor unless there is something to stand on in between', () => {
    const world = makeStandingWorld();
    world.addThing('trampoline', 450, 400);
    expect(groundAt(world, 450, 200)).toEqual({ y: world.height, thing: null });
    const ice = world.addThing('ice', 450, 450)!;
    expect(groundAt(world, 450, 200).thing).toBe(ice);
    expect(groundAt(world, 450, 200).y).toBeCloseTo(443, 0);
    expect(groundAt(world, 450, 460).thing).toBeNull();
  });
});
