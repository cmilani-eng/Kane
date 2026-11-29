import { describe, expect, it } from 'vitest';
import { emptyProgress, type Progress } from './ragdollRules';
import { STORAGE_KEY, loadProgress, saveProgress } from './ragdollStore';

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [[STORAGE_KEY, initial]]);
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

const saved: Progress = { stars: 40, total: 190, unlocked: ['balloon', 'fan'], goals: ['liftoff'], sound: false };

describe('saved progress', () => {
  it('is kept under a versioned key', () => {
    expect(STORAGE_KEY).toBe('kane.ragdollPhysics.v1');
  });

  it('comes back as it was saved', () => {
    const storage = memory();
    saveProgress(saved, storage);
    expect(loadProgress(storage)).toEqual(saved);
  });

  it.each([
    ['nothing saved', undefined],
    ['broken text', '{"stars":'],
    ['a number', '42'],
    ['null', 'null'],
    ['a list', '[1,2,3]'],
  ])('starts fresh from %s', (_name, text) => {
    expect(loadProgress(memory(text))).toEqual(emptyProgress());
  });

  it('keeps only what makes sense in a hand-edited value', () => {
    const odd = JSON.stringify({
      stars: -30,
      total: 'lots',
      unlocked: ['cannon', 'tank', 7, 'crate', 'cannon'],
      goals: ['spin', 'fly to the moon', null],
      sound: 'yes',
    });
    expect(loadProgress(memory(odd))).toEqual({ stars: 0, total: 0, unlocked: ['cannon'], goals: ['spin'], sound: true });
  });

  it('never has fewer stars in all than in hand, and counts whole stars', () => {
    expect(loadProgress(memory('{"stars":75.8,"total":10}'))).toMatchObject({ stars: 75, total: 75 });
  });

  it('copes with storage that is missing or refuses', () => {
    const refusing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    expect(loadProgress(refusing)).toEqual(emptyProgress());
    expect(() => saveProgress(saved, refusing)).not.toThrow();
    expect(loadProgress(null)).toEqual(emptyProgress());
    expect(() => saveProgress(saved, null)).not.toThrow();
  });
});
