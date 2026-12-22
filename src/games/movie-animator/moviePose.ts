/**
 * Movie Animator — what a pose does to a figure's limbs, as plain numbers. Arm and leg values
 * are fractions of the figure's height; `lift` is how far the whole body leaves the ground.
 * The stage, the export painter and the tool pictures all read the same rig, so a pose looks
 * the same wherever it is drawn.
 *
 * Called by: movieFigure.ts, movieIcons.ts, movieExport.ts
 * Tested by: moviePose.test.ts
 */
import type { ObjectKind, PoseId } from './movieRules';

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
  /** Turns the whole figure about its middle, in radians: lying down, upside down, mid-flip. */
  readonly spin: number;
  /** How far each foot is off the ground (negative is up), so a knee can bend. */
  readonly footLY: number;
  readonly footRY: number;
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
  spin: 0,
  footLY: 0,
  footRY: 0,
};

/** The limb offsets for a pose at a point in its cycle (`phase` runs 0..1). */
export function poseRig(pose: PoseId, phase: number): PoseRig {
  const cycle = Math.sin(phase * Math.PI * 2);
  switch (pose) {
    case 'walk': {
      const swing = cycle * 0.26;
      // The foot swinging forward leaves the ground, so the knee bends through the step.
      const step = Math.cos(phase * Math.PI * 2);
      return {
        ...REST,
        footLY: -Math.max(0, step) * 0.07,
        footRY: -Math.max(0, -step) * 0.07,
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
      const step = Math.cos(phase * Math.PI * 2);
      return {
        ...REST,
        footLY: -Math.max(0, step) * 0.16,
        footRY: -Math.max(0, -step) * 0.16,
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
        footLY: -0.07,
        footRY: -0.07,
        lift: -(0.12 + Math.sin(phase * Math.PI) * 0.08),
      };
    case 'sit':
      // On the ground, knees up, both feet out in front.
      return {
        ...REST,
        armL: -0.2,
        armR: 0.3,
        armLY: 0.14,
        armRY: 0.12,
        legL: 0.26,
        legR: 0.36,
        footLY: -0.2,
        footRY: -0.2,
        lift: 0.2,
        lean: -0.12,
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
        footRY: -swing * 0.26,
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
        footLY: -0.08,
        footRY: -0.08,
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
        footLY: -0.06,
        footRY: -0.06,
        lift: 0.06,
        lean: 0.5,
      };
    case 'moonwalk': {
      // Feet slide past each other while one hand holds the hat and the body leans back.
      const slide = cycle * 0.2;
      const heel = Math.cos(phase * Math.PI * 2);
      return {
        ...REST,
        armL: -0.26,
        armLY: 0.1,
        armR: 0.1,
        armRY: -0.46,
        legL: -0.06 + slide,
        legR: 0.06 - slide,
        footLY: -Math.max(0, heel) * 0.05,
        footRY: -Math.max(0, -heel) * 0.05,
        lean: -0.14,
      };
    }
    case 'breakdance':
      // Upside down on the head, legs scissoring in the air.
      return {
        ...REST,
        armL: -0.34,
        armR: 0.34,
        armLY: -0.42,
        armRY: -0.42,
        legL: -0.3 + cycle * 0.26,
        legR: 0.3 - cycle * 0.26,
        footLY: -0.06,
        footRY: -0.06,
        lift: -0.1,
        spin: Math.PI + cycle * 0.28,
      };
    case 'floss': {
      // Both arms swing to the same side, twice a cycle, as the hips go the other way.
      const side = Math.sin(phase * Math.PI * 4);
      return {
        ...REST,
        armL: -0.16 + side * 0.3,
        armR: 0.16 + side * 0.3,
        armLY: 0.12,
        armRY: 0.12,
        legL: -0.16 - side * 0.03,
        legR: 0.16 - side * 0.03,
        lean: -side * 0.1,
      };
    }
    case 'dab':
      return {
        ...REST,
        armL: 0.2,
        armLY: -0.36,
        armR: 0.5,
        armRY: -0.5,
        legL: -0.22,
        legR: 0.2,
        lift: -Math.abs(cycle) * 0.02,
        lean: 0.2,
      };
    case 'flip':
      // A full turn in the air every cycle.
      return {
        ...REST,
        armL: -0.3,
        armR: 0.3,
        armLY: -0.1,
        armRY: -0.1,
        legL: -0.14,
        legR: 0.14,
        footLY: -0.12,
        footRY: -0.12,
        lift: -(0.2 + Math.sin(phase * Math.PI) * 0.3),
        spin: -phase * Math.PI * 2,
      };
    case 'faint':
      // Flat on the back, one foot twitching.
      return {
        ...REST,
        armL: -0.4,
        armR: 0.42,
        armLY: -0.24,
        armRY: -0.3,
        legL: -0.14,
        legR: 0.18,
        footRY: -Math.max(0, cycle) * 0.05,
        lift: 0.3,
        spin: -1.5,
      };
    case 'fly':
      // Level in the air, one fist out in front.
      return {
        ...REST,
        armL: -0.16,
        armLY: 0.2,
        armR: 0.06,
        armRY: -0.66,
        legL: -0.07,
        legR: 0.07,
        lift: -(0.5 + cycle * 0.04),
        spin: 1.25,
      };
    case 'zombie': {
      const drag = cycle * 0.12;
      return {
        ...REST,
        armL: 0.4,
        armLY: -0.2 + cycle * 0.03,
        armR: 0.5,
        armRY: -0.12 - cycle * 0.03,
        legL: -0.18 + drag,
        legR: 0.18 - drag,
        lean: 0.16 + cycle * 0.05,
      };
    }
    case 'idle':
    default:
      return REST;
  }
}

type Point = readonly [number, number];

/** Where every joint of a figure sits on the page, ready to draw. */
export interface FigureJoints {
  readonly head: Point;
  readonly headR: number;
  readonly neck: Point;
  readonly hip: Point;
  readonly shoulderL: Point;
  readonly shoulderR: Point;
  readonly elbowL: Point;
  readonly elbowR: Point;
  readonly handL: Point;
  readonly handR: Point;
  readonly hipL: Point;
  readonly hipR: Point;
  readonly kneeL: Point;
  readonly kneeR: Point;
  readonly footL: Point;
  readonly footR: Point;
  /** Where each toe points, one step on from the foot. */
  readonly toeL: Point;
  readonly toeR: Point;
  /** How far the head is turned from upright, in radians (already mirrored). */
  readonly tilt: number;
  /** 1 facing right, -1 facing left, after the pose has had its say. */
  readonly facing: 1 | -1;
  /** The ground line under the figure and how far the pose lifted it, as a fraction of height. */
  readonly groundY: number;
  readonly lift: number;
}

/** The middle joint of a two-bone limb `length` long; it bends towards `bias`. */
function bend(from: Point, to: Point, length: number, bias: Point): Point {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const reach = Math.hypot(dx, dy);
  const mid: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  if (reach >= length || reach < 1e-6) return mid;
  const out = Math.sqrt((length / 2) ** 2 - (reach / 2) ** 2);
  let nx = -dy / reach;
  let ny = dx / reach;
  if (nx * bias[0] + ny * bias[1] < 0) {
    nx = -nx;
    ny = -ny;
  }
  return [mid[0] + nx * out, mid[1] + ny * out];
}

/**
 * Every joint of a figure `s` tall standing at (cx, cy). `facing` mirrors the pose, and
 * `stretch` squashes or stretches it from the ground up.
 */
export function figureJoints(
  pose: PoseId,
  phase: number,
  cx: number,
  cy: number,
  s: number,
  facing: 1 | -1 = 1,
  stretch = 1,
): FigureJoints {
  const rig = poseRig(pose, phase);
  // A moonwalker faces away from the way they slide.
  const side: 1 | -1 = pose === 'moonwalk' ? (facing === 1 ? -1 : 1) : facing;
  const headR = 0.13;

  // Worked out upright, about the body's middle, in fractions of height.
  const hip: Point = [0, 0.08];
  const shoulder: Point = [0, -0.24];
  const tip = (p: Point): Point => {
    if (!rig.lean) return p;
    const dx = p[0] - hip[0];
    const dy = p[1] - hip[1];
    const c = Math.cos(rig.lean);
    const n = Math.sin(rig.lean);
    return [hip[0] + dx * c - dy * n, hip[1] + dx * n + dy * c];
  };
  const shoulderL = tip([shoulder[0] - 0.07, shoulder[1]]);
  const shoulderR = tip([shoulder[0] + 0.07, shoulder[1]]);
  const handL = tip([rig.armL, rig.armLY]);
  const handR = tip([rig.armR, rig.armRY]);
  const hipL: Point = [-0.045, hip[1]];
  const hipR: Point = [0.045, hip[1]];
  const footL: Point = [rig.legL, 0.4 + rig.footLY];
  const footR: Point = [rig.legR, 0.4 + rig.footRY];
  const local = {
    head: tip([0, shoulder[1] - headR * 1.5]),
    neck: tip([0, shoulder[1] - headR * 0.4]),
    hip,
    shoulderL,
    shoulderR,
    // Elbows hang down and out; knees bend the way the figure faces.
    elbowL: bend(shoulderL, handL, 0.46, [-0.4, 1]),
    elbowR: bend(shoulderR, handR, 0.46, [0.4, 1]),
    handL,
    handR,
    hipL,
    hipR,
    kneeL: bend(hipL, footL, 0.37, [1, -0.2]),
    kneeR: bend(hipR, footR, 0.37, [1, -0.2]),
    footL,
    footR,
    toeL: [footL[0] + 0.07, footL[1]] as Point,
    toeR: [footR[0] + 0.07, footR[1]] as Point,
  };

  const oy = cy + rig.lift * s;
  const groundY = cy + s * 0.4;
  const c = Math.cos(rig.spin);
  const n = Math.sin(rig.spin);
  const squeeze = 1 / Math.sqrt(Math.max(0.4, stretch));
  const place = (p: Point): Point => {
    const x = (p[0] * c - p[1] * n) * side * s;
    const y = oy + (p[0] * n + p[1] * c) * s;
    return [cx + x * squeeze, groundY + (y - groundY) * stretch];
  };
  const placed = Object.fromEntries(
    Object.entries(local).map(([name, point]) => [name, place(point)]),
  ) as { [K in keyof typeof local]: Point };
  return {
    ...placed,
    headR: headR * s,
    tilt: (rig.lean + rig.spin) * side,
    facing: side,
    groundY,
    lift: rig.lift,
  };
}

export interface PropMotion {
  /** Up off the ground, in prop heights. */
  readonly lift: number;
  /** Leaning: how far the top moves sideways, in prop heights (positive is to the right). */
  readonly sway: number;
  readonly stretch: number;
  /** Turns about the upright axis (3D only). */
  readonly spin: number;
  /** -1..1 for the small parts that move by themselves: a wagging tail, a flickering flame. */
  readonly wiggle: number;
}

/**
 * How a prop moves by itself as the movie plays: the ball bounces, the balloon bobs, the star
 * twinkles, the dog hops and wags. Furniture and buildings (crate, bench, house) stay put.
 */
export function propMotion(kind: ObjectKind, phase: number): PropMotion {
  const turn = phase * Math.PI * 2;
  const c = Math.sin(turn);
  const beat = Math.abs(c);
  const still = { lift: 0, sway: 0, stretch: 1, spin: 0, wiggle: Math.sin(turn * 3) };
  switch (kind) {
    case 'ball':
      return { ...still, lift: beat * 0.22, stretch: 0.92 + beat * 0.12 };
    case 'tree':
      return { ...still, sway: c * 0.05 };
    case 'car':
      return { ...still, stretch: 1 + Math.sin(turn * 2) * 0.03 };
    case 'star':
      return { ...still, lift: 0.03 + beat * 0.06, stretch: 1 + c * 0.05, spin: phase };
    case 'rocket':
      return { ...still, stretch: 1 + Math.sin(turn * 3) * 0.015 };
    case 'balloon':
      return { ...still, lift: 0.05 + c * 0.05, sway: Math.cos(turn) * 0.1 };
    case 'guitar':
      return { ...still, sway: c * 0.05 };
    case 'dog':
      return { ...still, lift: beat * 0.07, wiggle: Math.sin(turn * 2) };
    default:
      return still;
  }
}
