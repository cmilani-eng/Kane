import { describe, expect, it } from 'vitest';
import { KEYS, PAIR_KEYS } from './fightKeys';

describe('two players at one keyboard', () => {
  it('each have a key for every move', () => {
    for (const keys of PAIR_KEYS) expect(Object.values(keys).sort()).toEqual(Object.values(KEYS).sort());
  });

  it('never share a key, with each other or with walking', () => {
    const used = [...'wasd', ...PAIR_KEYS.flatMap((keys) => Object.keys(keys))];
    expect(new Set(used).size).toBe(used.length);
  });
});
