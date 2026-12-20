import { describe, expect, it } from 'vitest';
import { dockTop, pointInBox, toGamePoint } from './chessChatInput';

describe('pointInBox', () => {
  const box = { x: 10, y: 20, w: 100, h: 40 };

  it('is true inside the box and on its edges', () => {
    expect(pointInBox(50, 30, box)).toBe(true);
    expect(pointInBox(10, 20, box)).toBe(true);
    expect(pointInBox(110, 60, box)).toBe(true);
  });

  it('is false outside it', () => {
    expect(pointInBox(9, 30, box)).toBe(false);
    expect(pointInBox(50, 61, box)).toBe(false);
    expect(pointInBox(111, 30, box)).toBe(false);
    expect(pointInBox(50, 19, box)).toBe(false);
  });
});

describe('toGamePoint', () => {
  it('maps a page point to game coordinates when the canvas is shown at the game size', () => {
    expect(toGamePoint(130, 70, { left: 30, top: 20, width: 800, height: 600 }, { width: 800, height: 600 })).toEqual({
      x: 100,
      y: 50,
    });
  });

  it('scales when the canvas is shown larger or smaller than the game', () => {
    expect(toGamePoint(250, 150, { left: 0, top: 0, width: 400, height: 300 }, { width: 800, height: 600 })).toEqual({
      x: 500,
      y: 300,
    });
  });

  it('gives nothing for a canvas with no size', () => {
    expect(toGamePoint(5, 5, { left: 0, top: 0, width: 0, height: 100 }, { width: 800, height: 600 })).toBeNull();
    expect(toGamePoint(5, 5, { left: 0, top: 0, width: 100, height: 0 }, { width: 800, height: 600 })).toBeNull();
  });
});

describe('dockTop', () => {
  it('sits the bar on the bottom of the whole page when there is no keyboard', () => {
    expect(dockTop({ offsetTop: 0, height: 800 }, 60)).toBe(740);
  });

  it('rises above the keyboard when the visible page is shorter', () => {
    expect(dockTop({ offsetTop: 0, height: 480 }, 60)).toBe(420);
  });

  it('follows the page when the browser pans it up to keep the field in view (iOS)', () => {
    expect(dockTop({ offsetTop: 120, height: 480 }, 60)).toBe(540);
  });

  it('never goes above the top of the page', () => {
    expect(dockTop({ offsetTop: 0, height: 40 }, 60)).toBe(0);
  });
});
