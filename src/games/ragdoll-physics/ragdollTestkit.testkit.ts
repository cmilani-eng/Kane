/**
 * Ragdoll Physics — test helpers: the very Matter.js the game runs in the browser (the copy inside
 * Phaser), loaded from node_modules so the real physics can be tested without Phaser or a screen.
 *
 * Called by: ragdollWorld.test.ts, ragdollGadgets.test.ts, ragdollHands.test.ts,
 * ragdollBalance.test.ts, ragdollToys.test.ts, ragdollArt.test.ts
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { FigureEntity } from './ragdollEntities';
import { worstPinGap } from './ragdollFigure';
import type { MatterLib } from './ragdollMatter';
import { RagdollWorld } from './ragdollWorld';

const require = createRequire(import.meta.url);
const phaserFolder = dirname(require.resolve('phaser/package.json'));
export const Matter = require(join(phaserFolder, 'src/physics/matter-js/CustomMain.js')) as MatterLib;

export const ROOM = { width: 900, height: 600 };
/** For tests that run a crowded room for half a minute or more: slow when every test runs at once. */
export const LONG_RUN_MS = 30_000;

/** A room as the game opens it: dummies get back on their feet. */
export const makeStandingWorld = (width = ROOM.width, height = ROOM.height): RagdollWorld =>
  new RagdollWorld(Matter, width, height);

/** A room with standing switched off, for testing how a limp dummy and the gadgets behave. */
export function makeWorld(width = ROOM.width, height = ROOM.height): RagdollWorld {
  const world = makeStandingWorld(width, height);
  world.setStanding(false);
  return world;
}

/** Runs whole 60 Hz frames, calling `each` after every one. */
export function run(world: RagdollWorld, frames: number, each?: (frame: number) => void): void {
  for (let frame = 0; frame < frames; frame++) {
    world.step(4);
    each?.(frame);
  }
}

export const fastest = (world: RagdollWorld, figure: FigureEntity): number =>
  Math.max(...figure.rig.list.map((b) => Math.hypot(world.M.Body.getVelocity(b).x, world.M.Body.getVelocity(b).y)));

// Corners, not Matter's `bounds`, which are stretched along the body's speed.
const cornerHeights = (figure: FigureEntity): number[] => figure.rig.list.flatMap((b) => b.vertices.map((v) => v.y));
export const lowest = (figure: FigureEntity): number => Math.max(...cornerHeights(figure));
export const highest = (figure: FigureEntity): number => Math.min(...cornerHeights(figure));
export const pinGap = (figure: FigureEntity): number => worstPinGap(figure.rig.joints);
