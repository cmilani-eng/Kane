/**
 * Movie Animator — the studio chrome: the dock panel, the tab strip, the picture cells of the
 * open tab, the transport keys and the timeline. Boxes come from movieLayout.ts and pictures
 * from movieIcons.ts. Taps land on invisible rectangles, so the drawing stays a texture.
 *
 * Called by: MovieAnimatorScene.ts
 */
import Phaser from 'phaser';
import { t } from '../../i18n';
import { HUB_FONT, HUB_INK_DARK, HUB_MUTED } from '../../presentation/ui/hubCardArt';
import {
  OBJECT_ICONS,
  SCENE_ICONS,
  TAB_ICONS,
  TOOL_ICONS,
  bodyCellIcon,
  clearCellIcon,
  effectCellIcon,
  lengthCellIcon,
  musicCellIcon,
  muteCellIcon,
  poseCellIcon,
  speechCellIcon,
  stickCellIcon,
  micCellIcon,
  typeCellIcon,
  type Painter,
} from './movieIcons';
import {
  DOCK_TABS,
  TRANSPORT_KEYS,
  inBox,
  movieLayout,
  type Box,
  type DockTab,
  type MovieLayout,
  type TransportKey,
} from './movieLayout';
import {
  BODY_TYPES,
  EFFECT_CLEAR,
  EFFECT_IDS,
  MOVIE_DURATIONS,
  MUSIC_IDS,
  MUSIC_NONE,
  OBJECT_KINDS,
  POSES,
  SCENE_IDS,
  SPEECH_IDS,
  SPEECH_MUTE,
  SPEECH_RECORD,
  SPEECH_TYPE,
  STAR_CAST,
  STICK_COLORS,
  movieCues,
  movieCuts,
  movieKeyframeTimes,
  type Movie,
  type MovieMode,
} from './movieRules';
import { faceTexture, iconTexture, panelTexture, type FaceLook } from './movieTextures';

const DEPTH = 10;

/** What the dock needs to know to draw itself. */
export interface HudState {
  readonly movie: Movie;
  readonly tab: DockTab;
  /** Which cell of the open tab is switched on, by its id. */
  readonly activeCell: string | null;
  readonly playing: boolean;
  readonly playhead: number;
  readonly canFinish: boolean;
  readonly keyframes: number;
  readonly hasSelection: boolean;
  /** A character is selected, so Turn has someone to turn. */
  readonly canTurn: boolean;
  readonly erasing: boolean;
  /** The movie is only being watched: nothing that changes it is on the dock. */
  readonly watching: boolean;
}

export interface HudHandlers {
  readonly onTab: (tab: DockTab) => void;
  readonly onCell: (tab: DockTab, id: string) => void;
  readonly onTransport: (key: TransportKey) => void;
  readonly onScrub: (fraction: number, done: boolean) => void;
}

interface Key {
  root: Phaser.GameObjects.Container;
  face: Phaser.GameObjects.Image;
  icon: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  box: Box;
  /** What it was last drawn with, so an unchanged key is left alone. */
  drawn: string;
  hover: boolean;
}

const FACE_IDLE: FaceLook = { fill: '#16253d', fillTo: '#0f1d31', edge: '#2d4669' };
const FACE_HOVER: FaceLook = { fill: '#1d3253', fillTo: '#16263f', edge: '#4e78ad' };
const FACE_ON: FaceLook = { fill: '#2d6ea8', fillTo: '#1f4f80', edge: '#7be0ff', edgeWidth: 2, glow: 'rgba(123,224,255,0.5)' };
const FACE_OFF: FaceLook = { fill: '#101c2e', fillTo: '#0c1726', edge: '#23344d' };
const FACE_GO: FaceLook = { fill: '#1f7a4d', fillTo: '#14583a', edge: '#5fe0a0', edgeWidth: 2, glow: 'rgba(95,224,160,0.45)' };

// The look of Zombie Run's index tabs: flat, no edge, the open one yellow.
const TAB_ON: FaceLook = { fill: '#ffd23f', edge: 'transparent', edgeWidth: 0, radius: 9 };
const TAB_OFF: FaceLook = { ...TAB_ON, fill: 'rgba(255,255,255,0.1)' };
const TAB_HOVER: FaceLook = { ...TAB_ON, fill: 'rgba(255,255,255,0.18)' };

const dpr = (): number => Math.min(window.devicePixelRatio || 1, 2);

/** The keys left while a movie is only being watched; Finish reads Back there. */
const WATCH_KEYS: readonly TransportKey[] = ['play', 'rewind', 'finish'];

/** A transport key thinner than this stacks its picture over its word. */
const STACKED_KEY_W = 76;

export class MovieHud {
  private readonly scene: Phaser.Scene;
  private readonly handlers: HudHandlers;
  private objects: Phaser.GameObjects.GameObject[] = [];
  private tabKeys = new Map<DockTab, Key>();
  private cellKeys = new Map<string, Key>();
  private transportKeys = new Map<TransportKey, Key>();
  private trackGfx: Phaser.GameObjects.Graphics | null = null;
  private timeLabel: Phaser.GameObjects.Text | null = null;
  private tipLabel: Phaser.GameObjects.Text | null = null;
  private layout: MovieLayout | null = null;
  private state: HudState | null = null;
  private scrubbing = false;
  private visible = true;

  constructor(scene: Phaser.Scene, handlers: HudHandlers) {
    this.scene = scene;
    this.handlers = handlers;
  }

  /** The cells of a tab, in the order they appear. */
  static cellsFor(tab: DockTab, mode: MovieMode): { id: string; icon: Painter; label: string }[] {
    switch (tab) {
      case 'scene':
        return SCENE_IDS.map((id) => ({ id, icon: SCENE_ICONS[id], label: t(`movie.scene.${id}`) }));
      case 'cast':
        return [
          ...(mode === '2d'
            ? STICK_COLORS.map((id) => ({ id, icon: stickCellIcon(id), label: t(`movie.stick.${id}`) }))
            : BODY_TYPES.map((id) => ({ id, icon: bodyCellIcon(id), label: t(`movie.body.${id}`) }))),
          ...STAR_CAST.map((id) => ({ id, icon: stickCellIcon(id), label: t(`movie.star.${id}`) })),
        ];
      case 'prop':
        return OBJECT_KINDS.map((id) => ({ id, icon: OBJECT_ICONS[id], label: t(`movie.object.${id}`) }));
      case 'pose':
        return POSES.map((id) => ({ id, icon: poseCellIcon(id), label: t(`movie.pose.${id}`) }));
      case 'say':
        return [
          { id: SPEECH_TYPE, icon: typeCellIcon(), label: t('movie.say.type') },
          { id: SPEECH_RECORD, icon: micCellIcon(), label: t('movie.say.record') },
          ...SPEECH_IDS.map((id) => ({
            id,
            icon: speechCellIcon(t(`movie.say.${id}`)),
            label: t(`movie.say.${id}`),
          })),
          {
            id: SPEECH_MUTE,
            icon: muteCellIcon(),
            label: t('movie.say.mute'),
          },
        ];
      case 'fx':
        return [
          ...EFFECT_IDS.map((id) => ({ id, icon: effectCellIcon(id), label: t(`movie.fx.${id}`) })),
          { id: EFFECT_CLEAR, icon: clearCellIcon(), label: t('movie.fx.clear') },
        ];
      case 'music':
        return [
          { id: MUSIC_NONE, icon: musicCellIcon(null), label: t('movie.music.none') },
          ...MUSIC_IDS.map((id) => ({ id, icon: musicCellIcon(id), label: t(`movie.music.${id}`) })),
        ];
      case 'length':
        return MOVIE_DURATIONS.map((secs) => ({
          id: String(secs),
          icon: lengthCellIcon(secs),
          label: t('movie.duration.n', { n: secs }),
        }));
    }
  }

  layoutFor(width: number, height: number, tab: DockTab, mode: MovieMode, watching: boolean): MovieLayout {
    return movieLayout(width, height, watching ? 0 : MovieHud.cellsFor(tab, mode).length);
  }

  private text(size: number, color: string, weight = '800'): Phaser.GameObjects.Text {
    const label = this.scene.add
      .text(0, 0, '', { fontFamily: HUB_FONT, fontSize: `${size}px`, fontStyle: weight, color })
      .setOrigin(0.5)
      .setResolution(dpr())
      .setDepth(DEPTH + 1);
    this.objects.push(label);
    return label;
  }

  private key(box: Box, onTap: () => void, size: number): Key {
    const face = this.scene.add.image(box.x + box.w / 2, box.y + box.h / 2, '__WHITE').setDepth(DEPTH);
    const icon = this.scene.add.image(0, 0, '__WHITE').setDepth(DEPTH + 1);
    const label = this.scene.add
      .text(0, 0, '', { fontFamily: HUB_FONT, fontSize: `${size}px`, fontStyle: '800', color: '#dce8fb' })
      .setOrigin(0.5)
      .setResolution(dpr())
      .setDepth(DEPTH + 1);
    const root = this.scene.add.container(0, 0, [face, icon, label]).setDepth(DEPTH);
    const hit = this.scene.add
      .rectangle(box.x + box.w / 2, box.y + box.h / 2, box.w, box.h, 0xffffff, 0.001)
      .setDepth(DEPTH + 2)
      .setInteractive({ useHandCursor: true });
    const entry: Key = { root, face, icon, label, box, drawn: '', hover: false };
    // Phaser fires pointerup on whatever is under the finger, wherever the press began. A key only
    // counts when it was pressed too, so dragging a figure or the playhead across the dock and
    // letting go there does not press a key by accident.
    let pressed = false;
    hit.on('pointerdown', () => {
      pressed = true;
    });
    hit.on('pointerup', () => {
      if (!pressed) return;
      pressed = false;
      onTap();
    });
    hit.on('pointerover', () => {
      entry.hover = true;
      entry.drawn = '';
      if (this.state) this.update(this.state);
    });
    hit.on('pointerout', () => {
      pressed = false;
      entry.hover = false;
      entry.drawn = '';
      if (this.state) this.update(this.state);
    });
    root.add(hit);
    this.objects.push(root);
    return entry;
  }

  private paintFace(key: Key, look: FaceLook): void {
    const { w, h } = key.box;
    const pad = look.glow ? 7 : 0;
    key.face
      .setTexture(faceTexture(this.scene, w, h, look))
      .setDisplaySize(w + pad * 2, h + pad * 2)
      .setPosition(key.box.x + w / 2, key.box.y + h / 2);
  }

  private fit(label: Phaser.GameObjects.Text, value: string, room: number): void {
    label.setText(value).setScale(1);
    if (label.width > room) label.setScale(Math.max(0.62, room / label.width));
  }

  /** Builds every control afresh: a new screen size, language, mode or tab. */
  build(layout: MovieLayout, state: HudState): void {
    this.clear();
    this.layout = layout;
    this.state = state;

    const dockKey = panelTexture(this.scene, 'dock', layout.dock.w, layout.dock.h, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(12,22,38,0.94)');
      grad.addColorStop(1, '#070f1c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(123,224,255,0.22)';
      ctx.fillRect(0, 0, w, 1.5);
    });
    const dock = this.scene.add
      .image(layout.dock.x, layout.dock.y, dockKey)
      .setOrigin(0)
      .setDisplaySize(layout.dock.w, layout.dock.h)
      .setDepth(DEPTH - 1);
    this.objects.push(dock);

    this.trackGfx = this.scene.add.graphics().setDepth(DEPTH);
    this.objects.push(this.trackGfx);

    layout.tabs.forEach((box, i) => {
      const tab = DOCK_TABS[i]!;
      const key = this.key(box, () => this.handlers.onTab(tab), layout.narrow ? 10 : 11);
      key.label.setFontStyle('900');
      this.tabKeys.set(tab, key);
    });

    const cells = MovieHud.cellsFor(state.tab, state.movie.mode);
    cells.forEach((cell, i) => {
      const box = layout.cells[i];
      if (!box) return;
      const key = this.key(box, () => this.handlers.onCell(state.tab, cell.id), layout.narrow ? 9 : 10);
      key.icon.setTexture(iconTexture(this.scene, `${state.tab}-${cell.id}`, cell.icon));
      this.cellKeys.set(cell.id, key);
    });

    for (const id of state.watching ? WATCH_KEYS : TRANSPORT_KEYS) {
      const key = this.key(layout.transport[id], () => this.handlers.onTransport(id), layout.narrow ? 10 : 12);
      this.transportKeys.set(id, key);
    }

    this.timeLabel = this.text(layout.narrow ? 12 : 13, '#9fd3ff', '900');
    this.timeLabel.setOrigin(1, 0.5);
    this.tipLabel = this.text(layout.narrow ? 11 : 13, '#cfe0f5', '600');
    this.tipLabel.setOrigin(0, 0.5);

    this.update(state);
    this.setVisible(this.visible);
  }

  private drawTab(tab: DockTab, key: Key, state: HudState): void {
    const on = state.tab === tab;
    const drawn = `${on}|${key.hover}`;
    if (key.drawn === drawn) return;
    key.drawn = drawn;
    this.paintFace(key, on ? TAB_ON : key.hover ? TAB_HOVER : TAB_OFF);
    const { x, y, w, h } = key.box;
    key.label.setColor(on ? HUB_INK_DARK : HUB_MUTED);
    // A tab shows its word; one too thin for a word falls back to its picture.
    const tiny = w < 50;
    key.icon
      .setTexture(iconTexture(this.scene, `tab-${tab}`, TAB_ICONS[tab]))
      .setDisplaySize(22, 22)
      .setPosition(x + w / 2, y + h / 2)
      .setAlpha(on ? 1 : 0.72)
      .setVisible(tiny);
    this.fit(key.label, t(`movie.tab.${tab}`).toLocaleUpperCase(), w - 12);
    key.label.setPosition(x + w / 2, y + h / 2).setVisible(!tiny);
  }

  private drawCell(id: string, key: Key, state: HudState, label: string): void {
    const on = state.activeCell === id;
    const drawn = `${on}|${key.hover}|${label}`;
    if (key.drawn === drawn) return;
    key.drawn = drawn;
    this.paintFace(key, on ? FACE_ON : key.hover ? FACE_HOVER : FACE_IDLE);
    const { x, y, w, h } = key.box;
    const picture = Math.min(w - 10, h - 20);
    key.icon.setDisplaySize(picture, picture).setPosition(x + w / 2, y + 4 + picture / 2);
    key.label.setColor(on ? '#f2fbff' : '#b9cbe4');
    this.fit(key.label, label, w - 6);
    key.label.setPosition(x + w / 2, y + h - 10);
  }

  private drawTransport(id: TransportKey, key: Key, state: HudState): void {
    const faces: Record<TransportKey, { icon: keyof typeof TOOL_ICONS; label: string; look: FaceLook }> = {
      play: {
        icon: state.playing ? 'pause' : 'play',
        label: t(state.playing ? 'movie.tool.pause' : 'movie.tool.play'),
        look: state.playing ? FACE_ON : FACE_IDLE,
      },
      rewind: { icon: 'rewind', label: t('movie.tool.rewind'), look: FACE_IDLE },
      key: {
        icon: 'key',
        label: t('movie.tool.keyframe', { n: state.keyframes }),
        look: state.hasSelection ? FACE_IDLE : FACE_OFF,
      },
      turn: { icon: 'turn', label: t('movie.tool.turn'), look: state.canTurn ? FACE_IDLE : FACE_OFF },
      erase: { icon: 'erase', label: t('movie.tool.erase'), look: state.erasing ? FACE_ON : FACE_IDLE },
      finish: state.watching
        ? { icon: 'back', label: t('movie.post.back'), look: FACE_IDLE }
        : {
            icon: 'finish',
            label: t('movie.tool.finish'),
            look: state.canFinish ? FACE_GO : FACE_OFF,
          },
    };
    const face = faces[id];
    const dim = (id === 'key' && !state.hasSelection) || (id === 'turn' && !state.canTurn) || (id === 'finish' && !state.canFinish);
    const drawn = `${face.icon}|${face.label}|${face.look.fill}|${key.hover}|${dim}`;
    if (key.drawn === drawn) return;
    key.drawn = drawn;
    this.paintFace(key, key.hover && !dim && face.look === FACE_IDLE ? FACE_HOVER : face.look);
    const { x, y, w, h } = key.box;
    const size = Math.min(22, h - 14);
    key.icon
      .setTexture(iconTexture(this.scene, `tool-${face.icon}`, TOOL_ICONS[face.icon]))
      .setDisplaySize(size, size)
      .setAlpha(dim ? 0.4 : 1);
    key.label.setColor(dim ? '#6a7d96' : '#eaf2ff');
    if (w < STACKED_KEY_W) {
      // Too thin for a picture beside a word: the picture goes on top, the word underneath.
      const small = Math.min(18, h - 20);
      key.icon.setDisplaySize(small, small).setPosition(x + w / 2, y + 5 + small / 2);
      this.fit(key.label, face.label, w - 6);
      key.label.setPosition(x + w / 2, y + h - 10);
      return;
    }
    this.fit(key.label, face.label, w - size - 20);
    const total = size + 7 + key.label.displayWidth;
    key.icon.setPosition(x + w / 2 - total / 2 + size / 2, y + h / 2);
    key.label.setPosition(x + w / 2 + total / 2 - key.label.displayWidth / 2, y + h / 2);
  }

  /** Redraws whatever changed. Cheap to call every frame. */
  update(state: HudState): void {
    this.state = state;
    const layout = this.layout;
    if (!layout) return;

    for (const [tab, key] of this.tabKeys) this.drawTab(tab, key, state);
    const cells = MovieHud.cellsFor(state.tab, state.movie.mode);
    for (const cell of cells) {
      const key = this.cellKeys.get(cell.id);
      if (key) this.drawCell(cell.id, key, state, cell.label);
    }
    for (const [id, key] of this.transportKeys) this.drawTransport(id, key, state);
    this.drawTrack(state);
  }

  private drawTrack(state: HudState): void {
    const layout = this.layout;
    const g = this.trackGfx;
    if (!layout || !g) return;
    const { x, y, w, h } = layout.timeline;
    const mid = y + h / 2;
    const trackH = 10;
    const duration = Math.max(1e-6, state.movie.duration);

    g.clear();
    // The reel the track sits in, so the timeline reads as one strip.
    g.fillStyle(0x0b1627, 0.9);
    g.fillRoundedRect(x - 6, y, w + 12, h, 10);
    g.lineStyle(1, 0x24395a, 1);
    g.strokeRoundedRect(x - 6, y + 0.5, w + 12, h - 1, 10);

    g.fillStyle(0x101f35, 1);
    g.fillRoundedRect(x, mid - trackH / 2, w, trackH, trackH / 2);

    // A tick every second, taller every five.
    const step = state.movie.duration > 16 ? 2 : 1;
    for (let s = 0; s <= state.movie.duration; s += step) {
      const tx = x + (s / duration) * w;
      const tall = s % (step * 4) === 0;
      g.fillStyle(tall ? 0x6f93c0 : 0x3a5684, 1);
      g.fillRect(tx - 0.5, mid - trackH / 2 - (tall ? 7 : 4), 1, tall ? 5 : 3);
    }

    const played = (state.playhead / duration) * w;
    g.fillStyle(0x3c8fd0, 1);
    g.fillRoundedRect(x, mid - trackH / 2, Math.max(trackH, played), trackH, trackH / 2);

    // A clapper-board bar wherever the scene changes.
    for (const cut of movieCuts(state.movie)) {
      const cx = x + (cut.t / duration) * w;
      g.fillStyle(0x7be0ff, 1);
      g.fillRect(cx - 1.5, mid - trackH / 2 - 7, 3, trackH + 14);
    }

    for (const time of movieKeyframeTimes(state.movie)) {
      const kx = x + (time / duration) * w;
      g.fillStyle(0x0b1627, 1);
      g.fillCircle(kx, mid, 6.5);
      g.fillStyle(0xffd23f, 1);
      g.beginPath();
      g.moveTo(kx, mid - 6);
      g.lineTo(kx + 5, mid);
      g.lineTo(kx, mid + 6);
      g.lineTo(kx - 5, mid);
      g.closePath();
      g.fillPath();
    }

    // Effects ride above the track as little pink bursts.
    for (const cue of movieCues(state.movie)) {
      const cx = x + (cue.t / duration) * w;
      const cy = mid - trackH / 2 - 5;
      g.fillStyle(0x0b1627, 1);
      g.fillCircle(cx, cy, 5.5);
      g.fillStyle(0xff5d9e, 1);
      g.fillTriangle(cx - 4.5, cy - 3, cx + 4.5, cy - 3, cx, cy + 5);
      g.fillTriangle(cx - 4.5, cy + 2.2, cx + 4.5, cy + 2.2, cx, cy - 5.6);
    }

    const hx = x + played;
    g.fillStyle(0x7be0ff, 0.25);
    g.fillCircle(hx, mid, 12);
    g.fillStyle(0xeaf8ff, 1);
    g.fillCircle(hx, mid, 7);
    g.fillStyle(0x123a5a, 1);
    g.fillCircle(hx, mid, 3);

    const info = layout.info;
    this.timeLabel
      ?.setPosition(info.x + info.w, info.y + info.h / 2)
      .setText(`${state.playhead.toFixed(1)}s / ${state.movie.duration.toFixed(0)}s`);
    this.tipLabel?.setPosition(info.x, info.y + info.h / 2);
    this.fitTip();
  }

  /** Shrinks the advice to stop short of the clock, on a dock too thin for both at full size. */
  private fitTip(): void {
    const tip = this.tipLabel;
    if (!tip || !this.layout) return;
    const room = this.layout.info.w - (this.timeLabel?.width ?? 0) - 10;
    const scale = tip.width > room ? Math.max(0.6, room / tip.width) : 1;
    if (tip.scaleX !== scale) tip.setScale(scale);
  }

  /** Where a cell of the open tab sits, for presses the scene has to catch itself. */
  cellBox(id: string): Box | null {
    return this.visible ? (this.cellKeys.get(id)?.box ?? null) : null;
  }

  /** The line of advice over the track. A repeat is ignored, since Phaser repaints on every set. */
  setTip(text: string): void {
    if (!this.tipLabel || this.tipLabel.text === text) return;
    this.tipLabel.setText(text);
    this.fitTip();
  }

  /** True when the press landed on the scrub track and started a drag. */
  pressTrack(x: number, y: number): boolean {
    const layout = this.layout;
    if (!layout || !this.visible || !inBox(layout.timeline, x, y)) return false;
    this.scrubbing = true;
    this.handlers.onScrub(this.fraction(x), false);
    return true;
  }

  dragTrack(x: number): boolean {
    if (!this.scrubbing) return false;
    this.handlers.onScrub(this.fraction(x), false);
    return true;
  }

  releaseTrack(): void {
    if (!this.scrubbing) return;
    this.scrubbing = false;
    this.handlers.onScrub(-1, true);
  }

  private fraction(x: number): number {
    const line = this.layout!.timeline;
    return Math.max(0, Math.min(1, (x - line.x) / line.w));
  }

  /** True when a point is over the dock, so the stage should ignore it. */
  coversPoint(x: number, y: number): boolean {
    return this.visible && this.layout !== null && inBox(this.layout.dock, x, y);
  }

  setVisible(on: boolean): void {
    this.visible = on;
    for (const object of this.objects) {
      (object as Phaser.GameObjects.Image).setVisible?.(on);
    }
  }

  private clear(): void {
    for (const object of this.objects) object.destroy();
    this.objects = [];
    this.tabKeys.clear();
    this.cellKeys.clear();
    this.transportKeys.clear();
    this.trackGfx = null;
    this.timeLabel = null;
    this.tipLabel = null;
  }

  destroy(): void {
    this.clear();
    this.layout = null;
    this.state = null;
    this.scrubbing = false;
  }
}
