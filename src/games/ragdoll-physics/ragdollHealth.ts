/**
 * Ragdoll Physics — how much a toy dummy can take. Hard knocks wear it down, and when there is
 * nothing left it dies: it lies limp for good until it is binned. Soft things never harm it. It
 * stays a cartoon: nothing breaks off and nothing shows hurt.
 *
 * Called by: ragdollWorld.ts, ragdollBalance.ts, ragdollView.ts
 * Tested by: ragdollHealth.test.ts
 */
import type { FigureEntity, Owner } from './ragdollEntities';
import type { MatterLib, MBody } from './ragdollMatter';
import type { ThingId } from './ragdollThings';

export const HEALTH = {
  full: 100,
  /** The speed a knock must beat to do any harm: against hard things, and against heavy ones. */
  safe: { hard: 13, heavy: 6 },
  /** Health lost for each unit of speed over that. */
  perSpeed: 3.5,
  /** Knocks closer together than this are one knock, and only the worst of them counts. */
  againMs: 300,
};

const SOFT: ReadonlySet<ThingId> = new Set<ThingId>(['trampoline', 'spring', 'bumper', 'ball', 'foam', 'mat']);
/** From this mass up a loose thing counts as heavy: the bowling ball, wrecking ball and weight. */
const HEAVY_MASS = 6;
/** The mass at which a heavy thing does exactly `perSpeed`. */
const HEAVY_USUAL = 7;
/** Two dummies cushion each other. */
const CUSHION = 0.6;

export const isDead = (figure: FigureEntity): boolean => figure.health <= 0;

/** For this long after dying, nothing steadies a dummy: it is still on its way down. */
export const CRUMPLE_MS = 2000;
/** Sideways speed given to each end as it folds, one way for the top and the other for the middle. */
const FOLD = { top: 3, middle: 2 };

/** A dummy that dies on its feet is folded up, or it would stay propped on its own straight legs. */
export function crumple(M: MatterLib, figure: FigureEntity): void {
  const lean = Math.sin(figure.rig.parts.chest.angle);
  const side = Math.abs(lean) > 0.05 ? Math.sign(lean) : figure.id % 2 === 0 ? 1 : -1;
  const nudge = (body: MBody, x: number): void => {
    const speed = M.Body.getVelocity(body);
    M.Body.setVelocity(body, { x: speed.x + x, y: speed.y });
  };
  const { head, chest, hips } = figure.rig.parts;
  nudge(head, side * FOLD.top);
  nudge(chest, side * FOLD.top);
  nudge(hips, -side * FOLD.middle);
}

/** What a knock from `by`, closing at `speed`, would take from a dummy. */
export function damageFrom(by: Owner, speed: number): number {
  if (by.kind === 'balloon') return 0;
  if (by.kind === 'thing') {
    if (SOFT.has(by.item)) return 0;
    if (!by.body.isStatic && by.body.mass >= HEAVY_MASS) {
      return Math.max(0, speed - HEALTH.safe.heavy) * HEALTH.perSpeed * Math.sqrt(by.body.mass / HEAVY_USUAL);
    }
  }
  return Math.max(0, speed - HEALTH.safe.hard) * HEALTH.perSpeed * (by.kind === 'figure' ? CUSHION : 1);
}

/** Takes a knock into account. True if this was the one that finished the dummy. */
export function harm(figure: FigureEntity, damage: number, nowMs: number): boolean {
  if (isDead(figure) || damage <= 0) return false;
  let fresh = damage;
  if (nowMs - figure.hurtAt < HEALTH.againMs) {
    // Part of the same tumble: only what is worse than before counts.
    fresh = damage - figure.blow;
    if (fresh <= 0) return false;
  } else {
    figure.hurtAt = nowMs;
  }
  figure.blow = damage;
  figure.health = Math.max(0, figure.health - fresh);
  return isDead(figure);
}
