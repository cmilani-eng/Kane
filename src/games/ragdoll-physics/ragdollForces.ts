/**
 * Ragdoll Physics — what the gadgets do. Before each sub-step: balloons lift, fans blow, magnets
 * pull, tornadoes whirl, spinners turn and rockets push. While things touch: trampolines, spring pads and bumpers
 * throw them back, conveyor belts carry them along and a falling domino tips the next one.
 * (Ice and planks need nothing here: their bodies do it all.)
 *
 * Forces are given as multiples of normal gravity ("2 g"), so they are easy to compare.
 *
 * Called by: ragdollWorld.ts, ragdollContacts.ts
 * Tested by: ragdollGadgets.test.ts, ragdollToys.test.ts
 */
import {
  bodiesOf,
  massOf,
  movable,
  refOf,
  velocityOf,
  type Owner,
  type Room,
  type SolidEntity,
  type ThingEntity,
} from './ragdollEntities';
import { add, clamp, dot, fromAngle, length, rotate, scale, sub, type MBody, type Vec } from './ragdollMatter';
import type { ThingId } from './ragdollThings';

/** Matter's gravity scale: a force of `mass * ONE_G` weighs exactly as much as the thing. */
export const ONE_G = 0.001;

export const FAN = { reach: 340, half: 64, strength: 2.1, fade: 0.55 };
export const MAGNET = { reach: 260, strength: 3.3 };
/** How much weight one balloon can hold up, beyond itself. Four of them lift a dummy. */
export const BALLOON_LIFT = 1.75;
export const ROCKET = { fuseMs: 600, burnMs: 2400, strength: 2.3 };
export const TORNADO = { reach: 360, half: 115, lift: 2.1, sway: 75, turnMs: 1400 };
const TRAMPOLINE = { slowest: 4.4, fastest: 17, keep: 0.95, extra: 0.45, restMs: 220 };
const SPRING = { speed: 17.5, restMs: 650 };
export const BELT = { speed: 4.2, grip: 0.07 };
export const BUMPER = { speed: 12.5, restMs: 160 };
const DOMINO = { tipped: 0.15, spin: 0.045 };
/** A spinner goes right round in this long. */
export const SPINNER_TURN_MS = 1700;

/** How well the wind catches each thing, compared with a dummy. */
export const CATCHES_WIND: Partial<Record<ThingId, number>> = {
  ball: 1.25,
  crate: 0.7,
  weight: 0.12,
  firework: 0.8,
  domino: 0.7,
  bowling: 0.15,
  wrecker: 0.12,
  seesaw: 0.2,
};

const push = (body: MBody, direction: Vec, strength: number): void => {
  body.force.x += direction.x * body.mass * ONE_G * strength;
  body.force.y += direction.y * body.mass * ONE_G * strength;
};

function blow(room: Room, fan: ThingEntity, caught: (figureId: number) => void): void {
  const along = fromAngle(fan.angle);
  const across = { x: -along.y, y: along.x };
  for (const entity of movable(room)) {
    const kind = entity.kind === 'balloon' ? 1.5 : entity.kind === 'thing' ? (CATCHES_WIND[entity.item] ?? 1) : 1;
    for (const body of bodiesOf(entity)) {
      const rel = sub(body.position, fan.body.position);
      const far = dot(rel, along);
      const side = dot(rel, across);
      if (far < 8 || far > FAN.reach || Math.abs(side) > FAN.half) continue;
      // Wind is wind: it does not change with gravity, so on the moon a fan really throws.
      const strength = FAN.strength * (1 - (FAN.fade * far) / FAN.reach) * kind;
      push(body, along, strength);
      // The stream draws things towards its middle, so a dummy can hover on it.
      push(body, across, -(side / FAN.half) * 0.45 * kind);
      const speed = room.M.Body.getVelocity(body);
      room.M.Body.setVelocity(body, scale(speed, 0.997));
      if (entity.kind === 'figure') caught(entity.id);
    }
  }
}

/** Lifts whatever is over it, less the higher it is, and swings it from side to side as if round and round. */
function whirl(room: Room, tornado: ThingEntity, caught: (figureId: number) => void): void {
  const { x, y } = tornado.body.position;
  for (const entity of movable(room)) {
    const kind = entity.kind === 'thing' ? (CATCHES_WIND[entity.item] ?? 1) : 1;
    const swing = x + TORNADO.sway * Math.sin((tornado.age / TORNADO.turnMs) * Math.PI * 2 + entity.id * 1.7);
    for (const body of bodiesOf(entity)) {
      const high = y + 20 - body.position.y;
      if (high < 0 || high > TORNADO.reach || Math.abs(body.position.x - x) > TORNADO.half) continue;
      push(body, { x: 0, y: -1 }, TORNADO.lift * (1 - high / TORNADO.reach) * kind);
      push(body, { x: clamp((swing - body.position.x) / 50, -1, 1), y: 0 }, 1.3 * kind);
      room.M.Body.setVelocity(body, scale(room.M.Body.getVelocity(body), 0.996));
      if (entity.kind === 'figure') caught(entity.id);
    }
  }
}

/** How hard a magnet pulls from this far off: it fades with the square of the distance. */
export const magnetPull = (far: number): number => (far > MAGNET.reach ? 0 : MAGNET.strength * (1 - (far / MAGNET.reach) ** 2));

function attract(room: Room, magnet: ThingEntity): void {
  for (const entity of movable(room)) {
    for (const body of bodiesOf(entity)) {
      const rel = sub(magnet.body.position, body.position);
      const far = length(rel);
      if (far > MAGNET.reach || far < 1) continue;
      // Gentle at the edge, still lifting well in.
      push(body, scale(rel, 1 / far), magnetPull(far));
      // Close in, it takes the swing out of things so that they stick instead of orbiting.
      if (far < 74) room.M.Body.setVelocity(body, scale(room.M.Body.getVelocity(body), 0.975));
    }
  }
}

function thrust(room: Room, dtMs: number): void {
  const still = [];
  for (const rocket of room.rockets) {
    if (rocket.fuseMs > 0) {
      rocket.fuseMs -= dtMs;
      if (rocket.fuseMs <= 0) room.emit({ type: 'ignite', at: { ...rocket.body.position } });
      still.push(rocket);
      continue;
    }
    rocket.burnMs -= dtMs;
    if (rocket.burnMs <= 0) {
      room.emit({ type: 'burnout', at: { ...rocket.body.position } });
      continue;
    }
    still.push(rocket);
    const own = rotate(rocket.aim, rocket.body.angle);
    // On a dummy it leans upwards however the limb swings; loose, it goes where it points.
    const mixed = rocket.owner.kind === 'figure' ? add({ x: 0, y: -0.68 }, scale(own, 0.32)) : own;
    const direction = scale(mixed, 1 / (length(mixed) || 1));
    const force = massOf(rocket.owner) * ONE_G * ROCKET.strength;
    // Half where it is strapped and half shared out, so it drags the dummy without tearing at one limb.
    rocket.body.force.x += direction.x * force * 0.4;
    rocket.body.force.y += direction.y * force * 0.4;
    for (const body of bodiesOf(rocket.owner)) push(body, direction, ROCKET.strength * 0.6);
  }
  room.rockets = still;
}

/** Spinners are turned by hand, telling Matter how fast so that whatever is in the way is batted. */
function spin(room: Room, spinner: ThingEntity, dtMs: number): void {
  const by = (spinner.dir * Math.PI * 2 * dtMs) / SPINNER_TURN_MS;
  room.M.Body.setAngle(spinner.body, spinner.body.angle + by, true);
}

/** Everything that pushes, applied before one sub-step of `dtMs`. */
export function applyFields(room: Room, dtMs: number, inWind: (figureId: number) => void): void {
  for (const thing of room.things.values()) {
    if (thing.item === 'fan') blow(room, thing, inWind);
    else if (thing.item === 'tornado') whirl(room, thing, inWind);
    else if (thing.item === 'magnet' && thing.on) attract(room, thing);
    else if (thing.item === 'spinner') spin(room, thing, dtMs);
  }
  for (const balloon of room.balloons.values()) {
    balloon.body.force.y -= BALLOON_LIFT * ONE_G * room.gravity;
  }
  thrust(room, dtMs);
  if (room.gravity === 0) {
    // Weightless things still slow down a little, or nothing in the room would ever come to rest.
    for (const entity of movable(room)) {
      for (const body of bodiesOf(entity)) room.M.Body.setVelocity(body, scale(room.M.Body.getVelocity(body), 0.9988));
    }
  }
}

/** How far a domino leans from standing on either end. */
const leanOf = (angle: number): number => angle - Math.PI * Math.round(angle / Math.PI);

/**
 * A falling domino reaching an upright one hands its tip on. Matter loses so much in each little
 * clack that a line left to itself stalls after two or three.
 */
export function passOn(room: Room, falling: ThingEntity, next: ThingEntity): void {
  const lean = leanOf(falling.body.angle);
  const toward = Math.sign(next.body.position.x - falling.body.position.x);
  if (Math.abs(lean) <= DOMINO.tipped || Math.sign(lean) !== toward) return;
  if (Math.abs(leanOf(next.body.angle)) >= DOMINO.tipped) return;
  room.M.Body.setAngularVelocity(next.body, toward * DOMINO.spin);
  room.M.Body.setVelocity(next.body, { x: toward * DOMINO.spin * 22, y: 0 });
}

/** The way "off the top" of a flat gadget. */
export const upOf = (thing: ThingEntity): Vec => rotate({ x: 0, y: -1 }, thing.angle);

const isAbove = (thing: ThingEntity, body: MBody): boolean => dot(sub(body.position, thing.body.position), upOf(thing)) > 0;

/** Gives the whole dummy or object the speed `out` along `up`, keeping most of its sideways speed. */
function throwOff(room: Room, entity: SolidEntity, up: Vec, out: number, keepSideways: number): void {
  for (const body of bodiesOf(entity)) {
    const speed = room.M.Body.getVelocity(body);
    const sideways = sub(speed, scale(up, dot(speed, up)));
    room.M.Body.setVelocity(body, add(scale(sideways, keepSideways), scale(up, out)));
  }
}

/** A pinball bumper: straight back out from its middle, from whichever side. */
function bumpOff(
  room: Room,
  bumper: ThingEntity,
  entity: SolidEntity,
  body: MBody,
  nowMs: number,
  lastBounce: Map<number, number>,
): void {
  if (nowMs - (lastBounce.get(entity.id) ?? -1e9) < BUMPER.restMs) return;
  lastBounce.set(entity.id, nowMs);
  const rel = sub(body.position, bumper.body.position);
  const away = scale(rel, 1 / (length(rel) || 1));
  const out = BUMPER.speed * clamp((6 / massOf(entity)) ** 0.2, 0.62, 1);
  throwOff(room, entity, away, out, 0.4);
  bumper.pulse = 1;
  room.emit({ type: 'bounce', at: { ...body.position }, speed: out, gadget: 'bumper', thing: bumper.id, target: refOf(entity) });
}

/** Trampolines, spring pads and bumpers, at the moment something reaches them. */
export function bounce(
  room: Room,
  gadget: ThingEntity,
  entity: SolidEntity,
  body: MBody,
  nowMs: number,
  lastBounce: Map<number, number>,
): void {
  if (entity.kind === 'balloon') return;
  if (gadget.item === 'bumper') {
    bumpOff(room, gadget, entity, body, nowMs, lastBounce);
    return;
  }
  if (!isAbove(gadget, body)) return;
  const up = upOf(gadget);
  const approach = Math.max(-dot(room.M.Body.getVelocity(body), up), -dot(velocityOf(room.M, entity), up));
  const target = refOf(entity);
  if (gadget.item === 'spring') {
    if (gadget.rest > 0) return;
    gadget.rest = SPRING.restMs;
    // Heavy things leave a spring pad a bit more slowly.
    const out = SPRING.speed * clamp((6 / massOf(entity)) ** 0.2, 0.68, 1);
    throwOff(room, entity, up, out, 0.5);
    gadget.pulse = 1;
    room.emit({ type: 'bounce', at: { ...body.position }, speed: out, gadget: 'spring', thing: gadget.id, target });
    return;
  }
  if (approach < TRAMPOLINE.slowest || nowMs - (lastBounce.get(entity.id) ?? -1e9) < TRAMPOLINE.restMs) return;
  lastBounce.set(entity.id, nowMs);
  const out = Math.min(TRAMPOLINE.fastest, approach * TRAMPOLINE.keep + TRAMPOLINE.extra);
  throwOff(room, entity, up, out, 0.9);
  gadget.pulse = Math.min(1, approach / 12);
  room.emit({ type: 'bounce', at: { ...body.position }, speed: approach, gadget: 'trampoline', thing: gadget.id, target });
}

function carry(room: Room, belt: ThingEntity, entity: SolidEntity, body: MBody): void {
  if (!isAbove(belt, body)) return;
  const forward = scale(fromAngle(belt.angle), belt.dir);
  const nudge = (part: MBody, grip: number): void => {
    const speed = room.M.Body.getVelocity(part);
    const short = BELT.speed - dot(speed, forward);
    room.M.Body.setVelocity(part, add(speed, scale(forward, short * grip)));
  };
  nudge(body, BELT.grip);
  // The rest of a dummy is tugged gently too, or the one part on the belt would stretch away.
  if (entity.kind === 'figure') for (const part of entity.rig.list) if (part !== body) nudge(part, BELT.grip * 0.08);
}

/** Called for every pair of bodies that is touching. */
export function whileTouching(
  room: Room,
  first: { owner: Owner; body: MBody },
  second: { owner: Owner; body: MBody },
  nowMs: number,
  lastBounce: Map<number, number>,
): void {
  touch(room, first.owner, second, nowMs, lastBounce);
  touch(room, second.owner, first, nowMs, lastBounce);
}

function touch(room: Room, gadget: Owner, other: { owner: Owner; body: MBody }, nowMs: number, lastBounce: Map<number, number>): void {
  if (gadget.kind !== 'thing' || other.owner.kind === 'room' || other.body.isStatic) return;
  if (gadget.item === 'conveyor') carry(room, gadget, other.owner, other.body);
  else if (gadget.item === 'spring' || gadget.item === 'bumper') {
    bounce(room, gadget, other.owner, other.body, nowMs, lastBounce);
  }
}
