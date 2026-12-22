import { describe, expect, it } from 'vitest';
import { CLASS_IDS, KINDS, KIND_IDS, NORMAL_IDS, SPECIAL_IDS, bitePips, buildOf, hpPips, indexKindOf, isKindId, speedPips } from './zombieKinds';

describe('the Zombie Index', () => {
  it('starts with green, then blue, and has lots of kinds', () => {
    expect(KIND_IDS[0]).toBe('green');
    expect(KIND_IDS[1]).toBe('blue');
    expect(KIND_IDS.length).toBeGreaterThanOrEqual(10);
  });

  it('brings in one normal kind a wave, in index order', () => {
    expect(NORMAL_IDS.map((id) => KINDS[id].wave)).toEqual(NORMAL_IDS.map((_, index) => index + 1));
  });

  it('keeps the special kinds apart: after the normal ones, and never picked for a wave\'s line-up', () => {
    expect(KIND_IDS).toEqual([...NORMAL_IDS, ...SPECIAL_IDS]);
    expect(SPECIAL_IDS.length).toBeGreaterThanOrEqual(3);
    for (const id of NORMAL_IDS) expect(KINDS[id].special).toBeUndefined();
    for (const id of SPECIAL_IDS) {
      expect(KINDS[id].special).toBe(true);
      expect(KINDS[id].weight).toBe(0);
      expect(KINDS[id].boss).toBeUndefined();
    }
  });

  it('gives every kind a class, and has all three classes among the normal and the special ones', () => {
    for (const ids of [NORMAL_IDS, SPECIAL_IDS]) {
      expect(new Set(ids.map((id) => KINDS[id].class))).toEqual(new Set(CLASS_IDS));
    }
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
