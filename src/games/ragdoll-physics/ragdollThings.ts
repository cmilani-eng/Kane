/**
 * Ragdoll Physics — the shapes and materials of everything that is not a dummy or a balloon:
 * loose objects, which fall and tumble, and gadgets, which stay where they are put.
 *
 * A gadget's `angle` is the way it points (fan, cannon) or its tilt (trampoline, spring pad,
 * conveyor, ice, plank). Its round handle, which turns it, sits `handle` units along that angle.
 *
 * Called by: ragdollWorld.ts, ragdollForces.ts, ragdollCannon.ts, ragdollView.ts
 */
import { CATEGORY } from './ragdollFigure';
import { add, fromAngle, scale, type MatterLib, type MBody, type Vec } from './ragdollMatter';

export const LOOSE_IDS = ['ball', 'crate', 'weight', 'foam', 'firework', 'domino', 'bowling', 'wrecker', 'seesaw'] as const;
export const GADGET_IDS = [
  'trampoline',
  'spring',
  'fan',
  'magnet',
  'conveyor',
  'ice',
  'cannon',
  'plank',
  'bumper',
  'spinner',
  'mat',
  'tornado',
  'portal',
] as const;
export type LooseId = (typeof LOOSE_IDS)[number];
export type GadgetId = (typeof GADGET_IDS)[number];
export type ThingId = LooseId | GadgetId;

export const isGadget = (id: ThingId): id is GadgetId => (GADGET_IDS as readonly string[]).includes(id);

export interface ThingSpec {
  shape: 'box' | 'circle' | 'trapezoid';
  /** Size of the collision body before it is turned. A circle uses `w` as its width. */
  w: number;
  h: number;
  options: Record<string, unknown>;
  /** The angle a new one starts at. */
  angle: number;
  /** How far along its angle the turning handle sits; 0 for things that cannot be turned. */
  handle: number;
  /** Seconds before it pops away by itself. */
  life?: number;
  /** A gadget's grip. Matter forces friction 1 on a still body as it is made, so it is set after. */
  grip?: { friction: number; frictionStatic: number };
}

const loose = (extra: Record<string, unknown>): Record<string, unknown> => ({
  slop: 0.02,
  collisionFilter: {
    category: CATEGORY.loose,
    mask: CATEGORY.room | CATEGORY.figure | CATEGORY.loose | CATEGORY.gadget,
    group: 0,
  },
  ...extra,
});

const gadget = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  isStatic: true,
  collisionFilter: { category: CATEGORY.gadget, mask: 0xffff, group: 0 },
  ...extra,
});

/** Nothing bumps into these: they work on whatever is inside them. */
const airy = { collisionFilter: { category: CATEGORY.gadget, mask: 0, group: 0 } };

/** How high a seesaw's middle is over what it stands on. */
export const SEESAW_TALL = 40;

export const THING_SPECS: Record<ThingId, ThingSpec> = {
  ball: {
    shape: 'circle',
    w: 44,
    h: 44,
    options: loose({ density: 0.0005, restitution: 0.82, friction: 0.08, frictionAir: 0.004 }),
    angle: 0,
    handle: 0,
  },
  crate: {
    shape: 'box',
    w: 44,
    h: 44,
    options: loose({ density: 0.001, restitution: 0.12, friction: 0.6, frictionStatic: 0.9, chamfer: { radius: 3 } }),
    angle: 0,
    handle: 0,
  },
  weight: {
    shape: 'trapezoid',
    w: 60,
    h: 46,
    options: loose({ density: 0.0065, restitution: 0.02, friction: 0.9, frictionStatic: 1, frictionAir: 0.002 }),
    angle: 0,
    handle: 0,
  },
  foam: {
    shape: 'circle',
    w: 30,
    h: 30,
    options: loose({ density: 0.0009, restitution: 0.55, friction: 0.2, frictionAir: 0.004 }),
    angle: 0,
    handle: 0,
    life: 7,
  },
  firework: {
    shape: 'box',
    w: 18,
    h: 46,
    options: loose({ density: 0.0011, restitution: 0.3, friction: 0.4, frictionAir: 0.012, chamfer: { radius: 8 } }),
    angle: 0,
    handle: 0,
    life: 6.5,
  },
  domino: {
    shape: 'box',
    w: 13,
    h: 56,
    options: loose({ density: 0.0016, restitution: 0.05, friction: 0.55, frictionStatic: 0.8, chamfer: { radius: 2 } }),
    angle: 0,
    handle: 0,
  },
  bowling: {
    shape: 'circle',
    w: 40,
    h: 40,
    options: loose({ density: 0.006, restitution: 0.12, friction: 0.05, frictionAir: 0.001 }),
    angle: 0,
    handle: 0,
  },
  wrecker: {
    shape: 'circle',
    w: 54,
    h: 54,
    options: loose({ density: 0.0042, restitution: 0.15, friction: 0.3, frictionAir: 0.0008 }),
    angle: 0,
    handle: 0,
  },
  seesaw: {
    shape: 'box',
    w: 200,
    h: 14,
    options: loose({ density: 0.002, restitution: 0.05, friction: 0.7, frictionStatic: 0.9, chamfer: { radius: 4 } }),
    angle: 0,
    handle: 0,
  },
  // Low enough for a dummy to step onto.
  mat: { shape: 'box', w: 170, h: 10, options: gadget(), angle: 0, handle: 0, grip: { friction: 0.8, frictionStatic: 1 } },
  tornado: { shape: 'box', w: 76, h: 20, options: gadget(airy), angle: 0, handle: 0 },
  portal: { shape: 'circle', w: 80, h: 80, options: gadget(airy), angle: 0, handle: 0 },
  plank: {
    shape: 'box',
    w: 170,
    h: 14,
    options: gadget({ chamfer: { radius: 3 } }),
    angle: 0,
    handle: 104,
    grip: { friction: 0.6, frictionStatic: 0.9 },
  },
  bumper: { shape: 'circle', w: 56, h: 56, options: gadget(), angle: 0, handle: 0 },
  spinner: {
    shape: 'box',
    w: 156,
    h: 14,
    options: gadget({ chamfer: { radius: 6 } }),
    angle: 0,
    handle: 0,
    grip: { friction: 0.1, frictionStatic: 0.2 },
  },
  trampoline: { shape: 'box', w: 126, h: 12, options: gadget(), angle: 0, handle: 82 },
  spring: { shape: 'box', w: 64, h: 14, options: gadget(), angle: 0, handle: 52 },
  fan: { shape: 'box', w: 34, h: 66, options: gadget(), angle: -Math.PI / 2, handle: 50 },
  magnet: { shape: 'circle', w: 56, h: 56, options: gadget(), angle: 0, handle: 0 },
  conveyor: {
    shape: 'box',
    w: 190,
    h: 20,
    options: gadget({ chamfer: { radius: 9 } }),
    angle: 0,
    handle: 114,
    // Little grip of its own, so that the belt's pull decides how things move on it.
    grip: { friction: 0.12, frictionStatic: 0.4 },
  },
  ice: {
    shape: 'box',
    w: 190,
    h: 14,
    options: gadget({ chamfer: { radius: 4 } }),
    angle: 0,
    handle: 114,
    grip: { friction: 0, frictionStatic: 0 },
  },
  cannon: { shape: 'circle', w: 60, h: 60, options: gadget(), angle: -0.9, handle: 72 },
};

/** The body's angle for a thing pointing at `angle`: round things are not turned. */
export const bodyAngle = (id: ThingId, angle: number): number => (THING_SPECS[id].shape === 'circle' ? 0 : angle);

export function buildThing(M: MatterLib, id: ThingId, x: number, y: number, angle: number): MBody {
  const spec = THING_SPECS[id];
  const options = { ...spec.options, collisionFilter: { ...(spec.options.collisionFilter as object) } };
  let body: MBody;
  if (spec.shape === 'circle') body = M.Bodies.circle(x, y, spec.w / 2, options, 24);
  else if (spec.shape === 'trapezoid') body = M.Bodies.trapezoid(x, y, spec.w, spec.h, 0.42, options);
  else body = M.Bodies.rectangle(x, y, spec.w, spec.h, options);
  if (spec.grip) Object.assign(body, spec.grip);
  const turn = bodyAngle(id, angle);
  if (turn !== 0) M.Body.setAngle(body, turn, false);
  return body;
}

/** Where a gadget's turning handle is. */
export function handlePoint(id: ThingId, position: Vec, angle: number): Vec {
  return add(position, scale(fromAngle(angle), THING_SPECS[id].handle));
}

const TURN_STEP = Math.PI / 12;

/** Handles turn in 15-degree clicks, so that "flat" and "straight up" are easy to hit. */
export const snapAngle = (angle: number): number => Math.round(angle / TURN_STEP) * TURN_STEP;
