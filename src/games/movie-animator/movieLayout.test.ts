import { describe, expect, it } from 'vitest';
import { BACK_PILL_W, DOCK_TABS, inBox, movieLayout, TRANSPORT_KEYS } from './movieLayout';

describe('movieLayout', () => {
  it('keeps the dock on screen and the stage above it', () => {
    const layout = movieLayout(1280, 860, 6);
    expect(layout.dock.y + layout.dock.h).toBe(860);
    expect(layout.stage.y).toBeGreaterThan(0);
    expect(layout.stage.y + layout.stage.h).toBeLessThanOrEqual(layout.dock.y);
    expect(layout.stage.h).toBeGreaterThan(200);
  });

  it('lays one box per tab, cell and transport key', () => {
    const layout = movieLayout(1280, 860, 8);
    expect(layout.tabs).toHaveLength(DOCK_TABS.length);
    expect(layout.cells).toHaveLength(8);
    for (const key of TRANSPORT_KEYS) expect(layout.transport[key].w).toBeGreaterThan(40);
  });

  it('never runs a row past the edge of the screen', () => {
    for (const [w, h] of [
      [360, 640],
      [768, 1024],
      [1280, 860],
      [1920, 1080],
    ]) {
      const layout = movieLayout(w!, h!, 8);
      const rows = [...layout.tabs, ...layout.cells, ...Object.values(layout.transport)];
      for (const box of rows) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.w).toBeLessThanOrEqual(w!);
        expect(box.y + box.h).toBeLessThanOrEqual(h!);
      }
    }
  });

  it('shrinks cells on a phone but keeps them tappable', () => {
    const phone = movieLayout(360, 640, 8);
    const desk = movieLayout(1440, 900, 8);
    expect(phone.narrow).toBe(true);
    expect(desk.narrow).toBe(false);
    expect(phone.cellW).toBeGreaterThanOrEqual(40);
    expect(phone.cellH).toBeGreaterThanOrEqual(44);
    expect(desk.cellW).toBeGreaterThan(phone.cellW);
  });

  it('wraps a long pose or speech row without overflowing', () => {
    const phone = movieLayout(360, 720, 16);
    expect(phone.cells).toHaveLength(16);
    for (const box of phone.cells) {
      expect(box.x + box.w).toBeLessThanOrEqual(360);
      expect(box.y + box.h).toBeLessThanOrEqual(phone.dock.y + phone.dock.h);
    }
  });

  it('holds Finish apart from the playback keys', () => {
    const layout = movieLayout(1280, 860, 6);
    const { erase, finish } = layout.transport;
    expect(finish.x).toBeGreaterThan(erase.x + erase.w);
    expect(finish.y).toBe(erase.y);
  });

  it('answers hit tests inside a box only', () => {
    const box = { x: 10, y: 20, w: 100, h: 40 };
    expect(inBox(box, 50, 40)).toBe(true);
    expect(inBox(box, 5, 40)).toBe(false);
    expect(inBox(box, 50, 70)).toBe(false);
    expect(BACK_PILL_W).toBeGreaterThan(0);
  });
});
