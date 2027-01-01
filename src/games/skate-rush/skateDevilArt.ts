/**
 * Skate Rush 3 — the devil's part of a run (skateDevil.ts), drawn in the same flat cartoon style:
 * the rainbow behind the skater, his rays, the devil himself, the flash of the teleport and the
 * static he puts on the screen. Before each ray a dashed line shows the height it will come at.
 * What he says in the cutscene is in a speech bubble beside him; the scene passes the words in.
 *
 * Called by: src/games/skate-rush/skateArt.ts
 * Tested by: src/games/skate-rush/skateDevil.test.ts
 */
import { BOSS, CUTSCENE_STEPS, FLASH_STEPS, RAY, staticOn } from './skateDevil';
import { GROUND, SKATER_X, VIEW_H, VIEW_W, type Item, type Run } from './skateRules';

type Ctx = CanvasRenderingContext2D;

const FULL = Math.PI * 2;
const RAINBOW = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7'];
const RAY_RED = '#fb174d';

function triangle(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): void {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.fill();
}

/** Six bands through where the skater was on each of the last steps, a step's scroll apart. */
export function drawRainbow(ctx: Ctx, run: Run): void {
  const trail = run.devil?.trail;
  if (!trail?.length) return;
  const p = run.player;
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  RAINBOW.forEach((colour, band) => {
    const dy = 14 + band * 5;
    ctx.strokeStyle = colour;
    ctx.beginPath();
    ctx.moveTo(p.x + 12, p.y + dy);
    trail.forEach((y, i) => ctx.lineTo(p.x + 12 - (i + 1) * run.speed, y + dy));
    ctx.stroke();
  });
}

/** A low ray hugs the ground. A high one fills the air down to just over a standing skater. */
export function drawRay(ctx: Ctx, o: Item, frame: number): void {
  const bright = frame % 6 < 3 ? RAY_RED : '#ff6b8f';
  ctx.shadowColor = RAY_RED;
  ctx.shadowBlur = 18;
  if (o.high) {
    const bottom = GROUND - RAY.high;
    ctx.fillStyle = 'rgba(251, 23, 77, 0.3)';
    ctx.fillRect(o.x, 0, o.w, bottom);
    ctx.fillStyle = bright;
    ctx.fillRect(o.x, bottom - 10, o.w, 10);
  } else {
    ctx.fillStyle = bright;
    ctx.fillRect(o.x, GROUND - RAY.low, o.w, RAY.low);
    ctx.fillStyle = '#fff1f2';
    ctx.fillRect(o.x + 6, GROUND - RAY.low / 2 - 3, o.w - 12, 6);
  }
  ctx.shadowBlur = 0;
}

/** The devil, about his middle: wings, horns, a scowl, a grin and a pitchfork. */
function drawFigure(ctx: Ctx, cx: number, cy: number, scale: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#7f1d1d';
  triangle(ctx, -20, -5, -66, -40, -30, 24);
  triangle(ctx, 20, -5, 66, -40, 30, 24);
  ctx.fillStyle = '#fef3c7';
  triangle(ctx, -26, -24, -34, -58, -8, -34);
  triangle(ctx, 26, -24, 34, -58, 8, -34);
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(0, 0, 38, 0, FULL);
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.fillRect(-23, -12, 15, 11);
  ctx.fillRect(8, -12, 15, 11);
  ctx.fillStyle = '#111827';
  ctx.fillRect(-15, -9, 5, 8);
  ctx.fillRect(10, -9, 5, 8);
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-28, -22);
  ctx.lineTo(-6, -12);
  ctx.moveTo(28, -22);
  ctx.lineTo(6, -12);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 8, 20, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = '#fff';
  for (const x of [-14, -4, 6]) triangle(ctx, x, 8, x + 8, 8, x + 4, 17);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-50, 44);
  ctx.lineTo(-50, -44);
  ctx.moveTo(-62, -58);
  ctx.lineTo(-62, -44);
  ctx.lineTo(-38, -44);
  ctx.lineTo(-38, -58);
  ctx.moveTo(-50, -44);
  ctx.lineTo(-50, -62);
  ctx.stroke();
  ctx.restore();
}

/** Break a line into rows no wider than `width`, at the font the canvas is set to. */
function wrap(ctx: Ctx, text: string, width: number): string[] {
  const rows: string[] = [];
  for (const word of text.split(' ')) {
    const longer = rows.length > 0 ? `${rows[rows.length - 1]} ${word}` : word;
    if (rows.length > 0 && ctx.measureText(longer).width <= width) rows[rows.length - 1] = longer;
    else rows.push(word);
  }
  return rows;
}

/** Where the bubble's tail ends: just short of his pitchfork, level with his mouth. */
const TAIL_TIP = { x: 512, y: 206 } as const;
const BUBBLE = { x: 120, w: 350, middle: 170, row: 36, pad: 20, radius: 22 } as const;

/** Big enough to read when the picture is shrunk to a phone's width. */
function drawSpeech(ctx: Ctx, text: string): void {
  ctx.font = 'bold 30px sans-serif';
  const rows = wrap(ctx, text, BUBBLE.w - 2 * BUBBLE.pad);
  const { x, w, radius } = BUBBLE;
  const h = rows.length * BUBBLE.row + 2 * BUBBLE.pad;
  const y = BUBBLE.middle - h / 2;
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // The tail: filled a little way into the bubble to hide its edge there, outlined on its two open sides.
  const top = BUBBLE.middle + 4;
  triangle(ctx, x + w - 4, top, TAIL_TIP.x, TAIL_TIP.y, x + w - 4, top + 26);
  ctx.beginPath();
  ctx.moveTo(x + w, top);
  ctx.lineTo(TAIL_TIP.x, TAIL_TIP.y);
  ctx.lineTo(x + w, top + 26);
  ctx.stroke();
  ctx.fillStyle = '#7f1d1d';
  ctx.textAlign = 'center';
  rows.forEach((row, i) => ctx.fillText(row, x + w / 2, y + BUBBLE.pad + (i + 0.78) * BUBBLE.row));
  ctx.textAlign = 'left';
}

function whiteOut(ctx: Ctx, alpha: number): void {
  ctx.globalAlpha = Math.min(1, Math.max(0, alpha));
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.globalAlpha = 1;
}

/** Snow and tearing lines, thin enough that a ray still shows through. */
function drawStatic(ctx: Ctx): void {
  ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255, 255, 255, 0.55)' : 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(Math.random() * VIEW_W, Math.random() * VIEW_H, 8 + Math.random() * 50, 3);
  }
}

/**
 * Over everything else: the devil himself, the flash of the teleport, and his static. `speech` is
 * what he says in the cutscene, already in the player's language.
 */
export function drawDevil(ctx: Ctx, run: Run, speech?: string): void {
  const devil = run.devil;
  if (!devil) return;
  const { stage, wait } = devil;
  if (stage === 'cutscene') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // He drops into the picture, then hangs there. The run's own clock is stopped, so his is used.
    const drop = Math.min(1, (CUTSCENE_STEPS - wait) / 40);
    drawFigure(ctx, 640, -140 + 330 * drop + Math.sin(wait * 0.1) * 8, 2.2);
    // He speaks once he has arrived.
    if (speech && drop === 1) drawSpeech(ctx, speech);
    if (wait < FLASH_STEPS) whiteOut(ctx, 1 - wait / FLASH_STEPS);
    return;
  }
  if (stage === 'mines' && wait > 0) whiteOut(ctx, wait / FLASH_STEPS);
  if (stage !== 'boss') return;

  drawFigure(ctx, VIEW_W - 70, 150 + Math.sin(run.frame * 0.05) * 14, 1);
  if (devil.shots > 0 && wait <= BOSS.warn) {
    // Where his next ray will go.
    const y = devil.high ? GROUND - RAY.high - 5 : GROUND - RAY.low / 2;
    ctx.strokeStyle = 'rgba(251, 23, 77, 0.8)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(VIEW_W - 120, y);
    ctx.lineTo(SKATER_X + 70, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = RAY_RED;
    ctx.beginPath();
    ctx.arc(VIEW_W - 120, y, run.frame % 8 < 4 ? 11 : 8, 0, FULL);
    ctx.fill();
  }
  if (staticOn(devil, run.frame)) drawStatic(ctx);
}
