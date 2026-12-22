import { describe, expect, it } from 'vitest';
import { MUSIC_IDS } from './movieRules';
import { LOOP_STEPS, musicEvents, stepSeconds } from './movieSounds';

describe('movieSounds', () => {
  it('gives every track notes, in order, inside the window asked for', () => {
    for (const music of MUSIC_IDS) {
      const loop = stepSeconds(music) * LOOP_STEPS;
      const events = musicEvents(music, 0, loop);
      expect(events.length, music).toBeGreaterThan(10);
      for (let i = 0; i < events.length; i++) {
        expect(events[i]!.t).toBeGreaterThanOrEqual(0);
        expect(events[i]!.t).toBeLessThan(loop);
        if (i > 0) expect(events[i]!.t).toBeGreaterThanOrEqual(events[i - 1]!.t);
      }
    }
  });

  it('loops: the second time round plays the same notes one loop later', () => {
    const loop = stepSeconds('funk') * LOOP_STEPS;
    const first = musicEvents('funk', 0, loop);
    const second = musicEvents('funk', loop, loop * 2);
    expect(second).toHaveLength(first.length);
    expect(second[0]!.t - first[0]!.t).toBeCloseTo(loop, 6);
    expect(second[0]!.voice).toBe(first[0]!.voice);
  });

  it('never plays a note twice when the windows meet end to end', () => {
    const whole = musicEvents('chase', 0, 4);
    const parts = [...musicEvents('chase', 0, 1.3), ...musicEvents('chase', 1.3, 2.71), ...musicEvents('chase', 2.71, 4)];
    expect(parts).toHaveLength(whole.length);
  });

  it('returns nothing for an empty window', () => {
    expect(musicEvents('love', 2, 2)).toEqual([]);
  });

  it('plays faster tracks in shorter steps', () => {
    expect(stepSeconds('chase')).toBeLessThan(stepSeconds('spooky'));
  });
});
