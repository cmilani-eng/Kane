import { describe, expect, it } from 'vitest';
import { seeded } from './zombieBot.testkit';
import { KINDS, KIND_IDS } from './zombieKinds';
import { BOSS_WAVE, bossGrowth, buildWave, isBossWave, kindsInWave, newKindInWave, waveGap, waveSize, waveToughness } from './zombieWaves';

const kindsOf = (wave: number, seed = 1): Set<string> => new Set(buildWave(wave, seeded(seed)).map((spawn) => spawn.type));

describe('waves', () => {
  it('send only green zombies in wave 1', () => {
    for (const seed of [1, 2, 3]) expect([...kindsOf(1, seed)]).toEqual(['green']);
  });

  it('add blue ones in wave 2, and nothing else', () => {
    for (const seed of [1, 2, 3]) expect([...kindsOf(2, seed)].sort()).toEqual(['blue', 'green']);
  });

  it.each(KIND_IDS.map((id, index) => [index + 1, id] as const))('wave %i brings in the %s zombie', (wave, id) => {
    expect(newKindInWave(wave)).toBe(id);
    for (const seed of [1, 2, 3, 4]) {
      const present = kindsOf(wave, seed);
      expect(present.has(id)).toBe(true);
      // Never a kind from a later wave.
      for (const kind of present) expect(KINDS[kind as keyof typeof KINDS].wave).toBeLessThanOrEqual(wave);
    }
  });

  it('shows a new kind early in its wave, not only at the end', () => {
    for (let wave = 2; wave <= KIND_IDS.length; wave++) {
      if (wave === BOSS_WAVE) continue; // The giant comes mid-wave.
      const first = buildWave(wave, seeded(wave)).findIndex((spawn) => spawn.type === KIND_IDS[wave - 1]);
      expect(first).toBeLessThanOrEqual(2);
    }
  });

  it('have no new kind left once the index is full, and toughen instead', () => {
    const past = KIND_IDS.length + 1;
    expect(newKindInWave(past)).toBeNull();
    expect(kindsInWave(past)).toEqual([...KIND_IDS]);
    expect(waveToughness(KIND_IDS.length)).toBe(1);
    expect(waveToughness(past + 4)).toBeGreaterThan(waveToughness(past));
  });

  it('send exactly one giant, on its own waves only', () => {
    const giants = (wave: number): number => buildWave(wave, seeded(7)).filter((spawn) => spawn.type === 'rainbow').length;
    expect(isBossWave(BOSS_WAVE)).toBe(true);
    expect(giants(BOSS_WAVE)).toBe(1);
    expect(giants(BOSS_WAVE + 1)).toBe(0);
    // Every fifth wave after that, also when the wave brings in a new kind of its own.
    expect(newKindInWave(BOSS_WAVE + 5)).not.toBeNull();
    expect(giants(BOSS_WAVE + 5)).toBe(1);
    expect(giants(BOSS_WAVE + 10)).toBe(1);
    expect(bossGrowth(BOSS_WAVE + 5)).toBe(bossGrowth(BOSS_WAVE) * 2);
  });

  it('grow, arrive faster, and keep to each kind\'s limit', () => {
    expect(waveSize(1)).toBe(6);
    for (let wave = 1; wave < 30; wave++) {
      expect(waveSize(wave + 1)).toBeGreaterThanOrEqual(waveSize(wave));
      expect(waveGap(wave + 1)).toBeLessThanOrEqual(waveGap(wave));
      const spawns = buildWave(wave, seeded(wave));
      expect(spawns).toHaveLength(waveSize(wave));
      for (const id of KIND_IDS) {
        expect(spawns.filter((spawn) => spawn.type === id).length).toBeLessThanOrEqual(Math.max(KINDS[id].cap, KINDS[id].debut));
      }
    }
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
