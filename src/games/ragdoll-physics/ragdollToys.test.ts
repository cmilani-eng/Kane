/** The plank, domino, bowling ball, bumper, spinner and wrecking ball, on the real Matter.js. */
import { describe, expect, it } from 'vitest';
import { CAPS, anchorPoint, type FigureEntity } from './ragdollEntities';
import { FIGURE_BOTTOM } from './ragdollFigure';
import { Hands } from './ragdollHands';
import { Referee } from './ragdollReferee';
import type { Tool } from './ragdollRules';
import { highest, lowest, makeStandingWorld, makeWorld, pinGap, run } from './ragdollTestkit.testkit';
import type { ThingEntity } from './ragdollEntities';
import type { RagdollWorld } from './ragdollWorld';

const speedOf = (world: RagdollWorld, thing: ThingEntity): number => {
  const v = world.M.Body.getVelocity(thing.body);
  return Math.hypot(v.x, v.y);
};

/** A dummy on its feet. */
function standing(world: RagdollWorld, x: number): FigureEntity {
  const figure = world.addFigure(x, world.height - FIGURE_BOTTOM - 2)!;
  run(world, 120);
  expect(world.balance.stance(figure.id)).toBe('up');
  return figure;
}

/** Was the dummy knocked down at any time in these frames? */
function knockedDown(world: RagdollWorld, figure: FigureEntity, frames: number): boolean {
  let down = false;
  run(world, frames, () => (down ||= world.balance.stance(figure.id) === 'down'));
  return down;
}

describe('plank', () => {
  it('stays where it is put and holds things up', () => {
    const world = makeWorld();
    const plank = world.addThing('plank', 450, 380)!;
    const crate = world.addThing('crate', 450, 250)!;
    run(world, 180);
    expect(plank.body.position.y).toBe(380);
    expect(crate.body.position.y).toBeCloseTo(380 - 7 - 22, 0);
  });

  it('is somewhere a dummy can stand', () => {
    const world = makeStandingWorld();
    world.addThing('plank', 450, 380);
    const figure = world.addFigure(450, 373 - FIGURE_BOTTOM - 2)!;
    run(world, 300);
    expect(world.balance.stance(figure.id)).toBe('up');
    expect(Math.abs(lowest(figure) - 373)).toBeLessThan(4);
  });

  it('can be tilted into a ramp that things slide or roll down', () => {
    const world = makeWorld();
    world.addThing('plank', 450, 380, 0.4);
    const ball = world.addThing('ball', 420, 300)!;
    run(world, 120);
    expect(ball.body.position.x).toBeGreaterThan(520);
  });
});

describe('domino', () => {
  it('is set down on its end on whatever is just below the tap', () => {
    const world = makeWorld();
    const onFloor = world.addThing('domino', 200, world.height - 60)!;
    expect(onFloor.body.position.y).toBeCloseTo(world.height - 28, 0);
    world.addThing('plank', 600, 400);
    const onPlank = world.addThing('domino', 600, 330)!;
    expect(onPlank.body.position.y).toBeCloseTo(393 - 28, 0);
    run(world, 180);
    expect(Math.abs(onFloor.body.angle)).toBeLessThan(0.05);
    expect(Math.abs(onPlank.body.angle)).toBeLessThan(0.05);
  });

  it('dropped from high up simply falls', () => {
    const world = makeWorld();
    const domino = world.addThing('domino', 200, 120)!;
    expect(domino.body.position.y).toBe(120);
  });

  it('topples its neighbours, all down the line', () => {
    const world = makeWorld();
    const row = Array.from({ length: 6 }, (_, i) => world.addThing('domino', 250 + i * 34, world.height - 30)!);
    run(world, 30);
    world.M.Body.setAngularVelocity(row[0].body, 0.09);
    world.M.Body.setVelocity(row[0].body, { x: 2, y: 0 });
    run(world, 300);
    // Each ends up leaning on the next, and the last lies flat.
    for (const domino of row) expect(Math.abs(domino.body.angle)).toBeGreaterThan(0.3);
    expect(Math.abs(row[row.length - 1].body.angle)).toBeGreaterThan(1.2);
  });

  it.each([22, 48])('goes all the way down however they are spaced (%i apart)', (spacing) => {
    const world = makeWorld();
    const row = Array.from({ length: 10 }, (_, i) => world.addThing('domino', 150 + i * spacing, world.height - 30)!);
    run(world, 30);
    expect(row.every((domino) => Math.abs(domino.body.angle) < 0.05)).toBe(true);
    world.M.Body.setAngularVelocity(row[0].body, 0.06);
    world.M.Body.setVelocity(row[0].body, { x: 1.3, y: 0 });
    run(world, 480);
    expect(row.filter((domino) => Math.abs(domino.body.angle) > 0.3)).toHaveLength(10);
  });
});

describe('bowling ball', () => {
  it('is much heavier than the beach ball', () => {
    const world = makeWorld();
    const bowling = world.addThing('bowling', 200, 300)!;
    const beach = world.addThing('ball', 600, 300)!;
    expect(bowling.body.mass).toBeGreaterThan(beach.body.mass * 5);
  });

  it('rolled along the floor, knocks a standing dummy over and counts as a strike', () => {
    const world = makeStandingWorld();
    const figure = standing(world, 560);
    const bowling = world.addThing('bowling', 300, world.height - 20)!;
    world.M.Body.setVelocity(bowling.body, { x: 13, y: 0 });
    const referee = new Referee();
    const goals: string[] = [];
    let down = false;
    run(world, 60, () => {
      for (const award of referee.judge(world.drain(), world.observe(), 1000 / 60, 1)) if (award.goal) goals.push(award.goal);
      down ||= world.balance.stance(figure.id) === 'down';
    });
    expect(down).toBe(true);
    expect(goals).toContain('strike');
  });
});

describe('bumper', () => {
  it('flings away whatever touches it, faster than it arrived', () => {
    const world = makeWorld();
    const bumper = world.addThing('bumper', 450, 420)!;
    const ball = world.addThing('ball', 456, 360)!;
    let fastest = 0;
    const bounces: string[] = [];
    run(world, 60, () => {
      fastest = Math.max(fastest, speedOf(world, ball));
      for (const event of world.drain()) if (event.type === 'bounce') bounces.push(event.gadget);
    });
    expect(bounces).toContain('bumper');
    expect(fastest).toBeGreaterThan(9);
    expect(bumper.body.position).toEqual({ x: 450, y: 420 });
  });

  it('knocks a standing dummy off its feet', () => {
    const world = makeStandingWorld();
    const figure = standing(world, 450);
    world.addThing('bumper', 490, world.height - 70);
    expect(knockedDown(world, figure, 30)).toBe(true);
  });

  it('does not count towards the trampoline goal', () => {
    const referee = new Referee();
    const view = {
      id: 1,
      x: 400,
      y: 300,
      angle: 0,
      speed: 5,
      touching: new Set<never>(),
      inWind: false,
      held: false,
      roped: false,
      balloons: 0,
      rocket: false,
      upright: false,
    };
    const bump = {
      type: 'bounce' as const,
      at: { x: 0, y: 0 },
      speed: 10,
      gadget: 'bumper' as const,
      thing: 9,
      target: { kind: 'figure' as const, id: 1 },
    };
    const awards = referee.judge([bump, bump, bump, bump], { width: 900, height: 600, figures: [view], magnetStuck: 0 }, 16, 1);
    expect(awards.map((award) => award.goal)).not.toContain('bounce');
  });
});

describe('spinner', () => {
  it('turns by itself, and a tap sends it the other way', () => {
    const world = makeWorld();
    const spinner = world.addThing('spinner', 450, 300)!;
    run(world, 30);
    const first = spinner.body.angle;
    expect(Math.abs(first)).toBeGreaterThan(0.8);
    expect(world.tapThing(spinner)).toBe('reversed');
    run(world, 30);
    expect(spinner.body.angle).toBeCloseTo(0, 1);
    expect(spinner.body.position).toEqual({ x: 450, y: 300 });
  });

  it('bats a standing dummy over', () => {
    const world = makeStandingWorld();
    const figure = standing(world, 450);
    world.addThing('spinner', 540, world.height - 85);
    expect(knockedDown(world, figure, 150)).toBe(true);
  });

  it('set low over a dummy, never forces it out of the room or apart', () => {
    const world = makeStandingWorld();
    const figure = world.addFigure(450, 500)!;
    world.addThing('spinner', 450, world.height - 40);
    let worstGap = 0;
    let deepest = 0;
    run(world, 900, () => {
      worstGap = Math.max(worstGap, pinGap(figure));
      deepest = Math.max(deepest, lowest(figure) - world.height);
    });
    expect(world.figures.size).toBe(1);
    expect(worstGap).toBeLessThan(10);
    expect(deepest).toBeLessThan(18);
    expect(highest(figure)).toBeGreaterThan(-18);
  });
});

describe('wrecking ball', () => {
  const chainOf = (world: RagdollWorld) => [...world.ropes.values()].find((rope) => rope.chain)!;

  it('hangs on a chain straight below its hook, where it was put', () => {
    const world = makeWorld();
    const ball = world.addThing('wrecker', 450, 400)!;
    run(world, 240);
    const chain = chainOf(world);
    expect(chain.b.body).toBeNull();
    expect(anchorPoint(chain.b).x).toBe(450);
    expect(anchorPoint(chain.b).y).toBeLessThan(250);
    expect(ball.body.position.x).toBeCloseTo(450, 0);
    expect(Math.abs(ball.body.position.y - 400)).toBeLessThan(6);
  });

  it('pulled back and let go, swings through and knocks a dummy over', () => {
    const world = makeStandingWorld();
    const ball = world.addThing('wrecker', 450, world.height - 100)!;
    const chain = chainOf(world);
    const hook = anchorPoint(chain.b);
    const away = { x: hook.x - chain.length * Math.sin(1.2), y: hook.y + chain.length * Math.cos(1.2) };
    world.grab(1, ball, ball.body, { ...ball.body.position }, 0);
    run(world, 120, (frame) => world.dragTo(1, away, frame * 16.7, false));
    // The dummy steps into the way once the ball has been pulled back.
    const figure = standing(world, 450);
    world.release(1, 5000, false);
    let down = false;
    let reached = Infinity;
    let stretched = 0;
    let furthest = 0;
    run(world, 150, () => {
      down ||= world.balance.stance(figure.id) === 'down';
      reached = Math.min(reached, Math.abs(ball.body.position.x - 450));
      furthest = Math.max(furthest, ball.body.position.x);
      stretched = Math.max(stretched, Math.hypot(ball.body.position.x - hook.x, ball.body.position.y - hook.y) - chain.length);
    });
    expect(down).toBe(true);
    expect(furthest).toBeGreaterThan(470);
    expect(reached).toBeLessThan(40);
    expect(stretched).toBeLessThan(24);
  });

  it('takes its chain with it, and drops if the chain is binned', () => {
    const world = makeWorld();
    const first = world.addThing('wrecker', 300, 300)!;
    world.addThing('wrecker', 600, 300);
    world.remove(first);
    expect(world.ropes.size).toBe(1);
    const second = [...world.things.values()][0];
    world.remove(chainOf(world));
    expect(world.things.size).toBe(1);
    run(world, 180);
    expect(second.body.position.y).toBeCloseTo(world.height - 27, 0);
  });

  it('does not use up any of the ropes', () => {
    const world = makeWorld(1400, 600);
    for (let i = 0; i < 4; i++) world.addThing('wrecker', 200 + i * 300, 300);
    expect(world.count('rope')).toBe(0);
    expect(CAPS.rope).toBeGreaterThan(0);
  });
});

describe('the new objects in the toolbox', () => {
  it.each(['plank', 'domino', 'bowling', 'bumper', 'spinner', 'wrecker', 'mat', 'seesaw', 'tornado', 'portal'] as const)('a tap puts down a %s', (item) => {
    const world = makeWorld();
    const hands = new Hands({ world: () => world, tool: (): Tool => item, dummy: () => 'mix', paused: () => false, tell: () => {} });
    hands.down(1, { x: 450, y: 300 }, { x: 450, y: 300 }, 0, 6);
    hands.up(1, { x: 450, y: 300 }, 60, false);
    expect([...world.things.values()].map((thing) => thing.item)).toEqual([item]);
  });

  it('turns no gadget that has no handle with the mouse wheel', () => {
    const world = makeWorld();
    const bumper = world.addThing('bumper', 450, 300)!;
    const hands = new Hands({ world: () => world, tool: (): Tool => 'hand', dummy: () => 'mix', paused: () => false, tell: () => {} });
    hands.wheel({ x: 450, y: 300 }, 1, 6);
    expect(bumper.angle).toBe(0);
  });
});

describe('crash mat', () => {
  it('spares a dummy a fall that would wear it down on the floor', () => {
    const healthAfterFall = (soft: boolean): number => {
      const world = makeWorld();
      if (soft) world.addThing('mat', 450, 590);
      const figure = world.addFigure(450, 80)!;
      for (const body of figure.rig.list) world.M.Body.setVelocity(body, { x: 0, y: 20 });
      run(world, 60);
      return figure.health;
    };
    expect(healthAfterFall(false)).toBeLessThan(100);
    expect(healthAfterFall(true)).toBe(100);
  });
});

describe('seesaw', () => {
  it('stands on the floor and launches a dummy when a weight lands on the other end', () => {
    const world = makeWorld();
    const seesaw = world.addThing('seesaw', 450, 560)!;
    const middle = { ...seesaw.body.position };
    expect(middle.y).toBeCloseTo(world.height - 40, 0);
    const figure = world.addFigure(375, 480)!;
    run(world, 90);
    const before = figure.rig.parts.chest.position.y;
    world.addThing('weight', 535, 60);
    let top = before;
    run(world, 150, () => {
      top = Math.min(top, figure.rig.parts.chest.position.y);
    });
    expect(before - top).toBeGreaterThan(80);
    expect(Math.hypot(seesaw.body.position.x - middle.x, seesaw.body.position.y - middle.y)).toBeLessThan(6);
    world.remove(seesaw);
    expect(world.ropes.size).toBe(0);
  });
});

describe('tornado', () => {
  it('lifts a dummy off the floor and keeps it in one piece', () => {
    const world = makeWorld();
    world.addThing('tornado', 450, 590);
    const figure = world.addFigure(450, 520)!;
    let top = Infinity;
    run(world, 300, () => {
      top = Math.min(top, figure.rig.parts.chest.position.y);
    });
    expect(top).toBeLessThan(world.height - 200);
    expect(pinGap(figure)).toBeLessThan(6);
  });
});

describe('portals', () => {
  it('one alone does nothing; with two, a dummy comes out of the other still in one piece', () => {
    const world = makeWorld();
    world.addThing('portal', 200, 300);
    const first = world.addFigure(200, 200)!;
    run(world, 60);
    expect(first.rig.parts.chest.position.x).toBeLessThan(350);
    world.remove(first);

    world.addThing('portal', 700, 300);
    const figure = world.addFigure(200, 160)!;
    let warps = 0;
    run(world, 120, () => {
      warps += world.drain().filter((event) => event.type === 'warp').length;
    });
    expect(warps).toBe(2);
    expect(figure.rig.parts.chest.position.x).toBeGreaterThan(550);
    expect(pinGap(figure)).toBeLessThan(6);
  });

  it('leave a seesaw where it is pinned', () => {
    const world = makeWorld();
    const seesaw = world.addThing('seesaw', 200, 560)!;
    world.addThing('portal', 200, 560);
    world.addThing('portal', 700, 300);
    run(world, 30);
    expect(seesaw.body.position.x).toBeCloseTo(200, 0);
  });
});
