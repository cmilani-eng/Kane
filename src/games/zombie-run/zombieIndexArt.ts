/**
 * Zombie Run — the Zombie Index page: three tabs at the top, the normal zombies (in the order the
 * waves bring them in), the bosses and the special ones, a card for every kind on the open tab, and a panel
 * below with everything known about the one picked. A kind the player has not met yet is a dark
 * shape with its class and the wave it first appears in.
 *
 * Called by: ./ZombieRunScene.ts
 * Tested by: ./zombieIndexArt.test.ts
 */
import { ART_FONT } from './zombieArt';
import { VIEW_H, VIEW_W, inRect, type Rect } from './zombieField';
import { drawZombie } from './zombieFigure';
import { BOSS_IDS, KINDS, KIND_IDS, NORMAL_IDS, SPECIAL_IDS, bitePips, hpPips, speedPips, type KindId, type ZombieClass } from './zombieKinds';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

export type IndexTab = 'normal' | 'boss' | 'special';
const TAB_KINDS: Readonly<Record<IndexTab, readonly KindId[]>> = { normal: NORMAL_IDS, boss: BOSS_IDS, special: SPECIAL_IDS };
const TAB_IDS = Object.keys(TAB_KINDS) as IndexTab[];
const CLASS_COLOURS: Readonly<Record<ZombieClass, string>> = { tricky: '#c3a3ff', tough: '#ff8a7a', weird: '#5fe0cf' };

export interface IndexLabels {
  readonly title: string;
  readonly back: string;
  readonly unknown: string;
  readonly unknownHint: string;
  readonly health: string;
  readonly speed: string;
  readonly bite: string;
  /** The line under a special zombie's card, where a normal one has its wave. */
  readonly special: string;
  /** How a special zombie turns up, where a normal one has its first wave. */
  readonly specialChance: string;
  readonly specialHint: string;
  readonly klass: Readonly<Record<ZombieClass, string>>;
  readonly tabs: Readonly<Record<IndexTab, string>>;
  readonly kind: Readonly<Record<KindId, string>>;
  readonly about: Readonly<Record<KindId, string>>;
  found(found: number, total: number): string;
  wave(n: number): string;
  firstWave(n: number): string;
  points(n: number): string;
  popped(n: number): string;
}

export interface IndexView {
  readonly labels: IndexLabels;
  readonly found: readonly KindId[];
  readonly popped: Readonly<Partial<Record<KindId, number>>>;
  readonly selected: KindId;
  /** Seconds, so the picked zombie walks on the spot. */
  readonly time: number;
}

const COLUMNS = 9;
const CARD_W = 95;
const CARD_H = 140;
const GAP = 10;
const GRID_X = (VIEW_W - (COLUMNS * CARD_W + (COLUMNS - 1) * GAP)) / 2;
const GRID_Y = 60;
const DETAIL_Y = GRID_Y + 2 * CARD_H + GAP + 12;
const DETAIL_H = VIEW_H - DETAIL_Y - 10;
const DETAIL: Rect = { x: GRID_X, y: DETAIL_Y, w: VIEW_W - GRID_X * 2, h: DETAIL_H };

export const INDEX_BACK: Rect = { x: VIEW_W - GRID_X - 120, y: 10, w: 120, h: 40 };

export function indexCardRect(index: number): Rect {
  return {
    x: GRID_X + (index % COLUMNS) * (CARD_W + GAP),
    y: GRID_Y + Math.floor(index / COLUMNS) * (CARD_H + GAP),
    w: CARD_W,
    h: CARD_H,
  };
}

/** The tab a kind's card is on. The page shows the tab of the kind picked. */
export function indexTabOf(kind: KindId): IndexTab {
  return KINDS[kind].special ? 'special' : KINDS[kind].boss ? 'boss' : 'normal';
}

export function indexKindsOf(tab: IndexTab): readonly KindId[] {
  return TAB_KINDS[tab];
}

/** Between the title and the count, on the top line. */
export function indexTabRect(tab: IndexTab): Rect {
  return { x: 262 + TAB_IDS.indexOf(tab) * 116, y: 12, w: 110, h: 36 };
}

export function indexTabAt(px: number, py: number): IndexTab | null {
  return TAB_IDS.find((tab) => inRect(indexTabRect(tab), px, py)) ?? null;
}

/** The kind whose card is at (px, py) on that tab, if any. */
export function indexKindAt(px: number, py: number, tab: IndexTab): KindId | null {
  return TAB_KINDS[tab].find((_, index) => inRect(indexCardRect(index), px, py)) ?? null;
}

function say(ctx: Ctx, text: string, x: number, y: number, size: number, colour: string, align: CanvasTextAlign = 'left', weight = 800, maxWidth?: number): void {
  ctx.font = `${weight} ${size}px ${ART_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y, maxWidth);
}

function panel(ctx: Ctx, rect: Rect, r: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, r);
  ctx.fill();
}

/** Break `text` into lines no wider than `width`. Uses the font already set on the canvas. */
export function wrapLines(ctx: Ctx, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    // A stand-in canvas (tests) measures nothing: assume a plain average letter.
    const measured = ctx.measureText(next)?.width ?? next.length * 8;
    if (measured > width && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Units a standing zombie is tall at size 1, hair and all. */
const FIGURE_TALL = 132;
/** The giant is 2.3 times a plain zombie on the field; in a frame it is this much bigger, so all of them fit. */
const BIGGEST = 1.3;

function drawFigureIn(ctx: Ctx, kind: KindId, cx: number, footY: number, height: number, found: boolean, time: number, still: boolean): void {
  const relative = Math.min(BIGGEST, Math.max(0.85, KINDS[kind].size)) / BIGGEST;
  const s = (height / FIGURE_TALL) * relative;
  ctx.save();
  ctx.translate(cx, footY);
  ctx.scale(s, s);
  drawZombie(ctx, kind, { time, still, helmet: 2, silhouette: found ? undefined : '#27344d' });
  ctx.restore();
}

function drawPips(ctx: Ctx, label: string, count: number, x: number, y: number, colour: string): void {
  say(ctx, label, x, y, 13, '#bdcce0', 'left', 700);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i < count ? colour : 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(x + 78 + i * 20, y - 6, 16, 12, 4);
    ctx.fill();
  }
}

/** A zombie's class as a small coloured tag: told even for a kind not met yet. `x` is its left edge, or its middle. */
function drawClass(ctx: Ctx, labels: IndexLabels, klass: ZombieClass, x: number, y: number, size: number, centred: boolean): void {
  const text = labels.klass[klass];
  ctx.font = `900 ${size}px ${ART_FONT}`;
  const w = (ctx.measureText(text)?.width ?? text.length * size * 0.6) + size * 1.4;
  const left = centred ? x - w / 2 : x;
  panel(ctx, { x: left, y: y - size * 0.85, w, h: size * 1.7 }, size * 0.85, CLASS_COLOURS[klass]);
  say(ctx, text, left + w / 2, y + 0.5, size, '#06121f', 'center', 900);
}

function drawCard(ctx: Ctx, view: IndexView, kind: KindId, index: number): void {
  const rect = indexCardRect(index);
  const found = view.found.includes(kind);
  const picked = view.selected === kind;
  panel(ctx, rect, 14, picked ? 'rgba(123,224,255,0.2)' : 'rgba(255,255,255,0.07)');
  if (picked) {
    ctx.strokeStyle = '#7be0ff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(rect.x + 1.25, rect.y + 1.25, rect.w - 2.5, rect.h - 2.5, 13);
    ctx.stroke();
  }
  ctx.fillStyle = found ? `${KINDS[kind].skin}33` : 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.arc(rect.x + rect.w / 2, rect.y + 56, 44, 0, TAU);
  ctx.fill();
  drawFigureIn(ctx, kind, rect.x + rect.w / 2, rect.y + 100, 82, found, view.time, !picked);
  say(ctx, found ? view.labels.kind[kind] : view.labels.unknown, rect.x + rect.w / 2, rect.y + 113, 12, found ? '#f5f8ff' : '#8fa7c2', 'center', 800, rect.w - 8);
  const when = KINDS[kind].special ? view.labels.special : view.labels.wave(KINDS[kind].wave);
  say(ctx, when, rect.x + rect.w / 2, rect.y + 128, 10.5, found ? KINDS[kind].skin : '#8fa7c2', 'center', 700);
  drawClass(ctx, view.labels, KINDS[kind].class, rect.x + rect.w / 2, rect.y + 13, 9.5, true);
}

function drawDetail(ctx: Ctx, view: IndexView): void {
  const kind = KINDS[view.selected];
  const found = view.found.includes(kind.id);
  panel(ctx, DETAIL, 16, 'rgba(255,255,255,0.07)');
  const picture = DETAIL.x + 74;
  ctx.fillStyle = found ? `${kind.skin}2e` : 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.arc(picture, DETAIL.y + DETAIL_H / 2, 58, 0, TAU);
  ctx.fill();
  drawFigureIn(ctx, kind.id, picture, DETAIL.y + DETAIL_H - 18, 116, found, view.time, false);

  const left = DETAIL.x + 150;
  const stats = DETAIL.x + DETAIL.w - 206;
  const top = DETAIL.y + 26;
  const name = found ? view.labels.kind[kind.id] : view.labels.unknown;
  say(ctx, name, left, top, 24, found ? kind.skin : '#8fa7c2', 'left', 900);
  // Measured in the name's own font, which `say` has just set.
  const nameWide = ctx.measureText(name)?.width ?? name.length * 14;
  drawClass(ctx, view.labels, kind.class, left + nameWide + 12, top, 12, false);
  say(ctx, kind.special ? view.labels.specialChance : view.labels.firstWave(kind.wave), left, top + 26, 13, '#ffe28a', 'left', 700);

  ctx.font = `600 15px ${ART_FONT}`;
  const hint = kind.special ? view.labels.specialHint : view.labels.unknownHint;
  const lines = wrapLines(ctx, found ? view.labels.about[kind.id] : hint, stats - left - 24);
  lines.slice(0, 3).forEach((line, i) => say(ctx, line, left, top + 54 + i * 21, 15, '#dbe6f5', 'left', 600));
  if (!found) return;

  say(ctx, view.labels.popped(view.popped[kind.id] ?? 0), left, DETAIL.y + DETAIL_H - 18, 12, '#8fa7c2', 'left', 700);
  drawPips(ctx, view.labels.health, hpPips(kind), stats, top, '#ff6b5e');
  drawPips(ctx, view.labels.speed, speedPips(kind), stats, top + 24, '#7be0ff');
  drawPips(ctx, view.labels.bite, bitePips(kind), stats, top + 48, '#ffd23f');
  say(ctx, view.labels.points(kind.points), stats, top + 76, 13, '#ffe28a', 'left', 800);
}

export function drawIndex(ctx: Ctx, view: IndexView): void {
  const page = ctx.createLinearGradient(0, 0, VIEW_W, VIEW_H);
  page.addColorStop(0, '#12253c');
  page.addColorStop(1, '#081221');
  ctx.fillStyle = page;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  say(ctx, view.labels.title, GRID_X, 31, 24, '#f5f8ff', 'left', 900);
  say(ctx, view.labels.found(view.found.length, KIND_IDS.length), INDEX_BACK.x - 14, 31, 15, '#ffe28a', 'right', 800);
  const open = indexTabOf(view.selected);
  for (const tab of TAB_IDS) {
    const rect = indexTabRect(tab);
    panel(ctx, rect, 12, tab === open ? '#ffd23f' : 'rgba(255,255,255,0.1)');
    say(ctx, view.labels.tabs[tab], rect.x + rect.w / 2, rect.y + rect.h / 2, 14, tab === open ? '#06121f' : '#bdcce0', 'center', 900);
  }
  panel(ctx, { ...INDEX_BACK, y: INDEX_BACK.y + 4 }, 12, '#328da8');
  panel(ctx, INDEX_BACK, 12, '#7be0ff');
  say(ctx, view.labels.back, INDEX_BACK.x + INDEX_BACK.w / 2, INDEX_BACK.y + INDEX_BACK.h / 2, 14, '#06121f', 'center', 900);

  TAB_KINDS[open].forEach((kind, index) => drawCard(ctx, view, kind, index));
  drawDetail(ctx, view);
}
