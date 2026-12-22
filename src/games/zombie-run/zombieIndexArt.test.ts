import { describe, expect, it } from 'vitest';
import { standInCanvas } from './zombieArt.testkit';
import { VIEW_H, VIEW_W, inRect } from './zombieField';
import { INDEX_BACK, drawIndex, indexCardRect, indexKindAt, wrapLines, type IndexLabels, type IndexView } from './zombieIndexArt';
import { KINDS, KIND_IDS, type KindId } from './zombieKinds';

const byKind = (prefix: string): Record<KindId, string> =>
  Object.fromEntries(KIND_IDS.map((id) => [id, `${prefix} ${id}`])) as Record<KindId, string>;

const labels: IndexLabels = {
  title: 'ZOMBIE INDEX',
  back: 'BACK',
  unknown: '???',
  unknownHint: 'Not met yet.',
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
  it('has a card for every kind, on the page and clear of each other', () => {
    const cards = KIND_IDS.map((_, index) => indexCardRect(index));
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
    });
  });

  it('finds the kind under a tap', () => {
    KIND_IDS.forEach((id, index) => {
      const card = indexCardRect(index);
      expect(indexKindAt(card.x + card.w / 2, card.y + card.h / 2)).toBe(id);
    });
    expect(indexKindAt(2, 2)).toBeNull();
    expect(indexKindAt(INDEX_BACK.x + 5, INDEX_BACK.y + 5)).toBeNull();
  });
});

describe('the index page', () => {
  it('lists every kind with the wave it first appears in', () => {
    const words = wordsOf({ found: [...KIND_IDS] });
    KIND_IDS.forEach((id, index) => {
      expect(words).toContain(`name ${id}`);
      expect(words).toContain(`Wave ${index + 1}`);
    });
    expect(words).toContain(`${KIND_IDS.length} of ${KIND_IDS.length}`);
  });

  it('keeps the name of a zombie not met yet to itself', () => {
    const words = wordsOf({ found: ['green', 'blue'], selected: 'red' });
    expect(words).toContain('name blue');
    expect(words).not.toContain('name red');
    expect(words).not.toContain('about red');
    expect(words).toContain('Not met yet.');
    // The wave it turns up in is the one thing told.
    expect(words).toContain(`First in wave ${KINDS.red.wave}`);
    expect(words.filter((word) => word === '???').length).toBe(KIND_IDS.length - 2 + 1);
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
