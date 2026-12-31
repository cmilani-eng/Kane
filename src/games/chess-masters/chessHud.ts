/**
 * Chess Masters — everything around the board: the two player cards (captures, power-ups held,
 * clock), the status lines, the power-up buttons, Help / Flip / Menu, the note about the
 * tapped piece, and (against the computer) a message bar plus the opponent's speech bubble.
 *
 * Called by: src/games/chess-masters/ChessMastersScene.ts
 */
import Phaser from 'phaser';
import { HUB_FONT, HUB_GOLD, HUB_INK, HUB_MUTED, HUB_PILL } from '../../presentation/ui/hubCardArt';
import { POWER_KINDS, type Color, type PieceType, type PowerKind } from './chessCore';
import { drawBotAvatar, drawPiece, drawPowerOrb } from './chessArt';
import { TRAY_COLUMNS, type ChessLayout, type Rect } from './chessLayout';
import { createTapGuard } from './chessTap';
import { LEVELS, type Level } from './chessUpgrades';

export interface CardView {
  name: string;
  color: Color;
  /** Pieces this player has taken (they are the other colour). */
  captured: readonly PieceType[];
  /** Power-ups in hand, one entry each; shown on the cards only. */
  held: readonly PowerKind[];
  clock: ClockView | null;
  /** It is this player's turn. */
  active: boolean;
  /** Against the computer: which bot face to show, and what it just said. */
  bot?: { level: Level; bubble: string | null };
}

export interface ClockView {
  text: string;
  /** Nearly out of time. */
  low: boolean;
}

export interface TrayView {
  kind: PowerKind;
  label: string;
  count: number;
  /** Can be used right now. A button that cannot still explains itself when tapped. */
  ready: boolean;
  selected: boolean;
  onClick: () => void;
}

export interface ChatView {
  draft: string;
  placeholder: string;
  waiting: boolean;
  sendLabel: string;
  onSend: () => void;
  /** The text box was tapped (a physical keyboard needs no tap; a touch screen needs the typing bar). */
  onOpen: () => void;
}

export interface HudView {
  title: string;
  far: CardView;
  near: CardView;
  headline: string;
  detail: string;
  alert: boolean;
  tray: readonly TrayView[] | null;
  buttons: readonly { label: string; onClick: () => void }[];
  info: string;
  chat: ChatView | null;
}

const CARD_FILL = 0x12253c;
const ACTIVE_EDGE = 0xffd23f;
const BUBBLE_FILL = 0xf4f7ff;
const BUBBLE_INK = '#1a2740';
const ICON_PX = 96;
const BOT_PX = 128;

const dprOf = (): number => Math.min(window.devicePixelRatio || 1, 2);
const orbKey = (kind: PowerKind): string => `chess-orb-${kind}`;
const miniKey = (color: Color, type: PieceType): string => `chess-mini-${color}-${type}`;
const botKey = (level: Level): string => `chess-bot-${level}`;

/** Draw the small pictures the cards and buttons use, once per page load. */
export function ensureIconTextures(scene: Phaser.Scene): void {
  const make = (key: string, px: number, paint: (ctx: CanvasRenderingContext2D) => void): void => {
    if (scene.textures.exists(key)) return;
    const canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is not available');
    paint(ctx);
    scene.textures.addCanvas(key, canvas);
  };
  for (const kind of POWER_KINDS) {
    make(orbKey(kind), ICON_PX, (ctx) => drawPowerOrb(ctx, kind, ICON_PX / 2, ICON_PX / 2, ICON_PX * 0.37));
  }
  for (const color of [0, 1] as Color[]) {
    for (const type of [1, 2, 3, 4, 5] as PieceType[]) {
      make(miniKey(color, type), ICON_PX, (ctx) => drawPiece(ctx, type, color, 0, 0, ICON_PX));
    }
  }
  for (const level of LEVELS) {
    make(botKey(level), BOT_PX, (ctx) => drawBotAvatar(ctx, level, BOT_PX));
  }
}

export class ChessHud {
  private readonly scene: Phaser.Scene;
  private root: Phaser.GameObjects.Container | null = null;
  private clockTexts: (Phaser.GameObjects.Text | null)[] = [null, null];
  /** Outlives each redraw, so a press still counts if the panel is rebuilt before the finger lifts. */
  private readonly taps = createTapGuard();
  private fieldBox: Rect | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  clear(): void {
    this.root?.destroy(true);
    this.root = null;
    this.clockTexts = [null, null];
    this.fieldBox = null;
  }

  /** Where the chat text box is on screen right now (game coordinates), or null if there is none. */
  get chatField(): Rect | null {
    return this.fieldBox;
  }

  render(layout: ChessLayout, view: HudView): void {
    this.clear();
    const root = this.scene.add.container(0, 0).setDepth(5);
    this.root = root;

    if (!layout.wide || this.scene.scale.height >= 520) {
      const centre = layout.wide ? layout.board.x + layout.board.w / 2 : this.scene.scale.width / 2;
      root.add(this.text(centre, 25, view.title, 14, HUB_PILL, '900').setOrigin(0.5));
    }
    this.card(root, layout.far, view.far, 0, layout.wide);
    this.card(root, layout.near, view.near, 1, layout.wide);
    this.status(root, layout.status, view);
    if (layout.tray && view.tray) this.tray(root, layout.tray, view.tray);
    this.buttonRow(root, layout.buttons, view.buttons);
    this.info(root, layout.info, view.info, layout.wide);
    if (layout.chat && view.chat) this.composer(root, layout.chat, view.chat);
  }

  /** The far and near clocks, without rebuilding anything. */
  setClocks(far: ClockView | null, near: ClockView | null): void {
    [far, near].forEach((clock, i) => {
      const text = this.clockTexts[i];
      if (!text || !clock) return;
      if (text.text !== clock.text) text.setText(clock.text);
      const color = clock.low ? '#ff8a8a' : HUB_INK;
      if (text.style.color !== color) text.setColor(color);
    });
  }

  private text(
    x: number,
    y: number,
    value: string,
    size: number,
    color: string,
    weight = '700',
    extra: Phaser.Types.GameObjects.Text.TextStyle = {},
  ): Phaser.GameObjects.Text {
    return this.scene.add
      .text(x, y, value, { fontFamily: HUB_FONT, fontSize: `${size}px`, fontStyle: weight, color, ...extra })
      .setResolution(dprOf());
  }

  private panel(rect: Rect, fill: number, alpha: number, edge: number, edgeAlpha: number, width = 1): Phaser.GameObjects.Graphics {
    const g = this.scene.add.graphics();
    const radius = Math.min(14, rect.h / 3);
    g.fillStyle(fill, alpha);
    g.fillRoundedRect(rect.x, rect.y, rect.w, rect.h, radius);
    g.lineStyle(width, edge, edgeAlpha);
    g.strokeRoundedRect(rect.x + width / 2, rect.y + width / 2, rect.w - width, rect.h - width, radius);
    return g;
  }

  /**
   * An invisible rectangle takes the taps, so the drawing above it can be anything. Only a press
   * that began on it counts: a piece dragged off the board and dropped here must not press it.
   */
  private hit(rect: Rect, key: string, onClick: () => void): Phaser.GameObjects.Rectangle {
    const zone = this.scene.add
      .rectangle(rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w, rect.h, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerdown', () => this.taps.down(key));
    zone.on('pointerout', () => this.taps.out(key));
    zone.on('pointerup', () => {
      if (this.taps.up(key)) onClick();
    });
    return zone;
  }

  private card(root: Phaser.GameObjects.Container, rect: Rect, view: CardView, index: number, wide: boolean): void {
    const big = rect.h >= 52;
    root.add(
      this.panel(rect, CARD_FILL, view.active ? 0.98 : 0.78, view.active ? ACTIVE_EDGE : 0xffffff, view.active ? 1 : 0.14, view.active ? 2 : 1),
    );
    const radius = big ? 11 : 8;
    const avatar = view.bot ? (big ? 36 : 28) : radius * 2;
    const ax = rect.x + 12 + avatar / 2;
    const ay = rect.y + rect.h / 2;
    if (view.bot) {
      root.add(this.scene.add.image(ax, ay, botKey(view.bot.level)).setDisplaySize(avatar, avatar));
    } else {
      const disc = this.scene.add.circle(ax, ay, radius, view.color === 0 ? 0xf6efdc : 0x1b1730);
      disc.setStrokeStyle(2, view.color === 0 ? 0x8d7d5c : 0xb9b1e8);
      root.add(disc);
    }

    let right = rect.x + rect.w - 8;
    if (view.clock) {
      const clockW = big ? 94 : 76;
      const box = { x: right - clockW, y: rect.y + (big ? 10 : 5), w: clockW, h: rect.h - (big ? 20 : 10) };
      root.add(this.panel(box, view.active ? 0x2c4a73 : 0x0b1830, 1, 0xffffff, 0.16));
      const clock = this.text(box.x + box.w / 2, box.y + box.h / 2, view.clock.text, big ? 22 : 18, view.clock.low ? '#ff8a8a' : HUB_INK, '900').setOrigin(0.5);
      this.clockTexts[index] = clock;
      root.add(clock);
      right = box.x - 8;
    }
    const orb = big ? 28 : 22;
    // Many kinds overlap, to leave half the card for the name and the captures.
    const orbStep = Math.min(orb - 1, (rect.w * 0.45) / Math.max(1, view.held.length));
    for (let i = view.held.length - 1; i >= 0; i--) {
      root.add(this.scene.add.image(right - orb / 2, rect.y + rect.h / 2, orbKey(view.held[i]!)).setDisplaySize(orb, orb));
      right -= orbStep;
    }

    const left = rect.x + 16 + avatar + 8;
    const room = Math.max(40, right - left - 6);
    const name = this.text(left, rect.y + (big ? 9 : 4), view.name, big ? 15 : 13, HUB_INK, '800');
    if (name.width > room) name.setScale(room / name.width);
    root.add(name);

    const mini = big ? 24 : 17;
    const taken = view.captured.slice().sort((a, b) => b - a);
    const step = Math.min(mini * 0.62, taken.length > 1 ? (room - mini) / (taken.length - 1) : mini);
    taken.forEach((type, i) => {
      const image = this.scene.add.image(left + mini / 2 + i * step, rect.y + rect.h - mini / 2 - (big ? 7 : 2), miniKey(view.color === 0 ? 1 : 0, type));
      root.add(image.setDisplaySize(mini, mini));
    });

    if (view.bot?.bubble) this.bubble(root, rect, view.bot.bubble, wide);
  }

  /** Speech bubble for the computer, anchored to its card. */
  private bubble(root: Phaser.GameObjects.Container, card: Rect, message: string, wide: boolean): void {
    const maxW = wide ? Math.min(220, card.w + 40) : Math.min(card.w - 8, 280);
    const label = this.text(0, 0, message, 13, BUBBLE_INK, '700', {
      wordWrap: { width: maxW - 20 },
      align: 'left',
    });
    const padX = 12;
    const padY = 8;
    const bw = Math.min(maxW, label.width + padX * 2);
    const bh = label.height + padY * 2;
    const tip = 8;
    let x: number;
    let y: number;
    if (wide) {
      // Hang off the left of the side card, over the board edge.
      x = card.x - bw - 10;
      y = card.y + Math.max(0, (card.h - bh) / 2);
    } else {
      // Sit just under the top card.
      x = card.x + Math.max(0, (card.w - bw) / 2);
      y = card.y + card.h + 4;
    }
    const g = this.scene.add.graphics().setDepth(6);
    g.fillStyle(BUBBLE_FILL, 0.96);
    g.fillRoundedRect(x, y, bw, bh, 12);
    g.lineStyle(1.5, 0x7be0ff, 0.55);
    g.strokeRoundedRect(x + 0.75, y + 0.75, bw - 1.5, bh - 1.5, 12);
    // Tip toward the avatar
    g.fillStyle(BUBBLE_FILL, 0.96);
    if (wide) {
      const ty = y + bh / 2;
      g.fillTriangle(x + bw, ty - tip, x + bw, ty + tip, x + bw + tip + 2, ty);
    } else {
      const tx = x + Math.min(28, bw / 3);
      g.fillTriangle(tx - tip, y, tx + tip, y, tx, y - tip - 2);
    }
    label.setPosition(x + padX, y + padY).setDepth(7);
    root.add([g, label]);
  }

  private status(root: Phaser.GameObjects.Container, rect: Rect, view: HudView): void {
    const roomy = rect.h >= 52;
    const cx = rect.x + rect.w / 2;
    const headline = this.text(cx, rect.y + 1, view.headline, roomy ? 18 : 15, view.alert ? HUB_GOLD : HUB_INK, '900', {
      align: 'center',
    }).setOrigin(0.5, 0);
    if (headline.width > rect.w) headline.setScale(rect.w / headline.width);
    root.add(headline);
    if (!view.detail) return;
    const top = rect.y + headline.displayHeight + 2;
    const detail = this.text(cx, top, view.detail, roomy ? 13 : 12, HUB_MUTED, '600', {
      align: 'center',
      wordWrap: { width: rect.w },
    }).setOrigin(0.5, 0);
    const space = rect.y + rect.h - top + 4;
    if (detail.height > space) detail.setScale(Math.max(0.78, space / detail.height));
    root.add(detail);
  }

  private tray(root: Phaser.GameObjects.Container, rect: Rect, items: readonly TrayView[]): void {
    const many = items.length > TRAY_COLUMNS;
    const grid = rect.h >= 84 && !many;
    const columns = grid ? 2 : Math.max(TRAY_COLUMNS, Math.ceil(items.length / 2));
    const rows = grid || many ? 2 : 1;
    const gap = 6;
    const w = (rect.w - gap * (columns - 1)) / columns;
    const h = (rect.h - gap * (rows - 1)) / rows;
    items.forEach((item, i) => {
      const box = { x: rect.x + (i % columns) * (w + gap), y: rect.y + Math.floor(i / columns) * (h + gap), w, h };
      const face = this.panel(box, item.selected ? 0x3a5c8c : CARD_FILL, 0.96, item.selected ? ACTIVE_EDGE : 0xffffff, item.selected ? 1 : 0.18, item.selected ? 3 : 1);
      const count = `×${item.count}`;
      const parts: (Phaser.GameObjects.Image | Phaser.GameObjects.Text)[] = [];
      if (grid) {
        const icon = Math.min(34, h - 8);
        parts.push(this.scene.add.image(box.x + 6 + icon / 2, box.y + h / 2, orbKey(item.kind)).setDisplaySize(icon, icon));
        const textX = box.x + icon + 12;
        const label = this.text(textX, box.y + h / 2, `${item.label}\n${count}`, 12, HUB_INK, '800', { lineSpacing: 1 }).setOrigin(0, 0.5);
        const room = box.x + w - textX - 4;
        if (label.width > room) label.setScale(room / label.width);
        parts.push(label);
      } else {
        const icon = Math.min(26, h * 0.54);
        // A narrow button has no room for a readable name, so the count goes there; a tap still says what it is.
        const named = w >= 48;
        parts.push(this.scene.add.image(box.x + w / 2 - (named ? 10 : 0), box.y + 3 + icon / 2, orbKey(item.kind)).setDisplaySize(icon, icon));
        if (named) parts.push(this.text(box.x + w / 2 + 6, box.y + 3 + icon / 2, count, 12, HUB_INK, '900').setOrigin(0, 0.5));
        const label = this.text(box.x + w / 2, box.y + h - 3, named ? item.label : count, 10, HUB_INK, '800').setOrigin(0.5, 1);
        if (label.width > w - 4) label.setScale((w - 4) / label.width);
        parts.push(label);
      }
      const dim = item.ready || item.selected ? 1 : 0.4;
      for (const part of parts) part.setAlpha(dim);
      root.add([face, ...parts, this.hit(box, `tray:${item.kind}`, item.onClick)]);
    });
  }

  private buttonRow(root: Phaser.GameObjects.Container, rect: Rect, buttons: HudView['buttons']): void {
    const gap = 8;
    const w = (rect.w - gap * (buttons.length - 1)) / buttons.length;
    buttons.forEach((button, i) => {
      const box = { x: rect.x + i * (w + gap), y: rect.y, w, h: rect.h };
      const face = this.panel(box, 0x21406a, 1, 0x7be0ff, 0.5);
      const label = this.text(box.x + w / 2, box.y + box.h / 2, button.label, 13, HUB_INK, '900').setOrigin(0.5);
      if (label.width > w - 8) label.setScale((w - 8) / label.width);
      root.add([face, label, this.hit(box, `button:${i}`, button.onClick)]);
    });
  }

  private info(root: Phaser.GameObjects.Container, rect: Rect, info: string, wide: boolean): void {
    if (!info || rect.h < 22) return;
    const size = wide && rect.h >= 120 ? 14 : 12;
    const text = this.text(rect.x + rect.w / 2, rect.y + 2, info, size, HUB_MUTED, '500', {
      align: 'center',
      lineSpacing: 2,
      wordWrap: { width: rect.w - 8 },
    }).setOrigin(0.5, 0);
    // Long help shrinks to fit rather than running into the buttons below, and smaller text fits more on a line.
    for (let percent = 95; percent >= 70 && text.displayHeight > rect.h - 2; percent -= 5) {
      text.setWordWrapWidth(((rect.w - 8) * 100) / percent).setScale(percent / 100);
    }
    root.add(text);
  }

  private composer(root: Phaser.GameObjects.Container, rect: Rect, chat: ChatView): void {
    const gap = 6;
    const sendW = Math.min(84, Math.max(64, rect.w * 0.22));
    const field = { x: rect.x, y: rect.y, w: rect.w - sendW - gap, h: rect.h };
    const send = { x: rect.x + field.w + gap, y: rect.y, w: sendW, h: rect.h };
    root.add(this.panel(field, 0x0b1830, 0.95, 0xffffff, 0.18));
    this.fieldBox = chat.waiting ? null : field;
    const shown = chat.waiting ? '…' : chat.draft || chat.placeholder;
    const color = chat.draft && !chat.waiting ? HUB_INK : HUB_MUTED;
    const draft = this.text(field.x + 10, field.y + field.h / 2, shown, 13, color, chat.draft ? '700' : '500').setOrigin(0, 0.5);
    if (draft.width > field.w - 18) draft.setScale((field.w - 18) / draft.width);
    root.add(draft);
    if (!chat.waiting) root.add(this.hit(field, 'field', chat.onOpen));

    const ready = !!chat.draft.trim() && !chat.waiting;
    root.add(this.panel(send, ready ? 0x2a6a90 : 0x21406a, 1, 0x7be0ff, ready ? 0.85 : 0.35));
    const label = this.text(send.x + send.w / 2, send.y + send.h / 2, chat.sendLabel, 12, HUB_INK, '900').setOrigin(0.5);
    if (label.width > send.w - 8) label.setScale((send.w - 8) / label.width);
    root.add(label);
    if (ready) root.add(this.hit(send, 'send', chat.onSend));
  }
}
