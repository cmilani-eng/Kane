/**
 * Blob Evolution — the opening cutscene of Speed Chase, as a pure timeline: where the camera
 * is, how the sky turns, the devil's fall from the sky, its roar and the captions. Given a
 * time it fills in a frame; it keeps no state and draws nothing.
 *
 * Called by: src/games/blob-evolution/blobSpeedChase.ts
 * Tested by: blobCutscene.test.ts
 */

/** When each beat starts, in seconds. */
export const CUTSCENE = {
  /** The ground starts to shake and the night turns red. */
  omen: 2.2,
  /** The devil appears high in the sky. */
  fall: 3.6,
  land: 4.4,
  roar: 5.1,
  /** The camera swoops back while the rules are told. */
  rules: 6.9,
  end: 9.4,
} as const;

export type CutsceneCaption = 'calm' | 'omen' | 'rules';

export interface Point {
  x: number;
  y: number;
  z: number;
}

export interface CameraPose {
  camera: Point;
  look: Point;
}

export interface CutsceneFrame extends CameraPose {
  caption: CutsceneCaption | null;
  /** 0 to 1: how far the title has come in. */
  title: number;
  /** 0 to 1: how red the night has turned. */
  dread: number;
  devilShown: boolean;
  /** Units the devil is above the ground. */
  devilHeight: number;
  /** 0 to 1: the size of the shadow under it. */
  shadow: number;
  /** Seconds since it hit the ground; negative before. */
  sinceLanding: number;
  /** 0 to 1: how wide its jaws are. */
  mouth: number;
  /** How hard the camera shakes, in units. */
  shake: number;
}

const FALL_HEIGHT = 40;

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** How far `time` is from `from` to `to`, 0 to 1. */
function span(time: number, from: number, to: number): number {
  return clamp01((time - from) / (to - from));
}

function smooth(u: number): number {
  return u * u * (3 - 2 * u);
}

/** The camera's key positions, as offsets from the devil's spot: [time, camera, look]. */
const SHOTS: readonly [number, readonly [number, number, number], readonly [number, number, number]][] = [
  [0, [0, 34, 56], [0, 0, 16]],
  [CUTSCENE.omen, [10, 24, 40], [0, 0, 6]],
  [CUTSCENE.fall, [5, 11, 28], [0, 9, 0]],
  [CUTSCENE.land, [3, 8, 21], [0, 3.5, 0]],
  [CUTSCENE.roar + 0.4, [0, 6, 15], [0, 3.4, 0]],
  [CUTSCENE.rules, [0, 5.2, 13], [0, 3.4, 0]],
];
/** The swoop back to the play view ends this long before the cutscene does. */
const SETTLE_SECONDS = 0.5;

function mix(out: Point, ax: number, ay: number, az: number, bx: number, by: number, bz: number, u: number): void {
  out.x = ax + (bx - ax) * u;
  out.y = ay + (by - ay) * u;
  out.z = az + (bz - az) * u;
}

function frameCamera(time: number, devil: { x: number; z: number }, home: CameraPose, out: CutsceneFrame): void {
  const last = SHOTS[SHOTS.length - 1];
  if (time >= last[0]) {
    const u = smooth(span(time, last[0], CUTSCENE.end - SETTLE_SECONDS));
    if (u >= 1) {
      // Exactly the play view, so play begins without a jolt.
      Object.assign(out.camera, home.camera);
      Object.assign(out.look, home.look);
      return;
    }
    const [, c, l] = last;
    mix(out.camera, devil.x + c[0], c[1], devil.z + c[2], home.camera.x, home.camera.y, home.camera.z, u);
    mix(out.look, devil.x + l[0], l[1], devil.z + l[2], home.look.x, home.look.y, home.look.z, u);
    return;
  }
  let i = 0;
  while (i < SHOTS.length - 2 && time >= SHOTS[i + 1][0]) i++;
  const [from, a, aLook] = SHOTS[i];
  const [to, b, bLook] = SHOTS[i + 1];
  const u = smooth(span(time, from, to));
  mix(out.camera, devil.x + a[0], a[1], devil.z + a[2], devil.x + b[0], b[1], devil.z + b[2], u);
  mix(out.look, devil.x + aLook[0], aLook[1], devil.z + aLook[2], devil.x + bLook[0], bLook[1], devil.z + bLook[2], u);
}

function blankFrame(): CutsceneFrame {
  return {
    caption: null,
    title: 0,
    dread: 0,
    devilShown: false,
    devilHeight: 0,
    shadow: 0,
    sinceLanding: -1,
    mouth: 0,
    shake: 0,
    camera: { x: 0, y: 0, z: 0 },
    look: { x: 0, y: 0, z: 0 },
  };
}

/**
 * The cutscene at `time`. `devil` is where it lands and `home` the camera pose play starts
 * from. Pass `out` to reuse one frame object.
 */
export function cutsceneFrame(
  time: number,
  devil: { x: number; z: number },
  home: CameraPose,
  out: CutsceneFrame = blankFrame(),
): CutsceneFrame {
  const { omen, fall, land, roar, rules, end } = CUTSCENE;
  out.caption = time < omen ? 'calm' : time < land ? 'omen' : time >= rules && time < end ? 'rules' : null;
  out.title = Math.min(span(time, roar + 0.2, roar + 0.6), 1 - span(time, rules, rules + 0.4));
  out.dread = smooth(span(time, omen, land));
  out.devilShown = time >= fall;
  const dropped = span(time, fall, land);
  // It speeds up as it comes down.
  out.devilHeight = time >= land ? 0 : FALL_HEIGHT * (1 - dropped * dropped);
  out.shadow = time >= land ? 1 : span(time, omen, land);
  out.sinceLanding = time - land;
  out.mouth = Math.min(span(time, roar, roar + 0.35), 1 - span(time, rules, rules + 0.4));

  let shake = 0;
  if (time >= omen && time < land) shake = 0.05 + 0.18 * span(time, omen, land);
  else if (time >= land && time < end) shake = 1.2 * Math.exp(-(time - land) * 4.5);
  if (time >= roar && time < rules) shake = Math.max(shake, 0.32);
  out.shake = shake < 0.01 ? 0 : shake;

  frameCamera(time, devil, home, out);
  return out;
}
