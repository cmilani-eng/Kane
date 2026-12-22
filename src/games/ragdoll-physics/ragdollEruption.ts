/**
 * Ragdoll Physics — the eruption: for five seconds lava spouts out of the floor. The first burst
 * throws up everything in the room, then smaller ones go off here and there. It costs each dummy a
 * quarter of what it had when new, once. A dummy in the player's hand is spared.
 *
 * Called by: ragdollWorld.ts, ragdollView.ts (reads where the lava is)
 * Tested by: ragdollEruption.test.ts
 */
import { bodiesOf, massOf, movable, type FigureEntity, type Room, type SolidEntity } from './ragdollEntities';
import { clamp } from './ragdollMatter';

export const ERUPTION = {
  ms: 5000,
  /** The share of a dummy's full health it takes. */
  share: 0.25,
  everyMs: 350,
  /** How long one spout lasts, and how far to either side it throws things. */
  spoutMs: 800,
  half: 75,
  fling: { x: 5, y: 15 },
  /** For this long after the last burst, landings do no more harm. */
  spareMs: 3000,
};

type Lab = Room & {
  isHeld(entity: SolidEntity): boolean;
  soak(figure: FigureEntity, share: number, spareMs: number): void;
};

export class Eruption {
  /** Time still to go; 0 when all is quiet. */
  left = 0;
  spouts: { x: number; age: number }[] = [];
  private bursts = 0;
  private readonly hit = new Set<number>();
  private readonly room: Lab;

  constructor(room: Lab) {
    this.room = room;
  }

  /** False while the last one is still going. */
  start(): boolean {
    if (this.left > 0) return false;
    this.clear();
    this.left = ERUPTION.ms;
    this.room.emit({ type: 'erupt', at: { x: this.room.width / 2, y: this.room.height } });
    const count = Math.ceil(this.room.width / (ERUPTION.half * 2));
    for (let i = 0; i < count; i++) this.spouts.push({ x: ((i + 0.5) * this.room.width) / count, age: 0 });
    for (const entity of movable(this.room)) this.fling(entity);
    return true;
  }

  clear(): void {
    this.left = 0;
    this.spouts = [];
    this.bursts = 0;
    this.hit.clear();
  }

  step(dtMs: number): void {
    if (this.spouts.length > 0) {
      for (const spout of this.spouts) spout.age += dtMs;
      this.spouts = this.spouts.filter((spout) => spout.age < ERUPTION.spoutMs);
    }
    if (this.left <= 0) return;
    this.left = Math.max(0, this.left - dtMs);
    const due = Math.floor((ERUPTION.ms - this.left) / ERUPTION.everyMs);
    if (this.left === 0 || due <= this.bursts) return;
    this.bursts = due;
    // Steps of the golden ratio: all over the room, never twice in the same place.
    const x = ((due * 0.618 + 0.2) % 1) * this.room.width;
    this.spouts.push({ x, age: 0 });
    this.room.emit({ type: 'spout', at: { x, y: this.room.height } });
    for (const entity of movable(this.room)) {
      if (bodiesOf(entity).some(({ position }) => Math.abs(position.x - x) < ERUPTION.half)) this.fling(entity);
    }
  }

  private fling(entity: SolidEntity): void {
    if (this.room.isHeld(entity)) return;
    if (entity.kind === 'figure') {
      const share = this.hit.has(entity.id) ? 0 : ERUPTION.share;
      this.hit.add(entity.id);
      this.room.soak(entity, share, this.left + ERUPTION.spareMs);
    }
    // Heavy things are shifted less.
    const heft = entity.kind === 'figure' ? 1 : clamp((5 / massOf(entity)) ** 0.35, 0.34, 1);
    const side = ((this.bursts + entity.id) % 3) - 1;
    for (const body of bodiesOf(entity)) {
      this.room.M.Body.setVelocity(body, { x: side * ERUPTION.fling.x * heft, y: -ERUPTION.fling.y * heft });
    }
  }
}
