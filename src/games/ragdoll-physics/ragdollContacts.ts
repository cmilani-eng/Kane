/**
 * Ragdoll Physics — what is touching what. After every sub-step it notes which surfaces each
 * dummy is on and lets belts and spring pads act; as things first meet it measures how hard they
 * knocked, and bounces them off trampolines. It also soaks up a little of the jostling where a
 * dummy rests against something loose, without which a heap of them buzzes.
 *
 * Called by: ragdollWorld.ts
 * Tested by: ragdollWorld.test.ts, ragdollGadgets.test.ts
 */
import { refOf, type FigureEntity, type Owner, type Ref, type Room, type SimEvent, type Surface } from './ragdollEntities';
import { bounce, passOn, whileTouching } from './ragdollForces';
import { add, dot, length, scale, sub, type MBody, type MPair } from './ragdollMatter';
import { isGadget } from './ragdollThings';

/** Two things closing slower than this are only resting on each other. */
const KNOCK_SPEED = 2.2;

export type Knock = Extract<SimEvent, { type: 'impact' }>;
type Struck = (figure: FigureEntity, by: Owner, theirSpeed: number, closing: number) => void;

const surfaceOf = (owner: Owner): Surface | null => {
  if (owner.kind === 'room') return owner.side;
  if (owner.kind === 'figure') return 'figure';
  if (owner.kind === 'balloon') return null;
  return isGadget(owner.item) ? owner.item : 'object';
};

/** A gadget that does something for as long as a thing stays on it. */
const isWorking = (owner: Owner): boolean =>
  owner.kind === 'thing' && (owner.item === 'conveyor' || owner.item === 'spring' || owner.item === 'bumper');

export class Contacts {
  /** What each dummy has touched since this was last emptied. */
  readonly touching = new Map<number, Set<Surface>>();
  /** When each thing last left a trampoline. */
  readonly lastBounce = new Map<number, number>();
  /** The hardest knock between each two things since the knocks were last taken. */
  private knocks = new Map<string, Knock>();
  private readonly room: Room;
  /** Told when something meets a dummy: how fast that something was coming, and how fast the two closed. */
  private readonly struck: Struck;

  constructor(room: Room, struck: Struck) {
    this.room = room;
    this.struck = struck;
  }

  takeKnocks(): Knock[] {
    const all = [...this.knocks.values()];
    this.knocks.clear();
    return all;
  }

  /** Looks at everything touching after one sub-step. */
  read(pairs: readonly MPair[], nowMs: number): void {
    for (const pair of pairs) {
      if (!pair.isActive || pair.isSensor) continue;
      const { parentA, parentB } = pair.collision;
      const a = this.room.owner(parentA);
      const b = this.room.owner(parentB);
      if (!a || !b || a === b) continue;
      this.noteTouch(a, b);
      this.noteTouch(b, a);
      if (a.kind === 'figure' && b.kind !== 'room') this.cushion(parentA, parentB);
      else if (b.kind === 'figure' && a.kind !== 'room') this.cushion(parentA, parentB);
      if (isWorking(a) || isWorking(b)) {
        whileTouching(this.room, { owner: a, body: parentA }, { owner: b, body: parentB }, nowMs, this.lastBounce);
      }
    }
  }

  private noteTouch(one: Owner, other: Owner): void {
    if (one.kind !== 'figure') return;
    const surface = surfaceOf(other);
    if (!surface) return;
    const seen = this.touching.get(one.id);
    if (seen) seen.add(surface);
    else this.touching.set(one.id, new Set([surface]));
  }

  /** Soft toys: where a dummy rests slowly against something loose, some of their jostling is soaked up. */
  private cushion(a: MBody, b: MBody): void {
    if (a.isStatic || b.isStatic) return;
    const { Body } = this.room.M;
    const va = Body.getVelocity(a);
    const vb = Body.getVelocity(b);
    const apart = sub(va, vb);
    if (apart.x * apart.x + apart.y * apart.y > 9) return;
    const share = a.inverseMass / (a.inverseMass + b.inverseMass);
    const soak = scale(apart, 0.05);
    Body.setVelocity(a, sub(va, scale(soak, share)));
    Body.setVelocity(b, add(vb, scale(soak, 1 - share)));
  }

  /** Things that have just met, before Matter pushes them apart again. */
  collided(pairs: readonly MPair[], nowMs: number): void {
    for (const pair of pairs) {
      const { parentA, parentB, normal, supports, supportCount } = pair.collision;
      const a = this.room.owner(parentA);
      const b = this.room.owner(parentB);
      if (!a || !b || a === b) continue;
      const still = { x: 0, y: 0 };
      const speedA = parentA.isStatic ? still : this.room.M.Body.getVelocity(parentA);
      const speedB = parentB.isStatic ? still : this.room.M.Body.getVelocity(parentB);
      const closing = Math.abs(dot(sub(speedA, speedB), normal));
      const spot = (supportCount ?? supports.length) > 0 && supports[0] ? supports[0] : parentA.position;
      if (closing >= KNOCK_SPEED) this.noteKnock(a, b, { x: spot.x, y: spot.y }, closing);
      if (a.kind === 'figure') this.struck(a, b, length(speedB), closing);
      if (b.kind === 'figure') this.struck(b, a, length(speedA), closing);
      this.meet(a, b, parentB, nowMs);
      this.meet(b, a, parentA, nowMs);
    }
  }

  private meet(gadget: Owner, other: Owner, body: MBody, nowMs: number): void {
    if (gadget.kind !== 'thing' || other.kind === 'room' || body.isStatic) return;
    if (gadget.item === 'domino' && other.kind === 'thing' && other.item === 'domino') passOn(this.room, gadget, other);
    if (gadget.item === 'trampoline' || gadget.item === 'spring' || gadget.item === 'bumper') {
      bounce(this.room, gadget, other, body, nowMs, this.lastBounce);
    }
  }

  private noteKnock(a: Owner, b: Owner, at: { x: number; y: number }, speed: number): void {
    // Always the same way round, so that two parts landing at once count as one knock.
    const key = (owner: Owner): string => (owner.kind === 'room' ? owner.side : `${owner.id}`);
    const [first, second] = key(a) < key(b) ? [a, b] : [b, a];
    const id = `${key(first)}|${key(second)}`;
    if ((this.knocks.get(id)?.speed ?? 0) >= speed) return;
    const weight = (owner: Owner): number =>
      owner.kind === 'figure' ? owner.mass : owner.kind === 'room' || owner.body.isStatic ? 0 : owner.body.mass;
    const refs: [Ref, Ref] = [refOf(first), refOf(second)];
    this.knocks.set(id, { type: 'impact', at, speed, mass: Math.max(weight(first), weight(second)), a: refs[0], b: refs[1] });
  }

  forget(id: number): void {
    this.touching.delete(id);
    this.lastBounce.delete(id);
  }

  clear(): void {
    this.touching.clear();
    this.lastBounce.clear();
    this.knocks.clear();
  }
}
