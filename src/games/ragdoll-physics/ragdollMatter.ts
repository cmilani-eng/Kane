/**
 * Ragdoll Physics — the part of Matter.js 0.20 the game uses, typed. The engine itself is the one
 * inside Phaser (`Phaser.Physics.Matter.Matter`): the scene hands it in, and the tests load the
 * same files from node_modules, so this module and the simulation never import Phaser at runtime.
 * The game runs its own Engine and never turns on Phaser's physics plugin, so no other game is
 * affected. Also here: the few vector helpers everything shares.
 *
 * Units: one world unit is about a centimetre. Velocities are Matter's, in units per 1/60 s.
 *
 * Called by: the other src/games/ragdoll-physics modules
 */
export interface Vec {
  x: number;
  y: number;
}

export interface MBody {
  id: number;
  position: Vec;
  angle: number;
  vertices: Vec[];
  bounds: { min: Vec; max: Vec };
  mass: number;
  inverseMass: number;
  inertia: number;
  inverseInertia: number;
  isStatic: boolean;
  isSensor: boolean;
  force: Vec;
  friction: number;
  frictionStatic: number;
  frictionAir: number;
  restitution: number;
  collisionFilter: { category: number; mask: number; group: number };
}

export interface MConstraint {
  bodyA?: MBody | null;
  bodyB?: MBody | null;
  pointA: Vec;
  pointB: Vec;
  angleA?: number;
  angleB?: number;
  length: number;
  stiffness: number;
  damping: number;
}

export interface MPair {
  isActive: boolean;
  isSensor: boolean;
  friction: number;
  frictionStatic: number;
  collision: {
    parentA: MBody;
    parentB: MBody;
    normal: Vec;
    supports: Vec[];
    supportCount?: number;
  };
}

export interface MEngine {
  world: unknown;
  gravity: { x: number; y: number; scale: number };
  positionIterations: number;
  velocityIterations: number;
  constraintIterations: number;
  pairs: { list: MPair[] };
}

type BodyOptions = Record<string, unknown>;

export interface MatterLib {
  Engine: {
    create(options?: BodyOptions): MEngine;
    update(engine: MEngine, delta: number): void;
    clear(engine: MEngine): void;
  };
  Bodies: {
    rectangle(x: number, y: number, w: number, h: number, options?: BodyOptions): MBody;
    circle(x: number, y: number, r: number, options?: BodyOptions, maxSides?: number): MBody;
    trapezoid(x: number, y: number, w: number, h: number, slope: number, options?: BodyOptions): MBody;
  };
  Body: {
    setPosition(body: MBody, position: Vec, updateVelocity?: boolean): void;
    setAngle(body: MBody, angle: number, updateVelocity?: boolean): void;
    setVelocity(body: MBody, velocity: Vec): void;
    getVelocity(body: MBody): Vec;
    setAngularVelocity(body: MBody, velocity: number): void;
    getAngularVelocity(body: MBody): number;
    setInertia(body: MBody, inertia: number): void;
    nextGroup(isNonColliding: boolean): number;
  };
  Composite: {
    add(world: unknown, thing: MBody | MConstraint | (MBody | MConstraint)[]): void;
    remove(world: unknown, thing: MBody | MConstraint): void;
    clear(world: unknown, keepStatic: boolean): void;
  };
  Constraint: {
    create(options: Partial<MConstraint> & { render?: { visible: boolean } }): MConstraint;
  };
  Events: {
    on(target: MEngine, name: string, callback: (event: { pairs: MPair[] }) => void): void;
    off(target: MEngine, name: string, callback: (event: { pairs: MPair[] }) => void): void;
  };
}

export const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;
export const length = (a: Vec): number => Math.hypot(a.x, a.y);
export const fromAngle = (angle: number): Vec => ({ x: Math.cos(angle), y: Math.sin(angle) });

export function rotate(v: Vec, angle: number): Vec {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

/**
 * The corners of a many-sided stand-in for a circle. Phaser splits every arc into a hundred
 * steps however small it is, so circles drawn live every frame are drawn as these instead.
 */
export const circlePoints = (x: number, y: number, r: number, sides: number): Vec[] =>
  Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2;
    return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
  });

/** A point given in a body's own unrotated frame, in the world. */
export const toWorld = (body: MBody, local: Vec): Vec => add(body.position, rotate(local, body.angle));
/** The reverse of `toWorld`. */
export const toLocal = (body: MBody, world: Vec): Vec => rotate(sub(world, body.position), -body.angle);

/** Shortens a vector that is longer than `max`. */
export function limit(v: Vec, max: number): Vec {
  const size = length(v);
  return size > max ? scale(v, max / size) : v;
}

/** How far a point is from a convex outline; 0 when it is inside. */
export function distanceToOutline(point: Vec, outline: readonly Vec[]): number {
  let inside = true;
  let side = 0;
  let nearest = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    const edge = sub(b, a);
    const rel = sub(point, a);
    const cross = edge.x * rel.y - edge.y * rel.x;
    if (cross !== 0) {
      if (side === 0) side = Math.sign(cross);
      else if (Math.sign(cross) !== side) inside = false;
    }
    const span = dot(edge, edge) || 1;
    const along = clamp(dot(rel, edge) / span, 0, 1);
    nearest = Math.min(nearest, length(sub(rel, scale(edge, along))));
  }
  return inside ? 0 : nearest;
}
