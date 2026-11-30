/**
 * Movie Animator — 2D stickmen, objects and scene backdrops drawn with Phaser Graphics.
 *
 * Called by: MovieAnimatorScene.ts
 * Tested by: movieArt.test.ts
 */
import type Phaser from 'phaser';
import type { ActorSample, ObjectKind, PoseId, SceneId, StickColor } from './movieRules';

export interface StageRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const STICK_HEX: Record<StickColor, number> = {
  ink: 0x1a2233,
  blue: 0x2f6dff,
  red: 0xe23d4a,
  green: 0x2fbf6e,
};

export function sceneColors(scene: SceneId): { sky: number; ground: number; accent: number } {
  switch (scene) {
    case 'park':
      return { sky: 0x87c8ff, ground: 0x4caf6a, accent: 0xffe08a };
    case 'city':
      return { sky: 0x6a8bb8, ground: 0x4a5568, accent: 0xffd23f };
    case 'beach':
      return { sky: 0x6ec8ff, ground: 0xf0d9a0, accent: 0xff8a3d };
    case 'studio':
      return { sky: 0x1a2438, ground: 0x2a3548, accent: 0x7be0ff };
    case 'castle':
      return { sky: 0x5a4a78, ground: 0x6b5b4a, accent: 0xc9a7ff };
  }
}

export function drawSceneBackdrop(g: Phaser.GameObjects.Graphics, stage: StageRect, scene: SceneId): void {
  const { sky, ground, accent } = sceneColors(scene);
  g.clear();
  g.fillStyle(sky, 1);
  g.fillRoundedRect(stage.x, stage.y, stage.w, stage.h, 16);
  const groundH = stage.h * 0.28;
  g.fillStyle(ground, 1);
  g.fillRect(stage.x, stage.y + stage.h - groundH, stage.w, groundH);

  if (scene === 'park') {
    g.fillStyle(accent, 0.9);
    g.fillCircle(stage.x + stage.w * 0.82, stage.y + stage.h * 0.18, stage.h * 0.08);
    g.fillStyle(0x2e7d42, 1);
    g.fillTriangle(
      stage.x + stage.w * 0.12,
      stage.y + stage.h - groundH,
      stage.x + stage.w * 0.18,
      stage.y + stage.h * 0.45,
      stage.x + stage.w * 0.24,
      stage.y + stage.h - groundH,
    );
  } else if (scene === 'city') {
    g.fillStyle(0x3a4558, 1);
    for (let i = 0; i < 5; i++) {
      const bx = stage.x + stage.w * (0.1 + i * 0.16);
      const bh = stage.h * (0.25 + (i % 3) * 0.12);
      g.fillRect(bx, stage.y + stage.h - groundH - bh, stage.w * 0.1, bh);
    }
  } else if (scene === 'beach') {
    g.fillStyle(0x3aa0e8, 0.55);
    g.fillRect(stage.x, stage.y + stage.h - groundH - stage.h * 0.08, stage.w, stage.h * 0.1);
    g.fillStyle(accent, 1);
    g.fillCircle(stage.x + stage.w * 0.78, stage.y + stage.h * 0.2, stage.h * 0.09);
  } else if (scene === 'studio') {
    g.lineStyle(2, accent, 0.35);
    for (let i = 1; i < 6; i++) {
      const gx = stage.x + (stage.w * i) / 6;
      g.lineBetween(gx, stage.y, gx, stage.y + stage.h);
    }
    g.fillStyle(accent, 0.2);
    g.fillCircle(stage.x + stage.w * 0.5, stage.y + stage.h * 0.15, stage.h * 0.12);
  } else {
    g.fillStyle(0x7a6a58, 1);
    g.fillRect(stage.x + stage.w * 0.3, stage.y + stage.h * 0.25, stage.w * 0.4, stage.h - groundH - stage.h * 0.25);
    g.fillStyle(0x8a7a68, 1);
    g.fillTriangle(
      stage.x + stage.w * 0.25,
      stage.y + stage.h * 0.28,
      stage.x + stage.w * 0.5,
      stage.y + stage.h * 0.12,
      stage.x + stage.w * 0.75,
      stage.y + stage.h * 0.28,
    );
  }

  g.lineStyle(2, 0xffffff, 0.2);
  g.strokeRoundedRect(stage.x + 1, stage.y + 1, stage.w - 2, stage.h - 2, 15);
}

function stickColor(variant: string): number {
  return STICK_HEX[(variant as StickColor)] ?? STICK_HEX.ink;
}

/** Draw a stick figure. `scale` is roughly head-to-toe height in pixels. */
export function drawStickman(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  scale: number,
  variant: string,
  pose: PoseId,
  phase: number,
  selected = false,
): void {
  const color = stickColor(variant);
  const s = scale;
  const headR = s * 0.12;
  const bodyTop = cy - s * 0.35;
  const bodyBot = cy + s * 0.05;
  const hipY = bodyBot;

  let armL = -0.55;
  let armR = 0.55;
  let legL = -0.35;
  let legR = 0.35;
  let armLY = 0.15;
  let armRY = 0.15;
  let lift = 0;

  if (pose === 'walk') {
    const swing = Math.sin(phase * Math.PI * 2) * 0.45;
    armL = -0.4 + swing;
    armR = 0.4 - swing;
    legL = -0.25 + swing;
    legR = 0.25 - swing;
  } else if (pose === 'run') {
    const swing = Math.sin(phase * Math.PI * 2) * 0.7;
    armL = -0.55 + swing;
    armR = 0.55 - swing;
    legL = -0.4 + swing;
    legR = 0.4 - swing;
    lift = -s * 0.04;
  } else if (pose === 'wave') {
    armR = 0.75;
    armRY = -0.55 - Math.sin(phase * Math.PI * 2) * 0.15;
  } else if (pose === 'jump') {
    lift = -s * (0.12 + Math.sin(phase * Math.PI) * 0.08);
    armL = -0.7;
    armR = 0.7;
    armLY = -0.2;
    armRY = -0.2;
    legL = -0.2;
    legR = 0.2;
  } else if (pose === 'sit') {
    armL = -0.45;
    armR = 0.45;
    armLY = 0.25;
    armRY = 0.25;
    legL = -0.55;
    legR = 0.55;
    lift = s * 0.12;
  } else if (pose === 'dance') {
    const swing = Math.sin(phase * Math.PI * 2);
    armL = -0.7;
    armR = 0.7;
    armLY = -0.35 + swing * 0.25;
    armRY = -0.35 - swing * 0.25;
    legL = -0.2 + swing * 0.2;
    legR = 0.2 - swing * 0.2;
    lift = -s * (0.04 + Math.abs(swing) * 0.04);
  } else if (pose === 'look') {
    armL = -0.35;
    armR = 0.85;
    armRY = -0.15;
    legL = -0.3;
    legR = 0.3;
  }

  const ox = cx;
  const oy = cy + lift;

  if (selected) {
    g.lineStyle(3, 0xffd23f, 0.85);
    g.strokeCircle(ox, oy - s * 0.15, s * 0.42);
  }

  g.lineStyle(Math.max(2, s * 0.045), color, 1);
  g.strokeCircle(ox, bodyTop - headR, headR);
  g.lineBetween(ox, bodyTop, ox, hipY);
  g.lineBetween(ox, bodyTop + s * 0.08, ox + armL * s, oy + armLY * s);
  g.lineBetween(ox, bodyTop + s * 0.08, ox + armR * s, oy + armRY * s);
  g.lineBetween(ox, hipY, ox + legL * s, oy + s * 0.4);
  g.lineBetween(ox, hipY, ox + legR * s, oy + s * 0.4);
}

export function drawObject2d(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  scale: number,
  kind: ObjectKind,
  selected = false,
): void {
  const s = scale * 0.55;
  if (selected) {
    g.lineStyle(3, 0xffd23f, 0.85);
    g.strokeCircle(cx, cy, s * 1.15);
  }
  switch (kind) {
    case 'ball':
      g.fillStyle(0xff5d73, 1);
      g.fillCircle(cx, cy, s * 0.55);
      g.fillStyle(0xffffff, 0.35);
      g.fillCircle(cx - s * 0.15, cy - s * 0.15, s * 0.18);
      break;
    case 'crate':
      g.fillStyle(0xd99a4e, 1);
      g.fillRoundedRect(cx - s * 0.5, cy - s * 0.5, s, s, 4);
      g.lineStyle(2, 0x5f390f, 1);
      g.strokeRoundedRect(cx - s * 0.5, cy - s * 0.5, s, s, 4);
      g.lineBetween(cx - s * 0.35, cy + s * 0.35, cx + s * 0.35, cy - s * 0.35);
      break;
    case 'tree':
      g.fillStyle(0x6b4226, 1);
      g.fillRect(cx - s * 0.1, cy - s * 0.1, s * 0.2, s * 0.55);
      g.fillStyle(0x2fbf6e, 1);
      g.fillCircle(cx, cy - s * 0.35, s * 0.45);
      break;
    case 'car':
      g.fillStyle(0x4fb8ff, 1);
      g.fillRoundedRect(cx - s * 0.7, cy - s * 0.15, s * 1.4, s * 0.4, 6);
      g.fillStyle(0x2a6fa8, 1);
      g.fillRoundedRect(cx - s * 0.35, cy - s * 0.38, s * 0.7, s * 0.28, 4);
      g.fillStyle(0x1a2233, 1);
      g.fillCircle(cx - s * 0.4, cy + s * 0.28, s * 0.16);
      g.fillCircle(cx + s * 0.4, cy + s * 0.28, s * 0.16);
      break;
    case 'star': {
      g.fillStyle(0xffd23f, 1);
      const r = s * 0.55;
      g.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
        const b = a + Math.PI / 5;
        const x1 = cx + Math.cos(a) * r;
        const y1 = cy + Math.sin(a) * r;
        const x2 = cx + Math.cos(b) * (r * 0.4);
        const y2 = cy + Math.sin(b) * (r * 0.4);
        if (i === 0) g.moveTo(x1, y1);
        else g.lineTo(x1, y1);
        g.lineTo(x2, y2);
      }
      g.closePath();
      g.fillPath();
      break;
    }
    case 'bench':
      g.fillStyle(0x8b5a2b, 1);
      g.fillRect(cx - s * 0.7, cy - s * 0.05, s * 1.4, s * 0.14);
      g.fillRect(cx - s * 0.65, cy + s * 0.08, s * 0.12, s * 0.35);
      g.fillRect(cx + s * 0.53, cy + s * 0.08, s * 0.12, s * 0.35);
      break;
  }
}

export function drawActors2d(
  g: Phaser.GameObjects.Graphics,
  stage: StageRect,
  samples: readonly ActorSample[],
  selectedId: string | null,
): void {
  const scale = Math.min(stage.w, stage.h) * 0.28;
  for (const sample of samples) {
    const px = stage.x + sample.x * stage.w;
    const py = stage.y + sample.y * stage.h;
    if (sample.kind === 'character') {
      drawStickman(g, px, py, scale, sample.variant, sample.pose, sample.phase, sample.id === selectedId);
    } else {
      drawObject2d(g, px, py, scale, sample.variant as ObjectKind, sample.id === selectedId);
    }
  }
}

/** Hit-test actors in stage space; returns the topmost actor id under (sx, sy) or null. */
export function hitTestActors(
  stage: StageRect,
  samples: readonly ActorSample[],
  sx: number,
  sy: number,
): string | null {
  const radius = Math.min(stage.w, stage.h) * 0.12;
  for (let i = samples.length - 1; i >= 0; i--) {
    const sample = samples[i]!;
    const px = stage.x + sample.x * stage.w;
    const py = stage.y + sample.y * stage.h;
    const dx = sx - px;
    const dy = sy - py;
    if (dx * dx + dy * dy <= radius * radius) return sample.id;
  }
  return null;
}

export function stageToNorm(stage: StageRect, sx: number, sy: number): { x: number; y: number } {
  return {
    x: Math.max(0.05, Math.min(0.95, (sx - stage.x) / stage.w)),
    y: Math.max(0.15, Math.min(0.92, (sy - stage.y) / stage.h)),
  };
}
