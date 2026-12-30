/**
 * Movie Animator — the cast on the 2D stage, drawn with Phaser Graphics over the painted backdrop
 * (movieStageArt.ts). What a figure or prop looks like lives in movieFigure.ts; this file places
 * them, back to front so the near ones overlap, with an outline that reads on every set.
 *
 * Called by: MovieAnimatorScene.ts
 * Tested by: movieArt.test.ts
 */
import type Phaser from 'phaser';
import { figureShapes, figureTall, objectShapes } from './movieFigure';
import { effectShapes } from './movieEffects';
import { spokenLine, type ActorSample, type Cue, type ObjectKind, type SceneId } from './movieRules';
import { drawShapes } from './movieShapes';
import { drawSpeechBubble, speechAnchor, type BubbleBox } from './movieSpeech';

export interface StageRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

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
    case 'space':
      return { sky: 0x0b0f2a, ground: 0x8f93a8, accent: 0x7be0ff };
    case 'snow':
      return { sky: 0x9fd0f5, ground: 0xf2f7ff, accent: 0xffffff };
    case 'sea':
      return { sky: 0x0e6aa8, ground: 0xd9c08a, accent: 0x7fe3e0 };
  }
}

/** Sets dark enough to swallow a dark outline. */
export function nightScene(scene: SceneId): boolean {
  return scene === 'studio' || scene === 'castle' || scene === 'city' || scene === 'space' || scene === 'sea';
}

/** Head-to-toe height of a figure on this stage: about a fifth of the shorter side. */
export function actorScale(stage: Pick<StageRect, 'w' | 'h'>): number {
  return Math.min(stage.w * 0.5, stage.h) * 0.24;
}

/** The ring under whoever is selected. */
function drawSelection(g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number): void {
  g.fillStyle(0xffd23f, 0.1);
  g.fillCircle(cx, cy, r);
  g.lineStyle(2.5, 0xffd23f, 0.9);
  g.strokeCircle(cx, cy, r);
}

/** Where a spoken line should sit above a figure, ready for a Text label. */
export interface SpeechMark {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly size: number;
  readonly lineH: number;
}

/** The words to lay over a bubble's card. */
function markFor(id: string, box: BubbleBox): SpeechMark {
  return { id, x: box.left + box.w / 2, y: box.top + box.h / 2, text: box.lines.join('\n'), size: box.fontSize, lineH: box.lineH };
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
  const halo = nightScene(scene) ? 0xcfe6ff : 0x05101d;
  // Back to front, so an actor standing nearer the camera overlaps one behind.
  const order = [...samples].sort((a, b) => a.y - b.y);
  const marks: SpeechMark[] = [];
  for (const sample of order) {
    const px = stage.x + sample.x * stage.w;
    const py = stage.y + sample.y * stage.h;
    if (sample.kind === 'character') {
      const tall = figureTall(sample.variant);
      if (sample.id === selectedId) drawSelection(g, px, py - scale * (0.4 * tall - 0.3), scale * 0.52 * tall);
      drawShapes(
        g,
        figureShapes(px, py, scale, {
          variant: sample.variant,
          pose: sample.pose,
          phase: sample.phase,
          facing: sample.facing,
          turned: sample.turned,
          stretch: sample.stretch,
          outline: halo,
        }),
      );
      const line = spokenLine(sample, speechText);
      if (line) {
        const bubbleScale = Math.max(0.85, scale / 70);
        const ay = speechAnchor(py, scale * tall);
        const box = drawSpeechBubble(g, px, ay, line, bubbleScale, stage);
        if (box) marks.push(markFor(sample.id, box));
      }
    } else {
      if (sample.id === selectedId) drawSelection(g, px, py, scale * 0.5);
      drawShapes(g, objectShapes(sample.variant as ObjectKind, px, py, scale, sample.stretch, false, sample.phase));
    }
  }
  return marks;
}

/**
 * Bubble cards alone — used over the 3D stage, where figures are drawn by Three.js. `headAt`
 * says where each head is drawn (a 0..1 point of the stage), since only the 3D view knows.
 */
export function drawSpeechMarks(
  g: Phaser.GameObjects.Graphics,
  stage: StageRect,
  samples: readonly ActorSample[],
  speechText: (id: string) => string | null,
  headAt: (actorId: string) => { x: number; y: number } | null = () => null,
): SpeechMark[] {
  const scale = actorScale(stage);
  const marks: SpeechMark[] = [];
  for (const sample of samples) {
    const line = spokenLine(sample, speechText);
    if (!line) continue;
    const head = headAt(sample.id);
    const px = stage.x + (head?.x ?? sample.x) * stage.w;
    const bubbleScale = Math.max(0.85, scale / 70);
    const ay = head ? stage.y + head.y * stage.h : speechAnchor(stage.y + sample.y * stage.h, scale * 1.15);
    const box = drawSpeechBubble(g, px, ay, line, bubbleScale, stage);
    if (box) marks.push(markFor(sample.id, box));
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
  const scale = actorScale(stage);
  for (let i = samples.length - 1; i >= 0; i--) {
    const sample = samples[i]!;
    const px = stage.x + sample.x * stage.w;
    const tall = figureTall(sample.variant);
    const radius = Math.max(26, scale * 0.5 * tall);
    // A tall figure's middle is higher up, since its feet stay where everybody's are.
    const py = stage.y + sample.y * stage.h - scale * 0.4 * (tall - 1);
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

/** The timeline effects going off right now, drawn over the cast. */
export function drawEffects(
  g: Phaser.GameObjects.Graphics,
  stage: StageRect,
  active: readonly { cue: Cue; age: number }[],
): void {
  const scale = actorScale(stage);
  for (const { cue, age } of active) {
    drawShapes(g, effectShapes(cue.fx, age, stage.x + cue.x * stage.w, stage.y + cue.y * stage.h, scale, stage), stage);
  }
}
