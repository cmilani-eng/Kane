/**
 * Ragdoll Physics — the toy dummy: eleven parts pinned together by ten joints, and the two things
 * Matter does not do for us. Joints get angle limits (so a head cannot spin round) with a little
 * friction (so a resting dummy lies still instead of twitching), and any gap that opens in a pin
 * under a hard hit is closed again, so limbs never stretch.
 *
 * Called by: ragdollWorld.ts, ragdollCannon.ts, ragdollView.ts, ragdollArt.ts
 * Tested by: ragdollWorld.test.ts
 */
import { add, clamp, dot, length, rotate, scale, sub, toWorld, type MatterLib, type MBody, type MConstraint, type Vec } from './ragdollMatter';

/** Back to front, which is also the order they are drawn in. */
export const PART_NAMES = [
  'legUL',
  'legLL',
  'legUR',
  'legLR',
  'hips',
  'chest',
  'armUL',
  'armLL',
  'armUR',
  'armLR',
  'head',
] as const;
export type PartName = (typeof PART_NAMES)[number];

export interface PartSpec {
  w: number;
  h: number;
  /** Centre in the standing pose, measured from the middle of the chest. */
  x: number;
  y: number;
  density: number;
  circle?: boolean;
}

export const PARTS: Record<PartName, PartSpec> = {
  head: { w: 28, h: 28, x: 0, y: -29, density: 0.0009, circle: true },
  chest: { w: 24, h: 28, x: 0, y: 0, density: 0.0016 },
  hips: { w: 22, h: 14, x: 0, y: 20, density: 0.0018 },
  armUL: { w: 9, h: 24, x: -16, y: 1, density: 0.0014 },
  armLL: { w: 9, h: 24, x: -16, y: 21, density: 0.0013 },
  armUR: { w: 9, h: 24, x: 16, y: 1, density: 0.0014 },
  armLR: { w: 9, h: 24, x: 16, y: 21, density: 0.0013 },
  legUL: { w: 11, h: 28, x: -6, y: 36, density: 0.0014 },
  legLL: { w: 11, h: 30, x: -6, y: 62, density: 0.0012 },
  legUR: { w: 11, h: 28, x: 6, y: 36, density: 0.0014 },
  legLR: { w: 11, h: 30, x: 6, y: 62, density: 0.0012 },
};

/** A part of a dummy `size` times as big. */
export const partAt = (name: PartName, size: number): PartSpec => {
  const { w, h, x, y, ...rest } = PARTS[name];
  return { ...rest, w: w * size, h: h * size, x: x * size, y: y * size };
};

/** Standing height from the top of the head to the soles, and where the chest sits in it. */
export const FIGURE_TOP = 43;
export const FIGURE_BOTTOM = 77;

export interface JointSpec {
  parent: PartName;
  child: PartName;
  /** The pin, in the same frame as the parts' centres. */
  x: number;
  y: number;
  /** How far the child may turn against the parent, in radians. */
  min: number;
  max: number;
}

/** From the chest outwards, so closing gaps in this order settles each limb in one pass. */
export const JOINTS: readonly JointSpec[] = [
  { parent: 'chest', child: 'head', x: 0, y: -15, min: -0.55, max: 0.55 },
  { parent: 'chest', child: 'hips', x: 0, y: 14, min: -0.45, max: 0.45 },
  { parent: 'chest', child: 'armUL', x: -15, y: -9, min: -0.35, max: 2.8 },
  { parent: 'chest', child: 'armUR', x: 15, y: -9, min: -2.8, max: 0.35 },
  { parent: 'armUL', child: 'armLL', x: -16, y: 11, min: -1.7, max: 1.7 },
  { parent: 'armUR', child: 'armLR', x: 16, y: 11, min: -1.7, max: 1.7 },
  { parent: 'hips', child: 'legUL', x: -6, y: 24, min: -0.3, max: 1.5 },
  { parent: 'hips', child: 'legUR', x: 6, y: 24, min: -1.5, max: 0.3 },
  { parent: 'legUL', child: 'legLL', x: -6, y: 49, min: -1.5, max: 1.5 },
  { parent: 'legUR', child: 'legLR', x: 6, y: 49, min: -1.5, max: 1.5 },
];

export interface Joint {
  spec: JointSpec;
  parent: MBody;
  child: MBody;
  pin: MConstraint;
  /** The pin in each part's own unrotated frame. */
  onParent: Vec;
  onChild: Vec;
}

export interface FigureBodies {
  /** How many times as big as a plain dummy. */
  size: number;
  parts: Record<PartName, MBody>;
  /** The same bodies in draw order. */
  list: MBody[];
  joints: Joint[];
}

/** Collision categories: balloons pass in front of dummies and loose objects. */
export const CATEGORY = { room: 0x0001, figure: 0x0002, loose: 0x0004, balloon: 0x0008, gadget: 0x0010 } as const;
const FIGURE_MASK = CATEGORY.room | CATEGORY.figure | CATEGORY.loose | CATEGORY.gadget;

/** How much of a limit's overshoot is taken back each sub-step. */
const LIMIT_PULL = 0.1;
/** How much of the turning between two jointed parts is rubbed away each sub-step. */
const JOINT_FRICTION = 0.035;
/** A pin may sit this far apart before it is closed by hand. */
const PIN_SLACK = 1;

export function buildFigure(M: MatterLib, x: number, y: number, size = 1): FigureBodies {
  // A negative group: the parts of one dummy never collide with each other.
  const group = M.Body.nextGroup(true);
  const parts = {} as Record<PartName, MBody>;
  for (const name of PART_NAMES) {
    const spec = partAt(name, size);
    const options = {
      density: spec.density,
      friction: 0.55,
      frictionStatic: 0.7,
      frictionAir: 0.006,
      restitution: 0.12,
      // A little give where bodies overlap: in a heap, none at all makes them buzz.
      slop: 0.35,
      collisionFilter: { group, category: CATEGORY.figure, mask: FIGURE_MASK },
    };
    const body = spec.circle
      ? M.Bodies.circle(x + spec.x, y + spec.y, spec.w / 2, options, 18)
      : M.Bodies.rectangle(x + spec.x, y + spec.y, spec.w, spec.h, {
          ...options,
          chamfer: { radius: Math.min(spec.w / 2 - 0.5, 7 * size) },
        });
    // Heavier to turn than its shape suggests: light limbs that whip round are what make pins shake.
    M.Body.setInertia(body, body.inertia * 2.4);
    parts[name] = body;
  }

  const joints = JOINTS.map((spec): Joint => {
    const parent = parts[spec.parent];
    const child = parts[spec.child];
    const onParent = scale(sub(spec, PARTS[spec.parent]), size);
    const onChild = scale(sub(spec, PARTS[spec.child]), size);
    const pin = M.Constraint.create({
      bodyA: parent,
      pointA: { ...onParent },
      bodyB: child,
      pointB: { ...onChild },
      length: 0,
      stiffness: 1,
      damping: 0.05,
      render: { visible: false },
    });
    return { spec, parent, child, pin, onParent, onChild };
  });

  return { size, parts, list: PART_NAMES.map((name) => parts[name]), joints };
}

/** Turns a part about a pin without giving it any speed. */
function swing(M: MatterLib, body: MBody, pivot: Vec, angle: number): void {
  M.Body.setPosition(body, add(pivot, rotate(sub(body.position, pivot), angle)), false);
  M.Body.setAngle(body, body.angle + angle, false);
}

function keepWithinLimits(M: MatterLib, joint: Joint): void {
  const { parent, child, spec } = joint;
  const bend = child.angle - parent.angle;
  const over = bend - clamp(bend, spec.min, spec.max);
  const total = child.inverseInertia + parent.inverseInertia;
  if (total <= 0) return;
  const childShare = child.inverseInertia / total;

  const childSpin = M.Body.getAngularVelocity(child);
  const parentSpin = M.Body.getAngularVelocity(parent);
  const turning = childSpin - parentSpin;
  let rub = turning * JOINT_FRICTION;

  if (over !== 0) {
    const fix = over * LIMIT_PULL;
    const pivot = toWorld(parent, joint.onParent);
    swing(M, child, pivot, -fix * childShare);
    swing(M, parent, pivot, fix * (1 - childShare));
    // Still turning further past the stop: take nearly all of that turning away.
    if (Math.sign(turning) === Math.sign(over)) rub = turning * 0.85;
  }
  M.Body.setAngularVelocity(child, childSpin - rub * childShare);
  M.Body.setAngularVelocity(parent, parentSpin + rub * (1 - childShare));
}

function closePin(M: MatterLib, joint: Joint): void {
  const { parent, child } = joint;
  const gap = sub(toWorld(child, joint.onChild), toWorld(parent, joint.onParent));
  const size = length(gap);
  if (size <= PIN_SLACK) return;
  const total = child.inverseMass + parent.inverseMass;
  if (total <= 0) return;
  const childShare = child.inverseMass / total;
  const away = scale(gap, 1 / size);
  const move = scale(away, size - PIN_SLACK);
  M.Body.setPosition(child, sub(child.position, scale(move, childShare)), false);
  M.Body.setPosition(parent, add(parent.position, scale(move, 1 - childShare)), false);

  // And stop them flying further apart, sharing the speed so momentum is kept.
  const childSpeed = M.Body.getVelocity(child);
  const parentSpeed = M.Body.getVelocity(parent);
  const parting = dot(sub(childSpeed, parentSpeed), away);
  if (parting <= 0) return;
  const kill = scale(away, parting * 0.6);
  M.Body.setVelocity(child, sub(childSpeed, scale(kill, childShare)));
  M.Body.setVelocity(parent, add(parentSpeed, scale(kill, 1 - childShare)));
}

/** Run after every sub-step. */
export function tendJoints(M: MatterLib, joints: readonly Joint[]): void {
  for (const joint of joints) keepWithinLimits(M, joint);
  for (const joint of joints) closePin(M, joint);
}

/** How far apart the worst pin is right now (the tests watch this). */
export function worstPinGap(joints: readonly Joint[]): number {
  return joints.reduce((worst, j) => Math.max(worst, length(sub(toWorld(j.child, j.onChild), toWorld(j.parent, j.onParent)))), 0);
}

/** Puts a dummy back into the standing pose, turned by `angle` about its chest. It keeps no speed. */
export function poseFigure(M: MatterLib, figure: FigureBodies, chest: Vec, angle: number): void {
  for (const name of PART_NAMES) {
    const body = figure.parts[name];
    const spec = partAt(name, figure.size);
    M.Body.setPosition(body, add(chest, rotate({ x: spec.x, y: spec.y }, angle)), false);
    M.Body.setAngle(body, angle, false);
    M.Body.setVelocity(body, { x: 0, y: 0 });
    M.Body.setAngularVelocity(body, 0);
  }
}
