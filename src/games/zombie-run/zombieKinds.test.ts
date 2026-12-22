import { describe, expect, it } from 'vitest';
import { KINDS, KIND_IDS, bitePips, buildOf, hpPips, indexKindOf, isKindId, speedPips } from './zombieKinds';

describe('the Zombie Index', () => {
  it('starts with green, then blue, and has lots of kinds', () => {
    expect(KIND_IDS[0]).toBe('green');
    expect(KIND_IDS[1]).toBe('blue');
    expect(KIND_IDS.length).toBeGreaterThanOrEqual(10);
  });

  it('brings in one kind a wave, in index order', () => {
    expect(KIND_IDS.map((id) => KINDS[id].wave)).toEqual(KIND_IDS.map((_, index) => index + 1));
  });

  it('gives every kind its own colour, so they can be told apart at a glance', () => {
    expect(new Set(KIND_IDS.map((id) => KINDS[id].skin)).size).toBe(KIND_IDS.length);
  });

  it('rates every kind from 1 to 5 on the index page', () => {
    for (const id of KIND_IDS) {
      for (const rating of [hpPips(KINDS[id]), speedPips(KINDS[id]), bitePips(KINDS[id])]) {
        expect(rating).toBeGreaterThanOrEqual(1);
        expect(rating).toBeLessThanOrEqual(5);
      }
    }
    expect(hpPips(KINDS.rainbow)).toBe(5);
    expect(speedPips(KINDS.blue)).toBeGreaterThan(speedPips(KINDS.green));
  });

  it('files a Splitter half under the Splitter', () => {
    expect(indexKindOf('mini')).toBe('pink');
    expect(indexKindOf('teal')).toBe('teal');
    expect(buildOf('mini').size).toBeLessThan(KINDS.pink.size);
    expect(isKindId('mini')).toBe(false);
    expect(isKindId('green')).toBe(true);
  });
});
