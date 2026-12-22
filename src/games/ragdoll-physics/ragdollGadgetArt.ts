/**
 * Ragdoll Physics — original canvas drawings of the gadgets, the turning handle and the test
 * lab they stand in. Parts that move (the trampoline's mat, the spring, the fan's blades, the
 * belt's arrows) are drawn live by ragdollView.ts on top of these.
 *
 * Called by: ragdollView.ts, ragdollIcons.ts
 */
import { disc, filled, roundRect, type Sprite } from './ragdollArt';
import type { GadgetId } from './ragdollThings';

const trampolineFrame: Sprite = {
  w: 150,
  h: 60,
  paint(ctx) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#aab6cc';
    ctx.lineWidth = 5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 54, 0);
      ctx.lineTo(side * 64, 24);
      ctx.moveTo(side * 54, 0);
      ctx.lineTo(side * 38, 24);
      ctx.stroke();
    }
    for (const side of [-1, 1]) {
      roundRect(ctx, side * 56 - 9, -7, 18, 14, 6);
      filled(ctx, '#3f8cff', '#173a75', 1.6);
    }
  },
};

/** The spring pad's foot; the coil and the red plate move, so the view draws them. */
const springBase: Sprite = {
  w: 76,
  h: 40,
  paint(ctx) {
    roundRect(ctx, -30, 9, 60, 9, 4);
    filled(ctx, '#505a72', '#232838', 1.5);
  },
};

/** Drawn pointing right: the guard on the front, the motor behind. */
const fanBody: Sprite = {
  w: 48,
  h: 76,
  paint(ctx) {
    roundRect(ctx, -17, -9, 15, 18, 5);
    filled(ctx, '#5d6a86', '#262d40', 1.5);
    ctx.beginPath();
    ctx.ellipse(5, 0, 12.5, 33, 0, 0, Math.PI * 2);
    filled(ctx, 'rgba(170,215,255,0.16)', '#cfe3ff', 3);
    ctx.beginPath();
    ctx.ellipse(5, 0, 7.5, 21, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(207,227,255,0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  },
};

const magnet: Sprite = {
  w: 62,
  h: 62,
  paint(ctx) {
    // A horseshoe, its ends upwards.
    ctx.beginPath();
    ctx.arc(0, 1, 26, 0, Math.PI);
    ctx.lineTo(-26, -24);
    ctx.lineTo(-11, -24);
    ctx.lineTo(-11, 1);
    ctx.arc(0, 1, 11, Math.PI, 0, true);
    ctx.lineTo(11, -24);
    ctx.lineTo(26, -24);
    ctx.closePath();
    filled(ctx, '#ef4b5b', '#6f1424', 2.2);
    for (const x of [-26, 11]) {
      ctx.beginPath();
      ctx.rect(x, -25, 15, 11);
      filled(ctx, '#e6ebf5', '#6f7a94', 1.5);
    }
    ctx.beginPath();
    ctx.arc(0, 1, 20, 0.25, Math.PI - 0.25);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();
  },
};

const conveyor: Sprite = {
  w: 196,
  h: 26,
  paint(ctx) {
    roundRect(ctx, -95, -10, 190, 20, 10);
    filled(ctx, '#343c52', '#12151f', 1.8);
    for (const x of [-84, -42, 0, 42, 84]) {
      disc(ctx, x, 0, 6.2, '#8e9ab5', '#222839', 1.4);
      disc(ctx, x, 0, 2, '#222839');
    }
  },
};

const ice: Sprite = {
  w: 196,
  h: 22,
  paint(ctx) {
    roundRect(ctx, -95, -7, 190, 14, 4);
    const cold = ctx.createLinearGradient(0, -7, 0, 7);
    cold.addColorStop(0, '#f2fdff');
    cold.addColorStop(0.4, '#a9e8ff');
    cold.addColorStop(1, '#5fbde8');
    filled(ctx, cold, '#2f7fa8', 1.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    for (const x of [-70, -22, 38, 72]) {
      ctx.beginPath();
      ctx.moveTo(x, 3.5);
      ctx.lineTo(x + 9, -4);
      ctx.stroke();
    }
  },
};

/** A circus cannon's striped barrel, pointing right from its pivot. */
const cannonBarrel: Sprite = {
  w: 150,
  h: 52,
  paint(ctx) {
    const outline = (): void => {
      ctx.beginPath();
      ctx.moveTo(-22, -20);
      ctx.lineTo(60, -16);
      ctx.lineTo(60, 16);
      ctx.lineTo(-22, 20);
      ctx.quadraticCurveTo(-36, 0, -22, -20);
      ctx.closePath();
    };
    outline();
    ctx.fillStyle = '#8c5cf6';
    ctx.fill();
    ctx.save();
    outline();
    ctx.clip();
    ctx.fillStyle = '#ffd23f';
    for (const x of [-12, 14, 40]) {
      ctx.beginPath();
      ctx.moveTo(x, -24);
      ctx.lineTo(x + 12, -24);
      ctx.lineTo(x + 4, 24);
      ctx.lineTo(x - 8, 24);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(-40, -15, 110, 7);
    ctx.restore();
    outline();
    ctx.strokeStyle = '#35185f';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    roundRect(ctx, 55, -20, 11, 40, 5);
    filled(ctx, '#ff5d73', '#6f1424', 2);
  },
};

export const cannonStand: Sprite = {
  w: 80,
  h: 80,
  paint(ctx) {
    ctx.beginPath();
    ctx.moveTo(-22, 8);
    ctx.lineTo(22, 8);
    ctx.lineTo(31, 31);
    ctx.lineTo(-31, 31);
    ctx.closePath();
    filled(ctx, '#2f7fd6', '#123a68', 2);
    disc(ctx, 0, 10, 20, '#c47a33', '#5c340c', 2.4);
    ctx.strokeStyle = '#5c340c';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(-Math.cos(a) * 18, 10 - Math.sin(a) * 18);
      ctx.lineTo(Math.cos(a) * 18, 10 + Math.sin(a) * 18);
      ctx.stroke();
    }
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? 10 : 4.4;
      ctx.lineTo(Math.cos(a) * r, 10 + Math.sin(a) * r);
    }
    ctx.closePath();
    filled(ctx, '#ffd23f', '#8a5d0c', 1.4);
  },
};

const plank: Sprite = {
  w: 176,
  h: 20,
  paint(ctx) {
    roundRect(ctx, -85, -7, 170, 14, 3);
    filled(ctx, '#c98a45', '#6e4317', 1.8);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-82, -5, 164, 2.6);
    ctx.strokeStyle = '#8f5a24';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const [x, y, long] of [
      [-66, 1.5, 40],
      [-14, -1, 30],
      [26, 3, 44],
    ]) {
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + long / 2, y - 2.4, x + long, y);
    }
    ctx.stroke();
    for (const x of [-76, 76]) disc(ctx, x, 0, 3.2, '#d9e0ee', '#4c5570', 1.2);
  },
};

const bumper: Sprite = {
  w: 64,
  h: 64,
  paint(ctx) {
    disc(ctx, 0, 0, 28, '#ff5d73', '#6f1424', 2.2);
    disc(ctx, 0, 0, 21, '#fff6e6', '#6f1424', 1.4);
    disc(ctx, 0, 0, 15.5, '#ffcf3f', '#8a5d0c', 1.4);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? 10 : 4.4;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    filled(ctx, '#ffffff', '#8a5d0c', 1.2);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      disc(ctx, Math.cos(a) * 24.5, Math.sin(a) * 24.5, 2, '#fff3b8');
    }
  },
};

const spinner: Sprite = {
  w: 164,
  h: 30,
  paint(ctx) {
    roundRect(ctx, -78, -7, 156, 14, 6);
    filled(ctx, '#4fb8ff', '#123a68', 1.8);
    ctx.save();
    roundRect(ctx, -78, -7, 156, 14, 6);
    ctx.clip();
    ctx.fillStyle = '#f4f8ff';
    for (let x = -72; x < 78; x += 30) {
      ctx.beginPath();
      ctx.moveTo(x, -8);
      ctx.lineTo(x + 13, -8);
      ctx.lineTo(x + 5, 8);
      ctx.lineTo(x - 8, 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    for (const x of [-71, 71]) disc(ctx, x, 0, 4.4, '#ff5d73', '#6f1424', 1.3);
    disc(ctx, 0, 0, 12, '#ffcf3f', '#8a5d0c', 2);
    disc(ctx, 0, 0, 4, '#5c3d0c');
  },
};

const mat: Sprite = {
  w: 178,
  h: 24,
  paint(ctx) {
    roundRect(ctx, -85, -7, 170, 12, 5);
    filled(ctx, '#4f7dff', '#1b2f7a', 1.8);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(-80, -5, 160, 2.4);
    ctx.fillStyle = '#1b2f7a';
    for (const x of [-43, 0, 43]) ctx.fillRect(x - 0.8, -6, 1.6, 10);
  },
};

/** The machine on the floor; the funnel over it is drawn live. */
const tornado: Sprite = {
  w: 84,
  h: 28,
  paint(ctx) {
    roundRect(ctx, -38, -4, 76, 14, 5);
    filled(ctx, '#5d6a86', '#262d40', 1.6);
    ctx.beginPath();
    ctx.ellipse(0, -4, 28, 5, 0, 0, Math.PI * 2);
    filled(ctx, '#bfe9ff', '#262d40', 1.4);
    for (const x of [-30, 30]) disc(ctx, x, 4, 2.6, '#9dff6a');
  },
};

const portal: Sprite = {
  w: 96,
  h: 96,
  paint(ctx) {
    disc(ctx, 0, 0, 40, '#2b1260', '#c59bff', 6);
    ctx.lineCap = 'round';
    ctx.lineWidth = 4;
    ['#ff8fd0', '#7be0ff', '#c59bff'].forEach((color, i) => {
      const from = (i * Math.PI * 2) / 3;
      ctx.beginPath();
      for (let k = 0; k <= 12; k++) ctx.lineTo(Math.cos(from + k * 0.28) * (4 + k * 2.4), Math.sin(from + k * 0.28) * (4 + k * 2.4));
      ctx.strokeStyle = color;
      ctx.stroke();
    });
    disc(ctx, 0, 0, 4, '#ffffff');
  },
};

export const GADGET_SPRITES: Record<GadgetId, Sprite> = {
  plank,
  bumper,
  spinner,
  trampoline: trampolineFrame,
  spring: springBase,
  fan: fanBody,
  magnet,
  conveyor,
  ice,
  cannon: cannonBarrel,
  mat,
  tornado,
  portal,
};

/** The round knob that turns a gadget. */
export const handleSprite: Sprite = {
  w: 30,
  h: 30,
  paint(ctx) {
    disc(ctx, 0, 0, 12, 'rgba(255,255,255,0.94)', '#2a4a78', 2);
    ctx.strokeStyle = '#2a4a78';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 5.6, -0.35 * Math.PI, 1.35 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(1.2, -9);
    ctx.lineTo(5.4, -4.6);
    ctx.lineTo(-0.2, -3);
    ctx.closePath();
    ctx.fillStyle = '#2a4a78';
    ctx.fill();
  },
};

/** The floor is this deep on screen, below the line things stand on. */
export const FLOOR_PX = 16;

/**
 * The crash-test lab, painted to fill a `w` x `h` canvas of screen pixels: a blueprint wall with
 * a grid every half "metre", and a floor edged in warning stripes whose top is at `floorY`.
 */
export function paintRoom(ctx: CanvasRenderingContext2D, w: number, h: number, floorY: number, unit: number): void {
  const wall = ctx.createLinearGradient(0, 0, 0, floorY);
  wall.addColorStop(0, '#13294a');
  wall.addColorStop(1, '#1d4468');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);

  const step = Math.max(18, 50 * unit);
  ctx.lineWidth = 1;
  for (let i = 1; floorY - i * step > 0; i++) {
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(150,205,255,0.16)' : 'rgba(150,205,255,0.07)';
    ctx.beginPath();
    ctx.moveTo(0, Math.round(floorY - i * step) + 0.5);
    ctx.lineTo(w, Math.round(floorY - i * step) + 0.5);
    ctx.stroke();
  }
  const centre = w / 2;
  for (let i = -Math.ceil(centre / step); i <= Math.ceil(centre / step); i++) {
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(150,205,255,0.16)' : 'rgba(150,205,255,0.07)';
    ctx.beginPath();
    ctx.moveTo(Math.round(centre + i * step) + 0.5, 0);
    ctx.lineTo(Math.round(centre + i * step) + 0.5, floorY);
    ctx.stroke();
  }

  const glow = ctx.createRadialGradient(centre, 0, 0, centre, 0, Math.max(w, floorY) * 0.75);
  glow.addColorStop(0, 'rgba(170,220,255,0.16)');
  glow.addColorStop(1, 'rgba(170,220,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, floorY);

  ctx.fillStyle = '#ffcf3f';
  ctx.fillRect(0, floorY, w, h - floorY);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, floorY, w, h - floorY);
  ctx.clip();
  ctx.fillStyle = '#1d2233';
  for (let x = -40; x < w + 40; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + 14, h);
    ctx.lineTo(x + 14 + (h - floorY), floorY);
    ctx.lineTo(x + (h - floorY), floorY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(0, floorY, w, 2);
}
