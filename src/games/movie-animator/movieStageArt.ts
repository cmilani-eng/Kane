/**
 * Movie Animator — the backdrops, painted on a 2D canvas so each scene has a real gradient sky,
 * layered distance and a lit ground rather than two flat bands. One picture per scene and size,
 * turned into a texture by movieTextures.ts and shown behind the cast.
 *
 * Called by: MovieAnimatorScene.ts, movieExport.ts, movieWorld3d.ts
 */
import type { SceneId } from './movieRules';

/** Where the ground starts, as a fraction of the stage height. */
export const HORIZON = 0.72;

interface Palette {
  readonly skyTop: string;
  readonly skyBottom: string;
  readonly ground: string;
  readonly groundFar: string;
  readonly light: string;
}

const PALETTES: Record<SceneId, Palette> = {
  park: { skyTop: '#2f8ed6', skyBottom: '#bfe8ff', ground: '#39a05f', groundFar: '#56c07c', light: '#fff0b8' },
  city: { skyTop: '#1b2452', skyBottom: '#7d6aa8', ground: '#3b4555', groundFar: '#596579', light: '#ffd27a' },
  beach: { skyTop: '#2fa8e0', skyBottom: '#ffe3bd', ground: '#e6c88b', groundFar: '#f3dcae', light: '#ffc46b' },
  studio: { skyTop: '#141a36', skyBottom: '#34305e', ground: '#1d2738', groundFar: '#2b3850', light: '#7be0ff' },
  castle: { skyTop: '#1f1a4a', skyBottom: '#8a6fb8', ground: '#5d4f3e', groundFar: '#7a6a52', light: '#ffd9a8' },
  space: { skyTop: '#05071a', skyBottom: '#2a1f5c', ground: '#7d8198', groundFar: '#a3a7bb', light: '#fff4c2' },
  snow: { skyTop: '#5fa6e6', skyBottom: '#e3f3ff', ground: '#e6eefb', groundFar: '#ffffff', light: '#fffbe0' },
  sea: { skyTop: '#0a4f8f', skyBottom: '#2fb4d6', ground: '#c9ad75', groundFar: '#e3cd98', light: '#d8fbff' },
};

function roundedClip(ctx: CanvasRenderingContext2D, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, r);
  ctx.clip();
}

function sun(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
  glow.addColorStop(0, color);
  glow.addColorStop(0.18, color);
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function cloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, alpha: number): void {
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  for (const [dx, dy, r] of [
    [-s, 0, s * 0.62],
    [0, -s * 0.3, s * 0.82],
    [s, 0, s * 0.56],
  ]) {
    ctx.beginPath();
    ctx.arc(x + dx!, y + dy!, r!, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillRect(x - s * 1.1, y - s * 0.1, s * 2.2, s * 0.6);
}

/** A deterministic scatter: the same "random" number for the same index, so a scene never shimmers. */
function scatter(i: number, salt = 0): number {
  const n = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** A rolling ridge right across the picture, filled down to the horizon. */
function ridge(ctx: CanvasRenderingContext2D, w: number, base: number, height: number, color: string, seed: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, base);
  for (let x = 0; x <= w + 16; x += 16) {
    const u = x / w;
    const lift = 0.55 + 0.3 * Math.sin(u * 5.1 + seed) + 0.15 * Math.sin(u * 11.3 + seed * 2.7);
    ctx.lineTo(x, base - height * lift);
  }
  ctx.lineTo(w, base);
  ctx.closePath();
  ctx.fill();
}

function bird(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, s * 0.18);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - s, y - s * 0.25);
  ctx.quadraticCurveTo(x - s * 0.5, y - s * 0.7, x, y);
  ctx.quadraticCurveTo(x + s * 0.5, y - s * 0.7, x + s, y - s * 0.25);
  ctx.stroke();
}

function roundTree(ctx: CanvasRenderingContext2D, x: number, base: number, th: number, leaf: string, lit: string): void {
  ctx.fillStyle = '#5a3d28';
  ctx.fillRect(x - th * 0.07, base - th * 0.55, th * 0.14, th * 0.55);
  disc(ctx, x, base - th * 0.72, th * 0.4, leaf);
  disc(ctx, x - th * 0.26, base - th * 0.55, th * 0.27, leaf);
  disc(ctx, x + th * 0.26, base - th * 0.55, th * 0.27, leaf);
  disc(ctx, x - th * 0.1, base - th * 0.84, th * 0.2, lit);
}

function parkScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const y = h * HORIZON;
  const sunX = w * 0.82;
  const sunY = h * 0.2;
  // Soft rays fanning out behind the sun.
  ctx.save();
  ctx.translate(sunX, sunY);
  ctx.fillStyle = 'rgba(255,244,190,0.13)';
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(h * 0.5, -h * 0.045);
    ctx.lineTo(h * 0.5, h * 0.045);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  sun(ctx, sunX, sunY, Math.max(16, h * 0.055), p.light);
  cloud(ctx, w * 0.2, h * 0.19, Math.max(12, h * 0.04), 0.9);
  cloud(ctx, w * 0.52, h * 0.11, Math.max(9, h * 0.028), 0.7);
  cloud(ctx, w * 0.66, h * 0.3, Math.max(8, h * 0.022), 0.55);
  bird(ctx, w * 0.36, h * 0.24, h * 0.016, 'rgba(30,60,90,0.6)');
  bird(ctx, w * 0.4, h * 0.2, h * 0.012, 'rgba(30,60,90,0.5)');

  ridge(ctx, w, y, h * 0.24, '#8fd0c0', 1.3);
  ridge(ctx, w, y, h * 0.17, '#63b985', 4.1);
  ridge(ctx, w, y, h * 0.1, '#4aa56a', 7.7);

  // A kite on a long string, for a bit of life in the sky.
  const kx = w * 0.1;
  const ky = h * 0.34;
  const ks = h * 0.035;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(kx, ky + ks);
  ctx.quadraticCurveTo(kx + w * 0.05, y - h * 0.12, kx + w * 0.03, y - h * 0.02);
  ctx.stroke();
  for (const [color, a, b] of [
    ['#ff5d73', -1, -1],
    ['#ffd23f', 1, -1],
    ['#3aa0ff', -1, 1],
    ['#35d07f', 1, 1],
  ] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(kx, ky);
    ctx.lineTo(kx + a * ks * 0.7, ky);
    ctx.lineTo(kx, ky + b * ks * (b < 0 ? 0.9 : 1.2));
    ctx.closePath();
    ctx.fill();
  }

  // A tree line, then a white picket fence along the edge of the lawn.
  for (let i = 0; i < 9; i++) {
    const tx = w * (0.04 + i * 0.118 + (scatter(i, 1) - 0.5) * 0.03);
    const th = h * (0.13 + scatter(i, 2) * 0.07);
    roundTree(ctx, tx, y + 1, th, i % 2 ? '#2f8a52' : '#27784a', i % 2 ? '#56b877' : '#479f69');
  }
  const post = Math.max(5, h * 0.016);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(0, y - post * 2.1, w, post * 0.4);
  ctx.fillRect(0, y - post * 1.1, w, post * 0.4);
  for (let x = post; x < w; x += post * 1.9) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - post * 2.6);
    ctx.lineTo(x + post * 0.4, y - post * 3.1);
    ctx.lineTo(x + post * 0.8, y - post * 2.6);
    ctx.lineTo(x + post * 0.8, y);
    ctx.closePath();
    ctx.fill();
  }
}

function cityScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const y = h * HORIZON;
  // A sunset band low in the sky, behind the towers.
  const dusk = ctx.createLinearGradient(0, y - h * 0.4, 0, y);
  dusk.addColorStop(0, 'rgba(255,120,150,0)');
  dusk.addColorStop(0.6, 'rgba(255,128,140,0.5)');
  dusk.addColorStop(1, 'rgba(255,196,110,0.85)');
  ctx.fillStyle = dusk;
  ctx.fillRect(0, y - h * 0.4, w, h * 0.4);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.25 + scatter(i, 3) * 0.5})`;
    const r = 1 + scatter(i, 4) * 1.4;
    ctx.fillRect(scatter(i, 5) * w, scatter(i, 6) * h * 0.3, r, r);
  }
  sun(ctx, w * 0.17, h * 0.2, Math.max(14, h * 0.045), '#fff3cf');
  disc(ctx, w * 0.17 + h * 0.022, h * 0.2 - h * 0.012, Math.max(12, h * 0.04), '#3a4f7c');
  cloud(ctx, w * 0.6, h * 0.16, Math.max(10, h * 0.03), 0.16);

  // Far towers as a hazy silhouette.
  for (let i = 0; i < 16; i++) {
    const bw = w / 15;
    const bh = h * (0.16 + scatter(i, 7) * 0.2);
    ctx.fillStyle = 'rgba(96,84,140,0.75)';
    ctx.fillRect(i * bw - bw * 0.3, y - bh, bw * 0.86, bh);
  }
  // Near towers: each its own colour, roof and lit windows.
  const walls = ['#27314f', '#322a55', '#1f3a52', '#3a2a4a', '#243a5e'];
  const lights = ['rgba(255,214,102,0.95)', 'rgba(123,224,255,0.9)', 'rgba(255,150,190,0.9)'];
  const count = 9;
  const unit = Math.max(3, h * 0.012);
  for (let i = 0; i < count; i++) {
    const bw = (w / count) * 0.84;
    const bx = (i * w) / count + (w / count) * 0.08;
    const bh = h * (0.17 + scatter(i, 8) * 0.24);
    const top = y - bh;
    ctx.fillStyle = walls[i % walls.length]!;
    ctx.fillRect(bx, top, bw, bh);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(bx, top, bw * 0.12, bh);
    const kind = i % 4;
    if (kind === 0) {
      // A mast with a red light.
      ctx.fillStyle = '#1a2238';
      ctx.fillRect(bx + bw * 0.5 - 1, top - h * 0.07, 2, h * 0.07);
      disc(ctx, bx + bw * 0.5, top - h * 0.07, Math.max(2, h * 0.006), '#ff5d73');
    } else if (kind === 1) {
      // A water tank on legs.
      ctx.fillStyle = '#1a2238';
      ctx.fillRect(bx + bw * 0.24, top - h * 0.045, bw * 0.3, h * 0.03);
      ctx.fillRect(bx + bw * 0.27, top - h * 0.016, 2, h * 0.016);
      ctx.fillRect(bx + bw * 0.5, top - h * 0.016, 2, h * 0.016);
    } else if (kind === 2) {
      // A stepped crown.
      ctx.fillStyle = walls[i % walls.length]!;
      ctx.fillRect(bx + bw * 0.2, top - h * 0.03, bw * 0.6, h * 0.03);
      ctx.fillRect(bx + bw * 0.36, top - h * 0.055, bw * 0.28, h * 0.03);
    }
    const light = lights[i % lights.length]!;
    let row = 0;
    for (let fy = top + unit * 1.6; fy < y - unit * 2; fy += unit * 2.3, row++) {
      let col = 0;
      for (let fx = bx + unit * 1.2; fx < bx + bw - unit * 1.8; fx += unit * 2, col++) {
        const on = scatter(i * 97 + row * 13 + col, 9) > 0.42;
        ctx.fillStyle = on ? light : 'rgba(10,14,28,0.55)';
        ctx.fillRect(fx, fy, unit, unit * 1.35);
      }
    }
  }
  // A neon sign and a row of street lamps along the kerb.
  const sx = w * 0.385;
  const sy = y - h * 0.11;
  ctx.fillStyle = '#141a2e';
  ctx.fillRect(sx, sy, h * 0.13, h * 0.05);
  ctx.strokeStyle = '#ff5db0';
  ctx.lineWidth = Math.max(2, h * 0.006);
  ctx.strokeRect(sx + 2, sy + 2, h * 0.13 - 4, h * 0.05 - 4);
  ctx.fillStyle = '#7be0ff';
  for (let k = 0; k < 4; k++) ctx.fillRect(sx + h * 0.02 + k * h * 0.025, sy + h * 0.016, h * 0.015, h * 0.018);
  for (let i = 0; i < 5; i++) {
    const lx = w * (0.1 + i * 0.2);
    const lh = h * 0.13;
    ctx.fillStyle = '#10162a';
    ctx.fillRect(lx - 1.5, y - lh, 3, lh);
    ctx.fillRect(lx - 1.5, y - lh, h * 0.022, 3);
    const glow = ctx.createRadialGradient(lx + h * 0.022, y - lh + 4, 0, lx + h * 0.022, y - lh + 4, h * 0.07);
    glow.addColorStop(0, 'rgba(255,224,140,0.75)');
    glow.addColorStop(1, 'rgba(255,224,140,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(lx - h * 0.06, y - lh - h * 0.07, h * 0.16, h * 0.15);
    disc(ctx, lx + h * 0.022, y - lh + 4, Math.max(2.5, h * 0.008), p.light);
  }
}

function palm(ctx: CanvasRenderingContext2D, x: number, base: number, th: number, lean: number): void {
  const topX = x + lean * th * 0.35;
  const topY = base - th;
  ctx.strokeStyle = '#8a5a34';
  ctx.lineWidth = th * 0.075;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, base);
  ctx.quadraticCurveTo(x + lean * th * 0.05, base - th * 0.6, topX, topY);
  ctx.stroke();
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (1.08 + (i / 6) * 0.84);
    const len = th * (0.5 + (i % 2) * 0.08);
    const ex = topX + Math.cos(a) * len;
    const ey = topY + Math.sin(a) * len * 0.55 + len * 0.3;
    ctx.fillStyle = i % 2 ? '#2e9c5c' : '#238a4f';
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(topX + Math.cos(a) * len * 0.6, topY + Math.sin(a) * len * 0.75, ex, ey);
    ctx.quadraticCurveTo(topX + Math.cos(a) * len * 0.45, topY + Math.sin(a) * len * 0.3 + len * 0.1, topX, topY);
    ctx.fill();
  }
  disc(ctx, topX - th * 0.03, topY + th * 0.04, th * 0.045, '#6b4226');
  disc(ctx, topX + th * 0.04, topY + th * 0.05, th * 0.045, '#7a4c2c');
}

function beachScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const y = h * HORIZON;
  const seaTop = y - h * 0.24;
  const sunX = w * 0.7;
  sun(ctx, sunX, h * 0.22, Math.max(18, h * 0.06), p.light);
  cloud(ctx, w * 0.2, h * 0.14, Math.max(11, h * 0.034), 0.85);
  cloud(ctx, w * 0.48, h * 0.24, Math.max(8, h * 0.024), 0.6);
  cloud(ctx, w * 0.9, h * 0.12, Math.max(9, h * 0.028), 0.7);
  bird(ctx, w * 0.3, h * 0.3, h * 0.014, 'rgba(255,255,255,0.85)');
  bird(ctx, w * 0.34, h * 0.27, h * 0.011, 'rgba(255,255,255,0.75)');

  // An island on the horizon with its own little palms.
  ctx.fillStyle = '#5fa98c';
  ctx.beginPath();
  ctx.ellipse(w * 0.16, seaTop + 1, w * 0.1, h * 0.045, 0, Math.PI, 0);
  ctx.fill();
  palm(ctx, w * 0.13, seaTop - h * 0.035, h * 0.07, -1);
  palm(ctx, w * 0.18, seaTop - h * 0.04, h * 0.085, 1);

  const sea = ctx.createLinearGradient(0, seaTop, 0, y);
  sea.addColorStop(0, '#1f7fc4');
  sea.addColorStop(0.6, '#38b6dc');
  sea.addColorStop(1, '#7fe3e0');
  ctx.fillStyle = sea;
  ctx.fillRect(0, seaTop, w, y - seaTop);
  // The sun's path glittering on the water.
  for (let i = 0; i < 9; i++) {
    const gy = seaTop + ((i + 0.5) / 9) * (y - seaTop);
    const gw = h * (0.05 + i * 0.022);
    ctx.fillStyle = `rgba(255,236,170,${0.55 - i * 0.04})`;
    ctx.fillRect(sunX - gw / 2 + (scatter(i, 11) - 0.5) * gw * 0.3, gy, gw, Math.max(1.5, h * 0.005));
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = Math.max(1.5, h * 0.004);
  for (let i = 0; i < 4; i++) {
    const wy = seaTop + h * 0.04 + i * h * 0.05;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 20) ctx.lineTo(x, wy + Math.sin((x / w) * Math.PI * 7 + i * 1.7) * h * 0.006);
    ctx.stroke();
  }
  // A sailing boat.
  const bx = w * 0.42;
  const by = seaTop + h * 0.075;
  const bs = h * 0.05;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(bx, by - bs * 2);
  ctx.lineTo(bx + bs * 0.95, by - bs * 0.25);
  ctx.lineTo(bx, by - bs * 0.25);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ff5d73';
  ctx.beginPath();
  ctx.moveTo(bx - bs * 0.1, by - bs * 1.6);
  ctx.lineTo(bx - bs * 0.75, by - bs * 0.25);
  ctx.lineTo(bx - bs * 0.1, by - bs * 0.25);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7a4c2c';
  ctx.beginPath();
  ctx.moveTo(bx - bs, by - bs * 0.15);
  ctx.lineTo(bx + bs * 1.1, by - bs * 0.15);
  ctx.lineTo(bx + bs * 0.75, by + bs * 0.25);
  ctx.lineTo(bx - bs * 0.7, by + bs * 0.25);
  ctx.closePath();
  ctx.fill();

  // Foam where the sea meets the sand.
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.moveTo(0, y + 2);
  for (let x = 0; x <= w + 24; x += 24) {
    ctx.quadraticCurveTo(x + 12, y - h * 0.016, x + 24, y + 2);
  }
  ctx.lineTo(w, y + 3);
  ctx.lineTo(0, y + 3);
  ctx.fill();

  palm(ctx, w * 0.93, y + h * 0.01, h * 0.34, -1);
  palm(ctx, w * 0.035, y + h * 0.01, h * 0.28, 1);
}

function studioScene(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const y = h * HORIZON;
  // Coloured spotlights crossing on the back wall.
  const beams: [number, number, string][] = [
    [0.14, 0.34, '255,93,158'],
    [0.38, 0.6, '123,224,255'],
    [0.62, 0.4, '255,210,63'],
    [0.86, 0.66, '167,116,255'],
  ];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [from, to, rgb] of beams) {
    const cone = ctx.createLinearGradient(0, 0, 0, y);
    cone.addColorStop(0, `rgba(${rgb},0.5)`);
    cone.addColorStop(1, `rgba(${rgb},0.04)`);
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(w * from - w * 0.012, h * 0.05);
    ctx.lineTo(w * from + w * 0.012, h * 0.05);
    ctx.lineTo(w * to + w * 0.13, y);
    ctx.lineTo(w * to - w * 0.13, y);
    ctx.closePath();
    ctx.fill();
    // The pool of light each one throws on the wall's foot.
    const pool = ctx.createRadialGradient(w * to, y, 0, w * to, y, w * 0.15);
    pool.addColorStop(0, `rgba(${rgb},0.4)`);
    pool.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = pool;
    ctx.fillRect(w * to - w * 0.15, y - h * 0.12, w * 0.3, h * 0.12);
  }
  ctx.restore();

  // A glowing star on the back wall.
  const cx = w * 0.5;
  const cy = h * 0.34;
  const sr = h * 0.1;
  ctx.strokeStyle = 'rgba(255,210,63,0.9)';
  ctx.lineWidth = Math.max(2, h * 0.008);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? sr : sr * 0.45;
    if (i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    disc(ctx, cx + Math.cos(a) * sr * 1.5, cy + Math.sin(a) * sr * 1.5, Math.max(2, h * 0.007), i % 2 ? '#ff5d9e' : '#7be0ff');
  }

  // Red velvet curtains at the wings, with a swag across the top.
  for (const side of [0, 1]) {
    const cw = w * 0.085;
    const x0 = side ? w - cw : 0;
    for (let k = 0; k < 5; k++) {
      const fold = ctx.createLinearGradient(x0 + (k * cw) / 5, 0, x0 + ((k + 1) * cw) / 5, 0);
      fold.addColorStop(0, '#7d1230');
      fold.addColorStop(0.5, '#d42a55');
      fold.addColorStop(1, '#7d1230');
      ctx.fillStyle = fold;
      ctx.fillRect(x0 + (k * cw) / 5, 0, cw / 5 + 1, y + 1);
    }
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(x0, y - h * 0.012, cw, h * 0.012);
  }
  ctx.fillStyle = '#a81c42';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h * 0.06);
  for (let i = 8; i > 0; i--) {
    ctx.quadraticCurveTo(((i - 0.5) * w) / 8, h * 0.13, ((i - 1) * w) / 8, h * 0.06);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd23f';
  for (let i = 0; i <= 8; i++) disc(ctx, (i * w) / 8, h * 0.062, Math.max(2.5, h * 0.009), '#ffd23f');

  // The lighting rig.
  ctx.fillStyle = '#0a1220';
  ctx.fillRect(0, h * 0.02, w, h * 0.014);
  for (const [from, , rgb] of beams) {
    ctx.fillStyle = '#0a1220';
    ctx.fillRect(w * from - h * 0.018, h * 0.03, h * 0.036, h * 0.03);
    disc(ctx, w * from, h * 0.062, Math.max(3, h * 0.012), `rgb(${rgb})`);
  }
}

function tower(ctx: CanvasRenderingContext2D, x: number, base: number, tw: number, th: number, wall: string, roof: string, flag: string): void {
  const stone = ctx.createLinearGradient(x - tw / 2, 0, x + tw / 2, 0);
  stone.addColorStop(0, wall);
  stone.addColorStop(1, '#3d3350');
  ctx.fillStyle = stone;
  ctx.fillRect(x - tw / 2, base - th, tw, th);
  // Battlements under a pointed roof.
  ctx.fillStyle = wall;
  ctx.fillRect(x - tw * 0.62, base - th - tw * 0.16, tw * 1.24, tw * 0.22);
  ctx.fillStyle = roof;
  ctx.beginPath();
  ctx.moveTo(x - tw * 0.7, base - th - tw * 0.16);
  ctx.lineTo(x, base - th - tw * 1.5);
  ctx.lineTo(x + tw * 0.7, base - th - tw * 0.16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d9d2e6';
  ctx.fillRect(x - 1, base - th - tw * 2.0, 2, tw * 0.55);
  ctx.fillStyle = flag;
  ctx.beginPath();
  ctx.moveTo(x + 1, base - th - tw * 2.0);
  ctx.lineTo(x + tw * 0.55, base - th - tw * 1.86);
  ctx.lineTo(x + 1, base - th - tw * 1.7);
  ctx.closePath();
  ctx.fill();
  // A lit arched window.
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath();
  ctx.roundRect(x - tw * 0.14, base - th * 0.78, tw * 0.28, tw * 0.5, [tw * 0.14, tw * 0.14, 0, 0]);
  ctx.fill();
}

function castleScene(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const y = h * HORIZON;
  for (let i = 0; i < 70; i++) {
    const big = scatter(i, 13) > 0.85;
    ctx.fillStyle = `rgba(255,255,255,${0.3 + scatter(i, 14) * 0.6})`;
    const r = big ? 2.6 : 1.5;
    ctx.fillRect(scatter(i, 15) * w, scatter(i, 16) * h * 0.5, r, r);
  }
  const moonR = Math.max(16, h * 0.06);
  const mx = w * 0.2;
  const my = h * 0.19;
  sun(ctx, mx, my, moonR, '#fff3d6');
  ctx.fillStyle = 'rgba(190,170,140,0.5)';
  for (const [dx, dy, r] of [
    [-0.3, -0.25, 0.22],
    [0.25, 0.1, 0.3],
    [0.05, 0.42, 0.16],
  ] as const) {
    ctx.beginPath();
    ctx.arc(mx + dx * moonR, my + dy * moonR, r * moonR, 0, Math.PI * 2);
    ctx.fill();
  }
  cloud(ctx, mx + moonR * 1.6, my + moonR * 0.5, Math.max(9, h * 0.028), 0.2);
  cloud(ctx, w * 0.78, h * 0.14, Math.max(10, h * 0.032), 0.14);
  // Bats across the moonlight.
  for (const [bx, by, bs] of [
    [0.3, 0.14, 0.014],
    [0.36, 0.2, 0.011],
    [0.68, 0.24, 0.012],
  ] as const) {
    bird(ctx, w * bx, h * by, h * bs, 'rgba(20,14,34,0.85)');
  }

  ridge(ctx, w, y, h * 0.22, '#4a3f72', 2.2);
  ridge(ctx, w, y, h * 0.12, '#3b3260', 5.4);

  // The castle: a curtain wall with a gatehouse, flanked by towers of different heights.
  const cx = w * 0.5;
  const unit = h * 0.064;
  const wallW = unit * 9;
  const wallH = unit * 3.4;
  tower(ctx, cx - wallW * 0.34, y, unit * 1.3, unit * 6.2, '#7a6a92', '#c2385a', '#ffd23f');
  tower(ctx, cx + wallW * 0.34, y, unit * 1.3, unit * 5.4, '#7a6a92', '#3f6fd0', '#ff5d9e');
  const stone = ctx.createLinearGradient(0, y - wallH, 0, y);
  stone.addColorStop(0, '#8a7aa2');
  stone.addColorStop(1, '#5f5178');
  ctx.fillStyle = stone;
  ctx.fillRect(cx - wallW / 2, y - wallH, wallW, wallH);
  for (let i = 0; i < 12; i++) {
    ctx.fillRect(cx - wallW / 2 + (i * wallW) / 12, y - wallH - unit * 0.4, wallW / 20, unit * 0.42);
  }
  // Stonework: a few offset blocks, not a full grid, so it reads as texture.
  ctx.fillStyle = 'rgba(40,30,60,0.22)';
  for (let i = 0; i < 26; i++) {
    const bx = cx - wallW / 2 + scatter(i, 17) * (wallW - unit);
    const by = y - wallH + scatter(i, 18) * (wallH - unit * 0.4);
    ctx.fillRect(bx, by, unit * 0.7, unit * 0.28);
  }
  tower(ctx, cx - wallW / 2, y, unit * 1.7, unit * 4.6, '#8f7fa8', '#3f6fd0', '#35d07f');
  tower(ctx, cx + wallW / 2, y, unit * 1.7, unit * 4.6, '#8f7fa8', '#c2385a', '#7be0ff');
  // The gate: an arch with a portcullis and a torch either side.
  const gw = unit * 1.9;
  const gh = unit * 2.5;
  ctx.fillStyle = '#231a33';
  ctx.beginPath();
  ctx.roundRect(cx - gw / 2, y - gh, gw, gh, [gw / 2, gw / 2, 0, 0]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,150,180,0.55)';
  ctx.lineWidth = Math.max(1.2, h * 0.004);
  for (let i = 1; i < 5; i++) {
    const gx = cx - gw / 2 + (i * gw) / 5;
    ctx.beginPath();
    ctx.moveTo(gx, y - gh * 0.86);
    ctx.lineTo(gx, y);
    ctx.stroke();
  }
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(cx - gw / 2, y - (i * gh) / 4.4);
    ctx.lineTo(cx + gw / 2, y - (i * gh) / 4.4);
    ctx.stroke();
  }
  for (const side of [-1, 1]) {
    const tx = cx + side * gw * 0.85;
    const ty = y - gh * 0.62;
    const glow = ctx.createRadialGradient(tx, ty, 0, tx, ty, unit * 1.5);
    glow.addColorStop(0, 'rgba(255,190,90,0.7)');
    glow.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(tx - unit * 1.5, ty - unit * 1.5, unit * 3, unit * 3);
    ctx.fillStyle = '#3a2a1c';
    ctx.fillRect(tx - 1.5, ty, 3, unit * 0.6);
    disc(ctx, tx, ty - unit * 0.06, unit * 0.18, '#ff9d3c');
    disc(ctx, tx, ty - unit * 0.1, unit * 0.09, '#ffe98a');
  }
  for (const wx of [-0.3, -0.16, 0.16, 0.3]) {
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.roundRect(cx + wx * wallW - unit * 0.16, y - wallH * 0.68, unit * 0.32, unit * 0.6, [unit * 0.16, unit * 0.16, 0, 0]);
    ctx.fill();
  }
}

/**
 * Markings on the ground, drawn in rows that grow as they come forward so the floor reads as
 * a surface the cast stands on rather than a block of colour.
 */
function paintFloor(ctx: CanvasRenderingContext2D, w: number, h: number, y: number, scene: SceneId): void {
  const depth = h - y;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, y, w, depth);
  ctx.clip();

  if (scene === 'park') {
    // Mown stripes, grass tufts and scattered flowers.
    for (let i = 0; i < 5; i++) {
      const a = y + depth * Math.pow(i / 5, 1.5);
      const b = y + depth * Math.pow((i + 1) / 5, 1.5);
      if (i % 2 === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(0, a, w, b - a);
      }
    }
    for (let i = 0; i < 110; i++) {
      const rowU = scatter(i, 21);
      const gy = y + depth * (0.04 + rowU * rowU * 0.96);
      const gx = scatter(i, 22) * w;
      const size = 2 + rowU * 6;
      if (i % 4 === 0) {
        const petal = ['#ffffff', '#ffd23f', '#ff8fb3', '#ff6b6b'][i % 3 === 0 ? 0 : (i >> 2) % 4]!;
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          disc(ctx, gx + Math.cos(a) * size * 0.45, gy - size * 0.5 + Math.sin(a) * size * 0.45, size * 0.3, petal);
        }
        disc(ctx, gx, gy - size * 0.5, size * 0.24, '#ffb300');
      } else {
        ctx.fillStyle = 'rgba(20,94,52,0.5)';
        ctx.fillRect(gx, gy - size, 1.6, size);
        ctx.fillRect(gx + 3, gy - size * 0.7, 1.6, size * 0.7);
      }
    }
  } else if (scene === 'beach') {
    // Wet sand by the water, ripples, shells and a starfish or two.
    const wet = ctx.createLinearGradient(0, y, 0, y + depth * 0.22);
    wet.addColorStop(0, 'rgba(150,120,80,0.4)');
    wet.addColorStop(1, 'rgba(150,120,80,0)');
    ctx.fillStyle = wet;
    ctx.fillRect(0, y, w, depth * 0.22);
    for (let i = 0; i < 80; i++) {
      const rowU = scatter(i, 23);
      const gy = y + depth * (0.06 + rowU * rowU * 0.94);
      const gx = scatter(i, 24) * w;
      const size = 2 + rowU * 6;
      if (i % 9 === 0) {
        ctx.fillStyle = i % 2 ? '#ff7a59' : '#ff9ab0';
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = -Math.PI / 2 + (k * Math.PI) / 5;
          const r = k % 2 === 0 ? size * 1.5 : size * 0.6;
          ctx.lineTo(gx + Math.cos(a) * r, gy + Math.sin(a) * r * 0.6);
        }
        ctx.closePath();
        ctx.fill();
      } else if (i % 7 === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.arc(gx, gy, size * 0.9, Math.PI, 0);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(197,160,104,0.55)';
        ctx.beginPath();
        ctx.ellipse(gx, gy, size * 1.6, size * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (scene === 'city') {
    // A pavement with kerb, then the road with a zebra crossing and lane dashes.
    ctx.fillStyle = 'rgba(160,170,190,0.28)';
    ctx.fillRect(0, y, w, depth * 0.16);
    ctx.strokeStyle = 'rgba(20,26,40,0.4)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += depth * 0.2) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - depth * 0.03, y + depth * 0.16);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(230,236,246,0.6)';
    ctx.fillRect(0, y + depth * 0.16, w, depth * 0.03);
    ctx.fillStyle = 'rgba(255,214,102,0.8)';
    const laneY = y + depth * 0.6;
    const dash = depth * 0.34;
    for (let x = -dash; x < w + dash; x += dash * 2) {
      ctx.fillRect(x, laneY, dash, depth * 0.035);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    const zx = w * 0.56;
    for (let k = 0; k < 6; k++) {
      ctx.beginPath();
      const top = y + depth * 0.24;
      const x0 = zx + k * depth * 0.2;
      ctx.moveTo(x0, top);
      ctx.lineTo(x0 + depth * 0.1, top);
      ctx.lineTo(x0 + depth * 0.1 - depth * 0.05, top + depth * 0.26);
      ctx.lineTo(x0 - depth * 0.05, top + depth * 0.26);
      ctx.closePath();
      ctx.fill();
    }
  } else if (scene === 'studio') {
    // A lit dance floor: squares in perspective, every other one glowing.
    const rows = 5;
    const cols = 12;
    const tints = ['rgba(255,93,158,0.34)', 'rgba(123,224,255,0.3)', 'rgba(255,210,63,0.3)', 'rgba(167,116,255,0.32)'];
    for (let r = 0; r < rows; r++) {
      const y0 = y + depth * Math.pow(r / rows, 1.6);
      const y1 = y + depth * Math.pow((r + 1) / rows, 1.6);
      const s0 = 0.5 + (y0 - y) / depth;
      const s1 = 0.5 + (y1 - y) / depth;
      for (let c = 0; c < cols; c++) {
        const u0 = c / cols - 0.5;
        const u1 = (c + 1) / cols - 0.5;
        ctx.fillStyle = (r + c) % 2 === 0 ? tints[(r * 3 + c) % tints.length]! : 'rgba(8,12,24,0.35)';
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + u0 * w * 1.5 * s0, y0);
        ctx.lineTo(w * 0.5 + u1 * w * 1.5 * s0, y0);
        ctx.lineTo(w * 0.5 + u1 * w * 1.5 * s1, y1);
        ctx.lineTo(w * 0.5 + u0 * w * 1.5 * s1, y1);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(0, y, w, depth * 0.05);
  } else if (scene === 'space' || scene === 'snow' || scene === 'sea') {
    // Craters on the moon, drifts and footprints in the snow, pebbles and shells on the sea bed.
    for (let i = 0; i < 46; i++) {
      const rowU = scatter(i, 31);
      const gy = y + depth * (0.06 + rowU * rowU * 0.92);
      const gx = scatter(i, 32) * w;
      const size = (3 + rowU * 12) * (scene === 'space' ? 1.4 : 1);
      ctx.fillStyle = scene === 'space' ? 'rgba(40,44,66,0.3)' : scene === 'snow' ? 'rgba(150,180,220,0.3)' : 'rgba(120,90,50,0.35)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, size, size * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
      if (scene !== 'sea') {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.ellipse(gx, gy + size * 0.1, size * 0.8, size * 0.2, 0, 0, Math.PI);
        ctx.fill();
      }
    }
  } else {
    // Castle cobbles: rows of bricks that widen towards the camera, and a path to the gate.
    ctx.fillStyle = 'rgba(190,170,140,0.28)';
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - h * 0.05, y);
    ctx.lineTo(w * 0.5 + h * 0.05, y);
    ctx.lineTo(w * 0.5 + h * 0.32, h);
    ctx.lineTo(w * 0.5 - h * 0.32, h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,32,24,0.4)';
    ctx.lineWidth = 1.5;
    for (let i = 1; i < 7; i++) {
      const u = i / 7;
      const gy = y + depth * Math.pow(u, 1.4);
      const brick = depth * (0.2 + u * 0.36);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
      for (let x = (i % 2) * brick * 0.5; x < w; x += brick) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x, gy + depth * 0.06);
        ctx.stroke();
      }
    }
    for (let i = 0; i < 14; i++) {
      const rowU = scatter(i, 25);
      ctx.fillStyle = 'rgba(70,120,70,0.5)';
      const gx = scatter(i, 26) * w;
      const gy = y + depth * (0.1 + rowU * 0.85);
      ctx.fillRect(gx, gy - 3 - rowU * 5, 2, 3 + rowU * 5);
      ctx.fillRect(gx + 3, gy - 2 - rowU * 3, 2, 2 + rowU * 3);
    }
  }
  ctx.restore();
}

function spaceScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const y = h * HORIZON;
  for (let i = 0; i < 140; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.35 + scatter(i, 41) * 0.65})`;
    const r = 0.6 + scatter(i, 42) * h * 0.004;
    ctx.fillRect(scatter(i, 43) * w, scatter(i, 44) * y * 0.96, r, r);
  }
  // A ringed planet, and the Earth low in the sky.
  const px = w * 0.76;
  const py = h * 0.22;
  const pr = Math.max(20, h * 0.11);
  disc(ctx, px, py, pr, '#ff9a5c');
  ctx.fillStyle = 'rgba(190,80,60,0.45)';
  ctx.fillRect(px - pr, py - pr * 0.25, pr * 2, pr * 0.18);
  ctx.fillRect(px - pr * 0.9, py + pr * 0.3, pr * 1.8, pr * 0.14);
  ctx.strokeStyle = 'rgba(255,230,170,0.9)';
  ctx.lineWidth = Math.max(2, h * 0.012);
  ctx.beginPath();
  ctx.ellipse(px, py, pr * 1.7, pr * 0.42, -0.3, 0.15, Math.PI - 0.15);
  ctx.stroke();
  disc(ctx, w * 0.2, h * 0.3, Math.max(12, h * 0.06), '#3f8fe0');
  ctx.fillStyle = '#58c07a';
  ctx.beginPath();
  ctx.ellipse(w * 0.19, h * 0.29, h * 0.03, h * 0.02, 0.5, 0, Math.PI * 2);
  ctx.fill();
  sun(ctx, w * 0.46, h * 0.1, Math.max(4, h * 0.012), p.light);
  // Far crater rims along the horizon.
  ridge(ctx, w, y, h * 0.1, '#5b5f78', 7);
  ridge(ctx, w, y, h * 0.05, '#8a8ea6', 8);
}

function pine(ctx: CanvasRenderingContext2D, x: number, base: number, th: number): void {
  ctx.fillStyle = '#6b4226';
  ctx.fillRect(x - th * 0.04, base - th * 0.16, th * 0.08, th * 0.16);
  for (let i = 0; i < 3; i++) {
    const top = base - th + i * th * 0.24;
    const half = th * (0.16 + i * 0.07);
    ctx.fillStyle = '#2f7d5b';
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x + half, top + th * 0.36);
    ctx.lineTo(x - half, top + th * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x + half * 0.45, top + th * 0.15);
    ctx.lineTo(x - half * 0.45, top + th * 0.15);
    ctx.closePath();
    ctx.fill();
  }
}

function snowScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const y = h * HORIZON;
  sun(ctx, w * 0.22, h * 0.18, Math.max(14, h * 0.045), p.light);
  cloud(ctx, w * 0.6, h * 0.14, Math.max(10, h * 0.03), 0.8);
  // Mountains with snowy caps, then rolling drifts.
  for (const [mx, mh, mw] of [[0.2, 0.42, 0.26], [0.52, 0.5, 0.3], [0.84, 0.38, 0.24]] as const) {
    const top = y - h * mh;
    ctx.fillStyle = '#7f9cc4';
    ctx.beginPath();
    ctx.moveTo(w * mx, top);
    ctx.lineTo(w * (mx + mw), y);
    ctx.lineTo(w * (mx - mw), y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(w * mx, top);
    ctx.lineTo(w * (mx + mw * 0.3), top + h * mh * 0.3);
    ctx.lineTo(w * mx, top + h * mh * 0.22);
    ctx.lineTo(w * (mx - mw * 0.3), top + h * mh * 0.3);
    ctx.closePath();
    ctx.fill();
  }
  ridge(ctx, w, y, h * 0.07, '#ffffff', 5);
  for (const [tx, th] of [[0.06, 0.26], [0.14, 0.18], [0.9, 0.28], [0.97, 0.2], [0.38, 0.14]] as const) {
    pine(ctx, w * tx, y + h * 0.01, h * th);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 70; i++) {
    ctx.beginPath();
    ctx.arc(scatter(i, 51) * w, scatter(i, 52) * y, 1 + scatter(i, 53) * h * 0.005, 0, Math.PI * 2);
    ctx.fill();
  }
}

function seaScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const y = h * HORIZON;
  // Shafts of light from the surface.
  ctx.fillStyle = 'rgba(216,251,255,0.1)';
  for (let i = 0; i < 5; i++) {
    const x = w * (0.1 + i * 0.2);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + w * 0.06, 0);
    ctx.lineTo(x + w * 0.16, y);
    ctx.lineTo(x - w * 0.02, y);
    ctx.closePath();
    ctx.fill();
  }
  ridge(ctx, w, y, h * 0.12, '#0c5a8a', 9);
  // Fish, bubbles, seaweed and coral.
  for (const [fx, fy, s, color, dir] of [[0.22, 0.2, 1, '#ffb347', 1], [0.3, 0.26, 0.7, '#ffb347', 1], [0.7, 0.34, 1.2, '#ff6f91', -1], [0.56, 0.14, 0.8, '#ffe066', -1]] as const) {
    const r = h * 0.03 * s;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(w * fx, h * fy, r * 1.5, r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w * fx - dir * r * 1.3, h * fy);
    ctx.lineTo(w * fx - dir * r * 2.4, h * fy - r);
    ctx.lineTo(w * fx - dir * r * 2.4, h * fy + r);
    ctx.closePath();
    ctx.fill();
    disc(ctx, w * fx + dir * r * 0.8, h * fy - r * 0.25, Math.max(1, r * 0.2), '#10202f');
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 22; i++) {
    ctx.beginPath();
    ctx.arc(scatter(i, 61) * w, scatter(i, 62) * y, 2 + scatter(i, 63) * h * 0.012, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const x = w * (0.03 + scatter(i, 64) * 0.94);
    const th = h * (0.12 + scatter(i, 65) * 0.2);
    ctx.strokeStyle = i % 2 ? '#2fa36b' : '#1f8a5a';
    ctx.lineWidth = Math.max(3, h * 0.012);
    ctx.beginPath();
    ctx.moveTo(x, y + 2);
    for (let k = 1; k <= 6; k++) ctx.lineTo(x + Math.sin(k * 1.3 + i) * h * 0.015, y - (th * k) / 6);
    ctx.stroke();
  }
  for (const [cx, color] of [[0.12, '#ff6f91'], [0.86, '#ff9a5c'], [0.62, '#c77dff']] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(4, h * 0.018);
    for (const lean of [-0.5, 0, 0.5]) {
      ctx.beginPath();
      ctx.moveTo(w * cx, y + 2);
      ctx.lineTo(w * cx + lean * h * 0.07, y - h * 0.09);
      ctx.stroke();
    }
  }
  ctx.lineCap = 'butt';
  void p;
}

const SCENES: Record<SceneId, (ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette) => void> = {
  park: parkScene,
  city: cityScene,
  beach: beachScene,
  studio: studioScene,
  castle: castleScene,
  space: spaceScene,
  snow: snowScene,
  sea: seaScene,
};

/**
 * The sky and its distance, with no ground: the 3D backdrop wall behind the set. `zoom` grows
 * the scene the painters draw, which is how a wide, shallow panorama still gets trees and
 * towers at a believable size.
 */
export function paintSkyWall(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: SceneId,
  zoom = 1,
): void {
  const p = PALETTES[scene];
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, p.skyTop);
  sky.addColorStop(1, p.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // The painters put their horizon at HORIZON of the height they are given, so paint taller and
  // slide up until that horizon rests on the bottom edge, where the 3D floor takes over.
  const tall = (h / HORIZON) * zoom;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  ctx.translate(0, h - HORIZON * tall);
  SCENES[scene](ctx, w, tall, p);
  ctx.restore();
}

/** A square of ground for the 3D floor, tiled across the set. */
export function paintGroundTile(ctx: CanvasRenderingContext2D, size: number, scene: SceneId): void {
  const p = PALETTES[scene];
  ctx.fillStyle = p.ground;
  ctx.fillRect(0, 0, size, size);
  const ink = {
    park: 'rgba(22,104,58,0.55)',
    city: 'rgba(16,22,32,0.5)',
    beach: 'rgba(199,163,105,0.6)',
    studio: 'rgba(123,224,255,0.16)',
    castle: 'rgba(42,34,25,0.45)',
    space: 'rgba(40,44,66,0.35)',
    snow: 'rgba(150,180,220,0.4)',
    sea: 'rgba(120,90,50,0.4)',
  }[scene];
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  if (scene === 'studio') {
    ctx.lineWidth = 2;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
  } else if (scene === 'castle' || scene === 'city') {
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size / 2);
    ctx.moveTo(size * 0.2, size / 2);
    ctx.lineTo(size * 0.2, size);
    ctx.stroke();
  } else {
    for (let i = 0; i < 26; i++) {
      const gx = (i * 97) % size;
      const gy = (i * 53) % size;
      if (scene === 'park') {
        ctx.fillRect(gx, gy, 2, 7);
        ctx.fillRect(gx + 4, gy + 2, 2, 5);
      } else {
        ctx.beginPath();
        ctx.ellipse(gx, gy, 7, 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/** Paints one scene to fill a `w` x `h` picture with rounded corners. */
export function paintBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, scene: SceneId): void {
  const p = PALETTES[scene];
  const radius = Math.min(18, h * 0.06);
  ctx.save();
  roundedClip(ctx, w, h, radius);

  const sky = ctx.createLinearGradient(0, 0, 0, h * HORIZON);
  sky.addColorStop(0, p.skyTop);
  sky.addColorStop(1, p.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  SCENES[scene](ctx, w, h, p);

  const y = h * HORIZON;
  const ground = ctx.createLinearGradient(0, y, 0, h);
  ground.addColorStop(0, p.groundFar);
  ground.addColorStop(1, p.ground);
  ctx.fillStyle = ground;
  ctx.fillRect(0, y, w, h - y);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(0, y, w, 2);
  paintFloor(ctx, w, h, y, scene);

  // A vignette keeps the cast reading against the backdrop.
  const edge = ctx.createRadialGradient(w / 2, h * 0.52, Math.min(w, h) * 0.3, w / 2, h * 0.52, Math.max(w, h) * 0.72);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(4,10,20,0.42)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(1, 1, w - 2, h - 2, radius);
  ctx.strokeStyle = 'rgba(190,220,255,0.3)';
  ctx.lineWidth = 2;
  ctx.stroke();
}
