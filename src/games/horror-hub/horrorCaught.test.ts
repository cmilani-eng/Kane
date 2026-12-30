import { describe, expect, it } from 'vitest';
import { GRIPS } from './horrorCaught';
import { CAUGHT, EATEN, STAB, type Goal } from './horrorRules';

describe('being caught', () => {
  it('brings him near, ends in the dark before the panel opens, and shakes nobody who asked for less movement', () => {
    for (const goal of Object.keys(CAUGHT) as Goal[]) {
      const { end, ...beats } = CAUGHT[goal];
      const times: number[] = [...Object.values(beats as Record<string, number>), end];
      expect(times, goal).toEqual([...times].sort((a, b) => a - b));
      for (let t = 0; t < end; t += 1 / 60) {
        const [grip, gentle] = [GRIPS[goal](t, t, false), GRIPS[goal](t, t, true)];
        for (const value of Object.values(grip).flat()) if (typeof value === 'number') expect(Number.isFinite(value), `${goal} ${t}`).toBe(true);
        expect([gentle.hit ?? 0, gentle.wide ?? 0, gentle.sag ?? 0], goal).toEqual([0, 0, 0]);
      }
      const last = GRIPS[goal](end - 0.1, 9, false);
      expect(last.shut === 1 || last.light === 0, goal).toBe(true);
    }
  });

  it('has the man in the house hold up his claws, draw them back, hold them there, and then put in one hand and then the other', () => {
    const at = (caught: number): unknown => GRIPS.chores(caught, 0, false).strike;
    expect(at(STAB.comes)).toEqual({ up: 0, back: 0, hits: [0, 0] });
    expect(at(STAB.shows)).toEqual({ up: 1, back: 0, hits: [0, 0] });
    expect(at(STAB.drawn)).toEqual({ up: 1, back: 1, hits: [0, 0] });
    expect(at(STAB.first - 0.15)).toEqual({ up: 1, back: 1, hits: [0, 0] });
    expect(at(STAB.first)).toEqual({ up: 1, back: 1, hits: [1, 0] });
    expect(at(STAB.last)).toEqual({ up: 1, back: 1, hits: [1, 1] });
    expect([GRIPS.chores(STAB.last - 0.05, 0, false).shut! < 0.5, GRIPS.chores(STAB.last, 0, false).shut]).toEqual([true, 1]);
  });

  it('has the last creature look at you with its mouth all but closed, and then bite more than once', () => {
    expect(GRIPS.rush(EATEN.eyes + 0.2, 0, false).open).toBeLessThan(0.3);
    let bites = 0;
    let shut = false;
    for (let t = EATEN.bites; t < EATEN.gone; t += 1 / 60) {
      const now = GRIPS.rush(t, t, false).open! < 0.5;
      if (now && !shut) bites++;
      shut = now;
    }
    expect(bites).toBeGreaterThan(1);
  });
});
