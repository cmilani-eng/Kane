/**
 * Ragdoll Physics — what there is to stand on. A dummy can stand on the floor, a mat, a plank, ice,
 * a moving belt or the heavy weight. Everything else bounces, rolls or wobbles away; a crate is
 * lighter than a dummy, whose own feet would shove it out from underneath.
 *
 * Called by: ragdollBalance.ts, ragdollWorld.ts
 * Tested by: ragdollBalance.test.ts
 */
import type { Room, ThingEntity } from './ragdollEntities';
import type { Vec } from './ragdollMatter';
import type { ThingId } from './ragdollThings';

const STANDABLE: ReadonlySet<ThingId> = new Set<ThingId>(['plank', 'ice', 'conveyor', 'weight', 'mat']);

export interface Ground {
  /** The height of the surface; smaller is higher up. */
  y: number;
  /** What it is the top of, or null for the floor. */
  thing: ThingEntity | null;
}

/** The highest point of a convex outline straight above or below `x`, or null if it misses it. */
export function topAt(outline: readonly Vec[], x: number): number | null {
  let top: number | null = null;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    if (a.x === b.x || x < Math.min(a.x, b.x) || x > Math.max(a.x, b.x)) continue;
    const y = a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
    if (top === null || y < top) top = y;
  }
  return top;
}

/** The first thing to stand on at `x`, looking down from the height `from`. */
export function groundAt(room: Room, x: number, from: number, ignore: ThingEntity | null = null): Ground {
  let best: Ground = { y: room.height, thing: null };
  for (const thing of room.things.values()) {
    if (thing === ignore || !STANDABLE.has(thing.item)) continue;
    const top = topAt(thing.body.vertices, x);
    if (top !== null && top >= from && top < best.y) best = { y: top, thing };
  }
  return best;
}
