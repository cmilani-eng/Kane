/**
 * Movie Animator — pictures as plain lists of shapes. The cast, the props and the effects are
 * each worked out once as discs, polygons and thick lines, and two small painters put the same
 * list on the Phaser stage or on a 2D canvas (dock pictures and the video export). So a figure
 * looks the same wherever it is drawn, and the shape lists can be tested without a screen.
 *
 * Called by: movieFigure.ts, movieEffects.ts, movieArt.ts, movieExport.ts, movieIcons.ts
 * Tested by: movieFigure.test.ts, movieEffects.test.ts
 */
import type Phaser from 'phaser';

/** Colours are 0xRRGGBB; `a` is opacity (1 when left out). */
export type Shape =
  | { readonly k: 'disc'; readonly x: number; readonly y: number; readonly r: number; readonly c: number; readonly a?: number }
  | {
      readonly k: 'oval';
      readonly x: number;
      readonly y: number;
      readonly rx: number;
      readonly ry: number;
      readonly c: number;
      readonly a?: number;
    }
  | {
      readonly k: 'ring';
      readonly x: number;
      readonly y: number;
      readonly r: number;
      readonly w: number;
      readonly c: number;
      readonly a?: number;
    }
  /** A filled polygon; `p` is x0, y0, x1, y1, … */
  | { readonly k: 'poly'; readonly p: readonly number[]; readonly c: number; readonly a?: number }
  /** A line through the points of `p`, `w` thick, with round ends and corners. */
  | { readonly k: 'line'; readonly p: readonly number[]; readonly w: number; readonly c: number; readonly a?: number }
  | {
      readonly k: 'box';
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
      readonly r: number;
      readonly c: number;
      readonly a?: number;
    }
  /** A tint over the whole stage, for a flash or coloured light. */
  | { readonly k: 'wash'; readonly c: number; readonly a: number };

export interface Frame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Mixes a colour towards white (amount above 0) or black (below 0). */
export function shade(color: number, amount: number): number {
  const mix = (channel: number): number => {
    const target = amount >= 0 ? 255 : 0;
    return Math.round(channel + (target - channel) * Math.min(1, Math.abs(amount)));
  };
  return (mix((color >> 16) & 255) << 16) | (mix((color >> 8) & 255) << 8) | mix(color & 255);
}

export const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

/** Draws shapes with Phaser Graphics. `frame` is the stage, for a wash. */
export function drawShapes(g: Phaser.GameObjects.Graphics, shapes: readonly Shape[], frame?: Frame): void {
  for (const s of shapes) {
    const a = s.a ?? 1;
    if (a <= 0) continue;
    switch (s.k) {
      case 'disc':
        g.fillStyle(s.c, a);
        g.fillCircle(s.x, s.y, s.r);
        break;
      case 'oval':
        g.fillStyle(s.c, a);
        g.fillEllipse(s.x, s.y, s.rx * 2, s.ry * 2);
        break;
      case 'ring':
        g.lineStyle(s.w, s.c, a);
        g.strokeCircle(s.x, s.y, s.r);
        break;
      case 'poly':
        g.fillStyle(s.c, a);
        g.beginPath();
        g.moveTo(s.p[0]!, s.p[1]!);
        for (let i = 2; i < s.p.length; i += 2) g.lineTo(s.p[i]!, s.p[i + 1]!);
        g.closePath();
        g.fillPath();
        break;
      case 'line':
        g.lineStyle(s.w, s.c, a);
        g.beginPath();
        g.moveTo(s.p[0]!, s.p[1]!);
        for (let i = 2; i < s.p.length; i += 2) g.lineTo(s.p[i]!, s.p[i + 1]!);
        g.strokePath();
        // Graphics lines end square; a dot on every point rounds the ends and the corners.
        if (s.w >= 2.5) {
          g.fillStyle(s.c, a);
          for (let i = 0; i < s.p.length; i += 2) g.fillCircle(s.p[i]!, s.p[i + 1]!, s.w / 2);
        }
        break;
      case 'box':
        g.fillStyle(s.c, a);
        g.fillRoundedRect(s.x, s.y, s.w, s.h, Math.min(s.r, s.w / 2, s.h / 2));
        break;
      case 'wash':
        if (frame) {
          g.fillStyle(s.c, a);
          g.fillRoundedRect(frame.x, frame.y, frame.w, frame.h, 16);
        }
        break;
    }
  }
}

/** Paints the same shapes on a 2D canvas. */
export function paintShapes(ctx: CanvasRenderingContext2D, shapes: readonly Shape[], frame?: Frame): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of shapes) {
    const a = s.a ?? 1;
    if (a <= 0) continue;
    ctx.globalAlpha = a;
    const color = css(s.c);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    switch (s.k) {
      case 'disc':
        ctx.beginPath();
        ctx.arc(s.x, s.y, Math.max(0, s.r), 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'oval':
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, Math.max(0, s.rx), Math.max(0, s.ry), 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'ring':
        ctx.lineWidth = s.w;
        ctx.beginPath();
        ctx.arc(s.x, s.y, Math.max(0, s.r), 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'poly':
        ctx.beginPath();
        ctx.moveTo(s.p[0]!, s.p[1]!);
        for (let i = 2; i < s.p.length; i += 2) ctx.lineTo(s.p[i]!, s.p[i + 1]!);
        ctx.closePath();
        ctx.fill();
        break;
      case 'line':
        ctx.lineWidth = s.w;
        ctx.beginPath();
        ctx.moveTo(s.p[0]!, s.p[1]!);
        for (let i = 2; i < s.p.length; i += 2) ctx.lineTo(s.p[i]!, s.p[i + 1]!);
        ctx.stroke();
        break;
      case 'box':
        ctx.beginPath();
        ctx.roundRect(s.x, s.y, s.w, s.h, Math.min(s.r, s.w / 2, s.h / 2));
        ctx.fill();
        break;
      case 'wash':
        if (frame) ctx.fillRect(frame.x, frame.y, frame.w, frame.h);
        break;
    }
  }
  ctx.restore();
}
