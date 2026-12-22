import { describe, expect, it } from 'vitest';
import { standInCanvas } from './zombieArt.testkit';
import { VIEW_H, VIEW_W, inRect } from './zombieField';
import { INDEX_BACK, drawIndex, indexCardRect, indexKindAt, indexKindsOf, indexTabAt, indexTabOf, indexTabRect, wrapLines, type IndexLabels, type IndexView } from './zombieIndexArt';
import { BOSS_IDS, KINDS, KIND_IDS, NORMAL_IDS, SPECIAL_IDS, type KindId } from './zombieKinds';

const byKind = (prefix: string): Record<KindId, string> =>
  Object.fromEntries(KIND_IDS.map((id) => [id, `${prefix} ${id}`])) as Record<KindId, string>;

const TABS = ['normal', 'boss', 'special'] as const;

const labels: IndexLabels = {
  title: 'ZOMBIE INDEX',
  back: 'BACK',
  unknown: '???',
  unknownHint: 'Not met yet.',
  special: 'Special',
  specialChance: 'Comes by chance',
  specialHint: 'Special, not met yet.',
  klass: { tricky: 'TRICKY', tough: 'TOUGH', weird: 'WEIRD' },
  tabs: { normal: 'NORMAL', boss: 'BOSSES', special: 'SPECIAL' },
  health: 'Health',
  speed: 'Speed',
  bite: 'Bite',
  kind: byKind('name'),
  about: byKind('about'),
  found: (found, total) => `${found} of ${total}`,
  wave: (n) => `Wave ${n}`,
  firstWave: (n) => `First in wave ${n}`,
  points: (n) => `${n} points`,
  popped: (n) => `popped ${n}`,
};

function wordsOf(view: Partial<IndexView>): string[] {
  const { ctx, noted } = standInCanvas();
  drawIndex(ctx, { labels, found: ['green'], popped: {}, selected: 'green', time: 0, ...view });
  return noted.words;
}

describe('the index page layout', () => {
  it('has a card for every kind of a tab, on the page and clear of each other and of the tabs', () => {
    const cards = NORMAL_IDS.map((_, index) => indexCardRect(index));
    for (const card of cards) {
      expect(card.x).toBeGreaterThanOrEqual(0);
      expect(card.x + card.w).toBeLessThanOrEqual(VIEW_W);
      expect(card.y + card.h).toBeLessThanOrEqual(VIEW_H);
    }
    cards.forEach((a, i) => {
      for (const b of cards.slice(i + 1)) {
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart).toBe(true);
      }
      expect(inRect(INDEX_BACK, a.x + a.w / 2, a.y + a.h / 2)).toBe(false);
      expect(indexTabAt(a.x + a.w / 2, a.y + a.h / 2)).toBeNull();
    });
  });

  it('finds the kind under a tap', () => {
    for (const tab of TABS) {
      indexKindsOf(tab).forEach((id, index) => {
        const card = indexCardRect(index);
        expect(indexKindAt(card.x + card.w / 2, card.y + card.h / 2, tab)).toBe(id);
        expect(indexTabOf(id)).toBe(tab);
      });
    }
    expect(indexKindAt(2, 2, 'normal')).toBeNull();
    expect(indexKindAt(INDEX_BACK.x + 5, INDEX_BACK.y + 5, 'normal')).toBeNull();
    // The special tab is shorter: no card where the normal tab's last one is.
    const last = indexCardRect(NORMAL_IDS.length - 1);
    expect(indexKindAt(last.x + 5, last.y + 5, 'special')).toBeNull();
  });

  it('files every kind under one of three tabs, each with its own button', () => {
    expect(TABS.flatMap((tab) => indexKindsOf(tab))).toEqual([...KIND_IDS]);
    expect(indexKindsOf('boss')).toEqual([...BOSS_IDS]);
    for (const tab of TABS) {
      const rect = indexTabRect(tab);
      expect(indexTabAt(rect.x + rect.w / 2, rect.y + rect.h / 2)).toBe(tab);
      expect(inRect(INDEX_BACK, rect.x + rect.w / 2, rect.y + rect.h / 2)).toBe(false);
    }
    expect(indexTabAt(2, 2)).toBeNull();
  });
});

describe('the index page', () => {
  it('lists every normal kind with the wave it first appears in', () => {
    const words = wordsOf({ found: [...KIND_IDS] });
    for (const id of NORMAL_IDS) {
      expect(words).toContain(`name ${id}`);
      expect(words).toContain(`Wave ${KINDS[id].wave}`);
    }
    for (const id of [...BOSS_IDS, ...SPECIAL_IDS]) expect(words).not.toContain(`name ${id}`);
    expect(words).toContain(`${KIND_IDS.length} of ${KIND_IDS.length}`);
    expect(words).toEqual(expect.arrayContaining(['NORMAL', 'BOSSES', 'SPECIAL']));
  });

  it('lists the bosses on their own tab, with the wave each first comes in', () => {
    const words = wordsOf({ found: [...KIND_IDS], selected: BOSS_IDS[0] });
    for (const id of BOSS_IDS) {
      expect(words).toContain(`name ${id}`);
      expect(words).toContain(`Wave ${KINDS[id].wave}`);
    }
    for (const id of [...NORMAL_IDS, ...SPECIAL_IDS]) expect(words).not.toContain(`name ${id}`);
  });

  it('lists the special kinds on their own tab, with how they turn up', () => {
    const words = wordsOf({ found: [...KIND_IDS], selected: SPECIAL_IDS[0] });
    for (const id of SPECIAL_IDS) expect(words).toContain(`name ${id}`);
    for (const id of [...NORMAL_IDS, ...BOSS_IDS]) expect(words).not.toContain(`name ${id}`);
    expect(words.filter((word) => word === 'Special').length).toBe(SPECIAL_IDS.length);
    expect(words).toContain('Comes by chance');
  });

  it('tells the class of every zombie, met or not', () => {
    const count = (words: string[], klass: string): number => words.filter((word) => word === klass).length;
    for (const [selected, ids] of [['green', NORMAL_IDS], [BOSS_IDS[0], BOSS_IDS], [SPECIAL_IDS[0], SPECIAL_IDS]] as const) {
      const words = wordsOf({ found: ['green'], selected });
      for (const klass of ['tricky', 'tough', 'weird'] as const) {
        const cards = ids.filter((id) => KINDS[id].class === klass).length;
        expect(cards).toBeGreaterThan(0);
        // One tag a card, and one more in the panel for the zombie picked.
        expect(count(words, klass.toUpperCase())).toBe(cards + (KINDS[selected].class === klass ? 1 : 0));
      }
    }
    expect(wordsOf({ found: ['green'], selected: SPECIAL_IDS[0] })).toContain('Special, not met yet.');
  });

  it('keeps the name of a zombie not met yet to itself', () => {
    const words = wordsOf({ found: ['green', 'blue'], selected: 'red' });
    expect(words).toContain('name blue');
    expect(words).not.toContain('name red');
    expect(words).not.toContain('about red');
    expect(words).toContain('Not met yet.');
    // The wave it turns up in is the one thing told.
    expect(words).toContain(`First in wave ${KINDS.red.wave}`);
    expect(words.filter((word) => word === '???').length).toBe(NORMAL_IDS.length - 2 + 1);
  });

  it('tells everything about the picked zombie once it has been met', () => {
    const words = wordsOf({ found: ['green', 'blue'], selected: 'blue', popped: { blue: 17 } });
    expect(words).toEqual(expect.arrayContaining(['about blue', 'First in wave 2', 'popped 17', 'Health', 'Speed', 'Bite', '15 points']));
  });
});

describe('wrapLines', () => {
  it('breaks at spaces to fit the width', () => {
    const { ctx } = standInCanvas();
    const lines = wrapLines(ctx, 'one two three four five six', 80);
    expect(lines.join(' ')).toBe('one two three four five six');
    for (const line of lines) expect(line.length * 8).toBeLessThanOrEqual(80);
    expect(lines.length).toBeGreaterThan(1);
  });

  it('leaves a single long word whole rather than lose it', () => {
    const { ctx } = standInCanvas();
    expect(wrapLines(ctx, 'supercalifragilistic', 40)).toEqual(['supercalifragilistic']);
  });
});
