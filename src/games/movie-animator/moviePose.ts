/**
 * Movie Animator — what a pose does to a figure's limbs, as plain numbers. Arm and leg values
 * are fractions of the figure's height; `lift` is how far the whole body leaves the ground.
 * The stage, the export painter and the tool pictures all read the same rig, so a pose looks
 * the same wherever it is drawn.
 *
 * Called by: movieArt.ts, movieExport.ts, movieIcons.ts, movieWorld3d.ts
 * Tested by: moviePose.test.ts
 */
import type { PoseId } from './movieRules';

export interface PoseRig {
  /** Left / right hand, as a fraction of height from the middle of the body. */
  readonly armL: number;
  readonly armR: number;
  readonly armLY: number;
  readonly armRY: number;
  /** Left / right foot. */
  readonly legL: number;
  readonly legR: number;
  /** Negative lifts the figure off the ground, positive sinks it (sitting). */
  readonly lift: number;
  /** How far the body leans into the move, in radians. */
  readonly lean: number;
}

/** Standing at ease: hands by the hips, feet a little apart. */
const REST: PoseRig = {
  armL: -0.2,
  armR: 0.2,
  armLY: 0.16,
  armRY: 0.16,
  legL: -0.16,
  legR: 0.16,
  lift: 0,
  lean: 0,
};

/** The limb offsets for a pose at a point in its cycle (`phase` runs 0..1). */
export function poseRig(pose: PoseId, phase: number): PoseRig {
  const cycle = Math.sin(phase * Math.PI * 2);
  switch (pose) {
    case 'walk': {
      const swing = cycle * 0.26;
      return {
        ...REST,
        armL: -0.2 + swing,
        armR: 0.2 - swing,
        armLY: 0.14,
        armRY: 0.14,
        legL: -0.2 + swing,
        legR: 0.2 - swing,
      };
    }
    case 'run': {
      const swing = cycle * 0.46;
      return {
        ...REST,
        armL: -0.3 + swing,
        armR: 0.3 - swing,
        armLY: 0.02,
        armRY: 0.02,
        legL: -0.32 + swing,
        legR: 0.32 - swing,
        lift: -0.04,
        lean: 0.16,
      };
    }
    case 'wave':
      return { ...REST, armR: 0.42, armRY: -0.5 - cycle * 0.12 };
    case 'jump':
      return {
        ...REST,
        armL: -0.42,
        armR: 0.42,
        armLY: -0.28,
        armRY: -0.28,
        legL: -0.22,
        legR: 0.22,
        lift: -(0.12 + Math.sin(phase * Math.PI) * 0.08),
      };
    case 'sit':
      return {
        ...REST,
        armL: -0.3,
        armR: 0.3,
        armLY: 0.26,
        armRY: 0.26,
        legL: -0.42,
        legR: 0.42,
        lift: 0.12,
      };
    case 'dance':
      return {
        ...REST,
        armL: -0.46,
        armR: 0.46,
        armLY: -0.3 + cycle * 0.22,
        armRY: -0.3 - cycle * 0.22,
        legL: -0.18 + cycle * 0.16,
        legR: 0.18 - cycle * 0.16,
        lift: -(0.04 + Math.abs(cycle) * 0.04),
        lean: cycle * 0.12,
      };
    case 'look':
      return { ...REST, armL: -0.22, armR: 0.56, armRY: -0.12, legL: -0.2, legR: 0.2 };
    case 'cheer':
      return {
        ...REST,
        armL: -0.34,
        armR: 0.34,
        armLY: -0.52 - cycle * 0.06,
        armRY: -0.52 - cycle * 0.06,
        legL: -0.18,
        legR: 0.18,
        lift: -(0.03 + Math.abs(cycle) * 0.05),
      };
    case 'clap': {
      // Hands meet in front of the chest and part again, a hand's width each way.
      const open = 0.08 + Math.abs(cycle) * 0.14;
      return { ...REST, armL: -open, armR: open, armLY: -0.08, armRY: -0.08 };
    }
    case 'point':
      return { ...REST, armL: -0.18, armLY: 0.18, armR: 0.6, armRY: -0.02 };
    case 'kick': {
      const swing = (cycle + 1) / 2;
      return {
        ...REST,
        armL: -0.34,
        armR: 0.3,
        armLY: -0.04,
        armRY: 0.1,
        legL: -0.24,
        legR: 0.18 + swing * 0.34,
        lean: -0.1,
      };
    }
    case 'punch': {
      const jab = (cycle + 1) / 2;
      return {
        ...REST,
        armL: -0.12 - (1 - jab) * 0.2,
        armR: 0.2 + jab * 0.42,
        armLY: -0.06,
        armRY: -0.1,
        legL: -0.24,
        legR: 0.16,
        lean: 0.06,
      };
    }
    case 'think':
      // One hand up at the chin, the other tucked across the body.
      return { ...REST, armL: -0.16, armLY: 0.06, armR: 0.12, armRY: -0.32, lean: 0.05 };
    case 'sneak':
      return {
        ...REST,
        armL: -0.3 + cycle * 0.1,
        armR: 0.3 - cycle * 0.1,
        armLY: 0.06,
        armRY: 0.06,
        legL: -0.3 + cycle * 0.12,
        legR: 0.26 - cycle * 0.12,
        lift: 0.08,
        lean: 0.22,
      };
    case 'bow':
      return {
        ...REST,
        armL: -0.3,
        armR: 0.3,
        armLY: 0.3,
        armRY: 0.3,
        legL: -0.18,
        legR: 0.18,
        lift: 0.06,
        lean: 0.5,
      };
    case 'idle':
    default:
      return REST;
  }
}
