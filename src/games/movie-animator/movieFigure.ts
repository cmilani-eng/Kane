/**
 * Movie Animator — what the 2D cast and the props look like, as lists of shapes. A character is
 * a cartoon stick person: thick limbs that bend at the elbow and knee, a face that changes with
 * the pose, a hat or hairdo of its own, and shoes. Props are small painted toys.
 *
 * Called by: movieArt.ts, movieExport.ts, movieIcons.ts
 * Tested by: movieFigure.test.ts
 */
import { figureJoints, propMotion, type FigureJoints } from './moviePose';
import type { ObjectKind, PoseId, StarId, StickColor } from './movieRules';
import { shade, type Shape } from './movieShapes';

export const STICK_HEX: Record<StickColor | StarId, number> = {
  ink: 0x243049,
  blue: 0x2f6dff,
  red: 0xe23d4a,
  green: 0x24b368,
  yellow: 0xf2b705,
  purple: 0x8e44d6,
  orange: 0xff8a1f,
  pink: 0xff5fa8,
  owner: 0xffc02e,
  superhero: 0x3b3fd1,
  dragon: 0x2f9e4f,
  sloth: 0x9a7b57,
  tall: 0x14a3a8,
};

/** How many times a normal figure's height this character (or prop) stands. */
export const figureTall = (variant: string): number => (variant === 'tall' ? 1.3 : 1);

export interface FigureLook {
  readonly variant: string;
  readonly pose: PoseId;
  readonly phase: number;
  readonly facing?: 1 | -1;
  /** The player turned the figure, so it is drawn side-on: face pushed over, a nose, longer toes. */
  readonly turned?: boolean;
  readonly stretch?: number;
  /** Outline colour: dark on a bright set, pale on a night one. */
  readonly outline?: number;
  /** Leave the ground shadow out (dock pictures). */
  readonly noShadow?: boolean;
  /** Body colour, when it is not the variant's own (player avatars mix hair and colour). */
  readonly tint?: number;
}

type Mouth = 'smile' | 'open' | 'flat' | 'frown' | 'grin';
type Eyes = 'dot' | 'cross' | 'shut' | 'wide';

function faceFor(pose: PoseId): { mouth: Mouth; eyes: Eyes } {
  switch (pose) {
    case 'jump':
    case 'cheer':
    case 'flip':
    case 'fly':
    case 'run':
      return { mouth: 'open', eyes: 'wide' };
    case 'dance':
    case 'floss':
    case 'dab':
    case 'moonwalk':
    case 'breakdance':
    case 'wave':
    case 'clap':
      return { mouth: 'grin', eyes: 'dot' };
    case 'think':
    case 'sneak':
    case 'look':
      return { mouth: 'flat', eyes: 'dot' };
    case 'punch':
    case 'kick':
      return { mouth: 'frown', eyes: 'dot' };
    case 'faint':
      return { mouth: 'open', eyes: 'cross' };
    case 'zombie':
      return { mouth: 'frown', eyes: 'wide' };
    case 'bow':
      return { mouth: 'smile', eyes: 'shut' };
    default:
      return { mouth: 'smile', eyes: 'dot' };
  }
}

export function ground(cx: number, groundY: number, scale: number, lift: number, wide = 0.26): Shape {
  const shrink = Math.max(0.45, 1 - Math.abs(Math.min(0, lift)) * 1.6);
  return { k: 'oval', x: cx, y: groundY, rx: scale * wide * shrink, ry: scale * 0.075 * shrink, c: 0x071320, a: 0.3 * shrink };
}

/** Turns head-space points (in head radii, x towards the face) into page points. */
function headSpace(j: FigureJoints): (x: number, y: number) => [number, number] {
  const c = Math.cos(j.tilt);
  const n = Math.sin(j.tilt);
  return (x, y) => {
    const lx = x * j.facing * j.headR;
    const ly = y * j.headR;
    return [j.head[0] + lx * c - ly * n, j.head[1] + lx * n + ly * c];
  };
}

/**
 * Turns points measured on an upright figure (fractions of its height from its middle, x towards
 * the face) into page points, so a cape or a tail goes wherever the body does.
 */
function bodySpace(j: FigureJoints): (x: number, y: number) => [number, number] {
  // Neck to hip is this much of the height, and the hip this far below the middle.
  const downX = (j.hip[0] - j.neck[0]) / 0.372;
  const downY = (j.hip[1] - j.neck[1]) / 0.372;
  return (x, y) => [
    j.hip[0] + (y - 0.08) * downX + x * j.facing * downY,
    j.hip[1] + (y - 0.08) * downY - x * j.facing * downX,
  ];
}

/** An oval on the head that tilts with it. */
function headOval(at: (x: number, y: number) => [number, number], x: number, y: number, rx: number, ry: number, c: number): Shape {
  const p: number[] = [];
  for (let i = 0; i < 16; i++) p.push(...at(x + Math.cos((i * Math.PI) / 8) * rx, y + Math.sin((i * Math.PI) / 8) * ry));
  return { k: 'poly', p, c };
}

/** One dragon wing, from the shoulder out: root, top corner, then three tips with a scoop between each. */
export const DRAGON_WING = [
  [0.04, -0.22], [0.26, -0.5], [0.52, -0.4], [0.38, -0.27], [0.42, -0.1], [0.26, -0.13], [0.2, 0.02], [0.04, -0.06],
] as const;

/** What a character wears or grows behind the body: a cape, wings, a tail. */
function backShapes(variant: string, j: FigureJoints, phase: number, color: number): Shape[] {
  const at = bodySpace(j);
  const cycle = Math.sin(phase * Math.PI * 2);
  const cape = (c: number): Shape[] =>
    ([[0.02, shade(c, -0.55)], [0, c]] as const).map(([grow, tint]) => ({
      k: 'poly',
      p: [
        ...at(0.06 + grow, -0.25 - grow), ...at(-0.1 - grow, -0.25 - grow),
        ...at(-0.36 - grow + cycle * 0.03, 0.3 + grow), ...at(0.1 + grow, 0.3 + grow),
      ],
      c: tint,
    }));
  switch (variant) {
    case 'owner': {
      const stars = ([[-0.42, -0.42, 0.05], [0.4, -0.5, 0.06], [0.44, 0.02, 0.04]] as const).map(([x, y, r]): Shape => {
        const size = (r / 0.13) * j.headR;
        return { k: 'poly', p: starPoints(...at(x, y), size, size * 0.45), c: 0xfff1a8 };
      });
      return [...stars, ...cape(0x7b2fd0)];
    }
    case 'superhero':
      return cape(0xff3b4e);
    case 'dragon': {
      const dark = shade(color, -0.55);
      const flap = cycle * 0.06;
      const out: Shape[] = [];
      for (const side of [-1, 1]) {
        const p = DRAGON_WING.flatMap(([x, y]) => at(x * side, y - flap * (x / 0.5)));
        out.push({ k: 'line', p: [...p, p[0]!, p[1]!], w: j.headR * 0.4, c: dark }, { k: 'poly', p, c: 0xff9d3c });
        for (const tip of [2, 4, 6]) {
          out.push({ k: 'line', p: [p[0]!, p[1]!, p[tip * 2]!, p[tip * 2 + 1]!], w: j.headR * 0.14, c: 0xd9701f });
        }
      }
      const sway = cycle * 0.04;
      const tail = [...at(-0.02, 0.1), ...at(-0.14, 0.25), ...at(-0.3, 0.27), ...at(-0.42, 0.14 + sway)];
      const tip = [...at(-0.34, 0.12 + sway), ...at(-0.5, -0.02 + sway), ...at(-0.52, 0.17 + sway)];
      out.push({ k: 'line', p: tail, w: j.headR * 0.95, c: dark }, { k: 'line', p: [...tip, tip[0]!, tip[1]!], w: j.headR * 0.4, c: dark });
      out.push({ k: 'line', p: tail, w: j.headR * 0.6, c: color }, { k: 'poly', p: tip, c: 0xff9d3c });
      return out;
    }
    default:
      return [];
  }
}

/** What sits on the front of the body, over the shirt. */
function frontShapes(variant: string, j: FigureJoints): Shape[] {
  const at = bodySpace(j);
  switch (variant) {
    case 'superhero':
      return [
        { k: 'poly', p: starPoints(...at(0, -0.12), j.headR * 0.62, j.headR * 0.28), c: 0xffd23f },
        { k: 'line', p: [...at(-0.07, 0.03), ...at(0.07, 0.03)], w: j.headR * 0.3, c: 0xffd23f },
      ];
    case 'dragon': {
      const out: Shape[] = [{ k: 'line', p: [...at(0.02, -0.17), ...at(0.02, 0.08)], w: j.headR * 0.85, c: 0xffe08a }];
      for (const y of [-0.13, -0.06, 0.01, 0.08]) out.push({ k: 'line', p: [...at(-0.03, y), ...at(0.07, y)], w: j.headR * 0.1, c: 0xd9a13c });
      return out;
    }
    case 'sloth':
      return [{ k: 'line', p: [...at(0.02, -0.12), ...at(0.02, 0.05)], w: j.headR * 0.8, c: 0xc9ab80 }];
    default:
      return [];
  }
}

/** What goes on the face under the eyes and the mouth. `at` already slides with a turned head. */
function maskShapes(variant: string, at: (x: number, y: number) => [number, number], r: number, color: number): Shape[] {
  switch (variant) {
    case 'superhero':
      return [
        { k: 'poly', p: [...at(-0.62, -0.3), ...at(0.2, -0.2), ...at(1.02, -0.3), ...at(0.86, 0.2), ...at(0.2, 0.1), ...at(-0.46, 0.2)], c: 0xff3b4e },
        headOval(at, -0.12, -0.02, 0.23, 0.2, 0xffffff),
        headOval(at, 0.52, -0.02, 0.23, 0.2, 0xffffff),
      ];
    case 'dragon':
      // A snout, with two nostrils.
      return [
        headOval(at, 0.42, 0.46, 0.72, 0.42, shade(color, 0.3)),
        headOval(at, 0.62, 0.24, 0.07, 0.06, shade(color, -0.6)),
        headOval(at, 0.88, 0.26, 0.07, 0.06, shade(color, -0.6)),
      ];
    case 'sloth':
      // A pale face, dark patches that droop from the eyes, and a wide nose.
      return [
        headOval(at, 0.2, 0.14, 0.84, 0.78, 0xf0dcb8),
        { k: 'line', p: [...at(-0.12, 0), ...at(-0.44, 0.2)], w: r * 0.5, c: 0x9b7350 },
        { k: 'line', p: [...at(0.52, 0), ...at(0.84, 0.2)], w: r * 0.5, c: 0x9b7350 },
        headOval(at, 0.2, 0.26, 0.17, 0.12, 0x4a3326),
      ];
    default:
      return [];
  }
}

function hairShapes(variant: string, j: FigureJoints, color: number): Shape[] {
  const at = headSpace(j);
  const r = j.headR;
  const arc = (from: number, to: number, radius: number, steps = 8): number[] => {
    const out: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
      out.push(...at(Math.cos(a) * radius, Math.sin(a) * radius));
    }
    return out;
  };
  switch (variant) {
    case 'blue': {
      // Spiky hair: a row of points across the top.
      const spikes: Shape[] = [];
      for (let i = 0; i < 5; i++) {
        const a = 205 + i * 30;
        const left = ((a - 17) * Math.PI) / 180;
        const right = ((a + 17) * Math.PI) / 180;
        const top = (a * Math.PI) / 180;
        spikes.push({
          k: 'poly',
          p: [
            ...at(Math.cos(left) * 0.95, Math.sin(left) * 0.95),
            ...at(Math.cos(top) * 1.7, Math.sin(top) * 1.7),
            ...at(Math.cos(right) * 0.95, Math.sin(right) * 0.95),
          ],
          c: color,
        });
      }
      return [{ k: 'poly', p: arc(195, 345, 1.08), c: color }, ...spikes];
    }
    case 'red': {
      // Hair swept back into a ponytail, tied with a bow.
      const [tx, ty] = at(-1.25, -0.15);
      const [ex, ey] = at(-1.7, 0.75);
      const [bx, by] = at(-0.95, -0.55);
      return [
        { k: 'line', p: [tx, ty, ex, ey], w: r * 0.62, c: color },
        { k: 'poly', p: arc(170, 335, 1.1), c: color },
        { k: 'disc', x: bx, y: by, r: r * 0.27, c: 0xffd23f },
      ];
    }
    case 'green': {
      // A bobble hat.
      const [px, py] = at(-0.1, -1.5);
      return [
        { k: 'poly', p: arc(188, 352, 1.12), c: color },
        { k: 'line', p: [...at(-1.02, -0.22), ...at(1.02, -0.22)], w: r * 0.34, c: shade(color, 0.55) },
        { k: 'disc', x: px, y: py, r: r * 0.36, c: shade(color, 0.6) },
      ];
    }
    case 'yellow': {
      // A top hat with a red band.
      const hat = 0x1b2233;
      return [
        { k: 'poly', p: [...at(-0.75, -0.7), ...at(-0.75, -1.95), ...at(0.75, -1.95), ...at(0.75, -0.7)], c: hat },
        { k: 'line', p: [...at(-0.75, -1.0), ...at(0.75, -1.0)], w: r * 0.3, c: 0xe23d4a },
        { k: 'line', p: [...at(-1.3, -0.66), ...at(1.3, -0.66)], w: r * 0.26, c: hat },
      ];
    }
    case 'purple': {
      // A wizard's hat with a star on it.
      const [sx, sy] = at(0.1, -1.25);
      return [
        { k: 'poly', p: [...at(-1.0, -0.5), ...at(-0.25, -2.6), ...at(1.0, -0.5)], c: shade(color, -0.25) },
        { k: 'line', p: [...at(-1.45, -0.5), ...at(1.45, -0.5)], w: r * 0.3, c: shade(color, -0.4) },
        { k: 'poly', p: starPoints(sx, sy, r * 0.34, r * 0.15), c: 0xffd23f },
      ];
    }
    case 'orange': {
      // Curly hair under a pair of headphones.
      const curls: Shape[] = [];
      for (let a = 195; a <= 345; a += 25) {
        const rad = (a * Math.PI) / 180;
        const [x, y] = at(Math.cos(rad) * 1.02, Math.sin(rad) * 1.02);
        curls.push({ k: 'disc', x, y, r: r * 0.4, c: 0x6b3d1e });
      }
      const [ex, ey] = at(-0.3, 0.08);
      return [
        ...curls,
        { k: 'line', p: arc(215, 325, 1.5, 6), w: r * 0.18, c: 0x1b2233 },
        { k: 'disc', x: ex, y: ey, r: r * 0.42, c: 0x1b2233 },
        { k: 'disc', x: ex, y: ey, r: r * 0.26, c: 0x35e0d0 },
      ];
    }
    case 'pink': {
      // A long plait down the back, tied with a bow.
      const [ax, ay] = at(-1.3, 0.3);
      const [bx, by] = at(-1.5, 0.95);
      const [cx2, cy2] = at(-1.45, 1.5);
      const [kx, ky] = at(-1.05, -0.2);
      return [
        { k: 'disc', x: ax, y: ay, r: r * 0.46, c: color },
        { k: 'disc', x: bx, y: by, r: r * 0.36, c: color },
        { k: 'disc', x: cx2, y: cy2, r: r * 0.26, c: color },
        { k: 'poly', p: arc(175, 340, 1.1), c: color },
        { k: 'disc', x: kx, y: ky, r: r * 0.28, c: 0x7be0ff },
      ];
    }
    case 'owner': {
      // The site owner's crown, the same one their profile wears (src/social/avatar.ts).
      const gem = (x: number, y: number, size: number, c: number): Shape => {
        const [gx, gy] = at(x, y);
        return { k: 'disc', x: gx, y: gy, r: r * size, c };
      };
      return [
        { k: 'poly', p: arc(188, 352, 1.08), c: 0x5b2a86 },
        {
          k: 'poly',
          p: [
            ...at(-1.05, -0.45), ...at(-1.3, -1.75), ...at(-0.6, -1.15), ...at(0, -2.1),
            ...at(0.6, -1.15), ...at(1.3, -1.75), ...at(1.05, -0.45),
          ],
          c: 0xffd84a,
        },
        { k: 'line', p: [...at(-1.0, -0.55), ...at(1.0, -0.55)], w: r * 0.36, c: 0xd99a12 },
        gem(-1.3, -1.8, 0.17, 0x7be0ff),
        gem(0, -2.15, 0.2, 0xff4d6d),
        gem(1.3, -1.8, 0.17, 0x7be0ff),
        gem(0, -1.05, 0.2, 0xff4d6d),
        gem(-0.62, -0.55, 0.12, 0xffffff),
        gem(0.62, -0.55, 0.12, 0xffffff),
      ];
    }
    case 'superhero':
      // Black hair swept up into a quiff.
      return [
        { k: 'poly', p: arc(182, 350, 1.12), c: 0x1b2233 },
        { k: 'poly', p: [...at(-0.3, -0.95), ...at(0.5, -1.75), ...at(1.15, -1.25), ...at(0.95, -0.55)], c: 0x1b2233 },
      ];
    case 'dragon': {
      // Two horns, and a row of spikes down the back of the head.
      const spikes = [185, 215, 245].map((a): Shape => {
        const spot = (deg: number, out: number): [number, number] => at(Math.cos((deg * Math.PI) / 180) * out, Math.sin((deg * Math.PI) / 180) * out);
        return { k: 'poly', p: [...spot(a - 14, 1.05), ...spot(a, 1.6), ...spot(a + 14, 1.05)], c: 0xff9d3c };
      });
      return [
        ...spikes,
        { k: 'poly', p: [...at(-0.45, -0.9), ...at(-0.6, -1.9), ...at(0.05, -1.05)], c: 0xfff1d6 },
        { k: 'poly', p: [...at(0.4, -1.0), ...at(0.95, -1.85), ...at(0.85, -0.7)], c: 0xfff1d6 },
      ];
    }
    case 'sloth':
      // A shaggy tuft that will not lie flat.
      return [-0.45, -0.1, 0.25].map((x): Shape => ({
        k: 'line',
        p: [...at(x, -0.95), ...at(x - 0.25, -1.4)],
        w: r * 0.26,
        c: shade(color, -0.2),
      }));
    case 'tall':
      // A flat-top, for a little extra height.
      return [{ k: 'poly', p: [...arc(190, 350, 1.12), ...at(1.0, -1.5), ...at(-1.0, -1.5)], c: 0xc4622d }];
    case 'ink':
    default:
      // A cap with the peak pointing where the figure looks.
      return [
        { k: 'poly', p: arc(186, 354, 1.1), c: 0xe23d4a },
        { k: 'line', p: [...at(0.75, -0.2), ...at(1.7, -0.12)], w: r * 0.3, c: 0xc22a38 },
        { k: 'disc', x: at(0, -1.12)[0], y: at(0, -1.12)[1], r: r * 0.14, c: 0xffd23f },
      ];
  }
}

function faceShapes(variant: string, pose: PoseId, j: FigureJoints, turned: boolean, skin: number): Shape[] {
  const whole = headSpace(j);
  // Side-on, the whole face slides towards the way the figure looks.
  const at = (x: number, y: number): [number, number] => whole(x + (turned ? 0.34 : 0), y);
  const r = j.headR;
  const ink = 0x16202f;
  const { mouth, eyes } = faceFor(pose);
  const out: Shape[] = [];
  if (turned) {
    // A nose poking past the head shows the way it faces even from far off.
    const [nx, ny] = whole(1.1, 0.2);
    out.push({ k: 'disc', x: nx, y: ny, r: r * 0.26, c: skin });
  }
  out.push(...maskShapes(variant, at, r, skin));
  // The face sits a little towards the way the figure looks.
  for (const ex of [-0.12, 0.52]) {
    const [x, y] = at(ex, -0.02);
    if (eyes === 'cross') {
      const d = r * 0.17;
      out.push({ k: 'line', p: [x - d, y - d, x + d, y + d], w: r * 0.11, c: ink });
      out.push({ k: 'line', p: [x - d, y + d, x + d, y - d], w: r * 0.11, c: ink });
    } else if (eyes === 'shut') {
      out.push({ k: 'line', p: [...at(ex - 0.17, 0), ...at(ex, 0.1), ...at(ex + 0.17, 0)], w: r * 0.1, c: ink });
    } else {
      const size = eyes === 'wide' ? 0.2 : 0.15;
      if (eyes === 'wide') out.push({ k: 'disc', x, y, r: r * 0.27, c: 0xffffff });
      out.push({ k: 'disc', x, y, r: r * size, c: ink });
      out.push({ k: 'disc', x: x - r * 0.05, y: y - r * 0.06, r: r * 0.055, c: 0xffffff });
    }
  }
  // A blush on the near cheek.
  const [cx, cy] = at(-0.42, 0.34);
  out.push({ k: 'disc', x: cx, y: cy, r: r * 0.17, c: 0xff8fa3, a: 0.45 });
  const [mx, my] = at(0.24, 0.5);
  switch (mouth) {
    case 'open':
      out.push({ k: 'oval', x: mx, y: my, rx: r * 0.2, ry: r * 0.24, c: 0x7a1f2b });
      break;
    case 'grin':
      out.push({ k: 'poly', p: [...at(-0.14, 0.36), ...at(0.62, 0.36), ...at(0.46, 0.68), ...at(0.24, 0.76), ...at(0.02, 0.68)], c: 0x7a1f2b });
      out.push({ k: 'line', p: [...at(-0.04, 0.42), ...at(0.52, 0.42)], w: r * 0.1, c: 0xffffff });
      break;
    case 'flat':
      out.push({ k: 'line', p: [...at(0.02, 0.52), ...at(0.46, 0.52)], w: r * 0.1, c: ink });
      break;
    case 'frown':
      out.push({ k: 'line', p: [...at(-0.04, 0.62), ...at(0.24, 0.48), ...at(0.52, 0.62)], w: r * 0.1, c: ink });
      break;
    case 'smile':
    default:
      out.push({ k: 'line', p: [...at(-0.06, 0.42), ...at(0.24, 0.6), ...at(0.54, 0.42)], w: r * 0.1, c: ink });
  }
  return out;
}

/** Three long claws on each hand, carrying on the way the forearm points. */
function clawShapes(j: FigureJoints, limb: number): Shape[] {
  const out: Shape[] = [];
  for (const side of ['L', 'R'] as const) {
    const [hx, hy] = j[`hand${side}`];
    const way = Math.atan2(hy - j[`elbow${side}`][1], hx - j[`elbow${side}`][0]);
    for (const spread of [-0.5, 0, 0.5]) {
      const from = [hx + Math.cos(way + spread) * limb * 0.6, hy + Math.sin(way + spread) * limb * 0.6];
      const to = [hx + Math.cos(way + spread * 0.7) * limb * 1.7, hy + Math.sin(way + spread * 0.7) * limb * 1.7];
      out.push({ k: 'line', p: [...from, ...to], w: limb * 0.3, c: 0xfff1d6 });
    }
  }
  return out;
}

/** A cartoon stick person `scale` tall standing at (cx, cy). */
export function figureShapes(cx: number, cy: number, scale: number, look: FigureLook): Shape[] {
  const color = look.tint ?? STICK_HEX[look.variant as StickColor | StarId] ?? STICK_HEX.ink;
  const far = shade(color, -0.28);
  // A tall figure is longer in the body and the limbs, on the same feet and with the same size of head.
  const tall = figureTall(look.variant);
  const j: FigureJoints = {
    ...figureJoints(look.pose, look.phase, cx, cy - scale * 0.4 * (tall - 1), scale * tall, look.facing ?? 1, look.stretch ?? 1),
    headR: scale * 0.13,
  };
  const limb = Math.max(3, scale * 0.078);
  const body = Math.max(5, scale * 0.17);
  const edge = Math.max(2, scale * 0.028);
  const outline = look.outline ?? 0x05101d;
  const shoe = shade(color, -0.5);
  // Animals are one colour all over; people get a pale face and hands.
  const animal = look.variant === 'dragon' || look.variant === 'sloth';
  const skin = animal ? color : shade(color, 0.8);

  const arm = (side: 'L' | 'R', tint: number, w: number): Shape => ({
    k: 'line',
    p: [...j[`shoulder${side}`], ...j[`elbow${side}`], ...j[`hand${side}`]],
    w,
    c: tint,
  });
  const leg = (side: 'L' | 'R', tint: number, w: number): Shape => ({
    k: 'line',
    p: [...j[`hip${side}`], ...j[`knee${side}`], ...j[`foot${side}`]],
    w,
    c: tint,
  });
  const foot = (side: 'L' | 'R', tint: number, w: number): Shape => ({
    k: 'line',
    p: [...j[`foot${side}`], ...toe(side)],
    w,
    c: tint,
  });
  // Side-on feet are longer, both pointing the way the figure faces.
  const toe = (side: 'L' | 'R'): [number, number] => {
    const [fx, fy] = j[`foot${side}`];
    const [tx, ty] = j[`toe${side}`];
    const reach = look.turned ? 1.7 : 1;
    return [fx + (tx - fx) * reach, fy + (ty - fy) * reach];
  };
  const spine: number[] = [...j.neck, ...j.hip];
  const waist: number[] = [j.hip[0] + (j.neck[0] - j.hip[0]) * 0.22, j.hip[1] + (j.neck[1] - j.hip[1]) * 0.22, ...j.hip];

  const shapes: Shape[] = [];
  if (!look.noShadow) shapes.push(ground(cx, j.groundY, scale, j.lift, Math.abs(Math.sin(j.tilt)) > 0.8 ? 0.42 : 0.26));

  shapes.push(...backShapes(look.variant, j, look.phase, color));

  // The outline first: every part again, a little fatter, in one colour.
  const o = { c: outline, a: 0.6 };
  for (const side of ['L', 'R'] as const) {
    shapes.push({ ...arm(side, 0, limb + edge * 2), ...o }, { ...leg(side, 0, limb + edge * 2), ...o });
    shapes.push({ ...foot(side, 0, limb * 1.25 + edge * 2), ...o });
  }
  shapes.push({ k: 'line', p: spine, w: body + edge * 2, ...o });
  shapes.push({ k: 'disc', x: j.head[0], y: j.head[1], r: j.headR * 1.12 + edge, ...o });

  // Far limbs, body, near leg, head, then the near arm on top.
  shapes.push(arm('L', far, limb), leg('L', far, limb), foot('L', shade(shoe, -0.2), limb * 1.25));
  shapes.push({ k: 'disc', x: j.handL[0], y: j.handL[1], r: limb * 0.72, c: shade(skin, -0.18) });
  shapes.push({ k: 'line', p: spine, w: body, c: color });
  shapes.push({ k: 'line', p: waist, w: body, c: animal ? color : shade(color, -0.32) });
  shapes.push(...frontShapes(look.variant, j));
  shapes.push(leg('R', color, limb), foot('R', shoe, limb * 1.25));
  shapes.push({ k: 'line', p: [...j.neck, ...j.head], w: limb, c: skin });
  shapes.push({ k: 'disc', x: j.head[0], y: j.head[1], r: j.headR * 1.12, c: skin });
  shapes.push(...hairShapes(look.variant, j, color));
  shapes.push(...faceShapes(look.variant, look.pose, j, look.turned ?? false, skin));
  shapes.push(arm('R', shade(color, 0.12), limb));
  shapes.push({ k: 'disc', x: j.handR[0], y: j.handR[1], r: limb * 0.72, c: skin });
  if (look.variant === 'sloth') shapes.push(...clawShapes(j, limb));
  return shapes;
}

/** Points on a circle, for wedges and stars. */
function ringPoints(cx: number, cy: number, r: number, from: number, to: number, steps: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    out.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return out;
}

export function starPoints(cx: number, cy: number, outer: number, inner: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outer : inner;
    out.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return out;
}

/** A prop sized to stand beside a figure `scale` tall, centred on (cx, cy). */
export function objectShapes(
  kind: ObjectKind,
  cx: number,
  cy: number,
  scale: number,
  stretch = 1,
  noShadow = false,
  /** Where the prop is in its own little cycle (0..1); left out, it holds still. */
  phase?: number,
): Shape[] {
  const motion = phase === undefined ? null : propMotion(kind, phase);
  stretch *= motion?.stretch ?? 1;
  const wiggle = motion?.wiggle ?? 0;
  const s = scale * 0.6;
  const base = cy + s * 0.5;
  const squeeze = 1 / Math.sqrt(Math.max(0.4, stretch));
  // Squash and stretch from the ground up, like the cast.
  const X = (dx: number): number => cx + dx * s * squeeze;
  const Y = (dy: number): number => base + (dy - 0.5) * s * stretch;
  const W = (w: number): number => w * s * squeeze;
  const H = (h: number): number => h * s * stretch;
  const R = (r: number): number => r * s * Math.min(squeeze, stretch);
  const wide = kind === 'car' || kind === 'bench' || kind === 'house' ? 0.5 : kind === 'balloon' ? 0.14 : 0.3;
  const out: Shape[] = [];
  const edge = 0x0a1422;

  switch (kind) {
    case 'ball': {
      const r = R(0.5);
      const y = Y(0.02);
      out.push({ k: 'disc', x: cx, y, r: r + 2.5, c: edge, a: 0.6 });
      out.push({ k: 'disc', x: cx, y, r, c: 0xffffff });
      // Beach-ball wedges fanning out from a point near the top.
      const colors = [0xff4d6d, 0xffd23f, 0x3aa0ff];
      const px = cx - r * 0.2;
      const py = y - r * 0.35;
      colors.forEach((c, i) => {
        const from = -0.5 + i * 2.1;
        out.push({ k: 'poly', p: [px, py, ...ringPoints(cx, y, r, from, from + 1.05, 6)], c });
      });
      out.push({ k: 'disc', x: px, y: py, r: r * 0.16, c: 0xffffff });
      out.push({ k: 'oval', x: cx - r * 0.38, y: y - r * 0.5, rx: r * 0.2, ry: r * 0.11, c: 0xffffff, a: 0.55 });
      out.push({ k: 'poly', p: ringPoints(cx, y, r, 0.35, 2.2, 8).concat(ringPoints(cx - r * 0.1, y - r * 0.18, r, 2.2, 0.35, 8)), c: 0x06101c, a: 0.16 });
      break;
    }
    case 'crate': {
      const x = X(-0.5);
      const y = Y(-0.48);
      const w = W(1);
      const h = H(0.98);
      out.push({ k: 'box', x: x - 2.5, y: y - 2.5, w: w + 5, h: h + 5, r: 6, c: edge, a: 0.6 });
      out.push({ k: 'box', x, y, w, h, r: 4, c: 0xc98a45 });
      for (let i = 1; i < 4; i++) out.push({ k: 'line', p: [x + 3, y + (h * i) / 4, x + w - 3, y + (h * i) / 4], w: 1.5, c: 0x8a5a24, a: 0.8 });
      const t = Math.max(3, w * 0.13);
      out.push({ k: 'line', p: [x + t / 2, y + t / 2, x + w - t / 2, y + h - t / 2], w: t, c: 0xe2a65c });
      for (const [bx, by, bw, bh] of [
        [x, y, w, t],
        [x, y + h - t, w, t],
        [x, y, t, h],
        [x + w - t, y, t, h],
      ] as const) {
        out.push({ k: 'box', x: bx, y: by, w: bw, h: bh, r: 2, c: 0xe9b36a });
      }
      for (const [nx, ny] of [
        [x + t / 2, y + t / 2],
        [x + w - t / 2, y + t / 2],
        [x + t / 2, y + h - t / 2],
        [x + w - t / 2, y + h - t / 2],
      ] as const) {
        out.push({ k: 'disc', x: nx, y: ny, r: Math.max(1.2, t * 0.2), c: 0x6b4318 });
      }
      break;
    }
    case 'tree': {
      out.push({ k: 'poly', p: [X(-0.13), Y(0.5), X(-0.08), Y(-0.1), X(0.08), Y(-0.1), X(0.13), Y(0.5)], c: 0x6b4226 });
      out.push({ k: 'line', p: [X(-0.02), Y(0.42), X(-0.03), Y(0.02)], w: Math.max(1.5, W(0.04)), c: 0x8a5a36, a: 0.8 });
      const leaves: [number, number, number, number][] = [
        [0, -0.42, 0.5, 0x1f9e58],
        [-0.34, -0.28, 0.34, 0x24b368],
        [0.34, -0.3, 0.36, 0x1f9e58],
        [-0.14, -0.62, 0.34, 0x2fc874],
        [0.18, -0.6, 0.3, 0x38d57d],
      ];
      for (const [dx, dy, r] of leaves) out.push({ k: 'disc', x: X(dx), y: Y(dy), r: R(r) + 2.5, c: edge, a: 0.5 });
      for (const [dx, dy, r, c] of leaves) out.push({ k: 'disc', x: X(dx), y: Y(dy), r: R(r), c });
      out.push({ k: 'disc', x: X(-0.2), y: Y(-0.66), r: R(0.16), c: 0x6fe6a0, a: 0.6 });
      for (const [dx, dy] of [
        [-0.3, -0.24],
        [0.26, -0.42],
        [0.02, -0.2],
      ] as const) {
        out.push({ k: 'disc', x: X(dx), y: Y(dy), r: R(0.075), c: 0xff4d5e });
        out.push({ k: 'disc', x: X(dx - 0.02), y: Y(dy - 0.02), r: R(0.025), c: 0xffffff, a: 0.8 });
      }
      break;
    }
    case 'car': {
      const body = 0xff5d5d;
      out.push({ k: 'box', x: X(-0.86) - 2.5, y: Y(-0.02) - 2.5, w: W(1.72) + 5, h: H(0.44) + 5, r: 10, c: edge, a: 0.6 });
      out.push({ k: 'poly', p: [X(-0.5), Y(0), X(-0.34), Y(-0.36), X(0.3), Y(-0.36), X(0.52), Y(0)], c: shade(body, -0.18) });
      out.push({ k: 'poly', p: [X(-0.4), Y(-0.02), X(-0.28), Y(-0.3), X(-0.04), Y(-0.3), X(-0.04), Y(-0.02)], c: 0xbfe9ff });
      out.push({ k: 'poly', p: [X(0.03), Y(-0.02), X(0.03), Y(-0.3), X(0.26), Y(-0.3), X(0.42), Y(-0.02)], c: 0xbfe9ff });
      out.push({ k: 'box', x: X(-0.86), y: Y(-0.02), w: W(1.72), h: H(0.44), r: 9, c: body });
      out.push({ k: 'box', x: X(-0.8), y: Y(0.02), w: W(1.6), h: H(0.1), r: 4, c: shade(body, 0.3), a: 0.7 });
      out.push({ k: 'line', p: [X(0), Y(0.04), X(0), Y(0.36)], w: 1.5, c: shade(body, -0.35), a: 0.8 });
      out.push({ k: 'oval', x: X(0.8), y: Y(0.14), rx: W(0.06), ry: H(0.07), c: 0xffe98a });
      out.push({ k: 'oval', x: X(-0.82), y: Y(0.14), rx: W(0.04), ry: H(0.06), c: 0xb3202e });
      out.push({ k: 'box', x: X(-0.9), y: Y(0.3), w: W(1.8), h: H(0.1), r: 3, c: 0xd9e2ef });
      for (const wx of [-0.5, 0.5]) {
        out.push({ k: 'disc', x: X(wx), y: Y(0.38), r: R(0.2), c: 0x141b29 });
        out.push({ k: 'disc', x: X(wx), y: Y(0.38), r: R(0.1), c: 0xcfd8e6 });
        out.push({ k: 'disc', x: X(wx), y: Y(0.38), r: R(0.035), c: 0x5a6578 });
      }
      break;
    }
    case 'star': {
      const y = Y(0);
      out.push({ k: 'poly', p: starPoints(cx, y, R(0.62) + 3, R(0.3) + 2.5), c: edge, a: 0.6 });
      out.push({ k: 'poly', p: starPoints(cx, y, R(0.62), R(0.3)), c: 0xffc61a });
      out.push({ k: 'poly', p: starPoints(cx, y - R(0.02), R(0.44), R(0.24)), c: 0xffe066 });
      for (const ex of [-0.11, 0.11]) out.push({ k: 'disc', x: cx + R(ex), y: y - R(0.03), r: R(0.045), c: 0x3a2a05 });
      out.push({ k: 'line', p: [cx - R(0.1), y + R(0.09), cx, y + R(0.15), cx + R(0.1), y + R(0.09)], w: Math.max(1.5, R(0.035)), c: 0x3a2a05 });
      out.push({ k: 'disc', x: cx - R(0.2), y: y - R(0.24), r: R(0.05), c: 0xffffff, a: 0.85 });
      break;
    }
    case 'bench': {
      const wood = 0xb97a3c;
      const iron = 0x2a3344;
      for (const lx of [-0.62, 0.62]) {
        out.push({ k: 'line', p: [X(lx), Y(0.08), X(lx), Y(0.5)], w: Math.max(2.5, W(0.07)), c: iron });
        out.push({ k: 'line', p: [X(lx), Y(0.08), X(lx), Y(-0.34)], w: Math.max(2.5, W(0.07)), c: iron });
        out.push({ k: 'line', p: [X(lx - 0.1), Y(0.5), X(lx + 0.1), Y(0.5)], w: Math.max(2.5, W(0.07)), c: iron });
      }
      for (const [dy, tint] of [
        [-0.3, 0.12],
        [-0.14, 0],
      ] as const) {
        out.push({ k: 'box', x: X(-0.78) - 2, y: Y(dy) - 2, w: W(1.56) + 4, h: H(0.12) + 4, r: 4, c: edge, a: 0.5 });
        out.push({ k: 'box', x: X(-0.78), y: Y(dy), w: W(1.56), h: H(0.12), r: 3, c: shade(wood, tint) });
      }
      out.push({ k: 'box', x: X(-0.84) - 2, y: Y(0.06) - 2, w: W(1.68) + 4, h: H(0.14) + 4, r: 4, c: edge, a: 0.5 });
      out.push({ k: 'box', x: X(-0.84), y: Y(0.06), w: W(1.68), h: H(0.14), r: 3, c: shade(wood, 0.2) });
      out.push({ k: 'line', p: [X(-0.8), Y(0.1), X(0.8), Y(0.1)], w: 1.5, c: 0xffffff, a: 0.3 });
      break;
    }
    case 'house': {
      const roof = [X(-0.82), Y(-0.28), X(0), Y(-0.98), X(0.82), Y(-0.28)];
      out.push({ k: 'box', x: X(-0.64) - 2.5, y: Y(-0.3) - 2.5, w: W(1.28) + 5, h: H(0.8) + 5, r: 5, c: edge, a: 0.6 });
      out.push({ k: 'box', x: X(0.3), y: Y(-0.86), w: W(0.18), h: H(0.4), r: 2, c: 0x9a4a3a });
      out.push({ k: 'box', x: X(-0.64), y: Y(-0.3), w: W(1.28), h: H(0.8), r: 3, c: 0xffe9c4 });
      out.push({ k: 'box', x: X(-0.64), y: Y(0.36), w: W(1.28), h: H(0.14), r: 2, c: 0xd9b98a });
      out.push({ k: 'poly', p: [X(-0.88), Y(-0.25), X(0), Y(-1.04), X(0.88), Y(-0.25)], c: edge, a: 0.6 });
      out.push({ k: 'poly', p: roof, c: 0xe2504a });
      out.push({ k: 'line', p: [X(-0.8), Y(-0.29), X(0.8), Y(-0.29)], w: Math.max(2, H(0.05)), c: 0xb93a36 });
      out.push({ k: 'box', x: X(-0.13), y: Y(0.02), w: W(0.26), h: H(0.48), r: 3, c: 0x8a5a2b });
      out.push({ k: 'disc', x: X(0.07), y: Y(0.28), r: R(0.03), c: 0xffd23f });
      for (const wx of [-0.5, 0.26]) {
        out.push({ k: 'box', x: X(wx), y: Y(-0.14), w: W(0.24), h: H(0.24), r: 2, c: 0x9fdcff });
        out.push({ k: 'line', p: [X(wx + 0.12), Y(-0.14), X(wx + 0.12), Y(0.1)], w: 1.5, c: 0xffffff });
        out.push({ k: 'line', p: [X(wx), Y(-0.02), X(wx + 0.24), Y(-0.02)], w: 1.5, c: 0xffffff });
      }
      out.push({ k: 'disc', x: X(0), y: Y(-0.56), r: R(0.09), c: 0x9fdcff });
      break;
    }
    case 'rocket': {
      const hull = 0xf4f6fb;
      for (const side of [-1, 1]) {
        out.push({ k: 'poly', p: [X(side * 0.2), Y(0.05), X(side * 0.52), Y(0.5), X(side * 0.2), Y(0.36)], c: 0xe23d4a });
      }
      out.push({ k: 'poly', p: [X(-0.14), Y(0.34), X(0), Y(0.62 + wiggle * 0.07), X(0.14), Y(0.34)], c: 0xff9d3c });
      out.push({ k: 'poly', p: [X(-0.07), Y(0.34), X(0), Y(0.5), X(0.07), Y(0.34)], c: 0xffe98a });
      out.push({ k: 'oval', x: X(0), y: Y(-0.24), rx: W(0.29) + 2.5, ry: H(0.66) + 2.5, c: edge, a: 0.6 });
      out.push({ k: 'oval', x: X(0), y: Y(-0.24), rx: W(0.29), ry: H(0.66), c: hull });
      out.push({ k: 'poly', p: [X(-0.22), Y(-0.66), X(0), Y(-0.98), X(0.22), Y(-0.66), X(0.12), Y(-0.6), X(-0.12), Y(-0.6)], c: 0xe23d4a });
      out.push({ k: 'box', x: X(-0.2), y: Y(0.26), w: W(0.4), h: H(0.1), r: 2, c: 0x7a8598 });
      out.push({ k: 'disc', x: X(0), y: Y(-0.3), r: R(0.15), c: 0x33415c });
      out.push({ k: 'disc', x: X(0), y: Y(-0.3), r: R(0.11), c: 0x7be0ff });
      out.push({ k: 'disc', x: X(-0.03), y: Y(-0.33), r: R(0.035), c: 0xffffff, a: 0.9 });
      out.push({ k: 'line', p: [X(-0.26), Y(0.04), X(0.26), Y(0.04)], w: Math.max(2, H(0.05)), c: 0x3aa0ff });
      break;
    }
    case 'cake': {
      out.push({ k: 'oval', x: X(0), y: Y(0.44), rx: W(0.74), ry: H(0.09), c: 0xe6ecf5 });
      const tiers: [number, number, number, number, number][] = [
        [-0.6, 0.08, 1.2, 0.36, 0xff9ec4],
        [-0.4, -0.22, 0.8, 0.32, 0xfff1d6],
      ];
      for (const [tx, ty, tw, th] of tiers) out.push({ k: 'box', x: X(tx) - 2.5, y: Y(ty) - 2.5, w: W(tw) + 5, h: H(th) + 5, r: 7, c: edge, a: 0.6 });
      for (const [tx, ty, tw, th, c] of tiers) {
        out.push({ k: 'box', x: X(tx), y: Y(ty), w: W(tw), h: H(th), r: 5, c });
        // Icing running down from the top edge.
        out.push({ k: 'box', x: X(tx), y: Y(ty), w: W(tw), h: H(0.09), r: 4, c: 0xffffff });
        for (let i = 0; i < 4; i++) out.push({ k: 'disc', x: X(tx + tw * (0.14 + i * 0.24)), y: Y(ty + 0.1), r: R(0.065), c: 0xffffff });
      }
      for (const dx of [-0.42, -0.14, 0.14, 0.42]) out.push({ k: 'disc', x: X(dx), y: Y(0.32), r: R(0.045), c: 0xe23d4a });
      for (const [dx, c] of [[-0.2, 0x3aa0ff], [0, 0xffd23f], [0.2, 0x35d07f]] as const) {
        out.push({ k: 'line', p: [X(dx), Y(-0.22), X(dx), Y(-0.46)], w: Math.max(2, W(0.05)), c });
        out.push({ k: 'oval', x: X(dx + wiggle * 0.015), y: Y(-0.54), rx: R(0.05), ry: R(0.08 + wiggle * 0.015), c: 0xff9d3c });
        out.push({ k: 'oval', x: X(dx), y: Y(-0.52), rx: R(0.025), ry: R(0.045), c: 0xffe98a });
      }
      break;
    }
    case 'balloon': {
      const y = Y(-0.5);
      const r = R(0.42);
      out.push({ k: 'line', p: [X(0), Y(-0.02), X(0.06), Y(0.16), X(-0.05), Y(0.32), X(0), Y(0.5)], w: 1.5, c: 0xe6ecf5 });
      out.push({ k: 'oval', x: cx, y, rx: r + 2.5, ry: r * 1.14 + 2.5, c: edge, a: 0.6 });
      out.push({ k: 'oval', x: cx, y, rx: r, ry: r * 1.14, c: 0xe23d4a });
      out.push({ k: 'poly', p: [cx - r * 0.14, y + r * 1.24, cx, y + r * 1.08, cx + r * 0.14, y + r * 1.24], c: 0xc22a38 });
      out.push({ k: 'oval', x: cx - r * 0.34, y: y - r * 0.42, rx: r * 0.16, ry: r * 0.28, c: 0xffffff, a: 0.6 });
      break;
    }
    case 'guitar': {
      const wood = 0xd98a3a;
      out.push({ k: 'line', p: [X(0), Y(-0.1), X(0), Y(-0.86)], w: Math.max(3, W(0.1)), c: 0x5a3a20 });
      out.push({ k: 'box', x: X(-0.09), y: Y(-0.98), w: W(0.18), h: H(0.16), r: 3, c: 0x3a2412 });
      for (const [dy, r] of [[0.2, 0.34], [-0.14, 0.25]] as const) out.push({ k: 'disc', x: X(0), y: Y(dy), r: R(r) + 2.5, c: edge, a: 0.6 });
      out.push({ k: 'disc', x: X(0), y: Y(0.2), r: R(0.34), c: wood });
      out.push({ k: 'disc', x: X(0), y: Y(-0.14), r: R(0.25), c: wood });
      out.push({ k: 'disc', x: X(-0.1), y: Y(0.1), r: R(0.12), c: shade(wood, 0.35), a: 0.6 });
      out.push({ k: 'disc', x: X(0), y: Y(0.04), r: R(0.1), c: 0x2a1a0c });
      out.push({ k: 'box', x: X(-0.12), y: Y(0.28), w: W(0.24), h: H(0.06), r: 2, c: 0x3a2412 });
      for (const dx of [-0.03, 0, 0.03]) out.push({ k: 'line', p: [X(dx), Y(0.3), X(dx), Y(-0.9)], w: 1, c: 0xf4f6fb, a: 0.85 });
      break;
    }
    case 'dog': {
      const fur = 0xc98a52;
      const dark = 0x8a5a30;
      out.push({ k: 'line', p: [X(-0.5), Y(0.02), X(-0.72 + wiggle * 0.12), Y(-0.28)], w: Math.max(3, W(0.09)), c: fur });
      for (const lx of [-0.34, -0.18, 0.2, 0.36]) out.push({ k: 'line', p: [X(lx), Y(0.2), X(lx), Y(0.48)], w: Math.max(3, W(0.1)), c: lx === -0.18 || lx === 0.2 ? dark : fur });
      out.push({ k: 'oval', x: X(0), y: Y(0.1), rx: W(0.52) + 2.5, ry: H(0.25) + 2.5, c: edge, a: 0.6 });
      out.push({ k: 'disc', x: X(0.5), y: Y(-0.2), r: R(0.27) + 2.5, c: edge, a: 0.6 });
      out.push({ k: 'oval', x: X(0), y: Y(0.1), rx: W(0.52), ry: H(0.25), c: fur });
      out.push({ k: 'oval', x: X(-0.1), y: Y(0.04), rx: W(0.2), ry: H(0.12), c: 0xfff1d6, a: 0.5 });
      out.push({ k: 'disc', x: X(0.5), y: Y(-0.2), r: R(0.27), c: fur });
      out.push({ k: 'oval', x: X(0.72), y: Y(-0.12), rx: W(0.16), ry: H(0.12), c: 0xfff1d6 });
      out.push({ k: 'disc', x: X(0.85), y: Y(-0.16), r: R(0.05), c: 0x16202f });
      out.push({ k: 'poly', p: [X(0.3), Y(-0.4), X(0.24), Y(0.02), X(0.46), Y(-0.3)], c: dark });
      out.push({ k: 'disc', x: X(0.56), y: Y(-0.27), r: R(0.04), c: 0x16202f });
      out.push({ k: 'line', p: [X(0.66), Y(-0.04), X(0.74), Y(0), X(0.82), Y(-0.05)], w: 1.5, c: 0x16202f });
      out.push({ k: 'line', p: [X(0.3), Y(-0.02), X(0.52), Y(0.04)], w: Math.max(2, H(0.05)), c: 0xe23d4a });
      break;
    }
  }
  const shadow: Shape[] = noShadow ? [] : [ground(cx, base, scale, -(motion?.lift ?? 0), wide)];
  if (!motion || (motion.lift === 0 && motion.sway === 0)) return [...shadow, ...out];
  // Lifting moves everything up; swaying leans it, the top furthest, with the foot planted.
  const up = motion.lift * s;
  const lean = (y: number): number => motion.sway * (base - y);
  const moved = out.map((shape): Shape => {
    if (shape.k === 'poly' || shape.k === 'line') {
      return { ...shape, p: shape.p.map((v, n) => (n % 2 ? v - up : v + lean(shape.p[n + 1]!))) };
    }
    if (shape.k === 'wash') return shape;
    const mid = shape.k === 'box' ? shape.y + shape.h / 2 : shape.y;
    return { ...shape, x: shape.x + lean(mid), y: shape.y - up };
  });
  return [...shadow, ...moved];
}
