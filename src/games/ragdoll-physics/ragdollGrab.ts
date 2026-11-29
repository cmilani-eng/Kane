/**
 * Ragdoll Physics — holding things with a mouse or a finger. The held part is steered towards the
 * pointer by its speed rather than pinned to it, which stays steady however fast the hand moves,
 * makes heavy things lag behind, and leaves the speed in place for a throw when let go.
 *
 * Called by: ragdollWorld.ts
 * Tested by: ragdollWorld.test.ts
 */
import { bodiesOf, centreOf, massOf, type SolidEntity } from './ragdollEntities';
import { add, clamp, limit, scale, sub, toWorld, type MatterLib, type MBody, type Vec } from './ragdollMatter';

export interface Grab {
  entity: SolidEntity;
  body: MBody;
  /** The spot held, in the body's own frame. */
  at: Vec;
  target: Vec;
  /** Where the pointer has been lately, for the throw. */
  trail: { x: number; y: number; ms: number }[];
}

const REACH_SPEED = 25;
const TRAIL_MS = 100;
export const FLING_SPEED = 27;
/** The fastest tumble a throw can give, in radians per 1/60 s: about one and a half turns a second. */
const TUMBLE = 0.17;

export function newGrab(entity: SolidEntity, body: MBody, at: Vec, target: Vec, ms: number): Grab {
  return { entity, body, at, target, trail: [{ ...target, ms }] };
}

export function follow(grab: Grab, target: Vec, ms: number): void {
  grab.target = target;
  grab.trail.push({ ...target, ms });
  while (grab.trail.length > 2 && ms - grab.trail[0].ms > TRAIL_MS) grab.trail.shift();
}

/** Run before every sub-step. */
export function steer(M: MatterLib, grab: Grab): void {
  const { entity, body } = grab;
  const gap = sub(grab.target, toWorld(body, grab.at));
  // A dummy (about 5 units of mass) follows briskly; the heavy weight drags behind.
  const keen = clamp(0.34 * (5 / massOf(entity)) ** 0.45, 0.1, 0.4);
  const wanted = limit(scale(gap, keen), REACH_SPEED);
  const speed = M.Body.getVelocity(body);
  const next = add(speed, scale(sub(wanted, speed), 0.3));
  M.Body.setVelocity(body, next);
  M.Body.setAngularVelocity(body, M.Body.getAngularVelocity(body) * 0.96);
  // The rest of a dummy is helped along a little, so that a quick pull does not strain its joints.
  for (const other of bodiesOf(entity)) {
    if (other === body) continue;
    const own = M.Body.getVelocity(other);
    M.Body.setVelocity(other, add(own, scale(sub(next, own), 0.025)));
  }
}

/** The pointer's speed over its last moments, in units per 1/60 s; zero if it had stopped. */
export function throwSpeed(grab: Grab, nowMs: number): Vec {
  const recent = grab.trail.filter((p) => nowMs - p.ms <= TRAIL_MS);
  if (recent.length < 2) return { x: 0, y: 0 };
  const first = recent[0];
  const last = recent[recent.length - 1];
  const span = Math.max(last.ms - first.ms, 16);
  return limit(scale(sub(last, first), 1000 / 60 / span), FLING_SPEED);
}

/** On letting go, a quick pointer throws the whole dummy, not just the hand it held. */
export function fling(M: MatterLib, grab: Grab, nowMs: number): number {
  const throwing = throwSpeed(grab, nowMs);
  const speed = Math.hypot(throwing.x, throwing.y);
  if (speed < 2.5) return 0;
  // Heavy things cannot be thrown as hard.
  const heft = clamp((6 / massOf(grab.entity)) ** 0.3, 0.45, 1);
  const centre = centreOf(grab.entity);
  // Thrown from far off its middle (a foot, a hand) it spins; any sideways throw rolls it a little.
  const lever = sub(toWorld(grab.body, grab.at), centre);
  const turning = (lever.x * throwing.y - lever.y * throwing.x) / 4200 + throwing.x * 0.0055;
  const spin = clamp(turning * heft, -TUMBLE, TUMBLE);
  for (const body of bodiesOf(grab.entity)) {
    const own = M.Body.getVelocity(body);
    const out = sub(body.position, centre);
    const carried = add(scale(own, 0.3), scale(throwing, 0.7 * heft + (body === grab.body ? 0.15 : 0.05)));
    M.Body.setVelocity(body, add(carried, scale({ x: -out.y, y: out.x }, spin)));
    M.Body.setAngularVelocity(body, M.Body.getAngularVelocity(body) * 0.3 + spin);
  }
  return speed * heft;
}
