import { describe, expect, it } from 'vitest';
import { BOSS_EVERY, BOSS_IDS, CLASS_IDS, KINDS, KIND_IDS, NORMAL_IDS, SPECIAL_IDS, bitePips, buildOf, hpPips, indexKindOf, isKindId, speedPips } from './zombieKinds';

describe('the Zombie Index', () => {
  it('starts with green, then blue, and has lots of kinds', () => {
    expect(KIND_IDS[0]).toBe('green');
    expect(KIND_IDS[1]).toBe('blue');
    expect(KIND_IDS.length).toBeGreaterThanOrEqual(10);
  });

  it('brings in one normal kind a wave, in index order, and a boss on every fifth wave instead', () => {
    const waves = NORMAL_IDS.map((id) => KINDS[id].wave);
    expect(waves.slice(0, 6)).toEqual([1, 2, 3, 4, 6, 7]);
    waves.forEach((wave, index) => {
      expect(wave % BOSS_EVERY).not.toBe(0);
      if (index > 0) expect(wave - waves[index - 1]).toBe(waves[index - 1] % BOSS_EVERY === BOSS_EVERY - 1 ? 2 : 1);
    });
    expect(BOSS_IDS.map((id) => KINDS[id].wave)).toEqual(BOSS_IDS.map((_, index) => BOSS_EVERY * (index + 1)));
    expect(BOSS_IDS.length).toBeGreaterThanOrEqual(6);
    for (const id of KIND_IDS) expect(KINDS[id].boss === true).toBe((BOSS_IDS as readonly string[]).includes(id));
  });

  it('keeps the special kinds apart: after the normal ones, and never picked for a wave\'s line-up', () => {
    expect(KIND_IDS).toEqual([...NORMAL_IDS, ...BOSS_IDS, ...SPECIAL_IDS]);
    expect(SPECIAL_IDS.length).toBeGreaterThanOrEqual(3);
    for (const id of NORMAL_IDS) expect(KINDS[id].special).toBeUndefined();
    for (const id of SPECIAL_IDS) {
      expect(KINDS[id].special).toBe(true);
      expect(KINDS[id].weight).toBe(0);
      expect(KINDS[id].boss).toBeUndefined();
    }
  });

  it('gives every kind a class, and has all three classes among the normal ones, the bosses and the special ones', () => {
    for (const ids of [NORMAL_IDS, BOSS_IDS, SPECIAL_IDS]) {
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
