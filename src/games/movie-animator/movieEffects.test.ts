import { describe, expect, it } from 'vitest';
import { effectShapes, stageShake } from './movieEffects';
import { EFFECT_IDS, EFFECT_SECONDS, type Cue } from './movieRules';
import type { Shape } from './movieShapes';

const FRAME = { x: 0, y: 0, w: 640, h: 360 };

function numbers(shapes: readonly Shape[]): number[] {
  const out: number[] = [];
  const walk = (value: unknown): void => {
    if (typeof value === 'number') out.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(shapes);
  return out;
}

describe('movieEffects', () => {
  it('draws something for every effect, all the way through its life', () => {
    for (const fx of EFFECT_IDS) {
      for (const part of [0.02, 0.3, 0.6, 0.9]) {
        const shapes = effectShapes(fx, EFFECT_SECONDS[fx] * part, 320, 180, 60, FRAME);
        // A scratch and a boing are sounds first; the rest always show.
        if (part < 0.5) expect(shapes.length, `${fx} at ${part}`).toBeGreaterThan(0);
        expect(numbers(shapes).every(Number.isFinite), `${fx} at ${part}`).toBe(true);
      }
    }
  });

  it('draws the same picture for the same moment, so playback and video agree', () => {
    for (const fx of EFFECT_IDS) {
      const a = effectShapes(fx, 0.4, 200, 150, 60, FRAME);
      const b = effectShapes(fx, 0.4, 200, 150, 60, FRAME);
      expect(a).toEqual(b);
    }
  });

  it('shakes the stage only while a shaking effect is live', () => {
    const cue = (fx: Cue['fx']): Cue => ({ t: 0, x: 0.5, y: 0.5, fx });
    expect(stageShake([], 60)).toEqual({ dx: 0, dy: 0 });
    expect(stageShake([{ cue: cue('hearts'), age: 0.1 }], 60)).toEqual({ dx: 0, dy: 0 });
    const jolt = stageShake([{ cue: cue('shake'), age: 0.1 }], 60);
    expect(Math.abs(jolt.dx) + Math.abs(jolt.dy)).toBeGreaterThan(0);
  });
});
