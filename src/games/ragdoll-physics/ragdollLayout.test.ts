/** Everything fits and can be tapped on the screens the game is meant for. */
import { describe, expect, it } from 'vitest';
import { SECTIONS, SECTION_IDS } from './ragdollDummies';
import { HUD_ICONS, HUD_ICON_IDS, TOOL_ICONS } from './ragdollIcons';
import { BACK_PILL_W, HUD_BUTTONS, inBox, ragdollLayout, toRoom, type Box } from './ragdollLayout';
import { TOOLS } from './ragdollRules';

const SCREENS: [string, number, number][] = [
  ['a 16-inch laptop', 1728, 1000],
  ['a 15-inch laptop', 1440, 820],
  ['a small laptop', 1280, 650],
  ['a tablet upright', 768, 1024],
  ['a tablet on its side', 1024, 700],
  ['a 375px phone', 375, 812],
  ['a short 375px phone', 375, 620],
  ['a phone on its side', 812, 375],
  ['a small phone on its side', 667, 340],
  ['the narrowest phone', 320, 568],
];

const overlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe.each(SCREENS)('on %s', (_name, width, height) => {
  const layout = ragdollLayout(width, height);
  const top = [layout.stars, ...HUD_BUTTONS.map((id) => layout.buttons[id])];
  const all = [...top, ...layout.tools];

  it('keeps every button on the screen and apart from the others', () => {
    for (const box of all) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.w).toBeLessThanOrEqual(width);
      expect(box.y + box.h).toBeLessThanOrEqual(height);
    }
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false)));
  });

  it('leaves the "← Games" pill its corner', () => {
    const pill = { x: 0, y: 0, w: BACK_PILL_W - 10, h: 40 };
    for (const box of top) expect(overlap(box, pill)).toBe(false);
  });

  it('shows every tool, each big enough to tap', () => {
    expect(layout.tools).toHaveLength(TOOLS.length);
    for (const box of layout.tools) {
      expect(box.w).toBeGreaterThanOrEqual(width < 340 ? 44 : 38);
      expect(box.h).toBeGreaterThanOrEqual(44);
    }
  });

  it('has every dummy to choose from over the room, clear of the buttons and big enough to tap', () => {
    const { sections, dummies, dummyBar, stage } = layout;
    expect(sections).toHaveLength(SECTION_IDS.length);
    for (const id of SECTION_IDS) expect(dummies.length).toBeGreaterThanOrEqual(SECTIONS[id].length);
    const chooser = [...sections, ...dummies];
    chooser.forEach((a, i) => chooser.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false)));
    for (const box of dummies) {
      expect(box.w).toBeGreaterThanOrEqual(38);
      expect(box.h).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.w).toBeLessThanOrEqual(width);
    }
    expect(dummyBar.y).toBeGreaterThanOrEqual(stage.y);
    expect(dummyBar.y + dummyBar.h).toBeLessThan(stage.y + stage.h);
  });

  it('fits the room between the buttons and the toolbox', () => {
    const { stage } = layout;
    for (const box of top) expect(box.y + box.h).toBeLessThanOrEqual(stage.y);
    expect(stage.y + stage.h).toBeLessThanOrEqual(layout.toolbar.y);
    expect(stage.h).toBeGreaterThanOrEqual(140);
    expect(layout.worldW * layout.unit).toBeCloseTo(stage.w, -1);
    // Room enough for a few dummies stood side by side and on top of each other.
    expect(layout.worldW).toBeGreaterThanOrEqual(480);
    expect(layout.worldH).toBeGreaterThanOrEqual(240);
  });
});

describe('the layout', () => {
  it('uses one toolbox row on a big laptop and five on a narrow phone', () => {
    const rows = (width: number, height: number) => new Set(ragdollLayout(width, height).tools.map((box) => box.y)).size;
    expect(rows(1728, 1000)).toBe(1);
    expect(rows(1440, 820)).toBe(2);
    expect(rows(768, 1024)).toBe(3);
    expect(rows(375, 812)).toBe(5);
  });

  it('folds the row of dummies away after a choice only where it would hide most of the room', () => {
    expect(ragdollLayout(320, 568).dummiesFold).toBe(true);
    expect(ragdollLayout(375, 620).dummiesFold).toBe(true);
    expect(ragdollLayout(375, 812).dummiesFold).toBe(false);
    expect(ragdollLayout(1280, 650).dummiesFold).toBe(false);
  });

  it('turns a screen point into a place in the room', () => {
    const layout = ragdollLayout(1440, 820);
    const at = toRoom(layout, layout.stage.x + 100 * layout.unit, layout.stage.y + 50 * layout.unit);
    expect(at.x).toBeCloseTo(100, 6);
    expect(at.y).toBeCloseTo(50, 6);
    expect(inBox(layout.stage, layout.stage.x + 1, layout.stage.y + 1)).toBe(true);
    expect(inBox(layout.stage, 5, layout.toolbar.y + 5)).toBe(false);
  });

  it('has a picture for every tool and top button', () => {
    expect(Object.keys(TOOL_ICONS).sort()).toEqual([...TOOLS].sort());
    for (const name of HUD_ICON_IDS) {
      expect(typeof HUD_ICONS[name]).toBe('function');
    }
  });
});
