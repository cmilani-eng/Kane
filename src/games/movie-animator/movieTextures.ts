/**
 * Movie Animator — turns the canvas painters into Phaser textures, once each. Canvas gives real
 * gradients and soft shadows, which Phaser Graphics cannot draw, and a texture is painted once
 * instead of rebuilt every frame. Every key starts with `movie-`.
 *
 * Called by: movieHud.ts, MovieAnimatorScene.ts
 */
import type Phaser from 'phaser';
import { ICON_BOX, type Painter } from './movieIcons';

const PREFIX = 'movie-';
const SCALE = 2;

function canvasFor(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w * SCALE));
  canvas.height = Math.max(1, Math.ceil(h * SCALE));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  ctx.scale(SCALE, SCALE);
  return [canvas, ctx];
}

/** A square picture centred on the origin, `ICON_BOX` across. */
export function iconTexture(scene: Phaser.Scene, name: string, paint: Painter): string {
  const key = `${PREFIX}icon-${name}`;
  if (scene.textures.exists(key)) return key;
  const [canvas, ctx] = canvasFor(ICON_BOX, ICON_BOX);
  ctx.translate(ICON_BOX / 2, ICON_BOX / 2);
  paint(ctx);
  scene.textures.addCanvas(key, canvas);
  return key;
}

export interface FaceLook {
  readonly fill: string;
  readonly fillTo?: string;
  readonly edge: string;
  readonly edgeWidth?: number;
  readonly radius?: number;
  /** A coloured halo outside the edge, for the key that is switched on. */
  readonly glow?: string;
}

/** A rounded button face of one size and colouring, painted once and reused. */
export function faceTexture(scene: Phaser.Scene, w: number, h: number, look: FaceLook): string {
  const edgeWidth = look.edgeWidth ?? 1.5;
  const radius = look.radius ?? Math.min(14, h / 3);
  const key = `${PREFIX}face-${Math.round(w)}x${Math.round(h)}-${look.fill}-${look.fillTo ?? ''}-${look.edge}-${edgeWidth}-${radius}-${look.glow ?? ''}`;
  if (scene.textures.exists(key)) return key;

  const pad = look.glow ? 7 : 0;
  const [canvas, ctx] = canvasFor(w + pad * 2, h + pad * 2);
  const inset = edgeWidth / 2 + pad;
  const shape = (): void => {
    ctx.beginPath();
    ctx.roundRect(inset, inset, w - edgeWidth, h - edgeWidth, radius);
  };

  if (look.glow) {
    ctx.save();
    ctx.shadowColor = look.glow;
    ctx.shadowBlur = 12;
    shape();
    ctx.fillStyle = look.glow;
    ctx.fill();
    ctx.restore();
  }

  shape();
  if (look.fillTo) {
    const grad = ctx.createLinearGradient(0, pad, 0, pad + h);
    grad.addColorStop(0, look.fill);
    grad.addColorStop(1, look.fillTo);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = look.fill;
  }
  ctx.fill();
  ctx.lineWidth = edgeWidth;
  ctx.strokeStyle = look.edge;
  ctx.stroke();

  scene.textures.addCanvas(key, canvas);
  return key;
}

/** Pads a face texture leaves around its glow, so the image can be sized to match. */
export function facePad(look: FaceLook): number {
  return look.glow ? 7 : 0;
}

/** Paints any picture at an exact pixel size (backdrops, the dock panel). */
export function panelTexture(
  scene: Phaser.Scene,
  name: string,
  w: number,
  h: number,
  paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): string {
  const key = `${PREFIX}${name}-${Math.round(w)}x${Math.round(h)}`;
  if (scene.textures.exists(key)) return key;
  const [canvas, ctx] = canvasFor(w, h);
  paint(ctx, w, h);
  scene.textures.addCanvas(key, canvas);
  return key;
}

/**
 * Removes the textures that were painted for one window size (dock, backdrops, key faces) and
 * keeps the size-free pictures (icons). The scale mode resizes with the window, and every new
 * size paints a full set, so a resize that does not call this grows memory until the scene ends.
 */
export function dropSizedTextures(scene: Phaser.Scene): void {
  const icons = `${PREFIX}icon-`;
  for (const key of scene.textures.getTextureKeys()) {
    if (key.startsWith(PREFIX) && !key.startsWith(icons)) scene.textures.remove(key);
  }
}

/** Removes every texture this game made. */
export function dropTextures(scene: Phaser.Scene): void {
  for (const key of scene.textures.getTextureKeys()) {
    if (key.startsWith(PREFIX)) scene.textures.remove(key);
  }
}
