/**
 * Movie Animator — speech bubbles for the stage, the dock cells and the video export.
 * One painter, three hosts: Phaser Graphics, canvas-2D icons, and the offscreen recorder.
 *
 * Called by: movieArt.ts, movieIcons.ts, movieExport.ts
 * Tested by: movieSpeech.test.ts
 */
import type Phaser from 'phaser';

/** The widest a line of a long speech runs, in letters. */
const WIDEST_LINE = 46;

/** Breaks a speech into lines: a short one stays whole, a long one makes a block about three times as wide as tall. */
export function wrapSpeech(text: string): string[] {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean.length <= 28) return clean ? [clean] : [];
  const perLine = Math.min(WIDEST_LINE, Math.max(22, Math.ceil(Math.sqrt(clean.length * 4.2))));
  const lines: string[] = [];
  let line = '';
  for (let word of clean.split(' ')) {
    // A word longer than a line is cut to fit.
    while (word.length > perLine) {
      if (line) lines.push(line);
      lines.push(word.slice(0, perLine));
      word = word.slice(perLine);
      line = '';
    }
    if (line && line.length + 1 + word.length > perLine) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** The part of the picture a bubble must stay inside. */
export interface BubbleBounds {
  readonly x: number;
  readonly y: number;
  readonly w: number;
}

/** Where a bubble's card sits and what goes in it, the same for every painter. */
export interface BubbleBox {
  readonly lines: readonly string[];
  readonly fontSize: number;
  readonly lineH: number;
  readonly left: number;
  readonly top: number;
  readonly w: number;
  readonly h: number;
}

/**
 * Lays a bubble out above (cx, cy). `widthOf` measures a line; left out, the width is judged from
 * the letter count, which is what the Phaser painter (with no text to measure) uses.
 */
export function bubbleBox(
  cx: number,
  cy: number,
  text: string,
  scale = 1,
  bounds?: BubbleBounds,
  widthOf?: (line: string, fontSize: number) => number,
): BubbleBox | null {
  const lines = wrapSpeech(text);
  if (lines.length === 0) return null;
  // A long speech is set a little smaller so it takes up less of the stage.
  const fontSize = Math.max(10, Math.round(13 * scale * (lines.length > 8 ? 0.7 : lines.length > 4 ? 0.85 : 1)));
  const lineH = Math.round(fontSize * 1.25);
  const padX = 10 * scale;
  const padY = 6 * scale;
  const tw = Math.max(...lines.map((line) => (widthOf ? widthOf(line, fontSize) : line.length * fontSize * 0.58)));
  const w = tw + padX * 2;
  const h = fontSize + (lines.length - 1) * lineH + padY * 2;
  let left = cx - w / 2;
  let top = cy - h;
  if (bounds) {
    left = Math.max(bounds.x + 4, Math.min(bounds.x + bounds.w - w - 4, left));
    top = Math.max(bounds.y + 4, top);
  }
  return { lines, fontSize, lineH, left, top, w, h };
}

/** Soft rounded bubble above (cx, cy), kept inside `bounds` when given. Returns the height it occupied. */
export function paintSpeechBubble(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  scale = 1,
  bounds?: BubbleBounds,
): number {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const box = bubbleBox(cx, cy, text, scale, bounds, (line, size) => {
    ctx.font = `800 ${size}px Inter, system-ui, sans-serif`;
    return ctx.measureText(line).width;
  });
  if (!box) {
    ctx.restore();
    return 0;
  }
  const { left, top, w: bw, h: bh } = box;
  ctx.font = `800 ${box.fontSize}px Inter, system-ui, sans-serif`;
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
  const first = top + bh / 2 - ((box.lines.length - 1) * box.lineH) / 2 + 0.5;
  box.lines.forEach((line, n) => ctx.fillText(line, left + bw / 2, first + n * box.lineH));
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

/** Phaser port of the same bubble. Returns its box, so the scene can lay the words over the card. */
export function drawSpeechBubble(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  text: string,
  scale = 1,
  bounds?: BubbleBounds,
): BubbleBox | null {
  // Phaser Graphics has no text, so the scene layers a Text object; here we only paint the card.
  const box = bubbleBox(cx, cy, text, scale, bounds);
  if (!box) return null;
  const { left, top, w: bw, h: bh } = box;
  const r = Math.min(10 * scale, bh / 2);
  g.fillStyle(0x07101c, 0.28);
  g.fillRoundedRect(left + 1.5 * scale, top + 2 * scale, bw, bh, r);
  g.fillStyle(0xf4f8ff, 1);
  g.fillRoundedRect(left, top, bw, bh, r);
  g.lineStyle(Math.max(1, 1.4 * scale), 0x7be0ff, 0.7);
  g.strokeRoundedRect(left, top, bw, bh, r);
  g.fillStyle(0xf4f8ff, 1);
  g.fillTriangle(cx - 5 * scale, top + bh - 1, cx, top + bh + 7 * scale, cx + 5 * scale, top + bh - 1);
  return box;
}

/** Where the bubble sits relative to a figure of the given scale. */
export function speechAnchor(cy: number, scale: number): number {
  return cy - scale * 0.72;
}
