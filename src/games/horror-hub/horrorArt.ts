/**
 * Horror Hub — everything painted on a 2D canvas: walls and floors, the pictures that hang in
 * each building, and the monsters' faces. Nothing here is loaded from a file, and nothing shows
 * blood or an injury: the youngest players are 6.
 *
 * Called by: ./horrorWorld.ts, ./horrorCast.ts
 */
import type { StoryId } from './horrorRules';

type Ctx = CanvasRenderingContext2D;

export function paint(w: number, h: number, draw: (ctx: Ctx) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  draw(ctx);
  return canvas;
}

function box(ctx: Ctx, color: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function oval(ctx: Ctx, color: string, x: number, y: number, rx: number, ry = rx): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Stains and scuffs, so a wall does not look new. */
function grime(ctx: Ctx, size: number, amount: number): void {
  for (let i = 0; i < amount; i++) {
    const [x, y, r] = [Math.random() * size, Math.random() * size, 4 + Math.random() * 26];
    const stain = ctx.createRadialGradient(x, y, 0, x, y, r);
    stain.addColorStop(0, 'rgba(0,0,0,0.22)');
    stain.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = stain;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

const SIZE = 256;

/** The last story's building is `fine` until it is not. */
export type Room = StoryId | 'fine';

/** One wall, floor to ceiling. */
export function paintWall(id: Room): HTMLCanvasElement {
  return paint(SIZE, SIZE, (ctx) => {
    switch (id) {
      case 'fine': // a playroom: blue sky, and clouds that smile a little too much
        box(ctx, '#8fd3f4', 0, 0, SIZE, SIZE);
        ['#ff8fa3', '#ffc46b', '#fff08a', '#9be79a'].forEach((c, i) => box(ctx, c, 0, 196 + i * 9, SIZE, 9));
        box(ctx, '#ffffff', 0, 232, SIZE, 24);
        for (const [x, y] of [[62, 62], [190, 128]] as const) {
          for (const [dx, dy, r] of [[-26, 6, 18], [0, -6, 25], [26, 6, 18], [0, 10, 24]] as const) oval(ctx, '#ffffff', x + dx, y + dy, r);
          for (const side of [-1, 1]) oval(ctx, '#2a3a4a', x + side * 9, y - 4, 3, 4);
          ctx.strokeStyle = '#2a3a4a';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(x, y + 3, 11, 0.15, Math.PI - 0.15);
          ctx.stroke();
        }
        return;
      case 'static': // a shop: teal paint over cream tiles
        box(ctx, '#3f7f86', 0, 0, SIZE, SIZE);
        box(ctx, '#d3c7a4', 0, 150, SIZE, 106);
        for (let y = 150; y < SIZE; y += 26) box(ctx, '#8d8468', 0, y, SIZE, 2);
        for (let x = 0; x < SIZE; x += 32) box(ctx, '#8d8468', x, 150, 2, 106);
        box(ctx, '#e0633f', 0, 140, SIZE, 10);
        break;
      case 'inside': // a house: striped wallpaper with flowers, and a skirting board
        box(ctx, '#6d5a72', 0, 0, SIZE, SIZE);
        for (let x = 0; x < SIZE; x += 32) box(ctx, '#7d6982', x, 0, 14, SIZE);
        for (let y = 16; y < 220; y += 40) {
          for (let x = 23; x < SIZE; x += 64) {
            const at = x + ((y - 16) % 80 ? 32 : 0);
            for (let p = 0; p < 5; p++) oval(ctx, '#b996a6', at + Math.cos(p * 1.257) * 5, y + Math.sin(p * 1.257) * 5, 3.4);
            oval(ctx, '#d9c27c', at, y, 2.6);
          }
        }
        box(ctx, '#3c2a22', 0, 228, SIZE, 28);
        box(ctx, '#5b4234', 0, 226, SIZE, 4);
        break;
      case 'watching': // a party room: circus stripes over a red rail, with bunting along the top
        for (let x = 0; x < SIZE; x += 64) {
          box(ctx, '#c9b78c', x, 0, 32, SIZE);
          box(ctx, '#8f2f3a', x + 32, 0, 32, SIZE);
        }
        box(ctx, '#3d2230', 0, 186, SIZE, 70);
        box(ctx, '#d9a441', 0, 182, SIZE, 6);
        ['#e8504a', '#f2c14e', '#4f9fd8', '#6fbf73'].forEach((c, i) => {
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.moveTo(i * 64 + 6, 14);
          ctx.lineTo(i * 64 + 58, 14);
          ctx.lineTo(i * 64 + 32, 54);
          ctx.fill();
        });
        box(ctx, '#2a1a1a', 0, 11, SIZE, 3);
        break;
      case 'unknown': // a factory: rusty plates with rivets
        box(ctx, '#5a5652', 0, 0, SIZE, SIZE);
        for (let y = 0; y < SIZE; y += 128) {
          for (let x = 0; x < SIZE; x += 128) {
            box(ctx, '#2b2826', x, y, 128, 3);
            box(ctx, '#2b2826', x, y, 3, 128);
            for (const [rx, ry] of [[12, 12], [116, 12], [12, 116], [116, 116]] as const) oval(ctx, '#8b857d', x + rx, y + ry, 4);
          }
        }
        for (let i = 0; i < 14; i++) {
          const x = Math.random() * SIZE;
          box(ctx, 'rgba(150,70,25,0.35)', x, Math.random() * 120, 3 + Math.random() * 10, 60 + Math.random() * 80);
        }
        for (let x = -20; x < SIZE; x += 32) {
          ctx.fillStyle = '#c79a1e';
          ctx.beginPath();
          ctx.moveTo(x, SIZE);
          ctx.lineTo(x + 16, SIZE);
          ctx.lineTo(x + 32, 236);
          ctx.lineTo(x + 16, 236);
          ctx.fill();
        }
    }
    grime(ctx, SIZE, id === 'static' ? 10 : 30);
  });
}

export function paintFloor(id: Room): HTMLCanvasElement {
  return paint(SIZE, SIZE, (ctx) => {
    if (id === 'fine') {
      for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) box(ctx, ['#ffe3a8', '#ffd0dc', '#d4f0c0', '#cfe6ff'][y * 2 + x]!, x * 128, y * 128, 128, 128);
      return;
    }
    if (id === 'static') {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) box(ctx, (x + y) % 2 ? '#5d6670' : '#a9b1b5', x * 64, y * 64, 64, 64);
    } else if (id === 'unknown') {
      box(ctx, '#45423f', 0, 0, SIZE, SIZE);
      for (let y = 0; y < SIZE; y += 16) for (let x = 0; x < SIZE; x += 16) box(ctx, '#57534e', x + (y % 32 ? 8 : 0), y + 5, 9, 3);
    } else {
      const [light, dark] = id === 'inside' ? ['#6b4a34', '#4c3323'] : ['#7a3a34', '#5d2926'];
      box(ctx, dark, 0, 0, SIZE, SIZE);
      for (let y = 0; y < 8; y++) box(ctx, light, 0, y * 32 + 2, SIZE, 28);
      for (let y = 0; y < 8; y++) box(ctx, dark, (y * 97) % SIZE, y * 32, 3, 32);
    }
    grime(ctx, SIZE, 24);
  });
}

/** Four shapes with a colour each, so the levers can be told apart without the colours. */
export const SYMBOLS = ['#ff5a4f', '#55a8ff', '#ffd23f', '#5ee08a'] as const;

function points(ctx: Ctx, count: number, at: (i: number) => readonly [number, number]): void {
  ctx.beginPath();
  for (let i = 0; i < count; i++) ctx.lineTo(...at(i));
  ctx.fill();
}

/** Lever `kind`'s shape: a star, a moon, a square or a triangle. */
export function paintSymbol(ctx: Ctx, kind: number, x: number, y: number, r: number): void {
  ctx.fillStyle = SYMBOLS[kind]!;
  if (kind === 0) {
    points(ctx, 10, (i) => {
      const [a, far] = [(i * Math.PI) / 5 - Math.PI / 2, i % 2 ? r * 0.45 : r];
      return [x + Math.cos(a) * far, y + Math.sin(a) * far];
    });
  } else if (kind === 1) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0.9, Math.PI * 2 - 0.9);
    ctx.quadraticCurveTo(x - r * 0.45, y, x + Math.cos(0.9) * r, y + Math.sin(0.9) * r);
    ctx.fill();
  } else if (kind === 2) ctx.fillRect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
  else points(ctx, 3, (i) => [x + Math.cos((i * Math.PI * 2) / 3 - Math.PI / 2) * r, y + r * 0.2 + Math.sin((i * Math.PI * 2) / 3 - Math.PI / 2) * r]);
}

/** The sign over a lever. */
export function paintSign(kind: number): HTMLCanvasElement {
  return paint(96, 96, (ctx) => {
    box(ctx, '#17141c', 0, 0, 96, 96);
    paintSymbol(ctx, kind, 48, 48, 34);
  });
}

/** Where the eyes are in a clown poster, as fractions of the picture: horrorWorld adds pupils that follow you. */
export const POSTER_EYES = { y: 0.4, apart: 0.12 };
export const PICTURES_EACH = 3;

/** The pictures that hang in each building. `order` is the levers', for the poster at the party that gives it away. */
export function paintPicture(id: Room, n: number, order: readonly number[]): HTMLCanvasElement {
  const [w, h] = [192, 240];
  return paint(w, h, (ctx) => {
    if (id === 'fine') {
      box(ctx, ['#fff3b0', '#ffd6e4', '#d8f3dc'][n]!, 0, 0, w, h);
      for (let i = 0; i < 12; i++) {
        ctx.save();
        ctx.translate(w / 2, 116);
        ctx.rotate((i * Math.PI) / 6);
        box(ctx, '#ffb703', 62, -6, 24, 12);
        ctx.restore();
      }
      oval(ctx, '#ffd23f', w / 2, 116, 56);
      for (const side of [-1, 1]) oval(ctx, '#2b2b2b', w / 2 + side * 20, 104, 6, 9);
      ctx.strokeStyle = '#2b2b2b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(w / 2, 118, 32, 0.1, Math.PI - 0.1);
      ctx.stroke();
      return;
    }
    if (id === 'static') {
      // Posters of happy televisions.
      const [back, set] = [['#f2b134', '#cf3f4f'], ['#4fb3bf', '#f2e8c9'], ['#ef7b45', '#355c7d']][n]!;
      box(ctx, back!, 0, 0, w, h);
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.beginPath();
        ctx.moveTo(w / 2, h / 2);
        ctx.arc(w / 2, h / 2, 220, (i * Math.PI) / 6, ((i + 0.5) * Math.PI) / 6);
        ctx.fill();
      }
      box(ctx, set!, 36, 80, 120, 96);
      box(ctx, '#1c2430', 46, 90, 100, 70);
      ['#fff', '#ff0', '#0ff', '#0f0', '#f0f', '#f00', '#00f'].forEach((c, i) => box(ctx, c, 48 + i * 13.7, 92, 13.7, 66));
      ctx.strokeStyle = '#1c2430';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(60, 40);
      ctx.lineTo(96, 80);
      ctx.lineTo(132, 40);
      ctx.stroke();
      return;
    }
    if (id === 'unknown') {
      // Blueprints of the other monsters: this is where they are made.
      box(ctx, '#173a66', 0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      for (let i = 0; i < 260; i += 16) ctx.strokeRect(-1, i, w + 2, 16);
      for (let i = 0; i < 200; i += 16) ctx.strokeRect(i, -1, 16, h + 2);
      ctx.strokeStyle = '#dcecff';
      ctx.lineWidth = 3;
      const line = (...points: number[]): void => {
        ctx.beginPath();
        for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!);
        ctx.stroke();
      };
      line(70, 200, 82, 140, 78, 96, 114, 96, 110, 140, 122, 200);
      line(78, 100, 52, 160);
      line(114, 100, 140, 160);
      if (n === 0) {
        ctx.strokeRect(68, 48, 56, 44);
        line(84, 28, 96, 48, 108, 28);
      } else if (n === 1) {
        ctx.strokeRect(80, 30, 32, 26);
        line(62, 56, 130, 56);
        ctx.strokeRect(80, 56, 32, 36);
      } else {
        for (const r of [28, 13, 5]) {
          ctx.beginPath();
          ctx.arc(96, 64, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      line(150, 30, 126, 58);
      line(150, 30, 178, 30);
      return;
    }
    if (id === 'inside') {
      // Family photographs. He is standing at the back of every one.
      box(ctx, ['#8d7a5c', '#6f7d86', '#87705f'][n]!, 0, 0, w, h);
      box(ctx, 'rgba(30,22,16,0.45)', 0, 170, w, 70);
      const him = [150, 40, 96][n]!;
      oval(ctx, '#120f14', him, 92, 17, 21);
      box(ctx, '#120f14', him - 28, 72, 56, 6);
      box(ctx, '#120f14', him - 16, 46, 32, 28);
      box(ctx, '#120f14', him - 25, 110, 50, 120);
      oval(ctx, '#fff', him - 6, 92, 2.4);
      oval(ctx, '#fff', him + 6, 92, 2.4);
      const people = n === 2 ? [40, 152] : n === 1 ? [92, 150] : [40, 96];
      people.forEach((x, i) => {
        const top = 120 + i * 22;
        oval(ctx, ['#7a3f3f', '#3f5a7a'][i]!, x, top + 90, 32, 66);
        oval(ctx, '#d9b594', x, top, 19, 23);
        oval(ctx, '#3b281c', x, top - 14, 21, 13);
        oval(ctx, '#2a1a12', x - 7, top + 1, 2.2);
        oval(ctx, '#2a1a12', x + 7, top + 1, 2.2);
      });
      return;
    }
    if (n === 0) {
      // The way out: the levers, in order.
      box(ctx, '#efe2bd', 0, 0, w, h);
      ctx.strokeStyle = '#6b3b2a';
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.font = '900 40px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      order.forEach((kind, i) => {
        const y = 42 + i * 52;
        ctx.fillStyle = '#2a1a1a';
        ctx.fillText(String(i + 1), 54, y + 2);
        box(ctx, '#2a1a1a', 92, y - 24, 64, 48);
        paintSymbol(ctx, kind, 124, y, 19);
      });
      return;
    }
    // The clown, on every poster. The whites of the eyes only.
    box(ctx, n === 1 ? '#24455c' : '#5c2440', 0, 0, w, h);
    for (let i = 0; i < 12; i += 2) {
      ctx.fillStyle = 'rgba(255,220,150,0.14)';
      points(ctx, 3, (k) => (k ? [w / 2 + Math.cos(((i + k) * Math.PI) / 6) * 220, 110 + Math.sin(((i + k) * Math.PI) / 6) * 220] : [w / 2, 110]));
    }
    for (const side of [-1, 1]) for (let i = 0; i < 6; i++) oval(ctx, '#8a2a18', w / 2 + side * (52 + Math.sin(i * 2) * 10), 60 + i * 11, 17);
    oval(ctx, '#d9d2c4', w / 2, 104, 52, 64);
    for (const side of [-1, 1]) {
      const x = w / 2 + side * POSTER_EYES.apart * w;
      oval(ctx, '#1b2c4a', x, POSTER_EYES.y * h, 14, 31);
      oval(ctx, '#f7f3e8', x, POSTER_EYES.y * h, 11, 9);
    }
    ctx.fillStyle = '#9c1f1f';
    ctx.beginPath();
    ctx.moveTo(w / 2 - 44, 116);
    ctx.quadraticCurveTo(w / 2, 158, w / 2 + 44, 116);
    ctx.quadraticCurveTo(w / 2, 188, w / 2 - 44, 116);
    ctx.fill();
    for (let i = -4; i <= 4; i++) box(ctx, '#e6dcb8', w / 2 + i * 8 - 3, 138 - i * i * 0.9, 6, 12);
    oval(ctx, '#c22a2a', w / 2, 114, 11);
    oval(ctx, '#e9dfc6', w / 2, 226, 60, 26);
  });
}

/** Loose grain to lay over a picture, made once and moved about. */
let grain: HTMLCanvasElement | null = null;

function snowOver(ctx: Ctx, w: number, h: number, strength: number): void {
  grain ??= paint(128, 128, (g) => {
    const dots = g.createImageData(128, 128);
    for (let i = 0; i < dots.data.length; i += 4) {
      const grey = Math.random() * 235;
      dots.data.set([grey * 0.9, grey, grey * 1.05, 255], i);
    }
    g.putImageData(dots, 0, 0);
  });
  ctx.globalAlpha = strength;
  for (let y = -Math.random() * 128; y < h; y += 128) for (let x = -Math.random() * 128; x < w; x += 128) ctx.drawImage(grain, x, y);
  ctx.globalAlpha = 1;
}

/** Television snow, and nothing else. */
export function paintStatic(ctx: Ctx, w: number, h: number): void {
  box(ctx, '#20262c', 0, 0, w, h);
  snowOver(ctx, w, h, 0.75);
}

/** The face looking out of a screen. `rage` 0..1 takes it from a thin wide smile to a scream. */
export function paintSignal(ctx: Ctx, w: number, h: number, rage: number): void {
  box(ctx, '#030609', 0, 0, w, h);
  const cx = w * (0.5 + (Math.random() - 0.5) * 0.02);
  const skin = ctx.createRadialGradient(cx, h * 0.4, h * 0.08, cx, h * 0.52, h * 0.66);
  skin.addColorStop(0, '#c9d8e0');
  skin.addColorStop(0.5, '#7d909b');
  skin.addColorStop(0.85, '#222d35');
  skin.addColorStop(1, 'rgba(3,6,9,0)');
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, w, h);

  for (const side of [-1, 1]) {
    // Hollow eyes that sag at the outside, each with a pinprick of light a long way in.
    const [x, y] = [cx + side * w * 0.17, h * (0.35 - rage * 0.03)];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(side * 0.35);
    const hollow = ctx.createRadialGradient(0, 0, h * 0.08, 0, 0, h * 0.24);
    hollow.addColorStop(0, '#000');
    hollow.addColorStop(0.62, 'rgba(0,0,0,0.94)');
    hollow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hollow;
    ctx.scale(0.8, 1);
    ctx.fillRect(-h * 0.3, -h * 0.3, h * 0.6, h * 0.6);
    ctx.restore();
    oval(ctx, 'rgba(255,255,255,0.35)', x, y + h * 0.02, h * 0.035);
    oval(ctx, '#fff', x, y + h * 0.02, h * 0.018);
    // Sunken cheeks.
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = h * 0.03;
    ctx.beginPath();
    ctx.moveTo(cx + side * w * 0.27, h * 0.5);
    ctx.quadraticCurveTo(cx + side * w * 0.19, h * 0.66, cx + side * w * 0.22, h * 0.86);
    ctx.stroke();
  }

  const [wide, tall, y] = [w * (0.27 - rage * 0.11), h * (0.05 + rage * 0.21), h * (0.74 - rage * 0.03)];
  const lift = h * 0.1 * (1 - rage);
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.moveTo(cx - wide, y - lift);
  ctx.bezierCurveTo(cx - wide * 0.7, y - tall * 1.3, cx + wide * 0.7, y - tall * 1.3, cx + wide, y - lift);
  ctx.bezierCurveTo(cx + wide * 0.9, y + tall * 1.5, cx - wide * 0.9, y + tall * 1.5, cx - wide, y - lift);
  ctx.fill();
  for (let i = -6; i <= 6; i++) {
    const k = i / 7;
    const bow = 1 - k * k;
    const x = cx + k * wide;
    const long = h * 0.045 * (0.7 + Math.abs(Math.sin(i * 5)) * 0.6);
    ctx.fillStyle = 'rgba(205,215,212,0.9)';
    ctx.fillRect(x - w * 0.009, y - lift * k * k - tall * 0.95 * bow, w * 0.016, long);
    ctx.fillRect(x - w * 0.009, y - lift * k * k + tall * 1.08 * bow - long, w * 0.016, long);
  }

  // The picture tears sideways, more the closer he is, and dark lines run through it.
  for (let i = 0; i < 3; i++) {
    const [top, deep] = [Math.random() * h, h * (0.03 + Math.random() * 0.1)];
    ctx.drawImage(ctx.canvas, 0, top, w, deep, (Math.random() - 0.5) * w * (0.05 + rage * 0.16), top, w, deep);
  }
  snowOver(ctx, w, h, 0.2);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  for (let row = 0; row < h; row += 3) ctx.fillRect(0, row, w, 1);
}

/** Skin and old cloth in greys: blotches, pores and creases. It is both the colour (tinted) and the bumps. */
export function paintHide(): HTMLCanvasElement {
  return paint(SIZE, SIZE, (ctx) => {
    box(ctx, '#bdbdbd', 0, 0, SIZE, SIZE);
    for (let i = 0; i < 700; i++) {
      const r = 2 + Math.random() ** 3 * 26;
      oval(ctx, Math.random() < 0.62 ? 'rgba(20,16,20,0.09)' : 'rgba(255,255,255,0.08)', Math.random() * SIZE, Math.random() * SIZE, r, r * (0.4 + Math.random()));
    }
    for (let i = 0; i < 130; i++) {
      let [x, y, turn] = [Math.random() * SIZE, Math.random() * SIZE, Math.random() * Math.PI * 2];
      ctx.strokeStyle = `rgba(0,0,0,${0.15 + Math.random() * 0.35})`;
      ctx.lineWidth = 0.5 + Math.random() * 1.6;
      ctx.beginPath();
      for (let k = 0; k < 9; k++) {
        ctx.lineTo(x, y);
        turn += (Math.random() - 0.5) * 0.9;
        x += Math.cos(turn) * 7;
        y += Math.sin(turn) * 7;
      }
      ctx.stroke();
    }
  });
}

/** The clown's costume: diamonds that were bright once. */
export function paintCostume(): HTMLCanvasElement {
  return paint(SIZE, SIZE, (ctx) => {
    box(ctx, '#b7a77f', 0, 0, SIZE, SIZE);
    ctx.fillStyle = '#6e1a24';
    for (let y = 0; y <= SIZE; y += 128) {
      for (let x = 0; x <= SIZE; x += 64) points(ctx, 4, (i) => [x + [0, 32, 0, -32][i]!, y + [-64, 0, 64, 0][i]!]);
    }
    grime(ctx, SIZE, 60);
  });
}

/** What is left of a guest: a red balloon with their face on it. */
export function paintBalloon(): HTMLCanvasElement {
  return paint(256, 128, (ctx) => {
    box(ctx, '#b3161c', 0, 0, 256, 128);
    ctx.strokeStyle = '#1a0506';
    ctx.lineWidth = 4;
    for (const side of [-1, 1]) {
      oval(ctx, '#f4e9dc', 128 + side * 15, 52, 8, 10);
      oval(ctx, '#1a0506', 128 + side * 15, 54, 3);
    }
    oval(ctx, '#1a0506', 128, 82, 9, 13);
  });
}

/** An eyeball wrapped round a sphere: the iris sits at the centre of the picture. `pupil` is out of 60. */
export function paintEye(iris: string, pupil: number): HTMLCanvasElement {
  return paint(512, 256, (ctx) => {
    box(ctx, '#c9bfa4', 0, 0, 512, 256);
    const sore = ctx.createRadialGradient(256, 128, 60, 256, 128, 150);
    sore.addColorStop(0, 'rgba(120,40,30,0)');
    sore.addColorStop(1, 'rgba(110,30,26,0.75)');
    ctx.fillStyle = sore;
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 70; i++) {
      let angle = Math.random() * Math.PI * 2;
      ctx.strokeStyle = `rgba(120,24,20,${0.25 + Math.random() * 0.5})`;
      ctx.lineWidth = 0.6 + Math.random() * 1.8;
      ctx.beginPath();
      for (let r = 135; r > 62 + Math.random() * 30; r -= 6) {
        angle += (Math.random() - 0.5) * 0.12;
        ctx.lineTo(256 + Math.cos(angle) * r, 128 + Math.sin(angle) * r);
      }
      ctx.stroke();
    }
    oval(ctx, 'rgba(10,6,4,0.55)', 256, 128, 66);
    oval(ctx, '#0d0906', 256, 128, 61);
    oval(ctx, iris, 256, 128, 55);
    for (let i = 0; i < 150; i++) {
      const angle = Math.random() * Math.PI * 2;
      const [from, to] = [10 + Math.random() * 16, 34 + Math.random() * 22];
      ctx.strokeStyle = Math.random() < 0.6 ? 'rgba(0,0,0,0.4)' : 'rgba(255,240,190,0.28)';
      ctx.lineWidth = 0.7 + Math.random();
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(angle) * from, 128 + Math.sin(angle) * from);
      ctx.lineTo(256 + Math.cos(angle) * to, 128 + Math.sin(angle) * to);
      ctx.stroke();
    }
    oval(ctx, '#000', 256, 128, pupil);
  });
}

/** A soft round glow, white: tint it with a material colour. */
export function paintGlow(): HTMLCanvasElement {
  return paint(64, 64, (ctx) => {
    const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 64, 64);
  });
}

/** A window at night, whole or with only the edges of the glass left in it. */
export function paintWindow(broken: boolean): HTMLCanvasElement {
  const size = 256;
  return paint(size, size, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, size);
    sky.addColorStop(0, broken ? '#16305c' : '#0d1a33');
    sky.addColorStop(1, broken ? '#4a72a8' : '#1c3154');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = broken ? '#f2f6ff' : '#c9d6ea';
    ctx.beginPath();
    ctx.arc(182, 72, 24, 0, Math.PI * 2);
    ctx.fill();
    // Bare trees.
    ctx.strokeStyle = '#04070d';
    const branch = (x: number, y: number, turn: number, long: number): void => {
      if (long < 7) return;
      const [tx, ty] = [x + Math.sin(turn) * long, y - Math.cos(turn) * long];
      ctx.lineWidth = long / 6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      branch(tx, ty, turn - 0.5, long * 0.68);
      branch(tx, ty, turn + 0.42, long * 0.72);
    };
    branch(66, size, 0.08, 76);
    branch(216, size, -0.1, 50);

    const bar = '#22160f';
    if (broken) {
      ctx.strokeStyle = 'rgba(235,245,255,0.9)';
      ctx.fillStyle = 'rgba(190,220,255,0.5)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 28; i++) {
        // Teeth of glass all the way round, pointing in.
        const [side, along, deep] = [i % 4, 14 + Math.floor(i / 4) * 34, 20 + ((i * 37) % 5) * 13];
        ctx.save();
        ctx.translate(size / 2, size / 2);
        ctx.rotate((side * Math.PI) / 2);
        ctx.translate(-size / 2, -size / 2);
        ctx.beginPath();
        ctx.moveTo(along, 0);
        ctx.lineTo(along + 36, 0);
        ctx.lineTo(along + ((i * 13) % 34), 12 + deep);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = bar;
      ctx.fillRect(size / 2 - 5, 0, 10, 58);
      ctx.fillRect(0, size / 2 - 5, 44, 10);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.beginPath();
      ctx.moveTo(30, 230);
      ctx.lineTo(150, 20);
      ctx.lineTo(196, 20);
      ctx.lineTo(76, 230);
      ctx.fill();
      ctx.fillStyle = bar;
      ctx.fillRect(size / 2 - 5, 0, 10, size);
      ctx.fillRect(0, size / 2 - 5, size, 10);
    }
    ctx.strokeStyle = '#3a261a';
    ctx.lineWidth = 26;
    ctx.strokeRect(0, 0, size, size);
  });
}

/** The moon on the floor, through the four panes. */
export function paintMoonlight(): HTMLCanvasElement {
  return paint(64, 128, (ctx) => {
    for (const [x, y] of [[4, 6], [35, 6], [4, 66], [35, 66]] as const) {
      const pane = ctx.createLinearGradient(0, 128, 0, 0);
      pane.addColorStop(0, 'rgba(150,190,255,0)');
      pane.addColorStop(1, 'rgba(150,190,255,0.75)');
      ctx.fillStyle = pane;
      ctx.fillRect(x, y, 25, 54);
    }
  });
}
