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

/** One wall, floor to ceiling. */
export function paintWall(id: StoryId): HTMLCanvasElement {
  return paint(SIZE, SIZE, (ctx) => {
    switch (id) {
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
      case 'watching': // a gallery: dark green cloth over wooden panels
        box(ctx, '#2f5143', 0, 0, SIZE, SIZE);
        for (let y = 0; y < 180; y += 32) {
          for (let x = 0; x < SIZE; x += 32) oval(ctx, '#3a6150', x + (y % 64 ? 16 : 0), y + 8, 5, 9);
        }
        box(ctx, '#4b2f1e', 0, 180, SIZE, 76);
        for (let x = 8; x < SIZE; x += 64) {
          box(ctx, '#2d1b10', x, 194, 48, 48);
          box(ctx, '#5b3a26', x + 4, 198, 40, 40);
        }
        box(ctx, '#b08a3e', 0, 176, SIZE, 5);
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

export function paintFloor(id: StoryId): HTMLCanvasElement {
  return paint(SIZE, SIZE, (ctx) => {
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

/** Where the eyes are in a gallery portrait, as fractions of the picture: horrorWorld adds pupils that follow you. */
export const PORTRAIT_EYES = { y: 0.4, apart: 0.105 };
export const PICTURES_EACH = 3;

/** The pictures that hang in each building. */
export function paintPicture(id: StoryId, n: number): HTMLCanvasElement {
  const [w, h] = [192, 240];
  return paint(w, h, (ctx) => {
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
    // Gallery portraits: the whites of the eyes only.
    box(ctx, ['#3b2f2a', '#26323a', '#3a2836'][n]!, 0, 0, w, h);
    oval(ctx, 'rgba(255,220,160,0.12)', w / 2, 100, 80, 100);
    oval(ctx, ['#1f2a22', '#46252b', '#1e2233'][n]!, w / 2, 250, 84, 86);
    box(ctx, '#c4a184', 82, 130, 28, 48);
    oval(ctx, '#e8e0d0', w / 2, 178, 30, 10);
    oval(ctx, '#d2b094', w / 2, 100, 39, 52);
    oval(ctx, ['#2b1c14', '#7f7a72', '#4d2412'][n]!, w / 2, 56, 44, 22);
    if (n === 1) oval(ctx, '#7f7a72', w / 2, 146, 28, 22);
    if (n === 2) for (const side of [-1, 1]) oval(ctx, '#4d2412', w / 2 + side * 42, 104, 13, 54);
    ctx.strokeStyle = '#6b3f30';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 12, 134);
    ctx.lineTo(w / 2 + 12, 134);
    ctx.moveTo(w / 2, 100);
    ctx.lineTo(w / 2 - 5, 119);
    ctx.lineTo(w / 2 + 3, 120);
    ctx.stroke();
    for (const side of [-1, 1]) oval(ctx, '#f7f3e8', w / 2 + side * PORTRAIT_EYES.apart * w, PORTRAIT_EYES.y * h, 12, 8);
  });
}

/** Television snow. `face` draws Static Man's eyes and smile over it. */
export function paintStatic(ctx: Ctx, w: number, h: number, face = false): void {
  const snow = ctx.createImageData(w, h);
  for (let i = 0; i < snow.data.length; i += 4) {
    const grey = 70 + Math.random() * 150;
    snow.data.set([grey * 0.92, grey, grey * 1.05, 255], i);
  }
  ctx.putImageData(snow, 0, 0);
  if (!face) return;
  oval(ctx, '#0a0d14', w * 0.3, h * 0.38, w * 0.09, h * 0.15);
  oval(ctx, '#0a0d14', w * 0.7, h * 0.38, w * 0.09, h * 0.15);
  ctx.strokeStyle = '#0a0d14';
  ctx.lineWidth = h * 0.08;
  ctx.beginPath();
  ctx.moveTo(w * 0.24, h * 0.68);
  ctx.quadraticCurveTo(w * 0.5, h * 0.92, w * 0.76, h * 0.68);
  ctx.stroke();
}

/** The pale face of the man inside the house: pinprick eyes and far too wide a grin. */
export function paintGrin(): HTMLCanvasElement {
  return paint(256, 256, (ctx) => {
    box(ctx, '#cfcabd', 0, 0, 256, 256);
    for (const side of [-1, 1]) {
      const x = 128 + side * 34;
      const socket = ctx.createRadialGradient(x, 104, 6, x, 104, 30);
      socket.addColorStop(0, '#050407');
      socket.addColorStop(0.7, '#15111a');
      socket.addColorStop(1, 'rgba(207,202,189,0)');
      ctx.fillStyle = socket;
      ctx.fillRect(x - 32, 70, 64, 68);
      oval(ctx, '#ffffff', x, 106, 4.5);
    }
    ctx.fillStyle = '#0b080d';
    ctx.beginPath();
    ctx.moveTo(44, 128);
    ctx.quadraticCurveTo(128, 196, 212, 128);
    ctx.quadraticCurveTo(128, 268, 44, 128);
    ctx.fill();
    // Two rows of teeth that follow the curve, with the dark showing between and round them.
    for (let i = -7; i <= 7; i++) {
      const bend = 1 - (i / 8.4) ** 2;
      box(ctx, '#f1ead2', 128 + i * 10 - 4, 134 + bend * 31, 8, bend * 15);
      box(ctx, '#ddd4b6', 128 + i * 10 - 4, 135 + bend * 48, 8, bend * 11);
    }
  });
}

/** An eyeball wrapped round a sphere: the iris sits at the centre of the picture. */
export function paintEye(iris: string): HTMLCanvasElement {
  return paint(512, 256, (ctx) => {
    box(ctx, '#ece8dc', 0, 0, 512, 256);
    ctx.strokeStyle = 'rgba(190,90,80,0.35)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 26; i++) {
      const angle = Math.random() * Math.PI * 2;
      ctx.beginPath();
      for (let r = 118; r > 62; r -= 8) {
        ctx.lineTo(256 + Math.cos(angle) * r + Math.random() * 8, 128 + Math.sin(angle) * r + Math.random() * 8);
      }
      ctx.stroke();
    }
    oval(ctx, '#15120f', 256, 128, 50);
    oval(ctx, iris, 256, 128, 46);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    for (let i = 0; i < 40; i++) {
      const angle = (i / 40) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(angle) * 20, 128 + Math.sin(angle) * 20);
      ctx.lineTo(256 + Math.cos(angle) * 44, 128 + Math.sin(angle) * 44);
      ctx.stroke();
    }
    oval(ctx, '#050506', 256, 128, 21);
    oval(ctx, '#ffffff', 268, 114, 7);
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
