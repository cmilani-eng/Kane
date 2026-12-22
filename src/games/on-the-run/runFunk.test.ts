import { describe, expect, it } from 'vitest';
import { funkStep } from './runFunk';

describe('On the Run funk loop', () => {
  const bar = Array.from({ length: 16 }, (_, i) => funkStep(i));

  it('puts the kick on the one and the three, and the clap on the two and the four', () => {
    expect(bar[0].kick && bar[8].kick).toBe(true);
    expect(bar[4].clap && bar[12].clap).toBe(true);
    expect(bar[4].kick || bar[12].kick).toBe(false);
  });

  it('keeps the bass in E minor pentatonic, with rests', () => {
    const scale = [0, 3, 5, 7, 10, 12].map((n) => 82.41 * 2 ** (n / 12));
    const notes = bar.map((step) => step.bass).filter((hz) => hz > 0);
    expect(notes.length).toBeGreaterThan(6);
    expect(notes.length).toBeLessThan(16);
    for (const hz of notes) expect(scale.some((want) => Math.abs(want - hz) < 0.01)).toBe(true);
  });

  it('loops every bar and plays a hi-hat on every sixteenth', () => {
    expect(funkStep(16)).toEqual(bar[0]);
    expect(funkStep(37)).toEqual(bar[5]);
    expect(bar.every((step) => step.hat > 0)).toBe(true);
  });
});
