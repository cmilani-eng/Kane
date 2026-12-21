/**
 * The physics itself, on the real Matter.js: limbs hold together, nothing goes through the floor
 * or walls, dummies come to rest, and the room's bookkeeping stays straight.
 */
import { describe, expect, it } from 'vitest';
import { COLOURS } from './ragdollDummies';
import { CAPS, type FigureEntity } from './ragdollEntities';
import { FLING_SPEED } from './ragdollGrab';
import { LONG_RUN_MS, fastest, lowest, makeWorld, pinGap, run } from './ragdollTestkit.testkit';
import type { RagdollWorld } from './ragdollWorld';

/** Runs the room and notes the worst stretch and the furthest anything got into the floor or walls. */
function watch(world: RagdollWorld, figures: FigureEntity[], frames: number, each?: (frame: number) => void) {
  const worst = { gap: 0, floor: 0, wall: 0 };
  run(world, frames, (frame) => {
    each?.(frame);
    for (const figure of figures) {
      worst.gap = Math.max(worst.gap, pinGap(figure));
      worst.floor = Math.max(worst.floor, lowest(figure) - world.height);
      for (const body of figure.rig.list) {
        worst.wall = Math.max(worst.wall, -body.bounds.min.x, body.bounds.max.x - world.width, -body.bounds.min.y);
      }
    }
  });
  return worst;
}

const speedUp = (world: RagdollWorld, figure: FigureEntity, x: number, y: number): void => {
  for (const body of figure.rig.list) world.M.Body.setVelocity(body, { x, y });
};

describe('a dropped dummy', () => {
  it('lands without coming apart or sinking, and then lies still', () => {
    const world = makeWorld();
    const figure = world.addFigure(450, 100)!;
    const worst = watch(world, [figure], 360);
    expect(worst.gap).toBeLessThan(4);
    expect(worst.floor).toBeLessThan(6);
    expect(fastest(world, figure)).toBeLessThan(0.4);
    expect(Math.abs(lowest(figure) - world.height)).toBeLessThan(2);
  });

  it('keeps every joint inside its limits once at rest', () => {
    const world = makeWorld();
    const figure = world.addFigure(450, 100)!;
    run(world, 420);
    for (const { spec, parent, child } of figure.rig.joints) {
      const bend = child.angle - parent.angle;
      expect(bend, spec.child).toBeGreaterThan(spec.min - 0.12);
      expect(bend, spec.child).toBeLessThan(spec.max + 0.12);
    }
  });
});

describe('rough treatment', () => {
  it.each([
    ['straight down', 0, 28],
    ['into the side', 27, 6],
    ['up and away', -20, -20],
    ['into a corner', 27, 27],
  ])('flung %s at top speed stays in one piece and inside the room', (_name, x, y) => {
    const world = makeWorld();
    const figure = world.addFigure(450, 250)!;
    speedUp(world, figure, x, y);
    const worst = watch(world, [figure], 420);
    expect(worst.gap).toBeLessThan(8);
    expect(worst.floor).toBeLessThan(14);
    expect(worst.wall).toBeLessThan(18);
    expect(world.figures.size).toBe(1);
    expect(fastest(world, figure)).toBeLessThan(0.6);
  });

  it('survives the heavy weight landing on it', () => {
    const world = makeWorld();
    const figure = world.addFigure(450, 480)!;
    run(world, 120);
    const weight = world.addThing('weight', figure.rig.parts.chest.position.x, 60)!;
    let sunk = 0;
    const worst = watch(world, [figure], 300, () => (sunk = Math.max(sunk, weight.body.bounds.max.y - world.height)));
    expect(worst.gap).toBeLessThan(5);
    expect(worst.floor).toBeLessThan(10);
    expect(sunk).toBeLessThan(14);
    expect(fastest(world, figure)).toBeLessThan(0.6);
  });

  it('does not stretch when swung about by one hand', () => {
    const world = makeWorld();
    const figure = world.addFigure(450, 300)!;
    const hand = figure.rig.parts.armLL;
    world.grab(1, figure, hand, { ...hand.position }, 0);
    const worst = watch(world, [figure], 480, (frame) => {
      world.dragTo(1, { x: 450 + Math.sin(frame / 7) * 380, y: 300 + Math.cos(frame / 5) * 260 }, frame * 16.7, false);
    });
    expect(worst.gap).toBeLessThan(5);
    expect(worst.floor).toBeLessThan(10);
    expect(world.figures.size).toBe(1);
  });

  it('hangs still from the hand that holds it', () => {
    const world = makeWorld();
    const figure = world.addFigure(450, 200)!;
    const head = figure.rig.parts.head;
    world.grab(1, figure, head, { ...head.position }, 0);
    run(world, 300, (frame) => world.dragTo(1, { x: 450, y: 150 }, frame * 16.7, false));
    let twitch = 0;
    run(world, 120, () => (twitch = Math.max(twitch, fastest(world, figure))));
    expect(twitch).toBeLessThan(0.15);
  });

  it('keeps a full room of dummies in one piece, creeping rather than buzzing', () => {
    const world = makeWorld();
    const figures = Array.from({ length: CAPS.figure }, (_, i) => world.addFigure(380 + (i % 3) * 60, 60 + i * 40, i % COLOURS)!);
    for (let i = 0; i < 6; i++) world.addThing('crate', 300 + i * 60, 40);
    const worst = watch(world, figures, 900);
    expect(worst.gap).toBeLessThan(6);
    expect(worst.floor).toBeLessThan(12);
    // Over a last second, a typical part has barely moved.
    const parts = figures.flatMap((figure) => figure.rig.list);
    const before = parts.map((body) => ({ ...body.position }));
    run(world, 60);
    const moved = parts.map((body, i) => Math.hypot(body.position.x - before[i].x, body.position.y - before[i].y));
    moved.sort((a, b) => a - b);
    expect(moved[Math.floor(moved.length / 2)]).toBeLessThan(6);
    expect(world.figures.size).toBe(CAPS.figure);
  }, LONG_RUN_MS);
});

describe('throwing', () => {
  const swipe = (world: RagdollWorld, figure: FigureEntity, dx: number, dy: number): number => {
    const chest = figure.rig.parts.chest;
    const from = { ...chest.position };
    world.grab(1, figure, chest, from, 0);
    run(world, 6, (frame) => {
      const part = (frame + 1) / 6;
      world.dragTo(1, { x: from.x + dx * part, y: from.y + dy * part }, (frame + 1) * 16, false);
    });
    return world.release(1, 6 * 16, true);
  };

  it('sends a quick swipe flying, tumbling the way it was thrown, but never too fast', () => {
    const world = makeWorld();
    const figure = world.addFigure(200, 300)!;
    expect(swipe(world, figure, 260, -140)).toBeGreaterThan(10);
    const chest = figure.rig.parts.chest;
    const speed = world.M.Body.getVelocity(chest);
    expect(speed.x).toBeGreaterThan(8);
    expect(speed.y).toBeLessThan(-3);
    expect(Math.hypot(speed.x, speed.y)).toBeLessThan(FLING_SPEED * 1.3);
    expect(world.M.Body.getAngularVelocity(chest)).toBeGreaterThan(0.05);
  });

  it('only sets down something let go without a swipe', () => {
    const world = makeWorld();
    const figure = world.addFigure(450, 300)!;
    const chest = figure.rig.parts.chest;
    world.grab(1, figure, chest, { ...chest.position }, 0);
    run(world, 60);
    expect(world.release(1, 2000, true)).toBe(0);
  });

  it('carries a held dummy about while paused without giving it any speed', () => {
    const world = makeWorld();
    const figure = world.addFigure(200, 300)!;
    world.addBalloon({ body: figure.rig.parts.chest, at: { x: 0, y: -10 } });
    const balloon = [...world.balloons.values()][0];
    const offset = balloon.body.position.x - figure.rig.parts.chest.position.x;
    const chest = figure.rig.parts.chest;
    world.grab(1, figure, chest, { ...chest.position }, 0);
    world.dragTo(1, { x: 600, y: 250 }, 100, true);
    expect(chest.position.x).toBeCloseTo(600, 0);
    expect(balloon.body.position.x - chest.position.x).toBeCloseTo(offset, 0);
    expect(fastest(world, figure)).toBeCloseTo(0, 5);
  });
});

describe('the room', () => {
  it('stops adding at each cap', () => {
    const world = makeWorld(1400, 800);
    for (let i = 0; i < CAPS.figure; i++) expect(world.addFigure(80 + i * 150, 300)).not.toBeNull();
    expect(world.addFigure(500, 100)).toBeNull();
    for (let i = 0; i < CAPS.gadget; i++) expect(world.addThing('ice', 100 + i * 100, 500)).not.toBeNull();
    expect(world.addThing('fan', 500, 100)).toBeNull();
    for (let i = 0; i < CAPS.loose; i++) expect(world.addThing('ball', 40 + i * 60, 100)).not.toBeNull();
    expect(world.addThing('crate', 500, 100)).toBeNull();
    const chest = [...world.figures.values()][0].rig.parts.chest;
    for (let i = 0; i < CAPS.balloon; i++) expect(world.addBalloon({ body: chest, at: { x: 0, y: 0 } })).not.toBeNull();
    expect(world.addBalloon({ body: chest, at: { x: 0, y: 0 } })).toBeNull();
  });

  it('puts nothing inside a wall, however near the edge it is placed', () => {
    const world = makeWorld();
    const figure = world.addFigure(-50, 900)!;
    const crate = world.addThing('crate', 2000, -80)!;
    for (const body of [...figure.rig.list, crate.body]) {
      expect(body.bounds.min.x).toBeGreaterThanOrEqual(0);
      expect(body.bounds.max.x).toBeLessThanOrEqual(world.width);
      expect(body.bounds.min.y).toBeGreaterThanOrEqual(0);
      expect(body.bounds.max.y).toBeLessThanOrEqual(world.height);
    }
  });

  it('takes a dummy away along with its balloons, ropes and rockets, and anyone holding it', () => {
    const world = makeWorld();
    const figure = world.addFigure(300, 400)!;
    const other = world.addFigure(600, 400)!;
    const chest = figure.rig.parts.chest;
    world.addBalloon({ body: chest, at: { x: 0, y: 0 } });
    world.addRope({ body: chest, at: { x: 0, y: 0 } }, { body: other.rig.parts.chest, at: { x: 0, y: 0 } });
    world.addRocket(figure, chest, chest.position);
    world.grab(7, figure, chest, { ...chest.position }, 0);
    world.remove(figure);
    expect([world.figures.size, world.balloons.size, world.ropes.size, world.rockets.length, world.grabs.size]).toEqual([
      1, 0, 0, 0, 0,
    ]);
    expect(world.owner(chest)).toBeUndefined();
    run(world, 30);
  });

  it('empties completely when cleared', () => {
    const world = makeWorld();
    const figure = world.addFigure(300, 400)!;
    world.addThing('magnet', 600, 300);
    world.addBalloon({ body: figure.rig.parts.head, at: { x: 0, y: 0 } });
    world.addRope({ body: figure.rig.parts.legLL, at: { x: 0, y: 0 } }, { body: null, at: { x: 100, y: 20 } });
    world.clear();
    expect([world.figures.size, world.things.size, world.balloons.size, world.ropes.size]).toEqual([0, 0, 0, 0]);
    run(world, 10);
    expect(world.drain()).toEqual([]);
  });

  it('keeps everything inside when the screen changes shape', () => {
    const world = makeWorld();
    const figure = world.addFigure(820, 450)!;
    const fan = world.addThing('fan', 860, 100)!;
    run(world, 90);
    world.resize(420, 700);
    run(world, 150);
    expect(world.figures.size).toBe(1);
    for (const body of [...figure.rig.list, fan.body]) {
      expect(body.bounds.min.x).toBeGreaterThan(-6);
      expect(body.bounds.max.x).toBeLessThan(426);
      expect(body.bounds.max.y).toBeLessThan(706);
    }
    expect(Math.abs(lowest(figure) - 700)).toBeLessThan(3);
  });

  it('moves a dummy\'s balloons by the same amount as the dummy when the screen changes shape', () => {
    const world = makeWorld();
    const figure = world.addFigure(300, 300)!;
    const chest = figure.rig.parts.chest;
    const balloon = world.addBalloon({ body: chest, at: { x: 0, y: 0 } })!;
    const before = balloon.body.position.y - chest.position.y;
    world.resize(world.width, world.height + 300);
    expect(balloon.body.position.y - chest.position.y).toBeCloseTo(before, 3);
  });

  it('keeps the real end of a rope tied to the room where its drawn end is when the screen changes shape', () => {
    const world = makeWorld();
    const figure = world.addFigure(300, 300)!;
    const rope = world.addRope({ body: figure.rig.parts.chest, at: { x: 0, y: 0 } }, { body: null, at: { x: 300, y: 120 } })!;
    world.addThing('wrecker', 500, 400);
    world.resize(world.width + 100, world.height + 300);
    for (const tied of world.ropes.values()) {
      const hook = tied.a.body ? tied.b : tied.a;
      const pinned = tied.a.body ? tied.pin.pointB : tied.pin.pointA;
      expect(pinned.x).toBeCloseTo(hook.at.x, 3);
      expect(pinned.y).toBeCloseTo(hook.at.y, 3);
    }
    expect(world.ropes.size).toBe(2);
    expect(rope.b.at.y).toBeGreaterThan(120);
  });

  it('lifts out a dummy pushed into the floor and removes one that has left the room', () => {
    const world = makeWorld();
    const sunk = world.addFigure(300, 400)!;
    const gone = world.addFigure(600, 400)!;
    for (const body of sunk.rig.list) world.M.Body.setPosition(body, { x: body.position.x, y: body.position.y + 170 });
    for (const body of gone.rig.list) world.M.Body.setPosition(body, { x: body.position.x + 900, y: body.position.y });
    run(world, 1);
    expect(world.figures.has(gone.id)).toBe(false);
    expect(world.drain().some((event) => event.type === 'expired')).toBe(true);
    run(world, 20);
    expect(lowest(sunk)).toBeLessThanOrEqual(world.height + 3);
    expect(sunk.rig.list.every((body) => body.position.y < world.height)).toBe(true);
  });

  it('floats when gravity is off, and every dummy settles', () => {
    const world = makeWorld();
    world.setGravity(0);
    const figure = world.addFigure(450, 300)!;
    run(world, 300);
    expect(figure.rig.parts.chest.position.y).toBeCloseTo(300, 0);
  });
});

describe('picking', () => {
  it('finds the part under the pointer, with a little slack for a finger', () => {
    const world = makeWorld();
    const figure = world.addFigure(450, 300)!;
    const head = figure.rig.parts.head.position;
    expect(world.pick(head, 0)).toMatchObject({ kind: 'solid', entity: figure, body: figure.rig.parts.head });
    expect(world.pick({ x: head.x, y: head.y - 24 }, 4)).toBeNull();
    expect(world.pick({ x: head.x, y: head.y - 24 }, 16)).toMatchObject({ entity: figure });
  });

  it('prefers what is touched dead on over what is only near, and a handle over the rest', () => {
    const world = makeWorld();
    const pad = world.addThing('trampoline', 450, 400)!;
    expect(world.pick({ x: 450 + 82, y: 400 }, 0)).toMatchObject({ kind: 'handle', thing: pad });
    const ball = world.addThing('ball', 450, 368)!;
    expect(world.pick({ x: 450, y: 400 }, 12)).toMatchObject({ kind: 'solid', entity: pad });
    expect(world.pick(ball.body.position, 12)).toMatchObject({ entity: ball });
  });

  it('can pick a rope to throw it away', () => {
    const world = makeWorld();
    const figure = world.addFigure(450, 400)!;
    const rope = world.addRope(
      { body: figure.rig.parts.head, at: { x: 0, y: 0 } },
      { body: null, at: { x: 450, y: 40 } },
    )!;
    expect(world.pick({ x: 451, y: 200 }, 6)).toEqual({ kind: 'rope', rope });
  });
});

describe('ropes', () => {
  it('needs one end that can move, and two different things', () => {
    const world = makeWorld();
    const ice = world.addThing('ice', 300, 300)!;
    const figure = world.addFigure(600, 400)!;
    const hook = { body: null, at: { x: 100, y: 50 } };
    expect(world.addRope(hook, { body: ice.body, at: { x: 0, y: 0 } })).toBeNull();
    expect(
      world.addRope({ body: figure.rig.parts.head, at: { x: 0, y: 0 } }, { body: figure.rig.parts.legLL, at: { x: 0, y: 0 } }),
    ).toBeNull();
    expect(world.addRope(hook, { body: figure.rig.parts.head, at: { x: 0, y: 0 } })).not.toBeNull();
  });

  it('holds a dummy hanging from a hook without stretching it apart', () => {
    const world = makeWorld();
    const figure = world.addFigure(450, 200)!;
    const rope = world.addRope(
      { body: figure.rig.parts.legLL, at: { x: 0, y: 12 } },
      { body: null, at: { x: 450, y: 60 } },
    )!;
    const worst = watch(world, [figure], 600);
    expect(worst.gap).toBeLessThan(4);
    expect(figure.rig.parts.head.position.y).toBeGreaterThan(figure.rig.parts.legLL.position.y + 60);
    expect(lowest(figure)).toBeLessThan(world.height - 40);
    const end = figure.rig.parts.legLL.position;
    expect(Math.hypot(end.x - 450, end.y - 60)).toBeLessThan(rope.length + 22);
  });
});
