import { describe, expect, it } from 'vitest';
import {
  cardSizes,
  cardTiltDeg,
  clampScroll,
  coverHeight,
  estimatePageHeight,
  facesFit,
  headerFit,
  maxScroll,
  nextFocus,
  pickerMetrics,
} from './pickerLayout';

describe('cardSizes', () => {
  it('uses less padding and smaller text as density tightens', () => {
    expect(cardSizes(236, 'roomy')).toEqual({
      pad: 18,
      titleSize: 24,
      blurbSize: 14,
      playH: 48,
      coverScale: 1,
    });
    expect(cardSizes(236, 'snug').playH).toBe(40);
    expect(cardSizes(236, 'tight')).toEqual({
      pad: 10,
      titleSize: 16,
      blurbSize: 11,
      playH: 34,
      coverScale: 0.52,
    });
    expect(cardSizes(360, 'roomy')).toEqual({
      pad: 24,
      titleSize: 30,
      blurbSize: 15,
      playH: 48,
      coverScale: 1,
    });
  });
});

describe('coverHeight', () => {
  it('keeps a card picture at 5:3 when roomy', () => {
    expect(coverHeight(500)).toBe(300);
    expect(coverHeight(394)).toBe(236);
  });

  it('shortens the picture in tight density so two rows fit', () => {
    expect(coverHeight(200, 'tight')).toBeLessThan(coverHeight(200, 'roomy') * 0.6);
  });

  it('stays in proportion as cards narrow on a phone', () => {
    for (const width of [240, 283, 320, 394, 468]) {
      expect(coverHeight(width) / width).toBeCloseTo(0.6, 1);
    }
  });
});

describe('pickerMetrics', () => {
  it('waits while the canvas has no size', () => {
    expect(pickerMetrics(0)).toBeNull();
    expect(pickerMetrics(-5)).toBeNull();
    expect(pickerMetrics(Number.NaN)).toBeNull();
  });

  it('shows six games per row on a 15-16 inch laptop, with room for twelve', () => {
    for (const width of [1280, 1366, 1440, 1536, 1728, 1920]) {
      const m = pickerMetrics(width, 12, 730)!;
      expect(m.columns).toBe(6);
      expect(m.cardW).toBeGreaterThanOrEqual(188);
      expect(
        estimatePageHeight(m.cardW, m.columns, 12, m.density, m.titleSize, m.chrome, 2),
      ).toBeLessThanOrEqual(730);
    }
    const laptop = pickerMetrics(1536, 12, 730)!;
    expect(laptop.columns).toBe(6);
    expect(laptop.density).toBe('tight');
    expect(laptop.titleSize).toBe(48);
  });

  it('keeps seven games on a six-column grid (6 + 1) without a seven-wide row', () => {
    const m = pickerMetrics(1536, 7, 730)!;
    expect(m.columns).toBe(6);
    expect(m.density).toBe('tight');
  });

  it('keeps cards a comfortable size when there are only a few games', () => {
    const four = pickerMetrics(1728, 4)!;
    expect(four.columns).toBe(4);
    expect(four.cardW).toBe(360);
    expect(four.density).toBe('roomy');
    expect(pickerMetrics(1728, 3)!.columns).toBe(3);
    expect(pickerMetrics(1728, 1)!.columns).toBe(1);
  });

  it('uses fewer, wider columns on smaller screens', () => {
    expect(pickerMetrics(1024, 12)!.columns).toBe(4);
    expect(pickerMetrics(768, 12)!.columns).toBe(3);
    expect(pickerMetrics(768, 12)!.cardW).toBe(224);
  });

  it('stacks the cards in one column on a phone, capped so a card does not stretch', () => {
    const phone = pickerMetrics(375, 12)!;
    expect(phone.columns).toBe(1);
    expect(phone.cardW).toBe(335);
    const wider = pickerMetrics(420, 12)!;
    expect(wider.columns).toBe(1);
    expect(wider.cardW).toBe(360);
  });

  it('never makes a multi-column card narrower than 188px, and the row always fits', () => {
    for (let width = 320; width <= 2400; width += 40) {
      for (let count = 1; count <= 12; count++) {
        const m = pickerMetrics(width, count, 730)!;
        if (m.columns > 1) expect(m.cardW).toBeGreaterThanOrEqual(188);
        expect(m.columns * m.cardW + (m.columns - 1) * m.gap).toBeLessThanOrEqual(m.contentW);
        expect(m.columns).toBeLessThanOrEqual(Math.min(6, Math.max(1, count)));
      }
    }
  });

  it('scales the title between 40 and 64 when roomy', () => {
    expect(pickerMetrics(360)!.titleSize).toBe(40);
    expect(pickerMetrics(600)!.titleSize).toBe(54);
    expect(pickerMetrics(2000)!.titleSize).toBe(64);
  });
});

// The Scoreboard button shares the header row with the language chips, so it adds no height.
describe('headerFit', () => {
  const chips = 160;
  const withWord = 224;

  it('keeps the word "Language" and the button at full size when both fit', () => {
    expect(headerFit(1294, 130, chips, withWord)).toEqual({ showLanguageWord: true, buttonScale: 1 });
    expect(headerFit(366, 130, chips, withWord)).toEqual({ showLanguageWord: true, buttonScale: 1 });
  });

  it('drops the word first on a phone', () => {
    expect(headerFit(335, 130, chips, withWord)).toEqual({ showLanguageWord: false, buttonScale: 1 });
  });

  it('then shrinks the button to the room left of the chips', () => {
    const fit = headerFit(280, 130, chips, withWord);
    expect(fit.showLanguageWord).toBe(false);
    expect(fit.buttonScale).toBeCloseTo((280 - chips - 12) / 130);
  });

  it('never gives a negative size', () => {
    expect(headerFit(100, 130, chips, withWord).buttonScale).toBe(0);
  });
});

describe('cardTiltDeg', () => {
  it('leans odd cards left and even cards right', () => {
    expect(cardTiltDeg(0)).toBe(-1.6);
    expect(cardTiltDeg(1)).toBe(1.4);
    expect(cardTiltDeg(2)).toBe(-1.6);
  });
});

describe('scrolling', () => {
  it('only scrolls when the content is taller than the canvas', () => {
    expect(maxScroll(500, 800)).toBe(0);
    expect(maxScroll(950, 800)).toBe(150);
    expect(maxScroll(800.2, 800)).toBe(1);
  });

  it('clamps the scroll position to the range', () => {
    expect(clampScroll(-10, 150)).toBe(0);
    expect(clampScroll(60, 150)).toBe(60);
    expect(clampScroll(999, 150)).toBe(150);
    expect(clampScroll(30, 0)).toBe(0);
  });
});

describe('facesFit', () => {
  it('puts the profile pictures beside the title on a laptop and on their own row on a phone', () => {
    expect(facesFit(1208, 240)).toEqual({ beside: true, count: 7 });
    expect(facesFit(350, 240)).toEqual({ beside: false, count: 5 });
    expect(facesFit(40, 240)).toEqual({ beside: false, count: 1 });
  });
});

describe('nextFocus', () => {
  it('starts on the first card with Tab and on the last with Shift+Tab', () => {
    expect(nextFocus(-1, 2, 1)).toBe(0);
    expect(nextFocus(-1, 2, -1)).toBe(1);
  });

  it('wraps around in both directions', () => {
    expect(nextFocus(1, 2, 1)).toBe(0);
    expect(nextFocus(0, 2, -1)).toBe(1);
    expect(nextFocus(0, 3, 1)).toBe(1);
  });

  it('has no focus when there are no cards', () => {
    expect(nextFocus(-1, 0, 1)).toBe(-1);
  });
});
