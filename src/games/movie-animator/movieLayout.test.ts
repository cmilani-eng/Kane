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

  it('offers no tabs or cells for a movie that is only being watched, and gives the stage their room', () => {
    for (const [w, h] of [
      [1280, 860],
      [390, 844],
      [844, 390],
    ] as const) {
      const watch = movieLayout(w, h, 0);
      expect(watch.tabs).toEqual([]);
      expect(watch.cells).toEqual([]);
      // Never taller than the scenery is painted for, or a 3D movie shows bare bands.
      expect(watch.stage.h).toBeLessThanOrEqual(watch.stage.w * 1.2 + 1);
      expect(watch.stage.y + watch.stage.h).toBeLessThanOrEqual(h);
      expect(watch.transport.play.y).toBeGreaterThanOrEqual(watch.timeline.y + watch.timeline.h);
      for (const key of ['play', 'rewind', 'finish'] as const) {
        expect(watch.transport[key].y + watch.transport[key].h).toBeLessThanOrEqual(h);
      }
    }
    expect(movieLayout(1280, 860, 0).stage.h).toBeGreaterThan(movieLayout(1280, 860, 8).stage.h);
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

  it('stands the dock down the side of a phone held sideways, for a much bigger stage', () => {
    for (const [w, h] of [
      [844, 390],
      [667, 375],
      [932, 430],
      [568, 320],
    ] as const) {
      for (const count of [4, 6, 12, 24]) {
        const layout = movieLayout(w, h, count);
        const label = `${w}x${h} with ${count} cells`;
        // The dock takes the full height on the right; the stage fills the rest.
        expect(layout.dock.h, label).toBe(h);
        expect(layout.dock.x + layout.dock.w, label).toBe(w);
        expect(layout.stage.x + layout.stage.w, label).toBeLessThanOrEqual(layout.dock.x);
        expect(layout.stage.y + layout.stage.h, label).toBeLessThanOrEqual(h);
        expect(layout.stage.h, label).toBeGreaterThan(h * 0.65);
        expect(layout.stage.w, label).toBeGreaterThan(w * 0.45);
        // Every control sits inside the dock, and nothing overlaps the transport keys.
        const controls = [layout.info, layout.timeline, ...layout.tabs, ...layout.cells, ...Object.values(layout.transport)];
        for (const box of controls) {
          expect(box.x, label).toBeGreaterThanOrEqual(layout.dock.x);
          expect(box.x + box.w, label).toBeLessThanOrEqual(w);
          expect(box.y, label).toBeGreaterThanOrEqual(0);
          expect(box.y + box.h, label).toBeLessThanOrEqual(h);
        }
        expect(layout.cells).toHaveLength(count);
        const lowest = Math.max(...layout.cells.map((box) => box.y + box.h));
        expect(lowest, label).toBeLessThanOrEqual(layout.transport.play.y);
        expect(layout.cellW, label).toBeGreaterThanOrEqual(h < 360 ? 34 : 40);
        expect(layout.cellH, label).toBeGreaterThanOrEqual(36);
      }
    }
  });

  it('keeps the dock along the bottom on tablets and upright phones', () => {
    for (const [w, h] of [
      [1024, 768],
      [390, 844],
      [1280, 600],
    ] as const) {
      const layout = movieLayout(w, h, 8);
      expect(layout.dock.x).toBe(0);
      expect(layout.dock.w).toBe(w);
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
