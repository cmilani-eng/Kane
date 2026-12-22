/**
 * Ragdoll Physics — the hurricane: for five seconds the whole room goes round and round a calm eye
 * in the middle. It costs each dummy three quarters of what it had when new, once. A dummy in the
 * player's hand is spared.
 *
 * Called by: ragdollWorld.ts, ragdollView.ts (reads how strong it is)
 * Tested by: ragdollHurricane.test.ts
 */
import { bodiesOf, centreOf, movable, velocityOf, type FigureEntity, type Room, type SolidEntity } from './ragdollEntities';
import { CATCHES_WIND } from './ragdollForces';
import { clamp, scale, sub, type Vec } from './ragdollMatter';

export const HURRICANE = {
  ms: 5000,
  /** The share of a dummy's full health it takes. */
  share: 0.75,
  /** How fast things go round, in units per 1/60 s, and how quickly they are brought up to it. */
  speed: 12,
  grip: 0.05,
  /** It gathers and dies down over this long. */
  easeMs: 500,
  /** For this long after it, landings do no more harm. */
  spareMs: 3000,
};

type Lab = Room & {
  isHeld(entity: SolidEntity): boolean;
  soak(figure: FigureEntity, share: number, spareMs: number): void;
};

export class Hurricane {
  /** Time still to go; 0 when all is quiet. */
  left = 0;
  private readonly hit = new Set<number>();
  private readonly room: Lab;

  constructor(room: Lab) {
    this.room = room;
  }

  /** From 0 to 1. */
  get strength(): number {
    return clamp(Math.min(this.left, HURRICANE.ms - this.left) / HURRICANE.easeMs, 0, 1);
  }

  /** False while the last one is still going. */
  start(): boolean {
    if (this.left > 0) return false;
    this.clear();
    this.left = HURRICANE.ms;
    this.room.emit({ type: 'hurricane', at: { x: this.room.width / 2, y: this.room.height / 2 } });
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
        this.room.soak(entity, HURRICANE.share, this.left + HURRICANE.spareMs);
      }
      const kind = entity.kind === 'thing' ? Math.min(1, CATCHES_WIND[entity.item] ?? 1) : 1;
      // The same push for every part, so that nobody is pulled about at the joints.
      const change = scale(sub(this.windAt(entity), velocityOf(this.room.M, entity)), HURRICANE.grip * this.strength * kind);
      for (const body of bodiesOf(entity)) {
        const { x, y } = this.room.M.Body.getVelocity(body);
        this.room.M.Body.setVelocity(body, { x: x + change.x, y: y + change.y });
      }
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
      x: (HURRICANE.speed * ((-v / r) * wide + (u / r) * wide * inward)) / big,
      y: (HURRICANE.speed * ((u / r) * tall + (v / r) * tall * inward)) / big,
    };
  }
}
