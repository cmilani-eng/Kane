import { describe, expect, it } from 'vitest';
import {
  BULLSEYE,
  FENCE_Y,
  HORIZON_Y,
  PAUSE_BUTTON,
  RELOAD_BUTTON,
  VIEW_H,
  VIEW_W,
  boardOf,
  boardZoneAt,
  figureOf,
  inRect,
  project,
  zoneAt,
} from './zombieField';

describe('the field', () => {
  it('runs from the horizon to the fence', () => {
    expect(project(0, 1).y).toBe(HORIZON_Y);
    expect(project(0, 0).y).toBe(FENCE_Y);
    expect(project(0, 0.5).x).toBe(VIEW_W / 2);
  });

  it('draws nearer things lower, bigger and further apart', () => {
    for (let d = 1; d > 0.05; d -= 0.05) {
      const far = project(0.8, d);
      const near = project(0.8, d - 0.05);
      expect(near.y).toBeGreaterThan(far.y);
      expect(near.scale).toBeGreaterThan(far.scale);
      expect(near.x).toBeGreaterThan(far.x);
    }
  });

  it('keeps every zombie on the picture, and its head below the readouts', () => {
    for (const x of [-1, 1]) {
      for (const d of [0, 0.5, 1]) {
        const spot = project(x, d);
        expect(spot.x).toBeGreaterThan(0);
        expect(spot.x).toBeLessThan(VIEW_W);
      }
    }
    expect(figureOf('green', 0, 1).headY).toBeGreaterThan(PAUSE_BUTTON.y + PAUSE_BUTTON.h);
  });
});

describe('where a shot counts', () => {
  const figure = figureOf('green', 0, 0.3);

  it('tells the head from the body', () => {
    expect(zoneAt(figure, figure.headX, figure.headY)).toBe('head');
    expect(zoneAt(figure, figure.headX, figure.bottom - 3)).toBe('body');
    expect(zoneAt(figure, figure.right + 30, figure.bottom - 3)).toBeNull();
    expect(zoneAt(figure, figure.headX, figure.headY - figure.headR - 5)).toBeNull();
  });

  it('is kinder to a fingertip', () => {
    const justWide = figure.right + 8;
    expect(zoneAt(figure, justWide, figure.bottom - 20)).toBeNull();
    expect(zoneAt(figure, justWide, figure.bottom - 20, 14)).toBe('body');
  });

  it('never shrinks a far-off head to nothing', () => {
    expect(figureOf('green', 0, 1).headR).toBeGreaterThanOrEqual(8);
    expect(figureOf('mini', 0, 1).headR).toBeGreaterThanOrEqual(8);
  });

  it('makes a crawler a low target and the giant a huge one', () => {
    const standing = figureOf('green', 0, 0.5);
    const crawler = figureOf('black', 0, 0.5);
    const giant = figureOf('rainbow', 0, 0.5);
    expect(crawler.bottom - crawler.top).toBeLessThan((standing.bottom - standing.top) / 2);
    expect(giant.headR).toBeGreaterThan(standing.headR * 2);
  });

  it('gives a practice board a bullseye and a ring', () => {
    const board = boardOf(0.2, 0.46);
    expect(boardZoneAt(board, board.x, board.y)).toBe('bullseye');
    expect(boardZoneAt(board, board.x + board.r * (BULLSEYE + 0.2), board.y)).toBe('ring');
    expect(boardZoneAt(board, board.x + board.r + 4, board.y)).toBeNull();
  });
});

describe('the keys on the picture', () => {
  it('are on it, apart from each other, and big enough for a thumb', () => {
    for (const key of [PAUSE_BUTTON, RELOAD_BUTTON]) {
      expect(key.x).toBeGreaterThanOrEqual(0);
      expect(key.x + key.w).toBeLessThanOrEqual(VIEW_W);
      expect(key.y + key.h).toBeLessThanOrEqual(VIEW_H);
      expect(Math.min(key.w, key.h)).toBeGreaterThanOrEqual(44);
    }
    expect(inRect(PAUSE_BUTTON, RELOAD_BUTTON.x + 5, RELOAD_BUTTON.y + 5)).toBe(false);
    expect(inRect(RELOAD_BUTTON, RELOAD_BUTTON.x + 5, RELOAD_BUTTON.y + 5)).toBe(true);
  });
});
