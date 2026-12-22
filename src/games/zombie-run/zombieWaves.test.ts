import { describe, expect, it } from 'vitest';
import { seeded } from './zombieBot.testkit';
import { KINDS, KIND_IDS, NORMAL_IDS, SPECIAL_IDS } from './zombieKinds';
import { BOSS_EVERY, BOSS_IDS, BOSS_WAVE, SPECIAL_CHANCE, bossGrowth, bossOfWave, buildWave, isBossWave, kindsInWave, newKindInWave, specialGrowth, waveGap, waveSize, waveToughness } from './zombieWaves';

/** The wave's usual line-up: the special zombie that may join it is told apart below. */
const usualOf = (wave: number, seed: number): ReturnType<typeof buildWave> => buildWave(wave, seeded(seed)).filter((spawn) => !KINDS[spawn.type].special);
const kindsOf = (wave: number, seed = 1): Set<string> => new Set(usualOf(wave, seed).map((spawn) => spawn.type));

describe('waves', () => {
  it('send only green zombies in wave 1', () => {
    for (const seed of [1, 2, 3]) expect([...kindsOf(1, seed)]).toEqual(['green']);
  });

  it('add blue ones in wave 2, and nothing else', () => {
    for (const seed of [1, 2, 3]) expect([...kindsOf(2, seed)].sort()).toEqual(['blue', 'green']);
  });

  it.each([...NORMAL_IDS, ...BOSS_IDS].map((id) => [KINDS[id].wave, id] as const))('wave %i brings in the %s zombie', (wave, id) => {
    expect(newKindInWave(wave)).toBe(id);
    for (const seed of [1, 2, 3, 4]) {
      const present = kindsOf(wave, seed);
      expect(present.has(id)).toBe(true);
      // Never a kind from a later wave.
      for (const kind of present) expect(KINDS[kind as keyof typeof KINDS].wave).toBeLessThanOrEqual(wave);
    }
  });

  it('shows a new kind early in its wave, not only at the end', () => {
    for (const id of NORMAL_IDS.slice(1)) {
      // (A boss comes mid-wave instead.)
      const wave = KINDS[id].wave;
      const first = usualOf(wave, wave).findIndex((spawn) => spawn.type === id);
      expect(first).toBeLessThanOrEqual(2);
    }
  });

  it('have no new kind left once the index is full, and toughen instead', () => {
    const lastNormal = KINDS[NORMAL_IDS[NORMAL_IDS.length - 1]].wave;
    const past = KINDS[BOSS_IDS[BOSS_IDS.length - 1]].wave + 1;
    expect(newKindInWave(lastNormal + 1)).toBeNull();
    expect(newKindInWave(past)).toBeNull();
    expect(kindsInWave(1)).toEqual(['green']);
    expect(kindsInWave(past)).toEqual([...NORMAL_IDS]);
    expect(waveToughness(lastNormal)).toBe(1);
    expect(waveToughness(past + 4)).toBeGreaterThan(waveToughness(past));
  });

  it('send one boss every fifth wave, a different one each time', () => {
    const bossesIn = (wave: number): string[] => buildWave(wave, seeded(7)).map((spawn) => spawn.type).filter((type) => KINDS[type].boss);
    // Each boss is the new kind of its first wave, so the banner names it.
    BOSS_IDS.forEach((id, index) => expect(newKindInWave(BOSS_EVERY * (index + 1))).toBe(id));
    expect(BOSS_IDS.length).toBeGreaterThanOrEqual(6);
    for (let wave = 1; wave <= 40; wave++) {
      expect(isBossWave(wave)).toBe(wave % BOSS_EVERY === 0);
      expect(bossesIn(wave)).toEqual(isBossWave(wave) ? [bossOfWave(wave)] : []);
      if (wave > BOSS_EVERY && isBossWave(wave)) expect(bossOfWave(wave)).not.toBe(bossOfWave(wave - BOSS_EVERY));
    }
    // Once every boss has been met they come round again, tougher.
    expect(bossOfWave(BOSS_EVERY * (BOSS_IDS.length + 1))).toBe(BOSS_IDS[0]);
    expect(bossGrowth(BOSS_WAVE + 5)).toBe(bossGrowth(BOSS_WAVE) * 2);
  });

  it('grow, arrive faster, and keep to each kind\'s limit', () => {
    expect(waveSize(1)).toBe(6);
    for (let wave = 1; wave < 30; wave++) {
      expect(waveSize(wave + 1)).toBeGreaterThanOrEqual(waveSize(wave));
      expect(waveGap(wave + 1)).toBeLessThanOrEqual(waveGap(wave));
      const spawns = usualOf(wave, wave);
      expect(spawns).toHaveLength(waveSize(wave));
      for (const id of KIND_IDS) {
        expect(spawns.filter((spawn) => spawn.type === id).length).toBeLessThanOrEqual(Math.max(KINDS[id].cap, KINDS[id].debut));
      }
    }
  });

  it('have an even chance of one special zombie each, from wave 1, on top of the usual line-up', () => {
    const met = new Set<string>();
    let withOne = 0;
    const waves = 600;
    for (let i = 0; i < waves; i++) {
      const wave = 1 + (i % 30);
      const spawns = buildWave(wave, seeded(i + 1));
      const specials = spawns.filter((spawn) => KINDS[spawn.type].special);
      expect(specials.length).toBeLessThanOrEqual(1);
      expect(spawns).toHaveLength(waveSize(wave) + specials.length);
      spawns.forEach((spawn, index) => {
        if (index > 0) expect(spawn.at).toBeGreaterThan(spawns[index - 1].at);
      });
      for (const special of specials) {
        met.add(special.type);
        withOne++;
        if (wave === 1) expect(Math.abs(special.x)).toBeLessThanOrEqual(0.9);
      }
    }
    expect(SPECIAL_CHANCE).toBe(0.5);
    // It is weaker in the first waves, and at full strength from wave 6 on.
    expect(specialGrowth(1)).toBeLessThan(0.5);
    expect(specialGrowth(3)).toBeGreaterThan(specialGrowth(1));
    expect(specialGrowth(6)).toBe(1);
    expect(specialGrowth(40)).toBe(1);
    expect(withOne / waves).toBeGreaterThan(0.42);
    expect(withOne / waves).toBeLessThan(0.58);
    // Every special zombie turns up sooner or later, and none of them is in the wave ladder.
    expect([...met].sort()).toEqual([...SPECIAL_IDS].sort());
    expect(KIND_IDS).toEqual([...NORMAL_IDS, ...BOSS_IDS, ...SPECIAL_IDS]);
  });

  it('arrive in order, somewhere across the field', () => {
    const spawns = buildWave(9, seeded(3));
    spawns.forEach((spawn, index) => {
      expect(Math.abs(spawn.x)).toBeLessThanOrEqual(0.9);
      if (index > 0) expect(spawn.at).toBeGreaterThan(spawns[index - 1].at);
    });
  });

  it('are the same wave for the same dice', () => {
    expect(buildWave(8, seeded(5))).toEqual(buildWave(8, seeded(5)));
  });
});
