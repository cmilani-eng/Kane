/**
 * Movie Animator — the little pictures on the dock. A scene cell shows its backdrop, a cast cell
 * the figure it places, a pose cell that pose struck, so a button looks like what it does and the
 * dock reads without labels. Every painter fills a square 48 across, centred on the origin.
 *
 * Called by: movieHud.ts
 * Tested by: movieIcons.test.ts
 */
import { effectShapes } from './movieEffects';
import { figureShapes, figureTall, objectShapes } from './movieFigure';
import { poseRig } from './moviePose';
import type { BodyType, EffectId, MusicId, ObjectKind, PoseId, SceneId, SpeechId, StarId, StickColor } from './movieRules';
import { paintShapes, type Frame } from './movieShapes';
import { SPEECH_MUTE } from './movieRules';
import { paintSpeechBubble } from './movieSpeech';

export type Painter = (ctx: CanvasRenderingContext2D) => void;

export const ICON_BOX = 48;

export const STICK_CSS: Record<StickColor, string> = {
  ink: '#e8edf7',
  blue: '#5a95ff',
  red: '#ff6b76',
  green: '#4bd68a',
  yellow: '#ffd23f',
  purple: '#b07cff',
  orange: '#ffa24a',
  pink: '#ff8fc0',
};

export const BODY_CSS: Record<BodyType, string> = {
  strong: '#f08a4a',
  fat: '#ffc247',
  normal: '#6cc9ff',
  skinny: '#c59bff',
  kid: '#4bd68a',
  robot: '#b8c4d6',
  ninja: '#4a5570',
  royal: '#a05cff',
};

/** Body width and height as fractions of a normal build, shared by the cells and the 3D stage. */
export const BODY_BUILD: Record<BodyType, { wide: number; tall: number }> = {
  strong: { wide: 1.35, tall: 1.05 },
  fat: { wide: 1.6, tall: 0.92 },
  normal: { wide: 1, tall: 1 },
  skinny: { wide: 0.68, tall: 1.06 },
  kid: { wide: 0.85, tall: 0.7 },
  robot: { wide: 1.25, tall: 1 },
  ninja: { wide: 0.9, tall: 1 },
  royal: { wide: 1.1, tall: 1 },
};

function path(ctx: CanvasRenderingContext2D, draw: Painter, fill?: string, edge?: string, width = 2): void {
  ctx.beginPath();
  draw(ctx);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void {
  path(ctx, (c) => c.arc(x, y, r, 0, Math.PI * 2), fill);
}

function bar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  path(ctx, (c) => c.roundRect(x, y, w, h, r), fill);
}

/** A rounded window with the sky and ground of a scene, used by the scene cells. */
function sceneCard(ctx: CanvasRenderingContext2D, sky: [string, string], ground: string, inside: Painter): void {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-21, -16, 42, 32, 7);
  ctx.clip();
  const grad = ctx.createLinearGradient(0, -16, 0, 16);
  grad.addColorStop(0, sky[0]);
  grad.addColorStop(1, sky[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(-21, -16, 42, 32);
  inside(ctx);
  ctx.fillStyle = ground;
  ctx.fillRect(-21, 6, 42, 10);
  ctx.restore();
  path(ctx, (c) => c.roundRect(-21, -16, 42, 32, 7), undefined, 'rgba(255,255,255,0.35)', 1.5);
}

export const SCENE_ICONS: Record<SceneId, Painter> = {
  park: (ctx) =>
    sceneCard(ctx, ['#9ad8ff', '#d7f0ff'], '#4caf6a', (c) => {
      disc(c, 12, -9, 5, '#ffe08a');
      bar(c, -11, -1, 3, 8, 1.5, '#6b4226');
      disc(c, -9.5, -4, 6.5, '#2e9e55');
      disc(c, 2, -1, 4.5, '#38b564');
    }),
  city: (ctx) =>
    sceneCard(ctx, ['#4a6fa5', '#9fb6d4'], '#4a5568', (c) => {
      c.fillStyle = '#2f3f57';
      for (const [x, top, w] of [
        [-18, -8, 7],
        [-9, -13, 8],
        [1, -5, 6],
        [9, -11, 9],
      ]) {
        c.fillRect(x!, top!, w!, 14 - top! - 6);
      }
      c.fillStyle = '#ffd23f';
      for (const [x, y] of [
        [-16, -5],
        [-7, -10],
        [-4, -6],
        [11, -8],
      ]) {
        c.fillRect(x!, y!, 2, 2);
      }
    }),
  beach: (ctx) =>
    sceneCard(ctx, ['#7fd4ff', '#ffe6c4'], '#f0d9a0', (c) => {
      disc(c, 11, -9, 5.5, '#ff9a3d');
      c.fillStyle = '#3aa0e8';
      c.fillRect(-21, 1, 42, 6);
      path(
        c,
        (p) => {
          p.moveTo(-21, 2);
          p.quadraticCurveTo(-12, -1, -3, 2);
          p.quadraticCurveTo(6, 5, 21, 2);
        },
        undefined,
        'rgba(255,255,255,0.65)',
        1.5,
      );
    }),
  studio: (ctx) =>
    sceneCard(ctx, ['#1c2a42', '#2c3d5c'], '#2a3548', (c) => {
      path(
        c,
        (p) => {
          p.moveTo(-4, -16);
          p.lineTo(4, -16);
          p.lineTo(13, 7);
          p.lineTo(-13, 7);
        },
        'rgba(123,224,255,0.3)',
      );
      bar(c, -7, -17, 14, 5, 2, '#7be0ff');
    }),
  castle: (ctx) =>
    sceneCard(ctx, ['#6a5a90', '#b9a5d6'], '#6b5b4a', (c) => {
      c.fillStyle = '#847099';
      c.fillRect(-13, -7, 26, 13);
      c.fillRect(-17, -3, 5, 9);
      c.fillRect(12, -3, 5, 9);
      c.fillStyle = '#9a86b0';
      for (const x of [-13, -7, -1, 5, 10]) c.fillRect(x, -10, 4, 4);
      c.fillStyle = '#3c3350';
      c.fillRect(-3, -1, 6, 7);
    }),
  space: (ctx) =>
    sceneCard(ctx, ['#05071a', '#2a1f5c'], '#8f93a8', (c) => {
      c.fillStyle = '#ffffff';
      for (const [x, y] of [[-16, -11], [-6, -6], [3, -13], [15, -3], [-11, 0]]) c.fillRect(x!, y!, 1.5, 1.5);
      disc(c, 9, -8, 5.5, '#ff9a5c');
      path(c, (p) => p.ellipse(9, -8, 9, 2.4, -0.3, 0, Math.PI * 2), undefined, '#ffe6aa', 1.2);
    }),
  snow: (ctx) =>
    sceneCard(ctx, ['#5fa6e6', '#e3f3ff'], '#f2f7ff', (c) => {
      path(c, (p) => { p.moveTo(-18, 7); p.lineTo(-6, -11); p.lineTo(6, 7); }, '#7f9cc4');
      path(c, (p) => { p.moveTo(-9.5, -5.5); p.lineTo(-6, -11); p.lineTo(-2.5, -5.5); }, '#ffffff');
      path(c, (p) => { p.moveTo(6, 7); p.lineTo(11, -7); p.lineTo(16, 7); }, '#2f7d5b');
    }),
  sea: (ctx) =>
    sceneCard(ctx, ['#0a4f8f', '#2fb4d6'], '#d9c08a', (c) => {
      path(c, (p) => p.ellipse(-4, -6, 6, 3.6, 0, 0, Math.PI * 2), '#ffb347');
      path(c, (p) => { p.moveTo(-9, -6); p.lineTo(-14, -9.5); p.lineTo(-14, -2.5); }, '#ffb347');
      disc(c, -1, -7, 0.9, '#10202f');
      path(c, (p) => { p.moveTo(12, 7); p.quadraticCurveTo(9, 0, 13, -6); }, undefined, '#2fa36b', 2.2);
      path(c, (p) => p.arc(8, -11, 1.6, 0, Math.PI * 2), undefined, 'rgba(255,255,255,0.8)', 1);
    }),
};

/** A cast member in a pose, drawn at icon scale. */
function stickIcon(ctx: CanvasRenderingContext2D, variant: StickColor | StarId, pose: PoseId, phase = 0.25): void {
  // Poses that leave the ground or lie down are nudged back into the middle of the cell.
  const lift = poseRig(pose, phase).lift;
  paintShapes(
    ctx,
    figureShapes(0, 1 - lift * 14, 34 / figureTall(variant), { variant, pose, phase, outline: 0x05101d, noShadow: true }),
  );
}

export function stickCellIcon(variant: StickColor | StarId): Painter {
  return (ctx) => {
    disc(ctx, 0, 15, 11, 'rgba(0,0,0,0.22)');
    stickIcon(ctx, variant, 'idle');
  };
}

export function bodyCellIcon(body: BodyType): Painter {
  const { wide, tall } = BODY_BUILD[body];
  const color = BODY_CSS[body];
  return (ctx) => {
    disc(ctx, 0, 16, 12, 'rgba(0,0,0,0.22)');
    // Drawn a little smaller and lower, so the head is not cut off by the top of the cell.
    ctx.translate(0, 4);
    ctx.scale(0.88, 0.88);
    const torsoW = 13 * wide;
    const torsoH = 17 * tall;
    const top = 2 - torsoH;
    bar(ctx, -torsoW / 2, top, torsoW, torsoH, 4, color);
    path(ctx, (c) => c.arc(0, top - 6.5, 6, 0, Math.PI * 2), color);
    disc(ctx, -2, top - 7.5, 1.3, '#121b2c');
    disc(ctx, 2, top - 7.5, 1.3, '#121b2c');
    ctx.globalAlpha = 0.35;
    bar(ctx, -torsoW / 2 + 1.5, top + 2, torsoW * 0.28, torsoH - 5, 3, '#ffffff');
    ctx.globalAlpha = 1;
    bar(ctx, -torsoW * 0.36, 2, torsoW * 0.28, 11, 3, '#2a3550');
    bar(ctx, torsoW * 0.08, 2, torsoW * 0.28, 11, 3, '#2a3550');
  };
}

export function poseCellIcon(pose: PoseId): Painter {
  return (ctx) => {
    disc(ctx, 0, 16, 10, 'rgba(0,0,0,0.2)');
    stickIcon(ctx, 'green', pose, pose === 'jump' || pose === 'flip' ? 0.5 : 0.25);
  };
}

/** A mini speech bubble for the Say dock cells. Pass the already-translated phrase. */
export function speechCellIcon(phrase: string): Painter {
  return (ctx) => {
    disc(ctx, 0, 16, 10, 'rgba(0,0,0,0.18)');
    paintSpeechBubble(ctx, 0, 4, phrase, 0.72);
  };
}

/** A speech bubble with a pencil: type a line of your own. */
/** A microphone, for the cell that records a line. */
export function micCellIcon(): Painter {
  return (ctx) => {
    disc(ctx, 0, 16, 10, 'rgba(0,0,0,0.18)');
    path(ctx, (c) => c.arc(0, -3, 9, 0.15 * Math.PI, 0.85 * Math.PI), undefined, '#cfe0f5', 2.2);
    bar(ctx, -1.2, 5, 2.4, 7, 1, '#cfe0f5');
    bar(ctx, -6, 11, 12, 2.6, 1.3, '#cfe0f5');
    path(ctx, (c) => c.roundRect(-5, -16, 10, 17, 5), '#ff5d73', '#3a0a14', 1);
    disc(ctx, -1.8, -11, 1.4, 'rgba(255,255,255,0.7)');
  };
}

export function typeCellIcon(): Painter {
  return (ctx) => {
    disc(ctx, 0, 16, 10, 'rgba(0,0,0,0.18)');
    paintSpeechBubble(ctx, -2, 6, '…', 1.05);
    ctx.save();
    ctx.translate(9, 2);
    ctx.rotate(0.7);
    bar(ctx, -2.6, -13, 5.2, 16, 1.5, '#ffd23f');
    bar(ctx, -2.6, -15.5, 5.2, 4, 1.5, '#ff8fa3');
    path(
      ctx,
      (c) => {
        c.moveTo(-2.6, 3);
        c.lineTo(2.6, 3);
        c.lineTo(0, 8.5);
        c.closePath();
      },
      '#f2d2a9',
      '#3a2a05',
      1,
    );
    path(ctx, (c) => c.roundRect(-2.6, -15.5, 5.2, 18.5, 1.5), undefined, '#3a2a05', 1);
    ctx.restore();
  };
}

export function muteCellIcon(): Painter {
  return (ctx) => {
    disc(ctx, 0, 0, 14, '#1b2e4a');
    path(ctx, (c) => c.arc(0, 0, 14, 0, Math.PI * 2), undefined, '#7be0ff', 2);
    // A crossed-out bubble: mute means clear the line.
    path(
      ctx,
      (c) => {
        c.moveTo(-7, -4);
        c.quadraticCurveTo(-7, -10, 0, -10);
        c.quadraticCurveTo(7, -10, 7, -4);
        c.quadraticCurveTo(7, 2, 0, 2);
        c.quadraticCurveTo(-4, 2, -5, 5);
        c.lineTo(-3, 2);
        c.quadraticCurveTo(-7, 2, -7, -4);
        c.closePath();
      },
      '#f4f8ff',
      '#8aa4c2',
      1.5,
    );
    ctx.strokeStyle = '#ff6b76';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-11, 11);
    ctx.lineTo(11, -11);
    ctx.stroke();
  };
}

export type SpeechCellId = SpeechId | typeof SPEECH_MUTE;

const propIcon = (kind: ObjectKind, size: number, dy: number): Painter => (ctx) =>
  paintShapes(ctx, objectShapes(kind, 0, dy, size, 1, true));

export const OBJECT_ICONS: Record<ObjectKind, Painter> = {
  ball: propIcon('ball', 52, 0),
  crate: propIcon('crate', 50, 0),
  tree: propIcon('tree', 46, 6),
  car: propIcon('car', 36, 2),
  star: propIcon('star', 50, 2),
  bench: propIcon('bench', 38, 2),
  house: propIcon('house', 40, 8),
  rocket: propIcon('rocket', 44, 6),
  cake: propIcon('cake', 46, 4),
  balloon: propIcon('balloon', 44, 4),
  guitar: propIcon('guitar', 44, 6),
  dog: propIcon('dog', 40, 2),
};

const ICON_FRAME: Frame = { x: -24, y: -24, w: 48, h: 48 };

/** Where in its life each effect makes the best picture for a button. */
const EFFECT_MOMENT: Record<EffectId, { age: number; scale: number; x: number; y: number }> = {
  confetti: { age: 0.42, scale: 17, x: 0, y: 14 },
  boom: { age: 0.2, scale: 19, x: 0, y: 0 },
  hearts: { age: 1.1, scale: 30, x: 0, y: 18 },
  zap: { age: 0.12, scale: 26, x: 2, y: 12 },
  pow: { age: 0.35, scale: 21, x: 0, y: 0 },
  shake: { age: 0.2, scale: 18, x: 0, y: 0 },
  disco: { age: 1.2, scale: 26, x: 0, y: 0 },
  boing: { age: 0.12, scale: 34, x: 0, y: 16 },
  scratch: { age: 0.45, scale: 34, x: -4, y: 0 },
  applause: { age: 0.9, scale: 30, x: 0, y: 0 },
  toot: { age: 0.6, scale: 32, x: 8, y: 4 },
};

export function effectCellIcon(fx: EffectId): Painter {
  const at = EFFECT_MOMENT[fx];
  return (ctx) => {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-22, -20, 44, 38, 7);
    ctx.clip();
    paintShapes(ctx, effectShapes(fx, at.age, at.x, at.y, at.scale, ICON_FRAME).filter((shape) => shape.k !== 'wash'));
    ctx.restore();
  };
}

/** A burst with a line through it: take the effects here away. */
export function clearCellIcon(): Painter {
  return (ctx) => {
    disc(ctx, 0, 0, 14, '#1b2e4a');
    path(ctx, (c) => c.arc(0, 0, 14, 0, Math.PI * 2), undefined, '#7be0ff', 2);
    paintShapes(ctx, effectShapes('pow', 0.3, 0, 0, 9, ICON_FRAME).slice(0, 3));
    ctx.strokeStyle = '#ff6b76';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-11, 11);
    ctx.lineTo(11, -11);
    ctx.stroke();
  };
}

const MUSIC_CSS: Record<MusicId, [string, string]> = {
  funk: ['#ff8a3d', '#c2185b'],
  chase: ['#3aa0ff', '#1f4f9e'],
  spooky: ['#8e6bd6', '#2a1f4a'],
  love: ['#ff8fb1', '#d6336c'],
};

/** A pair of joined quavers. */
function quavers(ctx: CanvasRenderingContext2D, fill: string): void {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = fill;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-5, 7);
  ctx.lineTo(-5, -9);
  ctx.lineTo(9, -12);
  ctx.lineTo(9, 4);
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-5, -8);
  ctx.lineTo(9, -11);
  ctx.stroke();
  for (const [x, y] of [
    [-8.5, 8],
    [5.5, 5],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(x, y, 4.6, 3.6, -0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** A record sleeve in the track's colours with a note on it; `null` is the no-music cell. */
export function musicCellIcon(music: MusicId | null): Painter {
  return (ctx) => {
    if (!music) {
      disc(ctx, 0, 0, 14, '#1b2e4a');
      path(ctx, (c) => c.arc(0, 0, 14, 0, Math.PI * 2), undefined, '#7be0ff', 2);
      ctx.save();
      ctx.scale(0.72, 0.72);
      quavers(ctx, '#9fb3cd');
      ctx.restore();
      ctx.strokeStyle = '#ff6b76';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-11, 11);
      ctx.lineTo(11, -11);
      ctx.stroke();
      return;
    }
    const [from, to] = MUSIC_CSS[music];
    const grad = ctx.createLinearGradient(-18, -18, 18, 18);
    grad.addColorStop(0, from);
    grad.addColorStop(1, to);
    path(ctx, (c) => c.roundRect(-18, -18, 36, 36, 8), undefined, 'rgba(0,0,0,0.35)', 4);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(-18, -18, 36, 36, 8);
    ctx.fill();
    ctx.globalAlpha = 0.25;
    disc(ctx, 12, 12, 13, '#ffffff');
    ctx.globalAlpha = 1;
    quavers(ctx, '#ffffff');
  };
}

/** A reel of film with the length written across it. */
export function lengthCellIcon(seconds: number): Painter {
  return (ctx) => {
    disc(ctx, 0, -2, 16, '#1b2e4a');
    path(ctx, (c) => c.arc(0, -2, 16, 0, Math.PI * 2), undefined, '#7be0ff', 2.2);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      disc(ctx, Math.cos(a) * 9, -2 + Math.sin(a) * 9, 3, '#0d1a2c');
    }
    ctx.fillStyle = '#eaf6ff';
    ctx.font = '900 13px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${seconds}s`, 0, 18);
  };
}

export const TOOL_ICONS = {
  play: (ctx: CanvasRenderingContext2D) =>
    path(
      ctx,
      (c) => {
        c.moveTo(-8, -13);
        c.lineTo(14, 0);
        c.lineTo(-8, 13);
        c.closePath();
      },
      '#8ef0b8',
    ),
  back: (ctx: CanvasRenderingContext2D) =>
    path(
      ctx,
      (c) => {
        c.moveTo(-15, 0);
        c.lineTo(0, -13);
        c.lineTo(0, -5);
        c.lineTo(14, -5);
        c.lineTo(14, 5);
        c.lineTo(0, 5);
        c.lineTo(0, 13);
        c.closePath();
      },
      '#9fd3ff',
    ),
  pause: (ctx: CanvasRenderingContext2D) => {
    bar(ctx, -10, -13, 7, 26, 2.5, '#ffd36b');
    bar(ctx, 3, -13, 7, 26, 2.5, '#ffd36b');
  },
  rewind: (ctx: CanvasRenderingContext2D) => {
    path(
      ctx,
      (c) => {
        c.moveTo(4, -12);
        c.lineTo(4, 12);
        c.lineTo(-11, 0);
        c.closePath();
      },
      '#9fd3ff',
    );
    bar(ctx, 8, -12, 5, 24, 2, '#9fd3ff');
  },
  key: (ctx: CanvasRenderingContext2D) => {
    path(
      ctx,
      (c) => {
        c.moveTo(0, -14);
        c.lineTo(13, 0);
        c.lineTo(0, 14);
        c.lineTo(-13, 0);
        c.closePath();
      },
      '#ffd23f',
      '#8a6a10',
      2,
    );
  },
  turn: (ctx: CanvasRenderingContext2D) => {
    // Two arrows, one each way.
    for (const dir of [1, -1]) {
      path(
        ctx,
        (c) => {
          const y = dir * -6;
          c.moveTo(-dir * 13, y - 2.5);
          c.lineTo(dir * 4, y - 2.5);
          c.lineTo(dir * 4, y - 7);
          c.lineTo(dir * 14, y);
          c.lineTo(dir * 4, y + 7);
          c.lineTo(dir * 4, y + 2.5);
          c.lineTo(-dir * 13, y + 2.5);
          c.closePath();
        },
        dir === 1 ? '#7be0ff' : '#ffd23f',
        '#12253c',
        1.5,
      );
    }
  },
  erase: (ctx: CanvasRenderingContext2D) => {
    ctx.save();
    ctx.rotate(-0.5);
    bar(ctx, -13, -7, 26, 14, 3, '#ff9bb0');
    bar(ctx, 1, -7, 12, 14, 3, '#f0f4ff');
    path(ctx, (c) => c.roundRect(-13, -7, 26, 14, 3), undefined, '#8a2f45', 2);
    ctx.restore();
  },
  finish: (ctx: CanvasRenderingContext2D) => {
    bar(ctx, -15, -4, 30, 18, 3, '#1b2e4a');
    path(ctx, (c) => c.roundRect(-15, -4, 30, 18, 3), undefined, '#7be0ff', 2);
    ctx.save();
    ctx.translate(0, -11);
    ctx.rotate(-0.12);
    bar(ctx, -15, -4, 30, 8, 2, '#eaf2ff');
    ctx.fillStyle = '#1b2e4a';
    for (const x of [-13, -5, 3, 11]) {
      path(ctx, (c) => {
        c.moveTo(x, -4);
        c.lineTo(x + 4, -4);
        c.lineTo(x + 1, 4);
        c.lineTo(x - 3, 4);
        c.closePath();
      }, '#1b2e4a');
    }
    ctx.restore();
  },
} satisfies Record<string, Painter>;

export type ToolIcon = keyof typeof TOOL_ICONS;

export const TAB_ICONS = {
  scene: SCENE_ICONS.park,
  cast: (ctx: CanvasRenderingContext2D) => stickIcon(ctx, 'blue', 'idle'),
  prop: OBJECT_ICONS.star,
  pose: (ctx: CanvasRenderingContext2D) => stickIcon(ctx, 'red', 'wave', 0.25),
  say: (ctx: CanvasRenderingContext2D) => paintSpeechBubble(ctx, 0, 2, 'Hi', 0.7),
  fx: (ctx: CanvasRenderingContext2D) =>
    paintShapes(ctx, effectShapes('pow', 0.3, 0, 0, 23, ICON_FRAME).slice(0, 3)),
  music: (ctx: CanvasRenderingContext2D) => {
    ctx.save();
    ctx.scale(1.25, 1.25);
    // Not yellow: the open tab behind it is.
    quavers(ctx, '#ff6b9d');
    ctx.restore();
  },
  length: lengthCellIcon(8),
} satisfies Record<string, Painter>;
