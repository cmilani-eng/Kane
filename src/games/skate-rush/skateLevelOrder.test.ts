/**
 * Skate Rush 3 — each level asks for more than the one before. The measure is the reaction time
 * the on-screen bot can get away with: at each step up, there is a reaction time with which it
 * survives every run on the easier level and not on the harder one.
 */
import { describe, expect, it } from 'vitest';
import type { LevelId } from './skateLevels';
import { SIGHT_RUNS, survivesOnSight } from './skateSight.testkit';

const survived = (level: LevelId, reaction: number): number =>
  SIGHT_RUNS.filter(({ board, seed }) => survivesOnSight(level, board, seed, reaction).ok).length;

describe('each level is harder than the one before', () => {
  it('Medium needs quicker reactions than Easy (0.3 s is enough for one, not the other)', () => {
    expect(survived('easy', 18)).toBe(SIGHT_RUNS.length);
    expect(survived('medium', 18)).toBeLessThanOrEqual(SIGHT_RUNS.length / 2);
  }, 120000);

  it('Hard needs quicker reactions than Medium (0.27 s is enough for one, never for the other)', () => {
    expect(survived('medium', 16)).toBe(SIGHT_RUNS.length);
    expect(survived('hard', 16)).toBe(0);
  }, 120000);

  it('Extreme is nearly impossible: 0.2 s, enough for nearly every Hard run, never survives it', () => {
    expect(survived('hard', 11)).toBe(SIGHT_RUNS.length);
    expect(survived('hard', 12)).toBeGreaterThanOrEqual(SIGHT_RUNS.length - 2);
    expect(survived('extreme', 12)).toBe(0);
  }, 120000);

  it('but not impossible: 0.15 s survives every Extreme run', () => {
    expect(survived('extreme', 9)).toBe(SIGHT_RUNS.length);
  }, 120000);
});
