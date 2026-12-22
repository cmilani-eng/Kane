import { describe, expect, it } from 'vitest';
import { paintSpeechBubble, speechAnchor, bubbleBox, wrapSpeech } from './movieSpeech';

describe('movieSpeech', () => {
  it('paints a bubble and reports its height', () => {
    const calls: string[] = [];
    const ctx = {
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      beginPath: () => calls.push('begin'),
      moveTo: () => undefined,
      lineTo: () => undefined,
      arcTo: () => undefined,
      closePath: () => undefined,
      fill: () => calls.push('fill'),
      stroke: () => calls.push('stroke'),
      fillText: (text: string) => calls.push(`text:${text}`),
      fillRect: () => undefined,
      measureText: (text: string) => ({ width: text.length * 8 }),
      createLinearGradient: undefined,
      font: '',
      textAlign: 'center',
      textBaseline: 'middle',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'round',
    } as unknown as CanvasRenderingContext2D;

    const h = paintSpeechBubble(ctx, 100, 80, 'Hi!', 1);
    expect(h).toBeGreaterThan(10);
    expect(calls).toContain('text:Hi!');
    expect(paintSpeechBubble(ctx, 0, 0, '   ')).toBe(0);
  });

  it('anchors the bubble above the figure', () => {
    expect(speechAnchor(200, 80)).toBeLessThan(200);
  });

  it('wraps a long speech into lines and keeps its bubble on the stage', () => {
    expect(wrapSpeech('Hi there')).toEqual(['Hi there']);
    const long = 'The quick brown fox jumps over the lazy dog. '.repeat(13).slice(0, 560);
    const lines = wrapSpeech(long);
    expect(lines.length).toBeGreaterThan(8);
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(46);
    expect(lines.join(' ')).toBe(long.trim());
    // One endless word is cut rather than left to run off the card.
    expect(wrapSpeech('x'.repeat(100)).every((l) => l.length <= 46)).toBe(true);
    const box = bubbleBox(10, 20, long, 1, { x: 0, y: 0, w: 400 })!;
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.left + box.w).toBeLessThanOrEqual(400);
    expect(box.top).toBeGreaterThanOrEqual(0);
  });
});
