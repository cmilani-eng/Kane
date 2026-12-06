/**
 * Movie Animator — the cast on the 2D stage: stick figures, props and their shadows, drawn with
 * Phaser Graphics over the painted backdrop (movieStageArt.ts). Figures carry a dark halo so they
 * read against a bright sky, and the cast is drawn back to front so the near ones overlap.
 *
 * Called by: MovieAnimatorScene.ts
 * Tested by: movieArt.test.ts
 */
import type Phaser from 'phaser';
import { poseRig } from './moviePose';
import type { ActorSample, ObjectKind, PoseId, SceneId, StickColor } from './movieRules';
import { drawSpeechBubble, speechAnchor } from './movieSpeech';
import { HORIZON } from './movieStageArt';

export interface StageRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const STICK_HEX: Record<StickColor, number> = {
  ink: 0x121b2b,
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

/** The flat-colour fallback backdrop, used by the tests and before a texture is ready. */
export function drawSceneBackdrop(g: Phaser.GameObjects.Graphics, stage: StageRect, scene: SceneId): void {
  const { sky, ground } = sceneColors(scene);
  g.clear();
  g.fillStyle(sky, 1);
  g.fillRoundedRect(stage.x, stage.y, stage.w, stage.h, 16);
  const groundH = stage.h * (1 - HORIZON);
  g.fillStyle(ground, 1);
  g.fillRect(stage.x, stage.y + stage.h - groundH, stage.w, groundH);
  g.lineStyle(2, 0xffffff, 0.2);
  g.strokeRoundedRect(stage.x + 1, stage.y + 1, stage.w - 2, stage.h - 2, 15);
}

function stickColor(variant: string): number {
  return STICK_HEX[variant as StickColor] ?? STICK_HEX.ink;
}

/** Head-to-toe height of a figure on this stage: about a fifth of the shorter side. */
export function actorScale(stage: StageRect): number {
  return Math.min(stage.w * 0.5, stage.h) * 0.2;
}

/** A soft ellipse on the ground; it shrinks and fades as the figure leaves it. */
function drawShadow(g: Phaser.GameObjects.Graphics, cx: number, groundY: number, scale: number, lift: number): void {
  const shrink = Math.max(0.45, 1 - Math.abs(Math.min(0, lift)) * 2.6);
  g.fillStyle(0x071320, 0.3 * shrink);
  g.fillEllipse(cx, groundY, scale * 0.52 * shrink, scale * 0.15 * shrink);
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
  halo = 0x05101d,
): void {
  const color = stickColor(variant);
  const s = scale;
  const rig = poseRig(pose, phase);
  const lift = rig.lift * s;
  const oy = cy + lift;
  const headR = s * 0.13;
  const shoulder = oy - s * 0.24;
  const hip = oy + s * 0.08;
  const limb = Math.max(2.5, s * 0.055);

  drawShadow(g, cx, cy + s * 0.4, s, rig.lift);

  if (selected) {
    g.fillStyle(0xffd23f, 0.08);
    g.fillCircle(cx, oy - s * 0.12, s * 0.5);
    g.lineStyle(2.5, 0xffd23f, 0.9);
    g.strokeCircle(cx, oy - s * 0.12, s * 0.48);
  }

  // The upper body tips about the hip, so a bow or a sneak bends instead of sliding sideways.
  const tip = (px: number, py: number): [number, number] => {
    if (!rig.lean) return [px, py];
    const dx = px - cx;
    const dy = py - hip;
    const c = Math.cos(rig.lean);
    const n = Math.sin(rig.lean);
    return [cx + dx * c - dy * n, hip + dx * n + dy * c];
  };

  const arms: [number, number][] = [
    tip(cx + rig.armL * s, oy + rig.armLY * s),
    tip(cx + rig.armR * s, oy + rig.armRY * s),
  ];
  const feet: [number, number][] = [
    [cx + rig.legL * s, oy + s * 0.4],
    [cx + rig.legR * s, oy + s * 0.4],
  ];
  const [neckX, neckY] = tip(cx, shoulder - headR * 0.6);
  const [shoulderX, shoulderY] = tip(cx, shoulder);
  const [headX, headY] = tip(cx, shoulder - headR * 1.55);

  // A halo first, then the figure: dark against a bright sky, pale against a night set.
  for (const [width, tint, alpha] of [
    [limb + 3, halo, 0.35],
    [limb, color, 1],
  ] as const) {
    g.lineStyle(width, tint, alpha);
    g.beginPath();
    g.moveTo(neckX, neckY);
    g.lineTo(cx, hip);
    for (const [jx, jy] of arms) {
      g.moveTo(shoulderX, shoulderY);
      g.lineTo(jx, jy);
    }
    for (const [jx, jy] of feet) {
      g.moveTo(cx, hip);
      g.lineTo(jx, jy);
    }
    g.strokePath();
    g.lineStyle(width, tint, alpha);
    g.strokeCircle(headX, headY, headR);
  }

  const joints = [...arms, ...feet];

  g.fillStyle(color, 1);
  for (const [jx, jy] of joints) g.fillCircle(jx, jy, limb * 0.55);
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
  drawShadow(g, cx, cy + s * 0.5, scale, 0);
  if (selected) {
    g.fillStyle(0xffd23f, 0.16);
    g.fillCircle(cx, cy, s * 1.2);
    g.lineStyle(2.5, 0xffd23f, 0.9);
    g.strokeCircle(cx, cy, s * 1.15);
  }
  switch (kind) {
    case 'ball':
      g.fillStyle(0xff5d73, 1);
      g.fillCircle(cx, cy, s * 0.55);
      g.fillStyle(0xffffff, 0.35);
      g.fillCircle(cx - s * 0.17, cy - s * 0.17, s * 0.18);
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
      g.fillStyle(0x38d57d, 1);
      g.fillCircle(cx + s * 0.2, cy - s * 0.45, s * 0.26);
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
      g.fillStyle(0xa4703a, 1);
      g.fillRect(cx - s * 0.7, cy - s * 0.18, s * 1.4, s * 0.12);
      g.fillStyle(0x8b5a2b, 1);
      g.fillRect(cx - s * 0.7, cy - s * 0.02, s * 1.4, s * 0.14);
      g.fillStyle(0x6d4515, 1);
      g.fillRect(cx - s * 0.62, cy + s * 0.1, s * 0.12, s * 0.33);
      g.fillRect(cx + s * 0.5, cy + s * 0.1, s * 0.12, s * 0.33);
      break;
  }
}

/** Where a spoken line should sit above a figure, ready for a Text label. */
export interface SpeechMark {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly scale: number;
}

export function drawActors2d(
  g: Phaser.GameObjects.Graphics,
  stage: StageRect,
  samples: readonly ActorSample[],
  selectedId: string | null,
  scene: SceneId = 'park',
  speechText: (id: string) => string | null = () => null,
): SpeechMark[] {
  const scale = actorScale(stage);
  // Night sets swallow a dark outline, so the halo turns pale there.
  const halo = scene === 'studio' || scene === 'castle' || scene === 'city' ? 0xcfe6ff : 0x05101d;
  // Back to front, so an actor standing nearer the camera overlaps one behind.
  const order = [...samples].sort((a, b) => a.y - b.y);
  const marks: SpeechMark[] = [];
  for (const sample of order) {
    const px = stage.x + sample.x * stage.w;
    const py = stage.y + sample.y * stage.h;
    if (sample.kind === 'character') {
      drawStickman(g, px, py, scale, sample.variant, sample.pose, sample.phase, sample.id === selectedId, halo);
      const line = sample.say ? speechText(sample.say) : null;
      if (line) {
        const bubbleScale = Math.max(0.85, scale / 70);
        const ay = speechAnchor(py, scale);
        drawSpeechBubble(g, px, ay, line, bubbleScale);
        marks.push({ id: sample.id, x: px, y: ay - (13 * bubbleScale + 6 * bubbleScale) / 2, text: line, scale: bubbleScale });
      }
    } else {
      drawObject2d(g, px, py, scale, sample.variant as ObjectKind, sample.id === selectedId);
    }
  }
  return marks;
}

/** Bubble cards alone — used over the 3D stage, where figures are drawn by Three.js. */
export function drawSpeechMarks(
  g: Phaser.GameObjects.Graphics,
  stage: StageRect,
  samples: readonly ActorSample[],
  speechText: (id: string) => string | null,
): SpeechMark[] {
  const scale = actorScale(stage);
  const marks: SpeechMark[] = [];
  for (const sample of samples) {
    if (sample.kind !== 'character' || !sample.say) continue;
    const line = speechText(sample.say);
    if (!line) continue;
    const px = stage.x + sample.x * stage.w;
    const py = stage.y + sample.y * stage.h;
    const bubbleScale = Math.max(0.85, scale / 70);
    const ay = speechAnchor(py, scale * 1.15);
    drawSpeechBubble(g, px, ay, line, bubbleScale);
    marks.push({
      id: sample.id,
      x: px,
      y: ay - (13 * bubbleScale + 6 * bubbleScale) / 2,
      text: line,
      scale: bubbleScale,
    });
  }
  return marks;
}

/** Hit-test actors in stage space; returns the topmost actor id under (sx, sy) or null. */
export function hitTestActors(
  stage: StageRect,
  samples: readonly ActorSample[],
  sx: number,
  sy: number,
): string | null {
  const radius = Math.max(26, actorScale(stage) * 0.5);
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
