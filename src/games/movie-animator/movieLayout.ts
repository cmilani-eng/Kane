/**
 * Movie Animator — where the studio chrome goes, as pure numbers. The stage fills the top, and
 * a dock along the bottom holds the timeline, a row of tabs (scene, cast, props, poses, speech, effects, music, length),
 * the picture cells of the open tab and the transport keys. One tab at a time keeps the cells
 * big enough to tap on a phone instead of stacking five rows of pills.
 *
 * A phone held sideways is wide but very short, and a dock along the bottom would leave the
 * stage a thin strip. There the dock stands down the right-hand side, and the stage takes the
 * full height beside it.
 *
 * With no cells the movie is only being watched: no tabs either, and the stage gets their room.
 *
 * Called by: MovieAnimatorScene.ts, movieHud.ts
 * Tested by: movieLayout.test.ts
 */

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export const DOCK_TABS = ['scene', 'cast', 'prop', 'pose', 'say', 'fx', 'music', 'length'] as const;
export type DockTab = (typeof DOCK_TABS)[number];

export const TRANSPORT_KEYS = ['play', 'rewind', 'key', 'turn', 'erase', 'finish'] as const;
export type TransportKey = (typeof TRANSPORT_KEYS)[number];

export interface MovieLayout {
  /** Picture area: the film frame the movie plays in. */
  readonly stage: Box;
  /** The panel behind the timeline, tabs, cells and transport. */
  readonly dock: Box;
  /** The line above the track: the hint on the left, the clock on the right. */
  readonly info: Box;
  /** Hit area of the scrub track (taller than the track it draws). */
  readonly timeline: Box;
  /** In the order of `DOCK_TABS`; none while a movie is only being watched. */
  readonly tabs: readonly Box[];
  /** One per item of the open tab, left aligned in a single row. */
  readonly cells: readonly Box[];
  readonly transport: Readonly<Record<TransportKey, Box>>;
  /** Cells shrink on a small screen; the HUD sizes its pictures from this. */
  readonly cellW: number;
  readonly cellH: number;
  readonly narrow: boolean;
}

/** Room kept at the top left for the "← Games" pill. */
export const BACK_PILL_W = 124;
const GAP = 6;
const INFO_H = 18;
const TRACK_H = 30;
const TAB_H = 28;

export const inBox = (box: Box, x: number, y: number): boolean =>
  x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;

/** Lays boxes of one width left to right from `left`, and reports where the row ended. */
function row(count: number, left: number, y: number, w: number, h: number, gap: number): Box[] {
  const boxes: Box[] = [];
  for (let i = 0; i < count; i++) boxes.push({ x: left + i * (w + gap), y, w, h });
  return boxes;
}

/** A screen this short and this much wider than tall gets the dock down its side. */
const SIDEWAYS_MAX_H = 500;
const SIDEWAYS_SHAPE = 1.45;

/** The phone-held-sideways layout: the stage on the left at full height, the dock on the right. */
function sidewaysLayout(w: number, h: number, cellCount: number): MovieLayout {
  const edge = 8;
  const pad = 8;
  const dockW = Math.round(Math.max(292, Math.min(360, w * 0.4)));
  const dockX = w - dockW;
  const left = dockX + pad;
  const inner = dockW - pad * 2;
  const transportH = 42;

  let y = pad;
  const info: Box = { x: left, y, w: inner, h: INFO_H };
  y += INFO_H;
  const timeline: Box = { x: left, y, w: inner, h: TRACK_H };
  y += TRACK_H + GAP;
  const tabW = Math.floor((inner - GAP * (DOCK_TABS.length - 1)) / DOCK_TABS.length);
  const tabs = row(cellCount ? DOCK_TABS.length : 0, left, y, tabW, TAB_H, GAP);
  y += TAB_H + GAP;

  // The cells get whatever height is left between the tabs and the transport keys: as many
  // columns as stay a fingertip wide, then rows as tall as fit.
  const transportY = h - pad - transportH;
  const room = transportY - GAP - y;
  const count = Math.max(1, cellCount);
  // On the very smallest phones a long list only fits by letting the cells go a little thinner.
  let rows = 1;
  for (const thin of [42, 38, 34]) {
    const most = Math.max(1, Math.floor((inner + GAP) / (thin + GAP)));
    rows = Math.ceil(count / most);
    if (rows * 36 + (rows - 1) * GAP <= room) break;
  }
  const cols = Math.ceil(count / rows);
  const cellW = Math.min(72, Math.floor((inner - GAP * (cols - 1)) / cols));
  const cellH = Math.max(36, Math.min(56, Math.floor((room - GAP * (rows - 1)) / rows)));
  const cellsH = rows * cellH + (rows - 1) * GAP;
  const top = y + Math.max(0, Math.floor((room - cellsH) / 2));
  const cells: Box[] = [];
  for (let i = 0; i < cellCount; i++) {
    const line = Math.floor(i / cols);
    const inLine = Math.min(cols, count - line * cols);
    const lineW = inLine * cellW + (inLine - 1) * GAP;
    cells.push({
      x: Math.round(left + (inner - lineW) / 2) + (i % cols) * (cellW + GAP),
      y: top + line * (cellH + GAP),
      w: cellW,
      h: cellH,
    });
  }

  const keyW = Math.floor((inner - GAP * 5) / 6);
  const [play, rewind, key, turn, erase, finish] = row(6, left, transportY, keyW, transportH, GAP);

  // The stage starts under the "← Games" pill and runs to the bottom of the screen.
  const stageTop = 46;
  const stage: Box = { x: edge, y: stageTop, w: dockX - edge * 2, h: h - stageTop - edge };

  return {
    stage,
    dock: { x: dockX, y: 0, w: dockW, h },
    info,
    timeline,
    tabs,
    cells,
    transport: { play: play!, rewind: rewind!, key: key!, turn: turn!, erase: erase!, finish: finish! },
    cellW,
    cellH,
    narrow: true,
  };
}

export function movieLayout(width: number, height: number, cellCount: number): MovieLayout {
  const w = Math.max(320, width);
  const h = Math.max(320, height);
  if (h < SIDEWAYS_MAX_H && w >= h * SIDEWAYS_SHAPE) return sidewaysLayout(w, h, cellCount);
  const narrow = w < 760;
  const short = h < 620;
  const side = narrow ? 10 : 20;
  const inner = w - side * 2;

  const cellH = short ? 52 : narrow ? 58 : 64;
  // Cells share the row evenly, but never grow past a comfortable thumb-sized square, and wrap
  // onto a second row rather than shrinking below a fingertip.
  const count = Math.max(1, cellCount);
  const spread = Math.floor((inner - GAP * (count - 1)) / count);
  const cellW = Math.max(46, Math.min(narrow ? 72 : 88, spread));
  const cols = Math.max(1, Math.floor((inner + GAP) / (cellW + GAP)));
  const cellRows = Math.ceil(count / cols);

  const transportH = short ? 38 : 42;
  const dockPad = narrow ? 8 : 12;
  const cellsH = cellRows * cellH + (cellRows - 1) * GAP;
  const pickers = cellCount ? TAB_H + GAP + cellsH + GAP : 0;
  const dockH = dockPad * 2 + INFO_H + TRACK_H + GAP + pickers + transportH;
  const dockY = h - dockH;

  const top = 52;
  const room = Math.max(150, dockY - top - 12);
  // Without the pickers an upright phone has more height than the scenery is painted for.
  const stageH = cellCount ? room : Math.min(room, Math.round(inner * 1.2));
  const stage: Box = { x: side, y: top + Math.round((room - stageH) / 2), w: inner, h: stageH };

  let y = dockY + dockPad;
  const info: Box = { x: stage.x, y, w: stage.w, h: INFO_H };
  y += INFO_H;
  const timeline: Box = { x: stage.x, y, w: stage.w, h: TRACK_H };
  y += TRACK_H + GAP;

  const tabW = Math.floor((inner - GAP * (DOCK_TABS.length - 1)) / DOCK_TABS.length);
  const tabs = row(cellCount ? DOCK_TABS.length : 0, side, y, tabW, TAB_H, GAP);
  if (cellCount) y += TAB_H + GAP;

  // Cells are centred, so a short row does not leave the dock looking lopsided.
  const cells: Box[] = [];
  for (let i = 0; i < cellCount; i++) {
    const line = Math.floor(i / cols);
    const inLine = Math.min(cols, count - line * cols);
    const lineW = inLine * cellW + (inLine - 1) * GAP;
    cells.push({
      x: Math.round(side + (inner - lineW) / 2) + (i % cols) * (cellW + GAP),
      y: y + line * (cellH + GAP),
      w: cellW,
      h: cellH,
    });
  }
  if (cellCount) y += cellsH + GAP;

  // Transport: the edit and playback keys on the left, Finish held apart on the right.
  const keyW = narrow ? Math.floor((inner - GAP * 5) / 6) : 108;
  const [play, rewind, key, turn, erase] = row(5, side, y, keyW, transportH, GAP);
  const finishW = narrow ? keyW : 132;
  const finish: Box = { x: side + inner - finishW, y, w: finishW, h: transportH };

  return {
    stage,
    dock: { x: 0, y: dockY, w, h: dockH },
    info,
    timeline,
    tabs,
    cells,
    transport: { play: play!, rewind: rewind!, key: key!, turn: turn!, erase: erase!, finish },
    cellW,
    cellH,
    narrow,
  };
}
