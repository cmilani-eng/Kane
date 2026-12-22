/**
 * Ragdoll Physics — the tsunami: a wall of water that sweeps the room from left to right. As its
 * front reaches a dummy it takes half of what the dummy had when new and sends it flying; loose objects
 * are swept along too. Each is hit once per wave. A dummy in the player's hand is spared.
 *
 * Called by: ragdollWorld.ts, ragdollView.ts (reads where the water is)
 * Tested by: ragdollTsunami.test.ts
 */
import { bodiesOf, massOf, movable, type FigureEntity, type Room, type SolidEntity } from './ragdollEntities';
import { clamp } from './ragdollMatter';

export const TSUNAMI = {
  /** How fast the front moves, in units per 1/60 s. */
  speed: 13,
  /** From the front back to where the water has run out. */
  length: 620,
  /** How much of the room's height the crest reaches. */
  height: 0.72,
  /** The share of a dummy's full health it takes. */
  share: 0.5,
  fling: { x: 20, y: 11 },
  /** Its landing after the wave does no more harm, so that a wave costs exactly half. */
  spareMs: 3000,
};

type Lab = Room & {
  isHeld(entity: SolidEntity): boolean;
  /** The wave has reached this dummy. */
  soak(figure: FigureEntity, share: number, spareMs: number): void;
};

export class Tsunami {
  /** Where the front is, or null when there is no wave. */
  front: number | null = null;
  private readonly hit = new Set<number>();
  private readonly room: Lab;

  constructor(room: Lab) {
    this.room = room;
  }

  get crest(): number {
    return this.room.height * (1 - TSUNAMI.height);
  }

  /** Sends one in from the left. False while the last is still in the room. */
  start(): boolean {
    if (this.front !== null) return false;
    this.front = -30;
    this.hit.clear();
    this.room.emit({ type: 'wave', at: { x: 0, y: this.crest } });
    return true;
  }

  clear(): void {
    this.front = null;
    this.hit.clear();
  }

  step(dtMs: number): void {
    if (this.front === null) return;
    this.front += (TSUNAMI.speed * dtMs * 60) / 1000;
    if (this.front - TSUNAMI.length > this.room.width) {
      this.clear();
      return;
    }
    if (this.front > this.room.width + 60) return;
    for (const entity of movable(this.room)) {
      if (this.hit.has(entity.id)) continue;
      const wet = bodiesOf(entity).some(({ position: p }) => p.x <= this.front! && p.y >= this.crest);
      if (!wet) continue;
      this.hit.add(entity.id);
      if (!this.room.isHeld(entity)) this.sweep(entity);
    }
  }

  private sweep(entity: SolidEntity): void {
    // Heavy things are shifted less.
    const heft = entity.kind === 'figure' ? 1 : clamp((5 / massOf(entity)) ** 0.35, 0.34, 1);
    const at = { ...bodiesOf(entity)[0].position };
    if (entity.kind === 'figure') {
      at.x = entity.rig.parts.chest.position.x;
      at.y = entity.rig.parts.chest.position.y;
      this.room.soak(entity, TSUNAMI.share, TSUNAMI.spareMs);
    }
    for (const body of bodiesOf(entity)) {
      // Lower parts are swept hardest, so a dummy goes head over heels.
      const low = clamp((body.position.y - at.y) / 60, -1, 1);
      this.room.M.Body.setVelocity(body, { x: (TSUNAMI.fling.x + low * 3) * heft, y: -TSUNAMI.fling.y * heft });
    }
    this.room.emit({ type: 'splash', at });
  }
}
