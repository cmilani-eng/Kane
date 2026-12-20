import { describe, expect, it } from 'vitest';
import type { RaidAnswer } from './raid';
import {
  allPlaced,
  applyDomainStats,
  applyMock,
  applyPlacement,
  applyRaid,
  isProgressShape,
  MAX_DOMAIN_CODES,
  mergeProgress,
  newProgress,
  sanitiseProgress,
  sessionDoc,
} from './satsSave';
import { REALM_IDS } from './satsTypes';

const NOW = 1_800_000_000_000;
const answer = (code: string, correct: boolean, marks = 1): RaidAnswer => ({
  key: code,
  code,
  correct,
  marks: correct ? marks : 0,
  marksAvailable: marks,
  ms: 1000,
});

describe('new progress', () => {
  it('starts unplaced everywhere with only minimal fields', () => {
    const p = newProgress(NOW);
    expect(isProgressShape(p)).toBe(true);
    expect(allPlaced(p)).toBe(false);
    expect(Object.keys(p).sort()).toEqual(
      ['createdAtMs', 'domainStats', 'hero', 'heroColor', 'mockBest', 'realms', 'schemaVersion', 'settings', 'updatedAtMs', 'xp'].sort(),
    );
    for (const id of REALM_IDS) expect(p.realms[id]).toEqual({ placed: false, band: 'unplaced', ability: 0, unlocked: 1, stars: [0, 0, 0, 0, 0] });
  });
});

describe('sanitiseProgress', () => {
  it('repairs missing, wrong-typed or out-of-range values', () => {
    const p = sanitiseProgress(
      {
        hero: 'pirate',
        heroColor: 'rose',
        xp: -5,
        mockBest: 7,
        realms: { arithmetic: { placed: true, band: 'expected', ability: 9, unlocked: 12, stars: [3, 9, -1] } },
        settings: { timer: 'turbo', dyslexiaFont: 'yes' },
        domainStats: { '6C7a': { a: 3, c: 5 }, 'bad code!': { a: 1, c: 1 } },
      },
      NOW,
    );
    expect(isProgressShape(p)).toBe(true);
    expect(p.hero).toBeNull();
    expect(p.heroColor).toBe('rose');
    expect(p.xp).toBe(0);
    expect(p.mockBest).toBe(3);
    expect(p.realms.arithmetic).toEqual({ placed: true, band: 'expected', ability: 4, unlocked: 5, stars: [3, 3, 0, 0, 0] });
    expect(p.realms.grammar.placed).toBe(false);
    expect(p.settings).toEqual({ timer: 'standard', dyslexiaFont: false });
    expect(p.domainStats).toEqual({ '6C7a': { a: 3, c: 3 } });
  });

  it('returns fresh progress for junk', () => {
    expect(sanitiseProgress(null, NOW)).toEqual(newProgress(NOW));
    expect(sanitiseProgress('hello', NOW)).toEqual(newProgress(NOW));
  });

  it('round-trips a valid progress object unchanged', () => {
    const p = applyPlacement(newProgress(NOW), 'arithmetic', 0.4, [answer('6C7a', true)], NOW + 1);
    expect(sanitiseProgress(JSON.parse(JSON.stringify(p)), NOW)).toEqual(p);
  });
});

describe('placement and raids', () => {
  it('places a realm, opens its starting chapter and counts the codes', () => {
    const p = applyPlacement(newProgress(NOW), 'grammar', 0.2, [answer('G1.1', true), answer('G5.8', false)], NOW + 5);
    expect(p.realms.grammar).toMatchObject({ placed: true, band: 'expected', unlocked: 3 });
    expect(p.domainStats).toEqual({ 'G1.1': { a: 1, c: 1 }, 'G5.8': { a: 1, c: 0 } });
    expect(p.updatedAtMs).toBe(NOW + 5);
    expect(isProgressShape(p)).toBe(true);
  });

  it('opens the next chapter on two stars and keeps the best stars', () => {
    let p = applyPlacement(newProgress(NOW), 'arithmetic', -2, [], NOW);
    expect(p.realms.arithmetic.unlocked).toBe(1);
    p = applyRaid(p, 'arithmetic', 1, 1, 5, [], NOW);
    expect(p.realms.arithmetic.unlocked).toBe(1);
    p = applyRaid(p, 'arithmetic', 1, 2, 7, [], NOW);
    expect(p.realms.arithmetic.unlocked).toBe(2);
    p = applyRaid(p, 'arithmetic', 1, 1, 5, [], NOW);
    expect(p.realms.arithmetic.stars[0]).toBe(2);
    expect(p.xp).toBe(50 + 20 + 70 + 40 + 50 + 20);
  });

  it('never opens beyond chapter 5', () => {
    let p = applyPlacement(newProgress(NOW), 'spelling', 3, [], NOW);
    p = applyRaid(p, 'spelling', 5, 3, 8, [], NOW);
    expect(p.realms.spelling.unlocked).toBe(5);
  });

  it('moves a band up after strong raids but never down', () => {
    let p = applyPlacement(newProgress(NOW), 'reading', -2, [], NOW);
    expect(p.realms.reading.band).toBe('towards');
    p = applyRaid(p, 'reading', 4, 2, 4, [], NOW);
    expect(p.realms.reading.band).toBe('expected');
    p = applyRaid(p, 'reading', 5, 3, 5, [], NOW);
    expect(p.realms.reading.band).toBe('higher');
    p = applyRaid(p, 'reading', 1, 0, 0, [], NOW);
    expect(p.realms.reading.band).toBe('higher');
  });

  it('records the mock best', () => {
    const p = applyMock(applyMock(newProgress(NOW), 2, 10, [], NOW), 1, 5, [], NOW);
    expect(p.mockBest).toBe(2);
  });

  it('caps the number of content codes kept', () => {
    const many = Array.from({ length: MAX_DOMAIN_CODES + 10 }, (_, i) => answer(`C${i}`, true));
    expect(Object.keys(applyDomainStats({}, many)).length).toBe(MAX_DOMAIN_CODES);
  });
});

describe('session summary', () => {
  it('stores counts only, never the answers themselves', () => {
    const doc = sessionDoc('raid', 'arithmetic', 3, NOW, NOW + 60_000, [answer('6C7a', true, 2), answer('6F4', false)], 2, 'extra');
    expect(doc).toEqual({
      kind: 'raid',
      realm: 'arithmetic',
      chapter: 3,
      startedAtMs: NOW,
      endedAtMs: NOW + 60_000,
      items: 2,
      correct: 1,
      marks: 2,
      marksAvailable: 3,
      stars: 2,
      timer: 'extra',
    });
  });
});

describe('mergeProgress', () => {
  const played = (realm: 'reading' | 'arithmetic', at: number, theta = 0.5) =>
    applyRaid(applyPlacement(newProgress(NOW), realm, theta, [answer('R1', true)], at), realm, 1, 3, 4, [answer('R1', true), answer('R2', false)], at + 1);

  it('keeps everything either copy earned and stays a valid save', () => {
    const phone = applyRaid(played('reading', NOW + 10), 'reading', 2, 3, 6, [answer('R3', true)], NOW + 20);
    const laptop = applyRaid(played('arithmetic', NOW + 30), 'arithmetic', 1, 2, 3, [answer('M1', true)], NOW + 40);
    const merged = mergeProgress(phone, laptop);
    expect(isProgressShape(merged)).toBe(true);
    expect(merged.realms.reading.placed).toBe(true);
    expect(merged.realms.arithmetic.placed).toBe(true);
    expect(merged.realms.reading.stars).toEqual(phone.realms.reading.stars);
    expect(merged.realms.arithmetic.stars).toEqual(laptop.realms.arithmetic.stars);
    expect(merged.xp).toBe(Math.max(phone.xp, laptop.xp));
    expect(Object.keys(merged.domainStats).sort()).toEqual(['M1', 'R1', 'R2', 'R3']);
    expect(merged.updatedAtMs).toBe(NOW + 40);
  });

  it('is the same whichever copy is passed first', () => {
    const a = played('reading', NOW + 10);
    const b = played('arithmetic', NOW + 30);
    expect(mergeProgress(a, b)).toEqual(mergeProgress(b, a));
  });

  it('never lets a fresh or stale copy lower real progress', () => {
    const real = applyRaid(played('reading', NOW + 10), 'reading', 2, 3, 6, [answer('R3', true)], NOW + 20);
    const blank = { ...newProgress(NOW + 1_000), createdAtMs: NOW + 1_000 };
    const merged = mergeProgress(real, blank);
    expect(merged.realms.reading).toEqual(real.realms.reading);
    expect(merged.xp).toBe(real.xp);
    expect(merged.domainStats).toEqual(real.domainStats);
    expect(merged.mockBest).toBe(real.mockBest);
    expect(merged.createdAtMs).toBe(real.createdAtMs);
  });

  it('takes the per-chapter best stars, the higher band and the larger counts', () => {
    const base = played('reading', NOW + 10);
    const a = { ...base, realms: { ...base.realms, reading: { ...base.realms.reading, band: 'expected' as const, stars: [3, 0, 0, 0, 0] } }, domainStats: { R1: { a: 9, c: 4 } } };
    const b = { ...base, updatedAtMs: base.updatedAtMs + 5, realms: { ...base.realms, reading: { ...base.realms.reading, band: 'towards' as const, stars: [1, 2, 0, 0, 0] } }, domainStats: { R1: { a: 3, c: 3 } } };
    const merged = mergeProgress(a, b);
    expect(merged.realms.reading.band).toBe('expected');
    expect(merged.realms.reading.stars).toEqual([3, 2, 0, 0, 0]);
    expect(merged.domainStats.R1).toEqual({ a: 9, c: 4 });
  });

  it('takes the hero and settings from the copy saved last, but never loses a chosen hero', () => {
    const chosen = { ...newProgress(NOW), hero: 'wizard' as const, heroColor: 'rose' as const, updatedAtMs: NOW + 5 };
    const later = { ...newProgress(NOW), settings: { timer: 'extra' as const, dyslexiaFont: true }, updatedAtMs: NOW + 50 };
    const merged = mergeProgress(chosen, later);
    expect(merged.hero).toBe('wizard');
    expect(merged.heroColor).toBe('rose');
    expect(merged.settings).toEqual({ timer: 'extra', dyslexiaFont: true });
  });

  it('keeps the cap on content codes', () => {
    const many = (prefix: string): Record<string, { a: number; c: number }> =>
      Object.fromEntries(Array.from({ length: MAX_DOMAIN_CODES }, (_, i) => [`${prefix}${i}`, { a: i + 1, c: 0 }]));
    const merged = mergeProgress({ ...newProgress(NOW), domainStats: many('A') }, { ...newProgress(NOW), domainStats: many('B') });
    expect(Object.keys(merged.domainStats).length).toBe(MAX_DOMAIN_CODES);
    expect(isProgressShape(merged)).toBe(true);
  });
});
