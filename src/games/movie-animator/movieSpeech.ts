/**
 * Movie Animator — speech bubbles for the stage, the dock cells and the video export.
 * One painter, three hosts: Phaser Graphics, canvas-2D icons, and the offscreen recorder.
 *
 * Called by: movieArt.ts, movieIcons.ts, movieExport.ts
 * Tested by: movieSpeech.test.ts
 */
import type Phaser from 'phaser';

/** Soft rounded bubble centred above (cx, cy). Returns the height it occupied. */
export function paintSpeechBubble(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  scale = 1,
): number {
  const line = text.trim().slice(0, 28);
  if (!line) return 0;
  const fontSize = Math.max(10, Math.round(13 * scale));
  ctx.save();
  ctx.font = `800 ${fontSize}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const padX = 10 * scale;
  const padY = 6 * scale;
  const tw = Math.min(160 * scale, ctx.measureText(line).width);
  const bw = tw + padX * 2;
  const bh = fontSize + padY * 2;
  const left = cx - bw / 2;
  const top = cy - bh;
  const r = Math.min(10 * scale, bh / 2);

  // Soft shadow, then the white card, then a cyan edge so it reads on every set.
  ctx.fillStyle = 'rgba(7,16,28,0.28)';
  roundRect(ctx, left + 1.5 * scale, top + 2 * scale, bw, bh, r);
  ctx.fill();
  ctx.fillStyle = '#f4f8ff';
  roundRect(ctx, left, top, bw, bh, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(123,224,255,0.7)';
  ctx.lineWidth = Math.max(1, 1.4 * scale);
  roundRect(ctx, left, top, bw, bh, r);
  ctx.stroke();

  // A little tail pointing at the speaker.
  ctx.fillStyle = '#f4f8ff';
  ctx.beginPath();
  ctx.moveTo(cx - 5 * scale, top + bh - 1);
  ctx.lineTo(cx, top + bh + 7 * scale);
  ctx.lineTo(cx + 5 * scale, top + bh - 1);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#132033';
  ctx.fillText(line, cx, top + bh / 2 + 0.5);
  ctx.restore();
  return bh + 8 * scale;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Phaser port of the same bubble, drawn above a stickman or 3D stand-in. */
export function drawSpeechBubble(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  text: string,
  scale = 1,
): void {
  const line = text.trim().slice(0, 28);
  if (!line) return;
  // Phaser Graphics has no text, so the scene layers a Text object; here we only paint the card.
  const fontSize = Math.max(10, Math.round(13 * scale));
  const padX = 10 * scale;
  const padY = 6 * scale;
  // Rough width: ~0.55em per character keeps the card snug without measuring.
  const tw = Math.min(160 * scale, line.length * fontSize * 0.58);
  const bw = tw + padX * 2;
  const bh = fontSize + padY * 2;
  const left = cx - bw / 2;
  const top = cy - bh;
  const r = Math.min(10 * scale, bh / 2);

  g.fillStyle(0x07101c, 0.28);
  g.fillRoundedRect(left + 1.5 * scale, top + 2 * scale, bw, bh, r);
  g.fillStyle(0xf4f8ff, 1);
  g.fillRoundedRect(left, top, bw, bh, r);
  g.lineStyle(Math.max(1, 1.4 * scale), 0x7be0ff, 0.7);
  g.strokeRoundedRect(left, top, bw, bh, r);
  g.fillStyle(0xf4f8ff, 1);
  g.fillTriangle(cx - 5 * scale, top + bh - 1, cx, top + bh + 7 * scale, cx + 5 * scale, top + bh - 1);
}

/** Where the bubble sits relative to a figure of the given scale. */
export function speechAnchor(cy: number, scale: number): number {
  return cy - scale * 0.72;
}
