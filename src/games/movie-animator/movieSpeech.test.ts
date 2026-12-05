import { describe, expect, it } from 'vitest';
import { paintSpeechBubble, speechAnchor } from './movieSpeech';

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
});
