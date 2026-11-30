import { describe, expect, it } from 'vitest';
import {
  budgetMs,
  CHAPTER_PACE,
  CHAPTERS,
  chapterLevel,
  chapterLevels,
  clampChapter,
  MOCK_CHAPTER,
  RAID_SIZE,
  SECONDS_PER_MARK,
  TIMER_FACTOR,
  starsFor,
  weakestCodes,
  xpFor,
} from './progression';
import { createRng } from './satsRandom';

describe('progression', () => {
  it('clamps chapters to 1..CHAPTERS', () => {
    expect(clampChapter(0)).toBe(1);
    expect(clampChapter(99)).toBe(CHAPTERS);
    expect(clampChapter(3.7)).toBe(4);
  });

  it('centres chapter level on the chapter number', () => {
    expect(chapterLevel(1)).toBe(1);
    expect(chapterLevel(5)).toBe(5);
  });

  it('builds raid levels around the chapter, sorted easiest first', () => {
    const levels = chapterLevels(3, RAID_SIZE.arithmetic, createRng(42));
    expect(levels).toHaveLength(RAID_SIZE.arithmetic);
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i]!).toBeGreaterThanOrEqual(levels[i - 1]!);
    }
    expect(levels.every((l) => l >= 1 && l <= 5)).toBe(true);
  });

  it('budgets real-pace time for chapter 4 standard timer', () => {
    const ms = budgetMs('arithmetic', 1, MOCK_CHAPTER, 'standard');
    expect(ms).toBe(Math.round(SECONDS_PER_MARK.arithmetic * CHAPTER_PACE[3]! * 1000));
  });

  it('returns null budget when the timer is off', () => {
    expect(budgetMs('grammar', 2, 2, 'off')).toBeNull();
    expect(TIMER_FACTOR.off).toBeNull();
  });

  it('awards stars and XP from marks', () => {
    expect(starsFor(9, 10, true)).toBe(3);
    expect(starsFor(7, 10, false)).toBe(2);
    expect(xpFor(5, 2)).toBe(5 * 10 + 2 * 20);
  });

  it('picks the weakest codes with enough attempts', () => {
    expect(
      weakestCodes({
        a: { a: 4, c: 1 },
        b: { a: 2, c: 1 },
        c: { a: 1, c: 0 },
      }),
    ).toEqual(['a', 'b']);
  });
});
