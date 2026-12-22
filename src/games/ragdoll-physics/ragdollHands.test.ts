/**
 * What a mouse press or a finger does, from the table in ragdollControls.ts to its effect on a
 * real room.
 */
import { describe, expect, it } from 'vitest';
import { TAP_MS, TAP_PIXELS, isTap, planPress, planTap, pressedTap } from './ragdollControls';
import { BOSS_SKIN, COLOURS, THROWER_SKIN, type DummyChoice } from './ragdollDummies';
import { Hands, type Told } from './ragdollHands';
import type { Vec } from './ragdollMatter';
import type { Tool } from './ragdollRules';
import { makeWorld, run } from './ragdollTestkit.testkit';

function lab(tool: Tool = 'dummy') {
  const world = makeWorld();
  const state = { tool, paused: false, dummy: 'mix' as DummyChoice };
  const told: Told[] = [];
  const hands = new Hands({
    world: () => world,
    tool: () => state.tool,
    dummy: () => state.dummy,
    paused: () => state.paused,
    tell: (message) => told.push(message),
  });
  const tap = (at: Vec, pointer = 1) => {
    hands.down(pointer, at, at, 0, 6);
    hands.up(pointer, at, 80, false);
  };
  const drag = (from: Vec, to: Vec, overBin = false) => {
    hands.down(1, from, from, 0, 6);
    for (let i = 1; i <= 8; i++) {
      const at = { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 };
      run(world, 1);
      hands.move(1, at, at, i * 16);
    }
    hands.up(1, to, 8 * 16, overBin);
  };
  const first = () => [...world.figures.values()][0];
  return { world, hands, state, told, tap, drag, first };
}

describe('taps', () => {
  it('are short and still', () => {
    expect(isTap(TAP_PIXELS, TAP_MS)).toBe(true);
    expect(isTap(TAP_PIXELS + 1, 100)).toBe(false);
    expect(isTap(0, TAP_MS + 1)).toBe(false);
  });

  it('place the chosen object on empty space', () => {
    const { world, state, tap, told } = lab();
    tap({ x: 200, y: 300 });
    state.tool = 'crate';
    tap({ x: 500, y: 300 });
    state.tool = 'magnet';
    tap({ x: 700, y: 200 });
    expect(world.figures.size).toBe(1);
    expect([...world.things.values()].map((thing) => thing.item)).toEqual(['crate', 'magnet']);
    expect(told.filter((message) => message.kind === 'placed')).toHaveLength(3);
  });

  it('give each new dummy the next colour', () => {
    const { world, tap } = lab();
    for (let i = 0; i < 3; i++) tap({ x: 150 + i * 250, y: 300 });
    expect([...world.figures.values()].map((figure) => figure.skin)).toEqual([0, 1, 2]);
  });

  it('hand out only the colours that exist, so the pictures made for them are reused', () => {
    const { world, tap } = lab();
    for (let i = 0; i < 8; i++) tap({ x: 60 + i * 100, y: 150 + (i % 2) * 200 });
    expect(world.figures.size).toBe(8);
    const skins = [...world.figures.values()].map((figure) => figure.skin);
    expect(Math.max(...skins)).toBeLessThan(COLOURS);
    expect(skins.slice(0, COLOURS)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('put down the chosen dummy every time, and go on round the colours afterwards', () => {
    const { world, state, tap } = lab();
    tap({ x: 100, y: 300 });
    state.dummy = THROWER_SKIN;
    tap({ x: 300, y: 300 });
    tap({ x: 500, y: 300 });
    state.dummy = 'mix';
    tap({ x: 700, y: 300 });
    expect([...world.figures.values()].map((figure) => figure.skin)).toEqual([0, THROWER_SKIN, THROWER_SKIN, 1]);
  });

  it('ask first before putting down the boss', () => {
    const { world, state, tap, told } = lab();
    state.dummy = BOSS_SKIN;
    tap({ x: 300, y: 300 });
    expect(world.figures.size).toBe(0);
    expect(told).toEqual([{ kind: 'boss', at: { x: 300, y: 300 } }]);
  });

  it('place nothing with the hand or the bin', () => {
    const { world, state, tap } = lab('hand');
    tap({ x: 300, y: 300 });
    state.tool = 'bin';
    tap({ x: 300, y: 300 });
    expect(world.figures.size + world.things.size).toBe(0);
  });

  it('say when the room is full', () => {
    const { tap, told } = lab();
    for (let i = 0; i < 9; i++) tap({ x: 60 + i * 95, y: 120 + (i % 2) * 200 });
    expect(told).toContainEqual({ kind: 'full', figures: true });
  });

  it('with the bin, remove what they touch', () => {
    const { world, state, tap, first } = lab();
    tap({ x: 300, y: 300 });
    state.tool = 'bin';
    tap({ ...first().rig.parts.chest.position });
    expect(world.figures.size).toBe(0);
  });

  it('with a gadget tool, use a gadget instead of putting another on top', () => {
    const { world, state, tap, told } = lab('magnet');
    tap({ x: 400, y: 300 });
    state.tool = 'crate';
    tap({ x: 400, y: 300 });
    expect([...world.things.values()]).toHaveLength(1);
    expect(told).toContainEqual(expect.objectContaining({ kind: 'magnet', on: false }));
  });

  it('tie a balloon, and pop one that is tapped', () => {
    const { world, state, tap, first, told } = lab();
    tap({ x: 300, y: 400 });
    state.tool = 'balloon';
    tap({ x: 700, y: 100 });
    expect(told).toContainEqual({ kind: 'need-target' });
    tap({ ...first().rig.parts.chest.position });
    expect(world.balloons.size).toBe(1);
    state.tool = 'hand';
    tap({ ...[...world.balloons.values()][0].body.position });
    expect(world.balloons.size).toBe(0);
  });

  it('strap a rocket to what is tapped, or launch one from empty space', () => {
    const { world, state, tap, first } = lab();
    tap({ x: 300, y: 400 });
    state.tool = 'rocket';
    tap({ ...first().rig.parts.chest.position });
    tap({ x: 700, y: 400 });
    expect(world.rockets).toHaveLength(2);
    expect([...world.things.values()].map((thing) => thing.item)).toEqual(['firework']);
  });

  it('tie a rope in two taps, with a hook for an empty spot', () => {
    const { world, state, tap, first, hands, told } = lab();
    tap({ x: 300, y: 400 });
    state.tool = 'rope';
    tap({ x: 300, y: 60 });
    expect(hands.ropeWaiting()).toEqual({ x: 300, y: 60 });
    tap({ ...first().rig.parts.head.position });
    expect(world.ropes.size).toBe(1);
    expect(hands.ropeWaiting()).toBeNull();
    expect(told.map((message) => message.kind)).toEqual(['placed', 'rope-start', 'roped']);
  });

  it('refuse a rope between two hooks, and forget an end whose dummy has gone', () => {
    const { world, state, tap, first, hands, told } = lab();
    state.tool = 'rope';
    tap({ x: 100, y: 60 });
    tap({ x: 500, y: 60 });
    expect(told).toContainEqual({ kind: 'rope-bad' });
    state.tool = 'dummy';
    tap({ x: 300, y: 400 });
    state.tool = 'rope';
    tap({ ...first().rig.parts.chest.position });
    world.remove(first());
    expect(hands.ropeWaiting()).toBeNull();
  });

  it('set off a boom puff wherever they land', () => {
    const { world, tap } = lab('boom');
    tap({ x: 300, y: 300 });
    expect(world.drain()).toContainEqual(expect.objectContaining({ type: 'boom' }));
  });

  it('fire a cannon', () => {
    const { world, tap, state } = lab('cannon');
    tap({ x: 100, y: 560 });
    state.tool = 'hand';
    tap({ x: 100, y: 560 });
    expect(world.drain()).toContainEqual(expect.objectContaining({ type: 'fired' }));
  });
});

describe('drags', () => {
  it('grab and throw a dummy, whatever tool is chosen', () => {
    const { world, state, tap, drag, first, told } = lab();
    tap({ x: 200, y: 400 });
    state.tool = 'boom';
    drag({ ...first().rig.parts.chest.position }, { x: 600, y: 200 });
    expect(world.drain().some((event) => event.type === 'boom')).toBe(false);
    expect(told).toContainEqual(expect.objectContaining({ kind: 'thrown' }));
    expect(world.M.Body.getVelocity(first().rig.parts.chest).x).toBeGreaterThan(5);
    expect(world.grabs.size).toBe(0);
  });

  it('slide a gadget by its middle', () => {
    const { world, drag } = lab('trampoline');
    const pad = world.addThing('trampoline', 300, 400)!;
    drag({ x: 320, y: 400 }, { x: 520, y: 300 });
    expect(pad.body.position.x).toBeCloseTo(500, 0);
    expect(pad.body.position.y).toBeCloseTo(300, 0);
    expect(world.things.size).toBe(1);
  });

  it('turn a gadget by its handle, and click it round on a tap there', () => {
    const { world, drag, tap } = lab('hand');
    const slab = world.addThing('ice', 400, 300)!;
    drag({ x: 514, y: 300 }, { x: 400, y: 420 });
    expect(slab.angle).toBeCloseTo(Math.PI / 2, 5);
    tap({ x: 400, y: 414 });
    expect(slab.angle).toBeCloseTo(Math.PI / 2 + Math.PI / 12, 5);
  });

  it('throw away what is dropped on the bin button', () => {
    const { world, tap, drag, first } = lab();
    tap({ x: 200, y: 400 });
    drag({ ...first().rig.parts.chest.position }, { x: 100, y: 590 }, true);
    expect(world.figures.size).toBe(0);
  });

  it('place nothing when they start on empty space', () => {
    const { world, drag } = lab();
    drag({ x: 200, y: 200 }, { x: 500, y: 200 });
    expect(world.figures.size).toBe(0);
  });

  it('hold two things at once with two fingers, and let go of both when interrupted', () => {
    const { world, hands, tap } = lab();
    tap({ x: 200, y: 400 });
    tap({ x: 600, y: 400 });
    const [a, b] = [...world.figures.values()];
    for (const [pointer, figure] of [
      [1, a],
      [2, b],
    ] as const) {
      const at = { ...figure.rig.parts.chest.position };
      hands.down(pointer, at, at, 0, 6);
    }
    expect(world.grabs.size).toBe(2);
    hands.cancel();
    expect(world.grabs.size).toBe(0);
  });
});

describe('the mouse', () => {
  it('removes with a right click and turns gadgets with the wheel', () => {
    const { world, hands, tap, first } = lab();
    tap({ x: 200, y: 400 });
    hands.removeAt({ ...first().rig.parts.head.position }, 4);
    expect(world.figures.size).toBe(0);
    const pad = world.addThing('spring', 600, 400)!;
    hands.wheel({ x: 600, y: 400 }, 120, 4);
    expect(pad.angle).toBeCloseTo(Math.PI / 12, 5);
    hands.wheel({ x: 600, y: 400 }, -120, 4);
    expect(pad.angle).toBeCloseTo(0, 5);
  });
});

describe('the table', () => {
  it('does nothing on press with the bin', () => {
    const { world, tap, first } = lab();
    tap({ x: 200, y: 400 });
    const pick = world.pick(first().rig.parts.chest.position, 4);
    expect(planPress('hand', pick)).toBe('grab');
    expect(planPress('bin', pick)).toBe('none');
    expect(planTap('bin', pick)).toBe('remove');
    expect(planTap('bin', null)).toBe('none');
  });
});

describe('a button press', () => {
  it('counts only when the finger went down on the button as well as up', () => {
    let taps = 0;
    const button = pressedTap(() => taps++);
    // Something was dragged in from the room and let go over the button: not a press of it.
    button.up();
    expect(taps).toBe(0);
    button.down();
    button.up();
    expect(taps).toBe(1);
    // A press needs its own down each time.
    button.up();
    expect(taps).toBe(1);
  });

  it('is dropped when the finger slides off the button before it lifts', () => {
    let taps = 0;
    const button = pressedTap(() => taps++);
    button.down();
    button.cancel();
    button.up();
    expect(taps).toBe(0);
  });
});

describe('a finger down in the room', () => {
  it('is known about until it lifts or is cancelled, so a button under its release is not pressed', () => {
    const { hands } = lab();
    expect(hands.busy()).toBe(false);
    hands.down(1, { x: 300, y: 300 }, { x: 300, y: 300 }, 0, 6);
    expect(hands.busy()).toBe(true);
    hands.up(1, { x: 300, y: 300 }, 50, false);
    expect(hands.busy()).toBe(false);
    hands.down(2, { x: 300, y: 300 }, { x: 300, y: 300 }, 0, 6);
    hands.cancel();
    expect(hands.busy()).toBe(false);
  });
});
