/**
 * Ragdoll Physics — turns the canvas drawings into Phaser textures, once each, at two pixels to
 * a world unit so that they stay crisp on a big screen. All keys start with `ragdoll-`.
 *
 * Called by: ragdollView.ts, ragdollHud.ts, RagdollPhysicsScene.ts
 */
import type Phaser from 'phaser';
import type { Sprite } from './ragdollArt';

export const ART_SCALE = 2;
const PREFIX = 'ragdoll-';

export function textureFor(scene: Phaser.Scene, name: string, sprite: Sprite): string {
  const key = PREFIX + name;
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(sprite.w * ART_SCALE);
  canvas.height = Math.ceil(sprite.h * ART_SCALE);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(ART_SCALE, ART_SCALE);
  sprite.paint(ctx);
  scene.textures.addCanvas(key, canvas);
  return key;
}

/**
 * A rounded button face of one size and colouring, painted once. (A Phaser Graphics would work
 * out its rounded corners again on every frame, for every button.)
 */
export function faceTexture(
  scene: Phaser.Scene,
  w: number,
  h: number,
  fill: string,
  edge: string,
  edgeWidth: number,
): string {
  const key = `${PREFIX}face-${w}x${h}-${fill}-${edge}-${edgeWidth}`;
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * ART_SCALE);
  canvas.height = Math.ceil(h * ART_SCALE);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  ctx.scale(ART_SCALE, ART_SCALE);
  const inset = edgeWidth / 2;
  ctx.beginPath();
  ctx.roundRect(inset, inset, w - edgeWidth, h - edgeWidth, Math.min(12, h / 3));
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = edgeWidth;
  ctx.strokeStyle = edge;
  ctx.stroke();
  scene.textures.addCanvas(key, canvas);
  return key;
}

/** Removes every texture this game made. */
export function dropTextures(scene: Phaser.Scene): void {
  for (const key of scene.textures.getTextureKeys()) {
    if (key.startsWith(PREFIX)) scene.textures.remove(key);
  }
}
