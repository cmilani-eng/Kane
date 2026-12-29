/**
 * Ragdoll Physics — original canvas drawings of the dummies, the loose objects, the balloons and
 * the rockets. A Sprite is drawn in world units around its own middle; ragdollView.ts turns each
 * into a texture once. The dummies are cheerful toy crash-test dummies: smiling, or laughing when
 * they fly. Nothing here shows hurt.
 *
 * Called by: ragdollView.ts, ragdollIcons.ts
 */
import { FIGURE_BOTTOM, FIGURE_TOP, PARTS, type PartName } from './ragdollFigure';
import type { LooseId } from './ragdollThings';

export interface Sprite {
  /** Size in world units. */
  w: number;
  h: number;
  paint(ctx: CanvasRenderingContext2D): void;
}

export interface Skin {
  main: string | CanvasGradient;
  shade: string | CanvasGradient;
  edge: string;
  headband?: string;
  helmet?: string;
  hat?: keyof typeof HATS;
  /** In its right hand. */
  axe?: true;
  /** Every colour from head to toe, and a crown. */
  rainbow?: boolean;
}

export const SKINS: readonly Skin[] = [
  { main: '#ffcb45', shade: '#f0ac1c', edge: '#8a5d0c' },
  { main: '#6cc9ff', shade: '#3ba6e8', edge: '#175a8a' },
  { main: '#ff8d83', shade: '#ef665c', edge: '#8e2b25' },
  { main: '#6ee6b0', shade: '#3cc78d', edge: '#146a47' },
  { main: '#c0a8ff', shade: '#9b7ff0', edge: '#4b3592' },
  { main: '#ffa955', shade: '#ee8a2a', edge: '#8c4a0c' },
  { main: '#ff7fc4', shade: '#e6559f', edge: '#8a2360' },
  { main: '#b3bccb', shade: '#8d98ab', edge: '#3f495c' },
  { main: '#d29a68', shade: '#b27a47', edge: '#5f3a18' },
  // The characters, in the order of ragdollDummies.ts.
  { main: '#ffffff', shade: '#dfe5f0', edge: '#5b6680', headband: '#e3263a' },
  { main: '#8fae62', shade: '#6d8a45', edge: '#33451c', helmet: '#4f6b30' },
  { main: '#ff5d73', shade: '#ffffff', edge: '#4a2a6b', rainbow: true },
  { main: '#eafff7', shade: '#9fe0c8', edge: '#2b7a5e', hat: 'nurse' },
  { main: '#ff9ed2', shade: '#ffe06a', edge: '#8a2f63', hat: 'clown' },
  { main: '#d6f25a', shade: '#ffffff', edge: '#5c6d12', hat: 'sweatband' },
  { main: '#37dfe0', shade: '#ff5dc8', edge: '#0f5e6b', hat: 'headphones' },
  { main: '#59637d', shade: '#e3263a', edge: '#1e2434', hat: 'ninja' },
  { main: '#a5d671', shade: '#7f90ab', edge: '#3d5a1e', hat: 'zombie' },
  { main: '#c39bff', shade: '#6a4bc4', edge: '#352069', hat: 'wizard' },
  { main: '#c3cddd', shade: '#ff7a4a', edge: '#48546b', hat: 'robot' },
  { main: '#efe6fa', shade: '#5a2f74', edge: '#2c163b', hat: 'vampire' },
  { main: '#d5dde9', shade: '#8796b0', edge: '#46536b', hat: 'knight' },
  { main: '#4f8dff', shade: '#ff4f4f', edge: '#17387c', hat: 'superhero' },
  { main: '#dcf7ff', shade: '#8edcff', edge: '#2f7fa8', hat: 'icicles' },
  { main: '#ffcf5a', shade: '#e8452f', edge: '#7a2a12', helmet: '#e8352f' },
  { main: '#f4f8ff', shade: '#7fd6c2', edge: '#4a5f7d', hat: 'goggles' },
  { main: '#efbd87', shade: '#4f7fc4', edge: '#5a3413', hat: 'cowboy' },
  { main: '#ff9a4a', shade: '#2bb673', edge: '#6e3409', hat: 'wrestler' },
  { main: '#f0a98f', shade: '#ffffff', edge: '#7a4030', hat: 'boater', axe: true },
];

export const BALLOON_COLORS: readonly string[] = ['#ff5d73', '#ffcf3f', '#4fd1ff', '#7ee081', '#c59bff', '#ff8fd0'];

export const INK = '#241a2e';

export type Face = 'smile' | 'whee' | 'out';

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

export function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string | CanvasGradient, edge?: string, line = 1.4): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (edge) {
    ctx.lineWidth = line;
    ctx.strokeStyle = edge;
    ctx.stroke();
  }
}

export function filled(ctx: CanvasRenderingContext2D, fill: string | CanvasGradient, edge?: string, line = 1.6): void {
  ctx.fillStyle = fill;
  ctx.fill();
  if (edge) {
    ctx.lineWidth = line;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = edge;
    ctx.stroke();
  }
}

/** The round black-and-yellow marker that crash-test dummies wear. */
function marker(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  disc(ctx, x, y, r, '#fff6d6');
  ctx.fillStyle = INK;
  for (const start of [0, Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, r, start, start + Math.PI / 2);
    ctx.closePath();
    ctx.fill();
  }
  disc(ctx, x, y, r, 'transparent', INK, 0.9);
}

/** A band round the brow, knotted at one side with its two ends hanging. */
function paintHeadband(ctx: CanvasRenderingContext2D, color: string): void {
  const dark = '#7d0f1d';
  for (const [x, y] of [
    [-19.5, -1],
    [-16.5, 4],
  ]) {
    ctx.beginPath();
    ctx.moveTo(-12, -8.5);
    ctx.lineTo(x - 0.5, y - 2.5);
    ctx.lineTo(x + 2, y + 1.5);
    ctx.lineTo(-11, -5);
    ctx.closePath();
    filled(ctx, color, dark, 1);
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, 14.6, 0, Math.PI * 2);
  ctx.clip();
  ctx.beginPath();
  ctx.rect(-16, -9.6, 32, 5.2);
  filled(ctx, color, dark, 1);
  ctx.restore();
  disc(ctx, -13, -7, 2.5, color, dark, 1);
}

function paintHelmet(ctx: CanvasRenderingContext2D, color: string): void {
  const dark = '#24330f';
  ctx.beginPath();
  ctx.arc(0, -3.5, 15.4, Math.PI, 0);
  ctx.closePath();
  filled(ctx, color, dark, 1.5);
  roundRect(ctx, -17.5, -6, 35, 4, 2);
  filled(ctx, color, dark, 1.3);
  disc(ctx, -5, -12, 3, 'rgba(255,255,255,0.22)');
}

function paintCrown(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(-10.5, -8);
  for (const [x, y] of [
    [-11.5, -18],
    [-5.5, -13],
    [0, -19.4],
    [5.5, -13],
    [11.5, -18],
    [10.5, -8],
  ]) {
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  filled(ctx, '#ffd23f', '#8a5d0c', 1.4);
  disc(ctx, 0, -11, 1.8, '#ff5d73', '#8a5d0c', 0.7);
}

/** A point, up or down, on a base as wide as `w`. */
function spike(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, tall: number, fill: string, edge: string): void {
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.lineTo(x, y + tall);
  ctx.lineTo(x + w / 2, y);
  ctx.closePath();
  filled(ctx, fill, edge, 1);
}

/** What the other characters wear on their heads. */
const HATS = {
  nurse: (ctx: CanvasRenderingContext2D): void => {
    roundRect(ctx, -11, -18, 22, 11, 4);
    filled(ctx, '#ffffff', '#2b7a5e', 1.4);
    // A heart.
    ctx.beginPath();
    ctx.moveTo(0, -8.8);
    ctx.bezierCurveTo(-7, -13, -3, -17.5, 0, -14.4);
    ctx.bezierCurveTo(3, -17.5, 7, -13, 0, -8.8);
    filled(ctx, '#ff5d73');
  },
  clown: (ctx: CanvasRenderingContext2D): void => {
    for (const side of [-1, 1]) {
      for (const [x, y] of [
        [12, -9],
        [15, -3],
        [13, 3],
      ]) {
        disc(ctx, side * x, y, 4.4, '#4fb8ff', '#175a8a', 1.1);
      }
    }
    disc(ctx, 0, 2.4, 3.2, '#ff3b4e', '#8e1420', 1);
  },
  sweatband: (ctx: CanvasRenderingContext2D): void => {
    for (const x of [-7, 0, 7]) disc(ctx, x, -12, 5, '#6b3f1d', '#3a200c', 1.1);
    roundRect(ctx, -14, -10, 28, 5, 2);
    filled(ctx, '#ffffff', '#5c6d12', 1.2);
  },
  ninja: (ctx: CanvasRenderingContext2D): void => {
    roundRect(ctx, -12, -4.5, 24, 8, 4);
    filled(ctx, '#ffe0bd', '#1e2434', 1.2);
    roundRect(ctx, -14, -10, 28, 4.5, 2);
    filled(ctx, '#e3263a', '#7d0f1d', 1);
  },
  zombie: (ctx: CanvasRenderingContext2D): void => {
    for (const x of [-8, -3, 2, 7]) spike(ctx, x, -11, 5, x % 2 === 0 ? -8 : -6, '#4c5a35', '#27301a');
    ctx.fillStyle = '#3d5a1e';
    ctx.fillRect(5, -8.5, 6, 1.2);
    for (const x of [6, 8, 10]) ctx.fillRect(x - 0.4, -10, 0.9, 4);
  },
  wizard: (ctx: CanvasRenderingContext2D): void => {
    spike(ctx, 0, -8, 20, -11.5, '#5b3fc0', '#2a1766');
    roundRect(ctx, -16, -10, 32, 4, 2);
    filled(ctx, '#5b3fc0', '#2a1766', 1.2);
    disc(ctx, 0, -13, 1.9, '#ffe06a');
    spike(ctx, 0, 9, 15, 10, '#ffffff', '#9aa4bd');
  },
  robot: (ctx: CanvasRenderingContext2D): void => {
    ctx.fillStyle = '#48546b';
    ctx.fillRect(-0.9, -18, 1.8, 5);
    disc(ctx, 0, -17.5, 2.4, '#ff4a4a', '#48546b', 1);
    for (const x of [-18, 13]) {
      roundRect(ctx, x, -4, 5, 8, 1.5);
      filled(ctx, '#8796b0', '#48546b', 1.2);
    }
    roundRect(ctx, -9.5, -5, 19, 8.5, 3);
    filled(ctx, '#ffe06a', '#48546b', 1.2);
  },
  vampire: (ctx: CanvasRenderingContext2D): void => {
    ctx.beginPath();
    ctx.arc(0, 0, 14.6, Math.PI * 1.02, -Math.PI * 0.02);
    ctx.lineTo(8, -8);
    ctx.lineTo(0, -3.5);
    ctx.lineTo(-8, -8);
    ctx.closePath();
    filled(ctx, '#2a2233', '#120c18', 1.2);
    for (const x of [-3, 3]) spike(ctx, x, 7.4, 2.8, 4.2, '#ffffff', '#6a5a7a');
  },
  knight: (ctx: CanvasRenderingContext2D): void => {
    ctx.beginPath();
    ctx.ellipse(0, -16.5, 4.5, 3, 0, 0, Math.PI * 2);
    filled(ctx, '#ff5d73', '#8e1f33', 1);
    ctx.beginPath();
    ctx.arc(0, -1, 15.2, Math.PI, 0);
    ctx.lineTo(15.2, 7);
    ctx.lineTo(11, 7);
    ctx.lineTo(11, -4.5);
    ctx.lineTo(-11, -4.5);
    ctx.lineTo(-11, 7);
    ctx.lineTo(-15.2, 7);
    ctx.closePath();
    filled(ctx, '#9aa8bf', '#3c475c', 1.4);
  },
  superhero: (ctx: CanvasRenderingContext2D): void => {
    disc(ctx, -3, -12.5, 4, '#2a2233');
    disc(ctx, 3, -13, 4.6, '#2a2233');
    for (const x of [-5, 5]) {
      ctx.beginPath();
      ctx.ellipse(x, -0.8, 6.4, 4.6, x * 0.05, 0, Math.PI * 2);
      filled(ctx, '#ffd23f', '#a8161f', 1.4);
    }
  },
  icicles: (ctx: CanvasRenderingContext2D): void => {
    for (const [x, tall] of [
      [-9, -8],
      [9, -8],
      [-4.5, -9],
      [4.5, -9],
      [0, -11],
    ]) {
      spike(ctx, x, -8.5, 6, tall, '#8edcff', '#2f7fa8');
    }
  },
  goggles: (ctx: CanvasRenderingContext2D): void => {
    for (const [x, y] of [
      [-13, -8],
      [-9, -13],
      [13, -8],
      [9, -13],
    ]) {
      disc(ctx, x, y, 4.6, '#c4ccda', '#5d6a86', 1.1);
    }
    for (const x of [-4.8, 4.8]) disc(ctx, x, -0.5, 4.8, '#c9fff2', '#2b7a6b', 1.6);
  },
  cowboy: (ctx: CanvasRenderingContext2D): void => {
    roundRect(ctx, -9, -19, 18, 12, 5);
    filled(ctx, '#8a5528', '#472808', 1.3);
    ctx.beginPath();
    ctx.ellipse(0, -7.5, 19, 3.4, 0, 0, Math.PI * 2);
    filled(ctx, '#8a5528', '#472808', 1.3);
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(-9, -12.4, 18, 2.2);
  },
  wrestler: (ctx: CanvasRenderingContext2D): void => {
    ctx.beginPath();
    ctx.arc(0, 0, 14.2, Math.PI, 0);
    ctx.lineTo(0, 5);
    ctx.closePath();
    filled(ctx, '#2bb673', '#0f5c37', 1.2);
    for (const x of [-4.8, 4.8]) disc(ctx, x, -0.5, 4.2, '#ffffff', '#0f5c37', 1.1);
    disc(ctx, 0, -9, 2.6, '#ffd23f', '#8a5d0c', 0.9);
  },
  boater: (ctx: CanvasRenderingContext2D): void => {
    roundRect(ctx, -10.5, -18, 21, 11, 2.5);
    filled(ctx, '#ffe9b0', '#8a6a2a', 1.3);
    ctx.fillStyle = '#3f74d1';
    ctx.fillRect(-10, -12.4, 20, 3.6);
    roundRect(ctx, -17.5, -8.8, 35, 3.6, 1.8);
    filled(ctx, '#ffe9b0', '#8a6a2a', 1.3);
  },
  headphones: (ctx: CanvasRenderingContext2D): void => {
    ctx.beginPath();
    ctx.arc(0, -1, 15.6, Math.PI, 0);
    ctx.strokeStyle = '#3b3350';
    ctx.lineWidth = 3.4;
    ctx.stroke();
    for (const x of [-18.5, 11.5]) {
      roundRect(ctx, x, -6, 7, 12, 3);
      filled(ctx, '#ff5dc8', '#3b3350', 1.3);
    }
  },
};

/** The slice of the rainbow that falls on this part of a standing dummy. */
function rainbowOn(ctx: CanvasRenderingContext2D, part: PartName): CanvasGradient {
  const { h, y } = PARTS[part];
  const fill = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const down = (y + (t - 0.5) * h + FIGURE_TOP) / (FIGURE_TOP + FIGURE_BOTTOM);
    fill.addColorStop(t, `hsl(${Math.round(300 * down)}, 95%, 64%)`);
  }
  return fill;
}

function paintHead(ctx: CanvasRenderingContext2D, skin: Skin, face: Face): void {
  disc(ctx, 0, 0, 14, skin.main, skin.edge, 1.7);
  disc(ctx, -3, -5, 6.5, 'rgba(255,255,255,0.22)');
  if (skin.headband) paintHeadband(ctx, skin.headband);
  else if (skin.helmet) paintHelmet(ctx, skin.helmet);
  else if (skin.rainbow) paintCrown(ctx);
  else if (skin.hat) HATS[skin.hat](ctx);
  else marker(ctx, 7.6, -7.4, 4);
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.7;
  if (face === 'smile') {
    for (const x of [-4.6, 4.6]) {
      disc(ctx, x, -0.5, 2.1, INK);
      disc(ctx, x + 0.7, -1.2, 0.65, '#ffffff');
    }
    ctx.beginPath();
    ctx.arc(0, 2.6, 5.2, 0.22 * Math.PI, 0.78 * Math.PI);
    ctx.stroke();
  } else if (face === 'out') {
    // The cartoon sign for a dummy that has died: crosses for eyes, tongue poking out.
    for (const x of [-4.8, 4.8]) {
      ctx.beginPath();
      ctx.moveTo(x - 2.3, -2.8);
      ctx.lineTo(x + 2.3, 1.8);
      ctx.moveTo(x + 2.3, -2.8);
      ctx.lineTo(x - 2.3, 1.8);
      ctx.stroke();
    }
    disc(ctx, 2, 7.6, 2.4, '#ff7d93', '#8e2b45', 0.9);
    ctx.beginPath();
    ctx.moveTo(-4.6, 6.2);
    ctx.lineTo(4.6, 6.2);
    ctx.stroke();
  } else {
    for (const x of [-4.8, 4.8]) {
      ctx.beginPath();
      ctx.moveTo(x - 2.4, 0.4);
      ctx.quadraticCurveTo(x, -3.4, x + 2.4, 0.4);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 3.6, 5, 0, Math.PI);
    ctx.closePath();
    ctx.fillStyle = INK;
    ctx.fill();
    disc(ctx, 0, 7, 2.2, '#ff7d93');
  }
  for (const x of [-8.6, 8.6]) disc(ctx, x, 3.8, 2.1, 'rgba(255,90,110,0.35)');
}

/** A toy axe, held at the end of the arm. */
function paintAxe(ctx: CanvasRenderingContext2D): void {
  roundRect(ctx, -2, 3, 4, 39, 2);
  filled(ctx, '#b27a47', '#5f3a18', 1.2);
  ctx.beginPath();
  ctx.moveTo(-3.5, 29);
  ctx.lineTo(4, 29);
  ctx.quadraticCurveTo(10, 28, 15, 23);
  ctx.quadraticCurveTo(21, 33, 15, 43);
  ctx.quadraticCurveTo(10, 38, 4, 37);
  ctx.lineTo(-3.5, 37);
  ctx.closePath();
  filled(ctx, '#d9e0ee', '#4c5570', 1.5);
}

/** A limb: a rounded tube with the round toy joint showing at its top. */
function paintLimb(ctx: CanvasRenderingContext2D, w: number, h: number, skin: Skin, band: boolean): void {
  roundRect(ctx, -w / 2, -h / 2, w, h, w / 2);
  filled(ctx, skin.main, skin.edge);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  roundRect(ctx, -w / 2 + 1.6, -h / 2 + 4, w * 0.28, h - 9, 2);
  ctx.fill();
  if (band) {
    ctx.fillStyle = INK;
    ctx.fillRect(-w / 2 + 0.8, h / 2 - 11, w - 1.6, 2.6);
  }
  disc(ctx, 0, -h / 2 + 4, w * 0.3, skin.shade, skin.edge, 1.1);
}

function paintPart(ctx: CanvasRenderingContext2D, part: PartName, wearing: Skin, face: Face): void {
  let skin = wearing;
  if (wearing.rainbow) {
    const main = rainbowOn(ctx, part);
    // Its joints and hands stay white; the hips are part of the rainbow.
    skin = { ...wearing, main, shade: part === 'hips' ? main : wearing.shade };
  }
  const { w, h } = PARTS[part];
  if (part === 'head') {
    paintHead(ctx, skin, face);
  } else if (part === 'chest') {
    roundRect(ctx, -w / 2, -h / 2, w, h, 9);
    filled(ctx, skin.main, skin.edge);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    roundRect(ctx, -w / 2 + 2.5, -h / 2 + 3, 6, h - 9, 3);
    ctx.fill();
    marker(ctx, 2, 0.5, 6.4);
  } else if (part === 'hips') {
    roundRect(ctx, -w / 2, -h / 2, w, h, 6);
    filled(ctx, skin.shade, skin.edge);
    ctx.fillStyle = INK;
    ctx.fillRect(-w / 2 + 1, -h / 2 + 3.5, w - 2, 2.2);
  } else if (part === 'armUL' || part === 'armUR' || part === 'legUL' || part === 'legUR') {
    paintLimb(ctx, w, h, skin, part.startsWith('leg'));
  } else if (part === 'armLL' || part === 'armLR') {
    if (skin.axe && part === 'armLR') paintAxe(ctx);
    paintLimb(ctx, w, h, skin, false);
    disc(ctx, 0, h / 2 - 2.5, 5.6, skin.shade, skin.edge);
  } else {
    paintLimb(ctx, w, h, skin, true);
    // Shoes turn outwards.
    const out = part === 'legLL' ? -1 : 1;
    roundRect(ctx, -7.5 + out * 2.6, h / 2 - 7, 15, 8.5, 4.2);
    filled(ctx, '#3b3350', INK, 1.2);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(-4 + out * 2.6, h / 2 - 5.4, 6, 1.4);
  }
}

export function dummyPart(part: PartName, skin: number, face: Face = 'smile'): Sprite {
  const spec = PARTS[part];
  const colors = SKINS[skin % SKINS.length];
  // Room for the axe beyond the hand.
  const more = colors.axe && part === 'armLR' ? { w: 30, h: 64 } : { w: 12, h: 12 };
  return { w: spec.w + more.w, h: spec.h + more.h, paint: (ctx) => paintPart(ctx, part, colors, face) };
}

/** The same drawing, bigger. */
export const grown = ({ w, h, paint }: Sprite, by: number): Sprite => ({
  w: w * by,
  h: h * by,
  paint: (ctx) => {
    ctx.scale(by, by);
    paint(ctx);
  },
});

const ball: Sprite = {
  w: 48,
  h: 48,
  paint(ctx) {
    const wedge = ['#ff5d73', '#ffffff', '#4fb8ff', '#ffffff', '#ffcf3f', '#ffffff'];
    wedge.forEach((color, i) => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 22, (i * Math.PI) / 3, ((i + 1) * Math.PI) / 3);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    });
    disc(ctx, 0, 0, 22, 'transparent', '#5b3a55', 1.7);
    disc(ctx, 0, 0, 5, '#ffffff', '#5b3a55', 1.2);
    disc(ctx, -8, -9, 5, 'rgba(255,255,255,0.55)');
  },
};

const crate: Sprite = {
  w: 48,
  h: 48,
  paint(ctx) {
    roundRect(ctx, -22, -22, 44, 44, 4);
    filled(ctx, '#d99a4e', '#6e4317', 2);
    ctx.strokeStyle = '#a86d2c';
    ctx.lineWidth = 1;
    for (const y of [-7.5, 7.5]) {
      ctx.beginPath();
      ctx.moveTo(-21, y);
      ctx.lineTo(21, y);
      ctx.stroke();
    }
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#6e4317';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-15, 15);
    ctx.lineTo(15, -15);
    ctx.stroke();
    ctx.strokeStyle = '#efb86a';
    ctx.lineWidth = 4.4;
    ctx.stroke();
    roundRect(ctx, -18, -18, 36, 36, 2);
    ctx.strokeStyle = '#efb86a';
    ctx.lineWidth = 5;
    ctx.stroke();
    for (const x of [-18, 18]) for (const y of [-18, 18]) disc(ctx, x, y, 1.5, '#5a3612');
  },
};

const weight: Sprite = {
  w: 66,
  h: 76,
  paint(ctx) {
    // Matter puts a trapezoid's position at its centre of weight, 2 units below its half height.
    ctx.translate(0, -2);
    // The ring on top is decoration above the 46-high body.
    ctx.beginPath();
    ctx.arc(0, -23, 8, Math.PI, 0);
    ctx.strokeStyle = '#2c303d';
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-17.5, -23);
    ctx.lineTo(17.5, -23);
    ctx.lineTo(30, 23);
    ctx.lineTo(-30, 23);
    ctx.closePath();
    const iron = ctx.createLinearGradient(-30, 0, 30, 0);
    iron.addColorStop(0, '#737a90');
    iron.addColorStop(0.45, '#555b70');
    iron.addColorStop(1, '#383d4d');
    filled(ctx, iron, '#1e212b', 2);
    ctx.fillStyle = '#f2f4fb';
    ctx.font = '900 19px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('10t', 0, 4);
  },
};

const foam: Sprite = {
  w: 34,
  h: 34,
  paint(ctx) {
    disc(ctx, 0, 0, 15, '#ff9b3d', '#9a4d06', 1.6);
    ctx.strokeStyle = '#ffd9a8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(-16, 0, 17, -0.75, 0.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(16, 0, 17, Math.PI - 0.75, Math.PI + 0.75);
    ctx.stroke();
    disc(ctx, -5, -6, 3.2, 'rgba(255,255,255,0.45)');
  },
};

/** A party rocket pointing up. `size` 1 is the loose one; strapped ones are smaller. */
export function paintRocket(ctx: CanvasRenderingContext2D): void {
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 6, 8);
    ctx.lineTo(side * 14, 24);
    ctx.lineTo(side * 6, 20);
    ctx.closePath();
    filled(ctx, '#ff5d73', '#7d1830', 1.3);
  }
  roundRect(ctx, -8, -13, 16, 35, 5);
  filled(ctx, '#f4f6ff', '#54607e', 1.5);
  ctx.beginPath();
  ctx.moveTo(-8, -10);
  ctx.quadraticCurveTo(-6, -22, 0, -24);
  ctx.quadraticCurveTo(6, -22, 8, -10);
  ctx.closePath();
  filled(ctx, '#ff5d73', '#7d1830', 1.4);
  disc(ctx, 0, -2, 4.4, '#7bd5ff', '#2b5f8c', 1.4);
  ctx.fillStyle = '#ffcf3f';
  ctx.fillRect(-8, 10, 16, 4);
}

export const rocketSprite: Sprite = { w: 32, h: 52, paint: paintRocket };

const domino: Sprite = {
  w: 19,
  h: 62,
  paint(ctx) {
    roundRect(ctx, -6.5, -28, 13, 56, 2.5);
    filled(ctx, '#fbf8ee', '#2a2238', 1.7);
    ctx.fillStyle = '#2a2238';
    ctx.fillRect(-5, -1, 10, 2);
    for (const [x, y] of [
      [-2.8, -20],
      [2.8, -8],
      [-2.8, 8],
      [2.8, 8],
      [0, 14],
      [-2.8, 20],
      [2.8, 20],
    ]) {
      disc(ctx, x, y, 2.1, '#2a2238');
    }
  },
};

const bowling: Sprite = {
  w: 44,
  h: 44,
  paint(ctx) {
    const gloss = ctx.createRadialGradient(-7, -8, 2, 0, 0, 21);
    gloss.addColorStop(0, '#9d8bff');
    gloss.addColorStop(0.4, '#5236b8');
    gloss.addColorStop(1, '#24175c');
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    filled(ctx, gloss, '#150c3a', 1.7);
    for (const [x, y] of [
      [1, -9],
      [9, -7],
      [6, 1],
    ]) {
      disc(ctx, x, y, 2.8, '#140b33', 'rgba(255,255,255,0.35)', 0.9);
    }
    disc(ctx, -9, -9, 3.6, 'rgba(255,255,255,0.6)');
  },
};

const seesaw: Sprite = {
  w: 208,
  h: 24,
  paint(ctx) {
    roundRect(ctx, -100, -7, 200, 14, 5);
    filled(ctx, '#ff8a3d', '#7a3410', 1.8);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(-95, -5, 190, 2.6);
    for (const x of [-84, 84]) {
      roundRect(ctx, x - 11, -7, 22, 14, 3);
      filled(ctx, '#ffe06a', '#7a3410', 1.4);
    }
    disc(ctx, 0, 0, 5, '#d9e0ee', '#4c5570', 1.4);
  },
};

const wrecker: Sprite = {
  w: 60,
  h: 68,
  paint(ctx) {
    // The shackle the chain hooks on to.
    ctx.beginPath();
    ctx.arc(0, -27, 5, 0, Math.PI * 2);
    ctx.strokeStyle = '#aab4cc';
    ctx.lineWidth = 3;
    ctx.stroke();
    const iron = ctx.createRadialGradient(-10, -11, 3, 0, 0, 29);
    iron.addColorStop(0, '#a8b0c6');
    iron.addColorStop(0.45, '#59617a');
    iron.addColorStop(1, '#2b3043');
    ctx.beginPath();
    ctx.arc(0, 0, 27, 0, Math.PI * 2);
    filled(ctx, iron, '#161a27', 2);
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.clip();
    // A toy's warning band round the middle.
    ctx.fillStyle = '#ffcf3f';
    ctx.fillRect(-28, 4, 56, 10);
    ctx.fillStyle = '#1d2233';
    for (let x = -34; x < 30; x += 13) {
      ctx.beginPath();
      ctx.moveTo(x, 14);
      ctx.lineTo(x + 6, 14);
      ctx.lineTo(x + 14, 4);
      ctx.lineTo(x + 8, 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    disc(ctx, -11, -12, 5, 'rgba(255,255,255,0.4)');
  },
};

export const LOOSE_SPRITES: Record<LooseId, Sprite> = {
  ball,
  crate,
  weight,
  foam,
  firework: rocketSprite,
  domino,
  bowling,
  wrecker,
  seesaw,
};

/** A friendly little ghost with a halo, which floats off when a dummy dies. */
export const ghostSprite: Sprite = {
  w: 52,
  h: 76,
  paint(ctx) {
    ctx.beginPath();
    ctx.ellipse(0, -28, 12, 4, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffe06a';
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -4, 18, Math.PI, 0);
    ctx.lineTo(18, 28);
    ctx.quadraticCurveTo(12, 19, 6, 28);
    ctx.quadraticCurveTo(0, 36, -6, 28);
    ctx.quadraticCurveTo(-12, 19, -18, 28);
    ctx.closePath();
    filled(ctx, 'rgba(244,249,255,0.92)', '#8fa6cf', 1.8);
    ctx.strokeStyle = INK;
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.9;
    for (const x of [-6.5, 6.5]) {
      ctx.beginPath();
      ctx.arc(x, -4, 3, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 2, 5, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
    for (const x of [-11, 11]) disc(ctx, x, 3, 2.6, 'rgba(255,120,150,0.4)');
  },
};

export function balloonSprite(color: number): Sprite {
  const fill = BALLOON_COLORS[color % BALLOON_COLORS.length];
  return {
    w: 40,
    h: 48,
    paint(ctx) {
      ctx.beginPath();
      ctx.moveTo(0, 17);
      ctx.lineTo(-4.5, 22.5);
      ctx.lineTo(4.5, 22.5);
      ctx.closePath();
      filled(ctx, fill, 'rgba(40,20,50,0.55)', 1.2);
      ctx.beginPath();
      ctx.ellipse(0, -2, 17.5, 20, 0, 0, Math.PI * 2);
      filled(ctx, fill, 'rgba(40,20,50,0.55)', 1.4);
      ctx.beginPath();
      ctx.ellipse(-7, -10, 4, 7, 0.55, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fill();
    },
  };
}
