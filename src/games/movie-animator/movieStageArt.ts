/**
 * Movie Animator — the backdrops, painted on a 2D canvas so each scene has a real gradient sky,
 * layered distance and a lit ground rather than two flat bands. One picture per scene and size,
 * turned into a texture by movieTextures.ts and shown behind the cast.
 *
 * Called by: MovieAnimatorScene.ts
 * Tested by: movieStageArt.test.ts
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
  city: { skyTop: '#2b3f66', skyBottom: '#8fa8c8', ground: '#3b4555', groundFar: '#596579', light: '#ffd27a' },
  beach: { skyTop: '#2fa8e0', skyBottom: '#ffe3bd', ground: '#e6c88b', groundFar: '#f3dcae', light: '#ffc46b' },
  studio: { skyTop: '#101a2c', skyBottom: '#28364f', ground: '#1d2738', groundFar: '#2b3850', light: '#7be0ff' },
  castle: { skyTop: '#3d3263', skyBottom: '#a58fc4', ground: '#5d4f3e', groundFar: '#7a6a52', light: '#ffd9a8' },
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

function hill(ctx: CanvasRenderingContext2D, w: number, base: number, height: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-w * 0.1, base);
  ctx.quadraticCurveTo(w * 0.3, base - height, w * 0.72, base);
  ctx.lineTo(-w * 0.1, base);
  ctx.closePath();
  ctx.fill();
}

function parkScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const y = h * HORIZON;
  sun(ctx, w * 0.82, h * 0.2, Math.max(16, h * 0.055), p.light);
  cloud(ctx, w * 0.22, h * 0.2, Math.max(12, h * 0.035), 0.82);
  cloud(ctx, w * 0.56, h * 0.13, Math.max(9, h * 0.026), 0.6);
  hill(ctx, w, y, h * 0.2, '#4f9f6b');
  ctx.save();
  ctx.translate(w * 0.55, 0);
  hill(ctx, w, y, h * 0.14, '#5fae77');
  ctx.restore();
  // A tree line along the horizon.
  for (let i = 0; i < 7; i++) {
    const tx = w * (0.06 + i * 0.145);
    const th = h * (0.07 + ((i * 37) % 5) * 0.012);
    ctx.fillStyle = '#2d7a4b';
    ctx.beginPath();
    ctx.arc(tx, y - th, th * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4a3324';
    ctx.fillRect(tx - th * 0.07, y - th, th * 0.14, th);
  }
}

function cityScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const y = h * HORIZON;
  sun(ctx, w * 0.18, h * 0.22, Math.max(14, h * 0.04), p.light);
  // Far block, then near block, so the skyline has depth.
  for (const [alpha, scale, offset] of [
    [0.45, 0.82, 0],
    [1, 1, 0.5],
  ]) {
    ctx.globalAlpha = alpha!;
    const count = 9;
    for (let i = 0; i < count; i++) {
      const bw = w / count;
      const bx = i * bw + offset! * bw * 0.4;
      const bh = h * (0.14 + ((i * 53) % 7) * 0.035) * scale!;
      ctx.fillStyle = alpha === 1 ? '#2a3850' : '#415a7d';
      ctx.fillRect(bx, y - bh, bw * 0.78, bh);
      if (alpha === 1) {
        ctx.fillStyle = 'rgba(255,214,102,0.75)';
        for (let fy = y - bh + 8; fy < y - 10; fy += 14) {
          for (let fx = bx + 6; fx < bx + bw * 0.78 - 6; fx += 12) {
            if ((fx * fy) % 7 > 3) ctx.fillRect(fx, fy, 4, 6);
          }
        }
      }
    }
  }
  ctx.globalAlpha = 1;
}

function beachScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const y = h * HORIZON;
  sun(ctx, w * 0.74, h * 0.24, Math.max(18, h * 0.06), p.light);
  const sea = ctx.createLinearGradient(0, y - h * 0.22, 0, y);
  sea.addColorStop(0, '#2f8fd0');
  sea.addColorStop(1, '#58c3e8');
  ctx.fillStyle = sea;
  ctx.fillRect(0, y - h * 0.22, w, h * 0.22);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const wy = y - h * 0.19 + i * h * 0.05;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 24) {
      ctx.lineTo(x, wy + Math.sin((x / w) * Math.PI * 6 + i) * 3);
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(0, y - 4, w, 5);
}

function studioScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const y = h * HORIZON;
  // Two spotlights washing the cyclorama.
  for (const [cx, spread] of [
    [w * 0.3, 0.3],
    [w * 0.72, 0.26],
  ]) {
    const cone = ctx.createLinearGradient(cx!, 0, cx!, y);
    cone.addColorStop(0, 'rgba(123,224,255,0.34)');
    cone.addColorStop(1, 'rgba(123,224,255,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(cx! - w * 0.03, 0);
    ctx.lineTo(cx! + w * 0.03, 0);
    ctx.lineTo(cx! + w * spread!, y);
    ctx.lineTo(cx! - w * spread!, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(123,224,255,0.16)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo((w * i) / 8, y * 0.25);
    ctx.lineTo((w * i) / 8, h);
    ctx.stroke();
  }
  // The lighting rig along the top.
  ctx.fillStyle = '#0a1220';
  ctx.fillRect(0, 0, w, h * 0.055);
  for (let i = 0; i < 6; i++) {
    const lx = w * (0.1 + i * 0.16);
    ctx.fillStyle = p.light;
    ctx.beginPath();
    ctx.arc(lx, h * 0.055, Math.max(4, h * 0.012), 0, Math.PI * 2);
    ctx.fill();
  }
}

function castleScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const y = h * HORIZON;
  const moonR = Math.max(14, h * 0.045);
  sun(ctx, w * 0.22, h * 0.18, moonR, p.light);
  ctx.fillStyle = 'rgba(190,160,120,0.45)';
  for (const [dx, dy, r] of [
    [-0.3, -0.25, 0.22],
    [0.25, 0.1, 0.3],
    [0.05, 0.42, 0.16],
  ]) {
    ctx.beginPath();
    ctx.arc(w * 0.22 + dx! * moonR, h * 0.18 + dy! * moonR, r! * moonR, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 30; i++) {
    const sx = (i * 137) % w;
    const sy = ((i * 61) % Math.round(h * 0.45)) + 8;
    ctx.fillStyle = `rgba(255,255,255,${0.2 + ((i * 7) % 5) * 0.12})`;
    ctx.fillRect(sx, sy, 2, 2);
  }
  const keepW = w * 0.3;
  const keepH = h * 0.34;
  const kx = w * 0.5 - keepW / 2;
  const stone = ctx.createLinearGradient(kx, y - keepH, kx + keepW, y);
  stone.addColorStop(0, '#574a63');
  stone.addColorStop(1, '#6f6079');
  ctx.fillStyle = stone;
  ctx.fillRect(kx, y - keepH, keepW, keepH);
  ctx.fillStyle = '#7d6d88';
  ctx.fillRect(kx - keepW * 0.28, y - keepH * 0.78, keepW * 0.26, keepH * 0.78);
  ctx.fillRect(kx + keepW * 1.02, y - keepH * 0.78, keepW * 0.26, keepH * 0.78);
  ctx.fillStyle = '#8b7b96';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(kx + (i * keepW) / 6, y - keepH - h * 0.022, keepW / 10, h * 0.025);
  }
  ctx.fillStyle = '#2b2338';
  ctx.fillRect(w * 0.5 - keepW * 0.1, y - keepH * 0.42, keepW * 0.2, keepH * 0.42);
  ctx.fillStyle = 'rgba(255,217,168,0.8)';
  ctx.fillRect(kx + keepW * 0.18, y - keepH * 0.72, keepW * 0.1, keepH * 0.14);
  ctx.fillRect(kx + keepW * 0.72, y - keepH * 0.72, keepW * 0.1, keepH * 0.14);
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

  if (scene === 'park' || scene === 'beach') {
    const tuft = scene === 'park' ? 'rgba(20,94,52,0.5)' : 'rgba(197,160,104,0.55)';
    for (let i = 0; i < 90; i++) {
      const rowU = ((i * 37) % 100) / 100;
      const gy = y + depth * (rowU * rowU);
      const gx = ((i * 971) % Math.round(w)) + ((i % 3) - 1) * 6;
      const size = 2 + rowU * 6;
      ctx.fillStyle = tuft;
      if (scene === 'park') {
        ctx.fillRect(gx, gy - size, 1.6, size);
        ctx.fillRect(gx + 3, gy - size * 0.7, 1.6, size * 0.7);
      } else {
        ctx.beginPath();
        ctx.ellipse(gx, gy, size * 1.6, size * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (scene === 'city') {
    ctx.fillStyle = 'rgba(14,19,28,0.45)';
    ctx.fillRect(0, y + depth * 0.18, w, depth * 0.06);
    ctx.fillStyle = 'rgba(255,214,102,0.75)';
    const laneY = y + depth * 0.62;
    for (let x = -40; x < w + 40; x += 90) {
      ctx.fillRect(x, laneY, 46, 5);
    }
  } else if (scene === 'studio') {
    ctx.strokeStyle = 'rgba(123,224,255,0.18)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + (u - 0.5) * w * 0.5, y);
      ctx.lineTo(w * 0.5 + (u - 0.5) * w * 2.2, h);
      ctx.stroke();
    }
    for (let i = 1; i < 5; i++) {
      const gy = y + depth * (i / 5) * (i / 5);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }
  } else {
    // Castle cobbles: rows of bricks that widen towards the camera.
    ctx.strokeStyle = 'rgba(40,32,24,0.4)';
    ctx.lineWidth = 1.5;
    for (let i = 1; i < 7; i++) {
      const u = i / 7;
      const gy = y + depth * Math.pow(u, 1.4);
      const brick = 26 + u * 46;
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
  }
  ctx.restore();
}

const SCENES: Record<SceneId, (ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette) => void> = {
  park: parkScene,
  city: cityScene,
  beach: beachScene,
  studio: studioScene,
  castle: castleScene,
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
