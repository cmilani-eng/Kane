/**
 * Ragdoll Physics — what a mouse or finger is pointing at.
 *
 * Called by: ragdollWorld.ts
 * Tested by: ragdollWorld.test.ts
 */
import { anchorPoint, type Room, type RopeEntity, type SolidEntity, type ThingEntity } from './ragdollEntities';
import { clamp, distanceToOutline, dot, length, scale, sub, type MBody, type Vec } from './ragdollMatter';
import { THING_SPECS, handlePoint } from './ragdollThings';

const HANDLE_REACH = 15;

export type Pick =
  | { kind: 'handle'; thing: ThingEntity }
  | { kind: 'solid'; entity: SolidEntity; body: MBody }
  | { kind: 'rope'; rope: RopeEntity };

/**
 * What is under a pointer, allowing `reach` of slack for a finger. Something touched dead on
 * beats something merely near; then a turning handle, balloons, dummies, objects and gadgets.
 */
export function pickAt(room: Room & { readonly ropes: ReadonlyMap<number, RopeEntity> }, point: Vec, reach: number): Pick | null {
  let best: { pick: Pick; miss: number; rank: number } | null = null;
  const offer = (pick: Pick, miss: number, rank: number): void => {
    if (miss > reach) return;
    const touched = miss > 0 ? 1 : 0;
    const bestTouched = best && best.miss > 0 ? 1 : 0;
    const wins =
      !best ||
      touched < bestTouched ||
      (touched === bestTouched && (rank < best.rank || (rank === best.rank && miss <= best.miss)));
    if (wins) best = { pick, miss, rank };
  };
  for (const thing of room.things.values()) {
    const spec = THING_SPECS[thing.item];
    if (spec.handle > 0) {
      const miss = length(sub(point, handlePoint(thing.item, thing.body.position, thing.angle))) - HANDLE_REACH;
      offer({ kind: 'handle', thing }, Math.max(0, miss), 0);
    }
    const rank = thing.body.isStatic ? 4 : 3;
    offer({ kind: 'solid', entity: thing, body: thing.body }, distanceToOutline(point, thing.body.vertices), rank);
  }
  for (const balloon of room.balloons.values()) {
    offer({ kind: 'solid', entity: balloon, body: balloon.body }, distanceToOutline(point, balloon.body.vertices), 1);
  }
  for (const figure of room.figures.values()) {
    for (const body of figure.rig.list) {
      offer({ kind: 'solid', entity: figure, body }, distanceToOutline(point, body.vertices), 2);
    }
  }
  for (const rope of room.ropes.values()) {
    if (rope.string) continue;
    const a = anchorPoint(rope.a);
    const span = sub(anchorPoint(rope.b), a);
    const rel = sub(point, a);
    const along = clamp(dot(rel, span) / (dot(span, span) || 1), 0, 1);
    offer({ kind: 'rope', rope }, Math.max(0, length(sub(rel, scale(span, along))) - 6), 5);
  }
  return (best as { pick: Pick } | null)?.pick ?? null;
}
