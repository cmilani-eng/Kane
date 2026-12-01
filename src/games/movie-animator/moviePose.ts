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
    case 'idle':
    default:
      return REST;
  }
}
