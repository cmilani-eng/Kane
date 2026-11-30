import { describe, expect, it } from 'vitest';
import { loadJson, removeJson, saveJson, type RemovableStorage } from './deviceJsonStore';

function memoryStore(seed: Record<string, string> = {}): RemovableStorage {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('deviceJsonStore', () => {
  it('loads empty when missing or storage is null', () => {
    expect(loadJson('k', () => ({ n: 0 }), (r) => r as { n: number }, null)).toEqual({ n: 0 });
    expect(loadJson('k', () => ({ n: 0 }), (r) => r as { n: number }, memoryStore())).toEqual({ n: 0 });
  });

  it('round-trips JSON through clean', () => {
    const storage = memoryStore();
    saveJson('k', { n: 3 }, storage);
    const value = loadJson(
      'k',
      () => ({ n: 0 }),
      (raw) => {
        const r = raw as { n?: unknown };
        return { n: typeof r.n === 'number' ? r.n : 0 };
      },
      storage,
    );
    expect(value).toEqual({ n: 3 });
  });

  it('returns empty on bad JSON', () => {
    const storage = memoryStore({ k: '{not-json' });
    expect(loadJson('k', () => 'empty', () => 'cleaned', storage)).toBe('empty');
  });

  it('removes a key', () => {
    const storage = memoryStore({ k: '"x"' });
    removeJson('k', storage);
    expect(storage.getItem('k')).toBeNull();
  });
});
