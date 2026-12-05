/**
 * Movie Animator — the little pictures on the dock. A scene cell shows its backdrop, a cast cell
 * the figure it places, a pose cell that pose struck, so a button looks like what it does and the
 * dock reads without labels. Every painter fills a square 48 across, centred on the origin.
 *
 * Called by: movieHud.ts
 * Tested by: movieIcons.test.ts
 */
import { poseRig } from './moviePose';
import type { BodyType, ObjectKind, PoseId, SceneId, SpeechId, StickColor } from './movieRules';
import { SPEECH_MUTE } from './movieRules';
import { paintSpeechBubble } from './movieSpeech';

export type Painter = (ctx: CanvasRenderingContext2D) => void;

export const ICON_BOX = 48;

export const STICK_CSS: Record<StickColor, string> = {
  ink: '#e8edf7',
  blue: '#5a95ff',
  red: '#ff6b76',
  green: '#4bd68a',
};

export const BODY_CSS: Record<BodyType, string> = {
  strong: '#f08a4a',
  fat: '#ffc247',
  normal: '#6cc9ff',
  skinny: '#c59bff',
};

/** Body width and height as fractions of a normal build, shared by the cells and the 3D stage. */
export const BODY_BUILD: Record<BodyType, { wide: number; tall: number }> = {
  strong: { wide: 1.35, tall: 1.05 },
  fat: { wide: 1.6, tall: 0.92 },
  normal: { wide: 1, tall: 1 },
  skinny: { wide: 0.68, tall: 1.06 },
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
};

/** A stick figure in a pose, drawn at icon scale. */
function stickIcon(ctx: CanvasRenderingContext2D, color: string, pose: PoseId, phase = 0.25): void {
  const s = 34;
  const rig = poseRig(pose, phase);
  const oy = 4 + rig.lift * s;
  const hip = oy + s * 0.05;
  const shoulder = oy - s * 0.3;
  const headR = s * 0.13;
  ctx.save();
  ctx.translate(0, 0);
  ctx.rotate(rig.lean * 0.6);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, shoulder - headR * 1.6, headR, 0, Math.PI * 2);
  ctx.moveTo(0, shoulder - headR * 0.5);
  ctx.lineTo(0, hip);
  ctx.moveTo(0, shoulder);
  ctx.lineTo(rig.armL * s, oy + rig.armLY * s);
  ctx.moveTo(0, shoulder);
  ctx.lineTo(rig.armR * s, oy + rig.armRY * s);
  ctx.moveTo(0, hip);
  ctx.lineTo(rig.legL * s, oy + s * 0.4);
  ctx.moveTo(0, hip);
  ctx.lineTo(rig.legR * s, oy + s * 0.4);
  ctx.stroke();
  ctx.restore();
}

export function stickCellIcon(color: StickColor): Painter {
  return (ctx) => {
    disc(ctx, 0, 14, 11, 'rgba(0,0,0,0.22)');
    stickIcon(ctx, STICK_CSS[color], 'idle');
  };
}

export function bodyCellIcon(body: BodyType): Painter {
  const { wide, tall } = BODY_BUILD[body];
  const color = BODY_CSS[body];
  return (ctx) => {
    disc(ctx, 0, 16, 12, 'rgba(0,0,0,0.22)');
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
    stickIcon(ctx, '#eaf2ff', pose, pose === 'jump' ? 0.5 : 0.25);
  };
}

/** A mini speech bubble for the Say dock cells. Pass the already-translated phrase. */
export function speechCellIcon(phrase: string): Painter {
  return (ctx) => {
    disc(ctx, 0, 16, 10, 'rgba(0,0,0,0.18)');
    paintSpeechBubble(ctx, 0, 4, phrase, 0.72);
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

export const OBJECT_ICONS: Record<ObjectKind, Painter> = {
  ball: (ctx) => {
    disc(ctx, 0, 15, 11, 'rgba(0,0,0,0.22)');
    disc(ctx, 0, 0, 14, '#ff5d73');
    path(ctx, (c) => c.arc(-4, -4, 4.5, 0, Math.PI * 2), 'rgba(255,255,255,0.45)');
  },
  crate: (ctx) => {
    disc(ctx, 0, 16, 11, 'rgba(0,0,0,0.22)');
    bar(ctx, -13, -13, 26, 26, 3, '#d99a4e');
    path(
      ctx,
      (c) => {
        c.moveTo(-13, 13);
        c.lineTo(13, -13);
        c.moveTo(-13, -13);
        c.lineTo(13, 13);
      },
      undefined,
      '#8a5a1f',
      2.4,
    );
    path(ctx, (c) => c.roundRect(-13, -13, 26, 26, 3), undefined, '#6d4515', 2.4);
  },
  tree: (ctx) => {
    disc(ctx, 0, 17, 11, 'rgba(0,0,0,0.22)');
    bar(ctx, -3, 0, 6, 17, 2, '#6b4226');
    disc(ctx, 0, -6, 13, '#2fbf6e');
    disc(ctx, -7, 1, 8, '#28a85f');
    disc(ctx, 7, 0, 7.5, '#35cf79');
  },
  car: (ctx) => {
    disc(ctx, 0, 17, 13, 'rgba(0,0,0,0.22)');
    bar(ctx, -19, -3, 38, 13, 5, '#4fb8ff');
    path(
      ctx,
      (c) => {
        c.moveTo(-11, -3);
        c.lineTo(-6, -13);
        c.lineTo(7, -13);
        c.lineTo(11, -3);
      },
      '#2a6fa8',
    );
    disc(ctx, -10, 11, 5, '#1a2233');
    disc(ctx, 10, 11, 5, '#1a2233');
  },
  star: (ctx) => {
    path(
      ctx,
      (c) => {
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
          const b = a + Math.PI / 5;
          const x1 = Math.cos(a) * 18;
          const y1 = Math.sin(a) * 18;
          if (i === 0) c.moveTo(x1, y1);
          else c.lineTo(x1, y1);
          c.lineTo(Math.cos(b) * 7.6, Math.sin(b) * 7.6);
        }
        c.closePath();
      },
      '#ffd23f',
      '#b88a12',
      2,
    );
  },
  bench: (ctx) => {
    disc(ctx, 0, 16, 12, 'rgba(0,0,0,0.22)');
    bar(ctx, -18, -8, 36, 5, 2, '#a4703a');
    bar(ctx, -18, 0, 36, 5, 2, '#8b5a2b');
    bar(ctx, -15, 5, 4, 10, 1.5, '#6d4515');
    bar(ctx, 11, 5, 4, 10, 1.5, '#6d4515');
  },
};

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
  cast: (ctx: CanvasRenderingContext2D) => stickIcon(ctx, '#eaf2ff', 'idle'),
  prop: OBJECT_ICONS.star,
  pose: (ctx: CanvasRenderingContext2D) => stickIcon(ctx, '#eaf2ff', 'wave', 0.25),
  say: (ctx: CanvasRenderingContext2D) => paintSpeechBubble(ctx, 0, 2, 'Hi', 0.7),
  length: lengthCellIcon(8),
} satisfies Record<string, Painter>;
