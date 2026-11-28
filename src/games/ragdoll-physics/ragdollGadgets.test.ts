/** What each gadget does to the things in the room, on the real Matter.js. */
import { describe, expect, it } from 'vitest';
import { CANNON } from './ragdollActions';
import type { SimEvent } from './ragdollEntities';
import { fastest, highest, lowest, makeWorld, pinGap, run } from './ragdollTestkit.testkit';
import { THING_SPECS, snapAngle } from './ragdollThings';
import type { RagdollWorld } from './ragdollWorld';

/** Runs the room and returns every event it reported. */
function listen(world: RagdollWorld, frames: number, each?: (frame: number) => void): SimEvent[] {
  const heard: SimEvent[] = [];
  run(world, frames, (frame) => {
    heard.push(...world.drain());
    each?.(frame);
  });
  return heard;
}

describe('trampoline', () => {
  it('bounces a dummy several times, a little lower each time, without it touching the floor', () => {
    const world = makeWorld();
    world.addThing('trampoline', 450, 520);
    world.addFigure(450, 150);
    let floored = false;
    const bounces = listen(world, 480, () => (floored ||= world.observe().figures[0].touching.has('floor'))).filter(
      (event) => event.type === 'bounce',
    );
    expect(bounces.length).toBeGreaterThanOrEqual(3);
    const speeds = bounces.map((event) => (event.type === 'bounce' ? event.speed : 0));
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeLessThan(speeds[i - 1]);
    expect(floored).toBe(false);
  });
});

describe('spring pad', () => {
  it('launches what lands on it high up the room, then needs a moment', () => {
    const world = makeWorld();
    const pad = world.addThing('spring', 450, 590)!;
    const figure = world.addFigure(450, 380)!;
    let top = Infinity;
    let worstGap = 0;
    const events = listen(world, 150, () => {
      top = Math.min(top, highest(figure));
      worstGap = Math.max(worstGap, pinGap(figure));
    });
    expect(events.some((event) => event.type === 'bounce' && event.gadget === 'spring')).toBe(true);
    expect(top).toBeLessThan(world.height * 0.2);
    expect(worstGap).toBeLessThan(5);
    expect(pad.rest).toBeGreaterThanOrEqual(0);
  });
});

describe('fan', () => {
  it('holds a dummy in the air', () => {
    const world = makeWorld();
    world.addThing('fan', 450, 575);
    const figure = world.addFigure(450, 250)!;
    let aloft = 0;
    run(world, 480, () => {
      const view = world.observe().figures[0];
      if (view.touching.size === 0 && view.inWind) aloft++;
    });
    expect(aloft).toBeGreaterThan(420);
    expect(lowest(figure)).toBeLessThan(world.height - 150);
  });

  it('turns an eighth of a circle at a tap', () => {
    const world = makeWorld();
    const fan = world.addThing('fan', 450, 300)!;
    expect(world.tapThing(fan)).toBe('turned');
    expect(fan.angle).toBeCloseTo(-Math.PI / 4, 5);
    expect(fan.body.angle).toBeCloseTo(-Math.PI / 4, 5);
  });
});

describe('magnet', () => {
  const setUp = (on: boolean) => {
    const world = makeWorld();
    const magnet = world.addThing('magnet', 450, 330)!;
    if (!on) expect(world.tapThing(magnet)).toBe('magnet-off');
    world.addFigure(330, 450);
    world.addThing('crate', 560, 500);
    world.addThing('ball', 420, 520);
    world.addThing('crate', 360, 200);
    let most = 0;
    run(world, 480, () => (most = Math.max(most, world.observe().magnetStuck)));
    return most;
  };

  it('gathers things and holds them', () => {
    expect(setUp(true)).toBeGreaterThanOrEqual(3);
  });

  it('does nothing when switched off', () => {
    expect(setUp(false)).toBe(0);
  });
});

describe('conveyor', () => {
  it('carries a crate along, the way the belt runs, and a tap reverses it', () => {
    const world = makeWorld();
    const belt = world.addThing('conveyor', 300, 420)!;
    const crate = world.addThing('crate', 290, 385)!;
    expect(belt.dir).toBe(1);
    run(world, 45);
    expect(crate.body.position.x).toBeGreaterThan(330);
    expect(world.tapThing(belt)).toBe('reversed');
    const back = world.addThing('crate', 320, 300)!;
    run(world, 60);
    expect(back.body.position.x).toBeLessThan(290);
  });

  it('starts by carrying things towards the middle of the room', () => {
    const world = makeWorld();
    expect(world.addThing('conveyor', 800, 400)!.dir).toBe(-1);
  });
});

describe('ice', () => {
  /** How far a dummy slides sideways while on a tilted slab. */
  const slide = (frictionless: boolean): number => {
    const world = makeWorld(1400, 600);
    for (const [x, y] of [
      [200, 500],
      [383, 549],
    ]) {
      const slab = world.addThing('ice', x, y, 0.26)!;
      if (!frictionless) Object.assign(slab.body, { friction: 1, frictionStatic: 1 });
    }
    const figure = world.addFigure(160, 380)!;
    let slid = 0;
    let last = figure.rig.parts.chest.position.x;
    run(world, 300, () => {
      const view = world.observe().figures[0];
      if (view.touching.has('ice')) slid += Math.abs(view.x - last);
      last = view.x;
    });
    return slid;
  };

  it('keeps its slipperiness although Matter gives every still body full grip', () => {
    const slippery = slide(true);
    expect(slippery).toBeGreaterThan(220);
    expect(slippery).toBeGreaterThan(slide(false) * 2);
  });
});

describe('cannon', () => {
  it('fires a dummy lying beside it head first across most of the room', () => {
    const world = makeWorld();
    const cannon = world.addThing('cannon', 90, 560)!;
    const figure = world.addFigure(175, 480)!;
    run(world, 90);
    world.drain();
    const from = figure.rig.parts.chest.position.x;
    expect(world.tapThing(cannon)).toBe('fired');
    const [fired] = world.drain().filter((event) => event.type === 'fired');
    expect(fired).toMatchObject({ target: { kind: 'figure', id: figure.id } });
    const { head, hips } = figure.rig.parts;
    expect(head.position.x).toBeGreaterThan(hips.position.x);
    let far = 0;
    let worstGap = 0;
    run(world, 240, () => {
      far = Math.max(far, figure.rig.parts.chest.position.x - from);
      worstGap = Math.max(worstGap, pinGap(figure));
    });
    expect(far).toBeGreaterThan(world.width * 0.5);
    expect(worstGap).toBeLessThan(5);
  });

  it('fires a foam ball when nothing is near, and not again until it has rested', () => {
    const world = makeWorld();
    const cannon = world.addThing('cannon', 90, 560)!;
    expect(world.fire(cannon)).toBe(true);
    expect(world.fire(cannon)).toBe(false);
    expect([...world.things.values()].map((thing) => thing.item)).toEqual(['cannon', 'foam']);
    run(world, Math.ceil(CANNON.restMs / 16) + 1);
    expect(world.fire(cannon)).toBe(true);
  });

  it('points inwards when put down on the right', () => {
    const world = makeWorld();
    const cannon = world.addThing('cannon', 820, 560)!;
    expect(Math.cos(cannon.angle)).toBeLessThan(0);
    expect(Math.sin(cannon.angle)).toBeLessThan(0);
  });
});

describe('boom puff', () => {
  it('throws a dummy high without pulling it apart', () => {
    const world = makeWorld();
    const figure = world.addFigure(450, 480)!;
    run(world, 120);
    world.boom({ x: 460, y: 590 });
    expect(world.drain().some((event) => event.type === 'boom')).toBe(true);
    let top = Infinity;
    let worstGap = 0;
    run(world, 240, () => {
      top = Math.min(top, highest(figure));
      worstGap = Math.max(worstGap, pinGap(figure));
    });
    expect(top).toBeLessThan(world.height * 0.4);
    expect(worstGap).toBeLessThan(5);
  });

  it('leaves gadgets and faraway things where they are', () => {
    const world = makeWorld();
    const fan = world.addThing('fan', 200, 500)!;
    const far = world.addThing('crate', 850, 578)!;
    run(world, 30);
    world.boom({ x: 220, y: 520 });
    expect(fan.body.position).toEqual({ x: 200, y: 500 });
    expect(Math.hypot(world.M.Body.getVelocity(far.body).x, world.M.Body.getVelocity(far.body).y)).toBeLessThan(0.5);
  });
});

describe('rockets', () => {
  it('takes a dummy to the top after its fuse, then burns out', () => {
    const world = makeWorld();
    const figure = world.addFigure(450, 480)!;
    run(world, 120);
    expect(world.addRocket(figure, figure.rig.parts.chest, figure.rig.parts.chest.position)).not.toBeNull();
    expect(world.addRocket(figure, figure.rig.parts.chest, figure.rig.parts.chest.position)).toBeNull();
    let top = Infinity;
    let worstGap = 0;
    const events = listen(world, 240, () => {
      top = Math.min(top, highest(figure));
      worstGap = Math.max(worstGap, pinGap(figure));
    });
    const kinds = events.map((event) => event.type).filter((type) => type === 'ignite' || type === 'burnout');
    expect(kinds).toEqual(['ignite', 'burnout']);
    expect(top).toBeLessThan(world.height * 0.2);
    expect(worstGap).toBeLessThan(5);
    expect(world.rockets).toHaveLength(0);
  });

  it('flies off by itself when put down alone, and is gone after a while', () => {
    const world = makeWorld();
    const firework = world.addThing('firework', 450, 560)!;
    let top = Infinity;
    const events = listen(world, 60 * 8, () => (top = Math.min(top, firework.body.position.y)));
    expect(top).toBeLessThan(world.height * 0.3);
    expect(events.some((event) => event.type === 'expired')).toBe(true);
    expect(world.things.size).toBe(0);
  });
});

describe('balloons', () => {
  const lift = (count: number): number => {
    const world = makeWorld();
    const figure = world.addFigure(450, 480)!;
    run(world, 90);
    for (let i = 0; i < count; i++) world.addBalloon({ body: figure.rig.parts.chest, at: { x: (i - 1) * 3, y: -10 } }, i);
    run(world, 480);
    return lowest(figure);
  };

  it('take three to lift a dummy off the floor', () => {
    expect(lift(2)).toBeGreaterThan(590);
    expect(lift(3)).toBeLessThan(300);
  });

  it('pop, with their string', () => {
    const world = makeWorld();
    const figure = world.addFigure(450, 400)!;
    const balloon = world.addBalloon({ body: figure.rig.parts.head, at: { x: 0, y: 0 } }, 2)!;
    world.pop(balloon);
    expect([world.balloons.size, world.ropes.size]).toEqual([0, 0]);
    expect(world.drain()).toContainEqual(expect.objectContaining({ type: 'pop', color: 2 }));
  });
});

describe('handles', () => {
  it('turn in fifteen-degree clicks', () => {
    expect(snapAngle(0.05)).toBe(0);
    expect(snapAngle(0.2)).toBeCloseTo(Math.PI / 12, 6);
    const world = makeWorld();
    const slab = world.addThing('ice', 450, 300)!;
    world.turnThing(slab, 0.5);
    expect(slab.body.angle).toBeCloseTo(Math.PI / 6, 6);
  });

  it('give round gadgets a way to point without turning their bodies', () => {
    const world = makeWorld();
    const cannon = world.addThing('cannon', 200, 500)!;
    world.turnThing(cannon, -Math.PI / 2);
    expect(cannon.body.angle).toBe(0);
    expect(cannon.angle).toBeCloseTo(-Math.PI / 2, 6);
    expect(THING_SPECS.magnet.handle).toBe(0);
  });

  it('slide a gadget about without letting it leave the room', () => {
    const world = makeWorld();
    const fan = world.addThing('fan', 300, 300)!;
    world.moveThing(fan, { x: 4000, y: -200 });
    expect(fan.body.bounds.max.x).toBeLessThanOrEqual(world.width);
    expect(fan.body.bounds.min.y).toBeGreaterThanOrEqual(0);
  });
});

describe('what the room reports', () => {
  it('names both sides of a knock, once for each pair', () => {
    const world = makeWorld();
    world.addFigure(450, 200);
    const knocks = [] as Extract<SimEvent, { type: 'impact' }>[];
    run(world, 62);
    for (const event of world.drain()) if (event.type === 'impact') knocks.push(event);
    expect(knocks).toHaveLength(1);
    const sides = [knocks[0].a.kind, knocks[0].b.kind].sort();
    expect(sides).toEqual(['figure', 'room']);
    expect(knocks[0].speed).toBeGreaterThan(5);
    expect(fastest(world, [...world.figures.values()][0])).toBeLessThan(20);
  });
});
