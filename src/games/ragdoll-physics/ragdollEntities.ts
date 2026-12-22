/**
 * Ragdoll Physics — what can be in the room, what the simulation reports when something happens,
 * and the caps that keep the room quick enough on a phone.
 *
 * Called by: ragdollWorld.ts, ragdollForces.ts, ragdollCannon.ts, ragdollGrab.ts, ragdollRules.ts,
 * ragdollView.ts
 */
import type { FigureBodies } from './ragdollFigure';
import { add, scale, toWorld, type MatterLib, type MBody, type MConstraint, type Vec } from './ragdollMatter';
import type { GadgetId, ThingId } from './ragdollThings';

export const CAPS = { figure: 8, loose: 28, gadget: 16, balloon: 16, rope: 8, rocket: 6 } as const;
export type CapKind = keyof typeof CAPS;

export interface FigureEntity {
  kind: 'figure';
  id: number;
  /** Which colour of dummy. */
  skin: number;
  rig: FigureBodies;
  mass: number;
  /** What it can still take; at 0 it has died. See ragdollHealth.ts. */
  health: number;
  /** What it could take when new. */
  full: number;
  /** A hero on its way to someone: it and other dummies pass through each other, so bystanders never block it. */
  passes: boolean;
  /** 0, rising to 1 as the boss swallows it: the view shrinks it. */
  swallowed: number;
  /** When its latest tumble began, in simulated time, and the worst knock in it. */
  hurtAt: number;
  blow: number;
  /** Until this simulated time knocks do it no harm: a tsunami, an eruption or a storm has already had its share. */
  sparedUntil: number;
  /** How much longer it stays frozen. */
  chillMs: number;
}

export interface ThingEntity {
  kind: 'thing';
  id: number;
  item: ThingId;
  body: MBody;
  angle: number;
  /** Magnet: switched on. */
  on: boolean;
  /** Conveyor: which way the belt runs. */
  dir: 1 | -1;
  /** Milliseconds before a spring pad or cannon can work again. */
  rest: number;
  /** 1 just after it did something, fading to 0: the view squashes or kicks the picture. */
  pulse: number;
  /** Milliseconds it has been in the room. */
  age: number;
}

/** One end of a rope: a spot on a body (in its own frame), or a hook fixed in the room. */
export interface Anchor {
  body: MBody | null;
  at: Vec;
}

export const anchorPoint = (anchor: Anchor): Vec => (anchor.body ? toWorld(anchor.body, anchor.at) : anchor.at);

export interface RopeEntity {
  kind: 'rope';
  id: number;
  a: Anchor;
  b: Anchor;
  length: number;
  pin: MConstraint;
  /** The string of a balloon, which goes when the balloon does. */
  string: boolean;
  /** The chain of a wrecking ball: drawn in links, and not counted among the player's ropes. */
  chain?: boolean;
}

export interface BalloonEntity {
  kind: 'balloon';
  id: number;
  body: MBody;
  rope: RopeEntity;
  color: number;
}

export type Entity = FigureEntity | ThingEntity | BalloonEntity | RopeEntity;
export type SolidEntity = FigureEntity | ThingEntity | BalloonEntity;

export interface Rocket {
  id: number;
  owner: FigureEntity | ThingEntity;
  body: MBody;
  /** Where on the body it is strapped, and which way "its own up" was then, both in the body's frame. */
  at: Vec;
  aim: Vec;
  fuseMs: number;
  burnMs: number;
}

/** What one end of a knock was. */
export type Ref =
  | { kind: 'figure'; id: number }
  | { kind: 'thing'; id: number; item: ThingId }
  | { kind: 'balloon'; id: number }
  | { kind: 'room'; side: 'floor' | 'wall' | 'ceiling' };

export type SimEvent =
  /** `speed` is how fast the two closed on each other; `mass` is the lighter moving one. */
  | { type: 'impact'; at: Vec; speed: number; mass: number; a: Ref; b: Ref }
  | { type: 'bounce'; at: Vec; speed: number; gadget: GadgetId; thing: number; target: Ref }
  | { type: 'fired'; at: Vec; angle: number; thing: number; target: Ref | null }
  | { type: 'boom'; at: Vec }
  | { type: 'died'; at: Vec; id: number }
  /** A tsunami has set off, and has reached something. */
  | { type: 'wave'; at: Vec }
  | { type: 'splash'; at: Vec }
  /** An eruption has begun, and lava has spouted up somewhere. */
  | { type: 'erupt'; at: Vec }
  | { type: 'spout'; at: Vec }
  /** A hurricane or a black hole has begun. */
  | { type: 'storm'; what: 'hurricane' | 'hole'; at: Vec }
  /** The white dummy has thrown another. */
  | { type: 'hurled'; at: Vec; thrower: number; target: number }
  /** The soldier or the boss has landed a punch; the boss has swallowed a dummy. */
  | { type: 'punch'; at: Vec; by: number; target: number }
  | { type: 'eaten'; at: Vec; by: number; target: number }
  /**
   * A dummy has been patched up, had a balloon tied on or turned into a zombie; the footballer has kicked,
   * the robot stomped, the vampire taken some health, or the DJ's beat gone by.
   */
  | { type: 'trick'; what: 'heal' | 'balloon' | 'turn' | 'kick' | 'stomp' | 'steal' | 'beat'; at: Vec; by: number }
  /** Something has flown from one dummy to another. */
  | { type: 'zap'; what: 'bolt' | 'ice' | 'water' | 'lasso'; from: Vec; at: Vec; by: number }
  /** Something has gone in at one portal or come out of the other. */
  | { type: 'warp'; at: Vec }
  | { type: 'pop'; at: Vec; color: number }
  | { type: 'ignite'; at: Vec }
  | { type: 'burnout'; at: Vec }
  | { type: 'expired'; at: Vec };

/** Things a dummy can be touching. Balloons and its own parts do not count. */
export type Surface = 'floor' | 'wall' | 'ceiling' | 'object' | 'figure' | GadgetId;

export interface FigureView {
  id: number;
  x: number;
  y: number;
  /** The chest's turn in radians; it keeps counting past a full circle. */
  angle: number;
  speed: number;
  touching: ReadonlySet<Surface>;
  inWind: boolean;
  held: boolean;
  /** Tied up with a rope (a balloon string is not a rope). */
  roped: boolean;
  balloons: number;
  rocket: boolean;
  /** On its feet, or getting up onto them, by its own toy muscles. */
  upright: boolean;
}

export interface Observation {
  width: number;
  height: number;
  figures: FigureView[];
  /** The most separate dummies and objects stuck to any one magnet. */
  magnetStuck: number;
}

export type RoomSide = Extract<Ref, { kind: 'room' }>['side'];
/** Whose a body is: something in the room, or a side of the room itself. */
export type Owner = SolidEntity | { kind: 'room'; side: RoomSide };

/** What the forces and actions need to see of the simulation. ragdollWorld.ts is the one that is. */
export interface Room {
  readonly M: MatterLib;
  readonly width: number;
  readonly height: number;
  /** 1 is normal; 0 is weightless. */
  readonly gravity: number;
  readonly figures: ReadonlyMap<number, FigureEntity>;
  readonly things: ReadonlyMap<number, ThingEntity>;
  readonly balloons: ReadonlyMap<number, BalloonEntity>;
  rockets: Rocket[];
  owner(body: MBody): Owner | undefined;
  emit(event: SimEvent): void;
  /** A foam ball for an empty cannon, or null when the room has no space for one. */
  addFoam(at: Vec, velocity: Vec): ThingEntity | null;
}

export const bodiesOf = (entity: SolidEntity): readonly MBody[] =>
  entity.kind === 'figure' ? entity.rig.list : [entity.body];

export const massOf = (entity: SolidEntity): number => (entity.kind === 'figure' ? entity.mass : entity.body.mass);

/** Dummies and loose objects: what fields and blasts push about. Gadgets stay put. */
export function* movable(room: Room): Generator<SolidEntity> {
  yield* room.figures.values();
  for (const thing of room.things.values()) if (!thing.body.isStatic) yield thing;
  yield* room.balloons.values();
}

/** The middle of the weight of a dummy or object. */
export function centreOf(entity: SolidEntity): Vec {
  let total = 0;
  let sum: Vec = { x: 0, y: 0 };
  for (const body of bodiesOf(entity)) {
    total += body.mass;
    sum = add(sum, scale(body.position, body.mass));
  }
  return scale(sum, 1 / total);
}

export function velocityOf(M: MatterLib, entity: SolidEntity): Vec {
  let total = 0;
  let sum: Vec = { x: 0, y: 0 };
  for (const body of bodiesOf(entity)) {
    total += body.mass;
    sum = add(sum, scale(M.Body.getVelocity(body), body.mass));
  }
  return scale(sum, 1 / total);
}

export const refOf = (owner: Owner): Ref => {
  if (owner.kind === 'room') return { kind: 'room', side: owner.side };
  if (owner.kind === 'thing') return { kind: 'thing', id: owner.id, item: owner.item };
  return { kind: owner.kind, id: owner.id };
};
