/**
 * Ragdoll Physics — the little pictures on the toolbox and the top bar, drawn from the same art
 * as the things themselves so that a button looks like what it puts in the room. Each painter
 * fills a square 48 units across, centred on the origin.
 *
 * Called by: ragdollHud.ts
 * Tested by: ragdollLayout.test.ts (there is a picture for every tool and button)
 */
import { INK, balloonSprite, disc, dummyPart, filled, LOOSE_SPRITES, paintRocket, roundRect, type Sprite } from './ragdollArt';
import type { DummyChoice } from './ragdollDummies';
import { PARTS, type PartName } from './ragdollFigure';
import { GADGET_SPRITES, cannonStand } from './ragdollGadgetArt';
import type { Tool } from './ragdollRules';

type Painter = (ctx: CanvasRenderingContext2D) => void;

/** Draws a sprite shrunk by `k` with its middle at (x, y). */
function place(ctx: CanvasRenderingContext2D, sprite: Sprite, k: number, x = 0, y = 0, turn = 0): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(k, k);
  sprite.paint(ctx);
  ctx.restore();
}

const dummyOf = (skin: number): Painter => (ctx) => {
  const k = 0.39;
  const order: PartName[] = ['legUL', 'legLL', 'legUR', 'legLR', 'hips', 'chest', 'armUL', 'armLL', 'armUR', 'armLR', 'head'];
  for (const part of order) place(ctx, dummyPart(part, skin), k, PARTS[part].x * k, (PARTS[part].y - 17) * k);
};

const miniDummy = dummyOf(0);
const miniDummySprite: Sprite = { w: 48, h: 48, paint: miniDummy };

/** The pictures in the row for choosing a dummy; `mix` is a little crowd of colours. */
export function dummyIcon(choice: DummyChoice): Painter {
  if (choice !== 'mix') return dummyOf(choice);
  return (ctx) => {
    for (const [skin, x] of [
      [1, -13],
      [2, 13],
      [0, 0],
    ]) {
      ctx.save();
      ctx.translate(x, skin === 0 ? 3 : 0);
      ctx.scale(0.8, 0.8);
      dummyOf(skin)(ctx);
      ctx.restore();
    }
  };
}

const stroke = (ctx: CanvasRenderingContext2D, color: string, width: number, path: () => void): void => {
  ctx.beginPath();
  path();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
};

/** A white glove: four fingers, a thumb and a palm. */
const hand: Painter = (ctx) => {
  for (const [x, top] of [
    [-9, -14],
    [-3, -19],
    [3, -18],
    [9, -13],
  ]) {
    roundRect(ctx, x - 3, top, 6, 20, 3);
    filled(ctx, '#ffffff', '#2a4a78', 2);
  }
  ctx.save();
  ctx.translate(-12, 5);
  ctx.rotate(-0.75);
  roundRect(ctx, -3.4, -10, 6.8, 18, 3.4);
  filled(ctx, '#ffffff', '#2a4a78', 2);
  ctx.restore();
  roundRect(ctx, -12, -2, 24, 20, 9);
  filled(ctx, '#ffffff', '#2a4a78', 2);
};

const bin: Painter = (ctx) => {
  stroke(ctx, '#dbe6f7', 3.4, () => {
    ctx.moveTo(-14, -10);
    ctx.lineTo(14, -10);
    ctx.moveTo(-5, -15);
    ctx.lineTo(5, -15);
  });
  ctx.beginPath();
  ctx.moveTo(-11, -6);
  ctx.lineTo(11, -6);
  ctx.lineTo(9, 18);
  ctx.lineTo(-9, 18);
  ctx.closePath();
  filled(ctx, '#7f8fb0', '#dbe6f7', 2.4);
  stroke(ctx, '#dbe6f7', 2.4, () => {
    for (const x of [-4.5, 4.5]) {
      ctx.moveTo(x, -1);
      ctx.lineTo(x * 0.85, 13);
    }
  });
};

const trampoline: Painter = (ctx) => {
  place(ctx, GADGET_SPRITES.trampoline, 0.34, 0, 2);
  stroke(ctx, '#e9f1ff', 3.6, () => {
    ctx.moveTo(-17, 1);
    ctx.quadraticCurveTo(0, 7, 17, 1);
  });
};

const spring: Painter = (ctx) => {
  stroke(ctx, '#d5deef', 3, () => {
    ctx.moveTo(-11, 13);
    for (let i = 0; i < 4; i++) {
      ctx.lineTo(11, 9 - i * 6);
      ctx.lineTo(-11, 6 - i * 6);
    }
  });
  roundRect(ctx, -18, -17, 36, 8, 4);
  filled(ctx, '#ff5d73', '#6f1424', 1.6);
  roundRect(ctx, -17, 13, 34, 6, 3);
  filled(ctx, '#7c87a3', '#232838', 1.4);
};

const fan: Painter = (ctx) => {
  place(ctx, GADGET_SPRITES.fan, 0.55, -8);
  for (const turn of [0, 2.1, 4.2]) {
    ctx.beginPath();
    ctx.ellipse(-5 + Math.cos(turn) * 2.4, Math.sin(turn) * 8, 3.2, 7, turn / 3, 0, Math.PI * 2);
    ctx.fillStyle = '#8fd8ff';
    ctx.fill();
  }
  stroke(ctx, '#bfe9ff', 2.4, () => {
    for (const y of [-9, 0, 9]) {
      ctx.moveTo(6, y);
      ctx.quadraticCurveTo(14, y - 4, 21, y);
    }
  });
};

const rope: Painter = (ctx) => {
  stroke(ctx, '#7a5326', 6.4, () => {
    ctx.ellipse(0, 3, 15, 12, 0, 0.4, Math.PI * 2.1);
    ctx.moveTo(8, -6);
    ctx.quadraticCurveTo(18, -14, 8, -19);
  });
  stroke(ctx, '#dbac6c', 3.6, () => {
    ctx.ellipse(0, 3, 15, 12, 0, 0.4, Math.PI * 2.1);
    ctx.moveTo(8, -6);
    ctx.quadraticCurveTo(18, -14, 8, -19);
  });
  stroke(ctx, '#dbac6c', 3, () => ctx.ellipse(0, 3, 8.5, 6, 0, 0, Math.PI * 2));
};

const burst: Painter = (ctx) => {
  const star = (outer: number, inner: number, fill: string): void => {
    ctx.beginPath();
    for (let i = 0; i < 18; i++) {
      const a = (i * Math.PI) / 9;
      const r = i % 2 === 0 ? outer * (i % 4 === 0 ? 1 : 0.84) : inner;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    filled(ctx, fill, '#8e2b25', 1.4);
  };
  star(22, 12, '#ff7a45');
  star(13, 7, '#ffe06a');
};

export const TOOL_ICONS: Record<Tool, Painter> = {
  hand,
  bin,
  dummy: miniDummy,
  ball: (ctx) => place(ctx, LOOSE_SPRITES.ball, 0.82),
  crate: (ctx) => place(ctx, LOOSE_SPRITES.crate, 0.8),
  trampoline,
  balloon: (ctx) => {
    stroke(ctx, '#e9f1ff', 1.6, () => {
      ctx.moveTo(0, 8);
      ctx.quadraticCurveTo(-6, 15, 1, 22);
    });
    place(ctx, balloonSprite(0), 0.74, 0, -6);
  },
  fan,
  plank: (ctx) => place(ctx, GADGET_SPRITES.plank, 0.26, 0, 0, -0.4),
  domino: (ctx) => {
    place(ctx, LOOSE_SPRITES.domino, 0.62, -11, 3);
    place(ctx, LOOSE_SPRITES.domino, 0.62, 1, 4, 0.3);
    place(ctx, LOOSE_SPRITES.domino, 0.62, 14, 8, 0.8);
  },
  bowling: (ctx) => place(ctx, LOOSE_SPRITES.bowling, 0.9),
  bumper: (ctx) => place(ctx, GADGET_SPRITES.bumper, 0.68),
  spinner: (ctx) => {
    place(ctx, GADGET_SPRITES.spinner, 0.27, 0, 0, -0.55);
    stroke(ctx, '#e9f1ff', 2.4, () => {
      ctx.arc(0, 0, 18, -0.15, 0.95);
      ctx.moveTo(Math.cos(3) * 18, Math.sin(3) * 18);
      ctx.arc(0, 0, 18, 3, 4.1);
    });
  },
  wrecker: (ctx) => {
    stroke(ctx, '#c3cce0', 3, () => {
      ctx.moveTo(-13, -21);
      ctx.lineTo(4, -5);
    });
    place(ctx, LOOSE_SPRITES.wrecker, 0.56, 5, 7);
  },
  weight: (ctx) => place(ctx, LOOSE_SPRITES.weight, 0.68, 0, 1),
  spring,
  ice: (ctx) => place(ctx, GADGET_SPRITES.ice, 0.25, 0, 0, -0.32),
  conveyor: (ctx) => {
    place(ctx, GADGET_SPRITES.conveyor, 0.24, 0, 5);
    stroke(ctx, '#9dff6a', 3, () => {
      for (const x of [-11, 1, 13]) {
        ctx.moveTo(x - 4, -13);
        ctx.lineTo(x + 1, -8);
        ctx.lineTo(x - 4, -3);
      }
    });
  },
  rope,
  magnet: (ctx) => place(ctx, GADGET_SPRITES.magnet, 0.72, 0, 1),
  rocket: (ctx) => {
    ctx.save();
    ctx.rotate(0.65);
    ctx.scale(0.88, 0.88);
    paintRocket(ctx);
    ctx.restore();
  },
  boom: burst,
  mat: (ctx) => {
    place(ctx, miniDummySprite, 0.75, 0, -6, Math.PI / 2);
    place(ctx, GADGET_SPRITES.mat, 0.25, 0, 11);
  },
  seesaw: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(9, 18);
    ctx.lineTo(-9, 18);
    ctx.closePath();
    filled(ctx, '#7c87a3', '#dbe6f7', 1.6);
    place(ctx, LOOSE_SPRITES.seesaw, 0.21, 0, 1, -0.3);
  },
  tornado: (ctx) => {
    stroke(ctx, '#bfe9ff', 3.4, () => {
      for (const [x, y, r] of [
        [2, -16, 18],
        [-2, -8, 14],
        [2, 0, 10],
        [-1, 8, 6],
        [1, 15, 3],
      ]) {
        ctx.moveTo(x + r, y);
        ctx.ellipse(x, y, r, 3.2, 0, 0, Math.PI * 2);
      }
    });
  },
  portal: (ctx) => place(ctx, GADGET_SPRITES.portal, 0.46),
  cannon: (ctx) => {
    place(ctx, GADGET_SPRITES.cannon, 0.42, -3, -2, -0.75);
    place(ctx, cannonStand, 0.46, -4, 6);
  },
};

export const HUD_ICON_IDS = [
  'goals',
  'pause',
  'play',
  'slow',
  'gravity',
  'stand',
  'floppy',
  'sound',
  'muted',
  'clear',
  'wave',
  'erupt',
  'hurricane',
  'hole',
  'star',
  'lock',
] as const;
export type HudIcon = (typeof HUD_ICON_IDS)[number];

const LIGHT = '#eef5ff';

function paintStar(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const size = i % 2 === 0 ? r : r * 0.48;
    ctx.lineTo(Math.cos(a) * size, Math.sin(a) * size + 1);
  }
  ctx.closePath();
  filled(ctx, '#ffd84d', '#a8791a', 2);
}

const speaker = (ctx: CanvasRenderingContext2D): void => {
  ctx.beginPath();
  ctx.moveTo(-18, -7);
  ctx.lineTo(-9, -7);
  ctx.lineTo(3, -17);
  ctx.lineTo(3, 17);
  ctx.lineTo(-9, 7);
  ctx.lineTo(-18, 7);
  ctx.closePath();
  filled(ctx, LIGHT);
};

export const HUD_ICONS: Record<HudIcon, Painter> = {
  goals: (ctx) => {
    disc(ctx, 0, 0, 19, 'transparent', LIGHT, 4);
    disc(ctx, 0, 0, 10, 'transparent', LIGHT, 4);
    disc(ctx, 0, 0, 3.4, LIGHT);
  },
  pause: (ctx) => {
    ctx.fillStyle = LIGHT;
    for (const x of [-13, 4]) {
      roundRect(ctx, x, -16, 9, 32, 3);
      ctx.fill();
    }
  },
  play: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-11, -17);
    ctx.lineTo(17, 0);
    ctx.lineTo(-11, 17);
    ctx.closePath();
    filled(ctx, LIGHT);
  },
  slow: (ctx) => {
    // A snail.
    stroke(ctx, LIGHT, 4, () => {
      ctx.moveTo(-19, 14);
      ctx.lineTo(12, 14);
      ctx.quadraticCurveTo(19, 13, 18, 2);
      ctx.moveTo(18, 2);
      ctx.lineTo(15, -9);
      ctx.moveTo(18, 2);
      ctx.lineTo(22, -7);
    });
    disc(ctx, -5, -1, 13.5, 'transparent', LIGHT, 4);
    disc(ctx, -3, 0, 5.5, 'transparent', LIGHT, 3.4);
  },
  gravity: (ctx) => {
    stroke(ctx, LIGHT, 4.4, () => {
      ctx.moveTo(0, -18);
      ctx.lineTo(0, 7);
      ctx.moveTo(-9, -2);
      ctx.lineTo(0, 8);
      ctx.lineTo(9, -2);
      ctx.moveTo(-16, 17);
      ctx.lineTo(16, 17);
    });
  },
  stand: (ctx) => {
    // A figure on its feet, waving.
    disc(ctx, 0, -13, 6, LIGHT);
    stroke(ctx, LIGHT, 4.4, () => {
      ctx.moveTo(0, -5);
      ctx.lineTo(0, 6);
      ctx.lineTo(-8, 19);
      ctx.moveTo(0, 6);
      ctx.lineTo(8, 19);
      ctx.moveTo(-11, 6);
      ctx.lineTo(0, -3);
      ctx.lineTo(10, -5);
      ctx.lineTo(14, -16);
    });
  },
  floppy: (ctx) => {
    // The same figure flat out on the floor.
    disc(ctx, -15, 6, 6, LIGHT);
    stroke(ctx, LIGHT, 4.4, () => {
      ctx.moveTo(-7, 9);
      ctx.lineTo(5, 10);
      ctx.lineTo(20, 6);
      ctx.moveTo(5, 10);
      ctx.lineTo(19, 15);
      ctx.moveTo(-5, 9);
      ctx.lineTo(1, -4);
      ctx.moveTo(-19, 18);
      ctx.lineTo(21, 18);
    });
  },
  sound: (ctx) => {
    speaker(ctx);
    stroke(ctx, LIGHT, 3.6, () => {
      ctx.arc(5, 0, 8, -0.9, 0.9);
      ctx.moveTo(5 + Math.cos(-0.95) * 15, Math.sin(-0.95) * 15);
      ctx.arc(5, 0, 15, -0.95, 0.95);
    });
  },
  muted: (ctx) => {
    speaker(ctx);
    stroke(ctx, '#ff9aa6', 4.4, () => {
      ctx.moveTo(9, -8);
      ctx.lineTo(21, 8);
      ctx.moveTo(21, -8);
      ctx.lineTo(9, 8);
    });
  },
  clear: (ctx) => {
    // A broom.
    stroke(ctx, LIGHT, 4.4, () => {
      ctx.moveTo(15, -18);
      ctx.lineTo(-1, 0);
    });
    ctx.beginPath();
    ctx.moveTo(-5, -6);
    ctx.lineTo(7, 5);
    ctx.lineTo(-4, 19);
    ctx.lineTo(-20, 8);
    ctx.closePath();
    filled(ctx, '#ffcf3f', LIGHT, 2.6);
  },
  wave: (ctx) => {
    // A wave about to break.
    ctx.beginPath();
    ctx.moveTo(-21, 17);
    ctx.quadraticCurveTo(-13, -17, 6, -17);
    ctx.quadraticCurveTo(20, -16, 20, -1);
    ctx.quadraticCurveTo(12, -9, 6, -3);
    ctx.quadraticCurveTo(1, 8, 20, 17);
    ctx.closePath();
    filled(ctx, '#4fb8ff', LIGHT, 3);
  },
  erupt: (ctx) => {
    // A volcano going off.
    stroke(ctx, '#ff8a3d', 4.4, () => {
      for (const side of [-1, 0, 1]) {
        ctx.moveTo(side * 3, -4);
        ctx.quadraticCurveTo(side * 5, -18, side * 14, side === 0 ? -20 : -13);
      }
    });
    ctx.beginPath();
    ctx.moveTo(-7, -3);
    ctx.lineTo(7, -3);
    ctx.lineTo(20, 18);
    ctx.lineTo(-20, 18);
    ctx.closePath();
    filled(ctx, '#8a5a44', LIGHT, 3);
  },
  hurricane: (ctx) => {
    // The swirl of a weather map: two arms round an eye.
    ctx.lineCap = 'round';
    stroke(ctx, '#bfe9ff', 5, () => {
      for (const side of [1, -1]) {
        ctx.moveTo(side * 10, 0);
        ctx.quadraticCurveTo(side * 12, side * -15, side * -8, side * -19);
      }
      ctx.moveTo(10, 0);
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
    });
  },
  hole: (ctx) => {
    disc(ctx, 0, 0, 12, '#05030c', '#ffb04a', 3.4);
    stroke(ctx, '#c59bff', 3.6, () => ctx.ellipse(0, 0, 21, 6.5, -0.35, -0.25, Math.PI + 0.25));
  },
  star: (ctx) => paintStar(ctx, 20),
  lock: (ctx) => {
    stroke(ctx, '#ffe28a', 5, () => ctx.arc(0, -5, 9.5, Math.PI, 0));
    stroke(ctx, '#ffe28a', 5, () => {
      ctx.moveTo(-9.5, -5);
      ctx.lineTo(-9.5, 2);
      ctx.moveTo(9.5, -5);
      ctx.lineTo(9.5, 2);
    });
    roundRect(ctx, -15, 0, 30, 20, 5);
    filled(ctx, '#ffe28a', INK, 1.6);
  },
};
