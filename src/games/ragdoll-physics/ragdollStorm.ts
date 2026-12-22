/**
 * Ragdoll Physics — the two storms that take hold of the whole room for five seconds: the hurricane
 * carries everything round and round a calm eye, and the black hole sucks everything into its middle
 * and spits it out again at the end. Each costs a dummy a share of what it had when new, once. A dummy
 * in the player's hand is spared.
 *
 * Called by: ragdollWorld.ts, ragdollView.ts (reads how strong it is)
 * Tested by: ragdollStorm.test.ts
 */
import { bodiesOf, centreOf, movable, velocityOf, type FigureEntity, type Room, type SolidEntity } from './ragdollEntities';
import { CATCHES_WIND } from './ragdollForces';
import { clamp, fromAngle, length, scale, sub, type Vec } from './ragdollMatter';

export type StormKind = 'hurricane' | 'hole';

export const STORM = {
  ms: 5000,
  /** The share of a dummy's full health it takes. */
  share: { hurricane: 3 / 4, hole: 5 / 6 } satisfies Record<StormKind, number>,
  /** How fast things go round, in units per 1/60 s, and how quickly they are brought up to it. */
  speed: 12,
  grip: 0.05,
  /** How fast the black hole spits things out. */
  spit: 15,
  /** It gathers and dies down over this long. */
  easeMs: 500,
  /** For this long after it, landings do no more harm. */
  spareMs: 3000,
};

type Lab = Room & {
  isHeld(entity: SolidEntity): boolean;
  soak(figure: FigureEntity, share: number, spareMs: number): void;
};

export class Storm {
  /** Time still to go; 0 when all is quiet. */
  left = 0;
  private readonly hit = new Set<number>();
  private readonly room: Lab;
  private readonly kind: StormKind;

  constructor(room: Lab, kind: StormKind) {
    this.room = room;
    this.kind = kind;
  }

  private get middle(): Vec {
    return { x: this.room.width / 2, y: this.room.height / 2 };
  }

  /** From 0 to 1. */
  get strength(): number {
    return clamp(Math.min(this.left, STORM.ms - this.left) / STORM.easeMs, 0, 1);
  }

  /** False while the last one is still going. */
  start(): boolean {
    if (this.left > 0) return false;
    this.clear();
    this.left = STORM.ms;
    this.room.emit({ type: 'storm', what: this.kind, at: this.middle });
    return true;
  }

  clear(): void {
    this.left = 0;
    this.hit.clear();
  }

  step(dtMs: number): void {
    if (this.left <= 0) return;
    this.left = Math.max(0, this.left - dtMs);
    for (const entity of movable(this.room)) {
      if (this.room.isHeld(entity)) continue;
      if (entity.kind === 'figure' && !this.hit.has(entity.id)) {
        this.hit.add(entity.id);
        this.room.soak(entity, STORM.share[this.kind], this.left + STORM.spareMs);
      }
      // Weight is little help against a black hole.
      const least = this.kind === 'hole' ? 0.5 : 0;
      const loose = entity.kind === 'thing' ? clamp(CATCHES_WIND[entity.item] ?? 1, least, 1) : 1;
      // The same push for every part, so that nobody is pulled about at the joints.
      const change = scale(sub(this.kind === 'hole' ? this.pullAt(entity) : this.windAt(entity), velocityOf(this.room.M, entity)), STORM.grip * this.strength * loose);
      for (const body of bodiesOf(entity)) {
        const { x, y } = this.room.M.Body.getVelocity(body);
        this.room.M.Body.setVelocity(body, { x: x + change.x, y: y + change.y });
      }
    }
    if (this.kind === 'hole' && this.left === 0) this.spit();
  }

  /** Straight for the middle, and gently round it once there. */
  private pullAt(entity: SolidEntity): Vec {
    const to = sub(this.middle, centreOf(entity));
    const near = Math.min(1, length(to) / 90) / Math.max(1, length(to));
    return { x: STORM.speed * near * (to.x - to.y * 0.35), y: STORM.speed * near * (to.y + to.x * 0.35) };
  }

  /** Out they all come, each its own way: up, or up and to one side. */
  private spit(): void {
    this.room.emit({ type: 'warp', at: this.middle });
    for (const entity of movable(this.room)) {
      if (this.room.isHeld(entity) || length(sub(centreOf(entity), this.middle)) > 150) continue;
      const out = scale(fromAngle(-Math.PI * (0.15 + 0.7 * ((entity.id * 0.618) % 1))), STORM.spit);
      for (const body of bodiesOf(entity)) this.room.M.Body.setVelocity(body, out);
    }
  }

  /** Round the eye in a ring as wide as the room allows, and back to the ring for whatever has strayed. */
  private windAt(entity: SolidEntity): Vec {
    const { width, height } = this.room;
    // Rings of a few sizes, so that they do not all end up in one heap.
    const size = 0.55 + 0.15 * (entity.id % 4);
    const wide = width * 0.38 * size;
    const tall = height * 0.36 * size;
    const at = centreOf(entity);
    const u = (at.x - width / 2) / wide;
    const v = (at.y - height / 2) / tall;
    const r = Math.max(0.01, Math.hypot(u, v));
    const inward = clamp(1 - r, -1, 1);
    const big = Math.max(wide, tall);
    return {
      x: (STORM.speed * ((-v / r) * wide + (u / r) * wide * inward)) / big,
      y: (STORM.speed * ((u / r) * tall + (v / r) * tall * inward)) / big,
    };
  }
}
