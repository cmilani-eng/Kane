import { describe, expect, it } from 'vitest';
import { STORAGE_KEY, bankRun, emptyProgress, loadProgress, meetKinds, saveProgress } from './zombieStore';

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [[STORAGE_KEY, initial]]);
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe('saved progress', () => {
  it('starts with only the green zombie in the index', () => {
    expect(loadProgress(memory())).toEqual({ bestWave: 0, bestScore: 0, seen: ['green'], popped: {}, practiceStreak: 0 });
  });

  it('comes back as it was saved', () => {
    const storage = memory();
    const progress = { bestWave: 7, bestScore: 2310, seen: ['green', 'blue', 'yellow'] as const, popped: { green: 40, blue: 3 }, practiceStreak: 12 };
    saveProgress({ ...progress, seen: [...progress.seen] }, storage);
    expect(loadProgress(storage)).toEqual(progress);
  });

  it.each(['not json', '42', 'null', '[]', '{"seen":"all","popped":[1,2],"bestWave":"lots"}'])('survives a broken value: %s', (text) => {
    expect(loadProgress(memory(text))).toEqual(emptyProgress());
  });

  it('keeps only real kinds and whole, sane numbers', () => {
    const text = JSON.stringify({ bestWave: 3.9, bestScore: -5, seen: ['purple', 'tetris', 7, 'blue'], popped: { blue: 2.5, tetris: 9, red: -1 }, practiceStreak: 1e12 });
    expect(loadProgress(memory(text))).toEqual({
      bestWave: 3,
      bestScore: 0,
      // Index order, and green is always known.
      seen: ['green', 'blue', 'purple'],
      popped: { blue: 2 },
      practiceStreak: 9_999_999,
    });
  });
});

describe('meeting zombies', () => {
  it('adds new kinds in index order', () => {
    expect(meetKinds(emptyProgress(), ['yellow', 'blue']).seen).toEqual(['green', 'blue', 'yellow']);
  });

  it('hands back the same progress when nothing is new, so there is nothing to save', () => {
    const progress = emptyProgress();
    expect(meetKinds(progress, ['green'])).toBe(progress);
  });
});

describe('banking a run', () => {
  const run = { mode: 'waves' as const, wave: 4, score: 600, seen: ['green', 'blue'] as const, popped: { green: 10, blue: 4 }, bestStreak: 9 };

  it('keeps the best wave and score, and adds up what was popped', () => {
    const once = bankRun(emptyProgress(), run);
    expect(once).toMatchObject({ bestWave: 4, bestScore: 600, seen: ['green', 'blue'], popped: { green: 10, blue: 4 } });
    const twice = bankRun(once, { ...run, wave: 2, score: 900, popped: { green: 5 } });
    expect(twice).toMatchObject({ bestWave: 4, bestScore: 900, popped: { green: 15, blue: 4 } });
  });

  it('takes only the streak from the practice range: its zombies are cardboard', () => {
    const before = bankRun(emptyProgress(), run);
    const after = bankRun(before, { ...run, mode: 'practice', wave: 0, score: 5000, seen: ['red'], popped: { red: 30 }, bestStreak: 14 });
    expect(after).toEqual({ ...before, practiceStreak: 14 });
  });
});
