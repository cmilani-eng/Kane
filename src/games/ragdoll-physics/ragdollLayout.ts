/**
 * Ragdoll Physics — where everything goes on the screen, as pure numbers. The buttons run along
 * the top, the toolbox along the bottom (up to five rows, whatever keeps a cell big enough to
 * tap) and the room fills the rest. The room is measured in world units, so a bigger screen
 * shows the same size of dummy in proportion.
 *
 * Called by: RagdollPhysicsScene.ts, ragdollHud.ts, ragdollView.ts
 * Tested by: ragdollLayout.test.ts
 */
import { SECTIONS, SECTION_IDS } from './ragdollDummies';
import { FLOOR_PX } from './ragdollGadgetArt';
import { clamp, type Vec } from './ragdollMatter';
import { TOOLS } from './ragdollRules';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const HUD_BUTTONS = ['goals', 'pause', 'slow', 'gravity', 'stand', 'wave', 'erupt', 'hurricane', 'hole', 'sound', 'clear'] as const;
export type HudButton = (typeof HUD_BUTTONS)[number];

/** How a top-bar button shows itself: picture and words side by side, picture only, or words below. */
export type ButtonLook = 'labelled' | 'icon' | 'captioned';

export interface RagdollLayout {
  stars: Box;
  buttons: Record<HudButton, Box>;
  looks: Record<HudButton, ButtonLook>;
  /** In the order of `TOOLS`. */
  tools: Box[];
  toolbar: Box;
  /** Over the top of the room: a tab for each of `SECTION_IDS`, and places for the dummies of the open one. */
  sections: Box[];
  dummies: Box[];
  dummyBar: Box;
  /** The row would hide too much of a small phone's room, so it closes once a dummy is chosen. */
  dummiesFold: boolean;
  /** Where the room is drawn, the floor included. */
  stage: Box;
  /** Screen pixels to one world unit. */
  unit: number;
  worldW: number;
  worldH: number;
}

/** Room kept at the top left for the "← Games" pill and the invite key. */
export const BACK_PILL_W = 140;
const GAP = 4;
const SIDE = 6;
const MAX_CELL = 78;
/** The least of the room, in screen pixels, to leave in view under the open row of dummies. */
const CLEAR = 150;
/** The room we aim to show: about six metres high and at least five wide. */
const WANT = { w: 520, h: 600 };
/** Below the least, dummies get too small for a finger; the room just gets lower. */
const UNIT = { min: 0.56, max: 1.5 };

type Bar = Pick<RagdollLayout, 'stars' | 'buttons' | 'looks'> & { height: number };

/** Lays boxes of the given widths from right to left, ending at `right`. */
function fromRight(widths: number[], right: number, y: number, h: number, gap: number): Box[] {
  const boxes: Box[] = [];
  let x = right;
  for (let i = widths.length - 1; i >= 0; i--) {
    x -= widths[i];
    boxes[i] = { x, y, w: widths[i], h };
    x -= gap;
  }
  return boxes;
}

const looks = (look: ButtonLook, goals: ButtonLook = look): Record<HudButton, ButtonLook> => ({
  goals,
  pause: look,
  slow: look,
  gravity: look,
  stand: look,
  wave: look,
  erupt: look,
  hurricane: look,
  hole: look,
  sound: look,
  clear: look,
});

function topBar(width: number): Bar {
  if (width >= 1400) {
    const [stars, goals, pause, slow, gravity, stand, wave, erupt, hurricane, hole, sound, clear] = fromRight(
      [92, 104, 90, 104, 108, 112, 100, 98, 112, 108, 84, 80],
      width - 12,
      8,
      38,
      6,
    );
    return { height: 54, stars, buttons: { goals, pause, slow, gravity, stand, wave, erupt, hurricane, hole, sound, clear }, looks: looks('labelled') };
  }
  if (width >= 640) {
    // Room for the words too, under the pictures?
    const wide = width >= 1010;
    const w = Math.min(wide ? 74 : 40, Math.floor((width - 8 - BACK_PILL_W - 78 - 66 - 3 * 11) / 10));
    const [stars, goals, pause, slow, gravity, stand, wave, erupt, hurricane, hole, sound, clear] = fromRight(
      [78, 66, w, w, w, w, w, w, w, w, w, w],
      width - 8,
      wide ? 5 : 7,
      wide ? 44 : 38,
      3,
    );
    return {
      height: wide ? 54 : 50,
      stars,
      buttons: { goals, pause, slow, gravity, stand, wave, erupt, hurricane, hole, sound, clear },
      looks: looks(wide ? 'captioned' : 'icon', 'labelled'),
    };
  }
  // A narrow phone: the counts and the sound sit beside the back pill and the controls get a row of their own.
  const trim = width < 340 ? 8 : 0; // or the stars reach under the invite key
  const [stars, goals, sound] = fromRight([78 - trim, 66 - trim, 36], width - SIDE, 6, 36, 5);
  const w = Math.floor((width - SIDE * 2 - GAP * 8) / 9);
  const row = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ x: SIDE + i * (w + GAP), y: 48, w, h: 44 }));
  const [pause, slow, gravity, stand, wave, erupt, hurricane, hole, clear] = row;
  return {
    height: 98,
    stars,
    buttons: { goals, pause, slow, gravity, stand, wave, erupt, hurricane, hole, sound, clear },
    looks: { ...looks('captioned', 'labelled'), sound: 'icon' },
  };
}

function toolbox(width: number, height: number): { tools: Box[]; toolbar: Box } {
  const short = height < 480;
  const smallest = short ? 38 : 54;
  // More than three rows only where the screen is tall enough to spare them.
  const most = height >= 560 ? 5 : 3;
  let rows = 1;
  let cols: number = TOOLS.length;
  let cellW = 0;
  for (; rows <= most; rows++) {
    cols = Math.ceil(TOOLS.length / rows);
    cellW = Math.floor((width - SIDE * 2 - GAP * (cols - 1)) / cols);
    if (cellW >= smallest || rows === most) break;
  }
  cellW = Math.min(MAX_CELL, cellW);
  const cellH = short ? 46 : Math.round(clamp(cellW * 0.95, 56, 68));
  const barH = rows * cellH + (rows - 1) * GAP + SIDE * 2;
  const top = height - barH;
  const tools = TOOLS.map((_, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, TOOLS.length - row * cols);
    const left = Math.round((width - inRow * cellW - (inRow - 1) * GAP) / 2);
    return { x: left + (i % cols) * (cellW + GAP), y: top + SIDE + row * (cellH + GAP), w: cellW, h: cellH };
  });
  return { tools, toolbar: { x: 0, y: top, w: width, h: barH } };
}

const TAB_H = 36;

/** Under the tabs one row, or two where they would all be too small for a finger in one. */
function dummyRow(width: number, top: number): Pick<RagdollLayout, 'sections' | 'dummies' | 'dummyBar'> {
  const count = Math.max(...SECTION_IDS.map((id) => SECTIONS[id].length));
  const cols = width >= 568 ? count : Math.ceil(count / 2);
  const w = Math.min(52, Math.floor((width - SIDE * 4 - GAP * (cols - 1)) / cols));
  const h = 44;
  const barW = cols * w + (cols - 1) * GAP + SIDE * 2;
  const rows = Math.ceil(count / cols);
  const dummyBar = { x: Math.round((width - barW) / 2), y: top + 6, w: barW, h: TAB_H + rows * (h + GAP) + SIDE * 2 };
  const dummies = Array.from({ length: count }, (_, i) => ({
    x: dummyBar.x + SIDE + (i % cols) * (w + GAP),
    y: dummyBar.y + SIDE + TAB_H + GAP + Math.floor(i / cols) * (h + GAP),
    w,
    h,
  }));
  const tabW = (barW - SIDE * 2 - GAP * (SECTION_IDS.length - 1)) / SECTION_IDS.length;
  const sections = SECTION_IDS.map((_, i) => ({ x: dummyBar.x + SIDE + i * (tabW + GAP), y: dummyBar.y + SIDE, w: tabW, h: TAB_H }));
  return { sections, dummies, dummyBar };
}

export function ragdollLayout(width: number, height: number): RagdollLayout {
  const bar = topBar(width);
  const { tools, toolbar } = toolbox(width, height);
  const stage = { x: 0, y: bar.height, w: width, h: Math.max(120, toolbar.y - bar.height) };
  const inside = stage.h - FLOOR_PX;
  const unit = clamp(Math.min(inside / WANT.h, width / WANT.w), UNIT.min, UNIT.max);
  const row = dummyRow(width, stage.y);
  return {
    stars: bar.stars,
    buttons: bar.buttons,
    looks: bar.looks,
    tools,
    toolbar,
    ...row,
    dummiesFold: stage.y + stage.h - (row.dummyBar.y + row.dummyBar.h) < CLEAR,
    stage,
    unit,
    worldW: Math.round(width / unit),
    worldH: Math.round(inside / unit),
  };
}

export const inBox = (box: Box, x: number, y: number): boolean =>
  x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;

/** A screen point in the room's own units. */
export const toRoom = (layout: RagdollLayout, x: number, y: number): Vec => ({
  x: (x - layout.stage.x) / layout.unit,
  y: (y - layout.stage.y) / layout.unit,
});
