/**
 * Ragdoll Physics — the two things that happen all at once: firing the circus cannon and setting
 * off a boom puff.
 *
 * Called by: ragdollWorld.ts
 * Tested by: ragdollGadgets.test.ts
 */
import {
  bodiesOf,
  centreOf,
  massOf,
  movable,
  refOf,
  type FigureEntity,
  type Room,
  type SolidEntity,
  type ThingEntity,
} from './ragdollEntities';
import { poseFigure } from './ragdollFigure';
import { add, clamp, fromAngle, length, scale, sub, type Vec } from './ragdollMatter';

export const CANNON = { reachMouth: 108, reachBase: 100, speed: 23, restMs: 700, mouth: 62 };
export const BOOM = { reach: 250, speed: 21 };

/** The dummy or object near enough to be shot: the nearest one to the mouth or the cannon itself. */
function loadedInto(room: Room, cannon: ThingEntity, mouth: Vec): SolidEntity | null {
  let best: SolidEntity | null = null;
  let nearest = Infinity;
  for (const entity of movable(room)) {
    if (entity.kind === 'balloon') continue;
    for (const body of bodiesOf(entity)) {
      const toMouth = length(sub(body.position, mouth));
      const toBase = length(sub(body.position, cannon.body.position));
      if (toMouth > CANNON.reachMouth && toBase > CANNON.reachBase) continue;
      const near = Math.min(toMouth, toBase);
      if (near < nearest) {
        nearest = near;
        best = entity;
      }
    }
  }
  return best;
}

const inRoom = (room: Room, at: Vec, margin: number): Vec => ({
  x: clamp(at.x, margin, Math.max(margin, room.width - margin)),
  y: clamp(at.y, margin, Math.max(margin, room.height - margin)),
});

/** A dummy goes head first, lined up with the barrel. */
function shootFigure(room: Room, figure: FigureEntity, cannon: ThingEntity): void {
  const aim = fromAngle(cannon.angle);
  const chest = inRoom(room, add(cannon.body.position, scale(aim, CANNON.mouth + 52)), 46);
  poseFigure(room.M, figure.rig, chest, cannon.angle + Math.PI / 2);
  for (const body of figure.rig.list) room.M.Body.setVelocity(body, scale(aim, CANNON.speed));
}

export function fireCannon(room: Room, cannon: ThingEntity): boolean {
  if (cannon.rest > 0) return false;
  const aim = fromAngle(cannon.angle);
  const mouth = add(cannon.body.position, scale(aim, CANNON.mouth));
  let target = loadedInto(room, cannon, mouth);
  if (target?.kind === 'figure') {
    shootFigure(room, target, cannon);
  } else if (target?.kind === 'thing') {
    const size = (target.body.bounds.max.x - target.body.bounds.min.x) / 2;
    room.M.Body.setPosition(target.body, inRoom(room, add(mouth, scale(aim, size)), size + 2), false);
    room.M.Body.setVelocity(target.body, scale(aim, CANNON.speed * clamp((6 / massOf(target)) ** 0.25, 0.7, 1)));
  } else {
    target = room.addFoam(inRoom(room, add(mouth, scale(aim, 12)), 18), scale(aim, CANNON.speed - 2));
  }
  cannon.rest = CANNON.restMs;
  cannon.pulse = 1;
  room.emit({ type: 'fired', at: mouth, angle: cannon.angle, thing: cannon.id, target: target ? refOf(target) : null });
  return true;
}

/** Throws everything nearby away from `at`, a little upwards, hardest in the middle. */
export function boom(room: Room, at: Vec): void {
  const centre = { x: at.x, y: at.y + 26 };
  for (const entity of movable(room)) {
    const whole = centreOf(entity);
    // Heavy things are shifted less.
    const heft = clamp((5 / massOf(entity)) ** 0.35, 0.34, 1.15);
    for (const body of bodiesOf(entity)) {
      const far = length(sub(body.position, at));
      if (far > BOOM.reach) continue;
      const speed = BOOM.speed * (1 - far / BOOM.reach) ** 0.6 * heft;
      // Mostly the push on the whole dummy, with a little of each part's own so that it tumbles.
      const kick = add(scale(sub(whole, centre), 0.7), scale(sub(body.position, centre), 0.3));
      const way = scale(kick, 1 / (length(kick) || 1));
      room.M.Body.setVelocity(body, add(room.M.Body.getVelocity(body), scale(way, speed)));
    }
  }
  room.emit({ type: 'boom', at });
}
