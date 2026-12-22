/**
 * Ragdoll Physics — the buttons: the star count and controls along the top, the toolbox along the
 * bottom, and the line of advice over the room. Positions come from ragdollLayout.ts and pictures
 * from ragdollIcons.ts. Each button takes taps on a plain invisible rectangle.
 *
 * Called by: RagdollPhysicsScene.ts
 */
import type Phaser from 'phaser';
import { t } from '../../i18n';
import { HUB_FONT } from '../../presentation/ui/hubCardArt';
import { pressedTap } from './ragdollControls';
import { SECTIONS, SECTION_IDS, type DummyChoice, type Section } from './ragdollDummies';
import { HUD_ICONS, TOOL_ICONS, dummyIcon, type HudIcon } from './ragdollIcons';
import { HUD_BUTTONS, type Box, type ButtonLook, type HudButton, type RagdollLayout } from './ragdollLayout';
import { PRICES, TOOLS, isItem, type GravityId, type ItemId, type Tool } from './ragdollRules';
import { faceTexture, textureFor } from './ragdollTextures';
import { gravityKey, toolKey } from './ragdollText';

export interface HudState {
  stars: number;
  goalsDone: number;
  goalsTotal: number;
  tool: Tool;
  dummy: DummyChoice;
  /** The row for choosing a dummy is open. */
  choosing: boolean;
  section: Section;
  locked: ReadonlySet<ItemId>;
  paused: boolean;
  slow: boolean;
  gravity: GravityId;
  /** Dummies get back on their feet by themselves. */
  standing: boolean;
  sound: boolean;
  /** The line over the room; empty hides it. */
  hint: string;
}

const DEPTH = 10;
const TOAST_MS = 2600;
const HINT_MS = 6500;
const ICON_BOX = 52;

const dpr = (): number => Math.min(window.devicePixelRatio || 1, 2);

interface Key {
  root: Phaser.GameObjects.Container;
  face: Phaser.GameObjects.Image;
  icon: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  box: Box;
  /** What it was last drawn with, so unchanged buttons are left alone. */
  drawn: string;
}

interface Cell extends Key {
  price: Phaser.GameObjects.Text;
  lock: Phaser.GameObjects.Image;
  hover: boolean;
}

export class RagdollHud {
  private readonly scene: Phaser.Scene;
  private readonly onTool: (tool: Tool) => void;
  private readonly onButton: (button: HudButton) => void;
  private readonly onDummy: (choice: DummyChoice) => void;
  private readonly onSection: (section: Section) => void;
  private objects: Phaser.GameObjects.GameObject[] = [];
  private buttons = new Map<HudButton, Key>();
  private cells = new Map<Tool, Cell>();
  private dummies = new Map<DummyChoice, Key & { section: Section }>();
  private sections = new Map<Section, Key>();
  private dummyBar: Phaser.GameObjects.Rectangle | null = null;
  private stars: Key | null = null;
  private note: Phaser.GameObjects.Text | null = null;
  private noteColor = '';
  private layout: RagdollLayout | null = null;
  private state: HudState | null = null;
  private toastText = '';
  private toastLeft = 0;
  private toastQueue: string[] = [];
  private hintText = '';
  private hintLeft = 0;
  private starPulse = 0;
  private clock = 0;

  constructor(
    scene: Phaser.Scene,
    onTool: (tool: Tool) => void,
    onButton: (button: HudButton) => void,
    onDummy: (choice: DummyChoice) => void,
    onSection: (section: Section) => void,
  ) {
    this.scene = scene;
    this.onTool = onTool;
    this.onButton = onButton;
    this.onDummy = onDummy;
    this.onSection = onSection;
  }

  private iconKey(name: string, paint: (ctx: CanvasRenderingContext2D) => void): string {
    return textureFor(this.scene, `icon-${name}`, { w: ICON_BOX, h: ICON_BOX, paint });
  }

  private hudIcon(name: HudIcon): string {
    return this.iconKey(`hud-${name}`, HUD_ICONS[name]);
  }

  private text(size: number, color: string, weight = '800'): Phaser.GameObjects.Text {
    return this.scene.add
      .text(0, 0, '', { fontFamily: HUB_FONT, fontSize: `${size}px`, fontStyle: weight, color })
      .setOrigin(0.5)
      .setResolution(dpr());
  }

  private key(box: Box, icon: string, size: number, onTap: (() => void) | null): Key {
    const face = this.scene.add.image(0, 0, faceTexture(this.scene, box.w, box.h, '#14294a', '#35507a', 1));
    face.setDisplaySize(box.w, box.h);
    const image = this.scene.add.image(0, 0, icon);
    const label = this.text(size, '#eef5ff');
    const root = this.scene.add.container(box.x + box.w / 2, box.y + box.h / 2, [face, image, label]).setDepth(DEPTH);
    if (onTap) {
      const hit = this.scene.add.rectangle(0, 0, box.w, box.h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      const press = pressedTap(onTap);
      hit.on('pointerdown', press.down);
      hit.on('pointerup', press.up);
      hit.on('pointerout', press.cancel);
      root.add(hit);
    }
    this.objects.push(root);
    return { root, face, icon: image, label, box, drawn: '' };
  }

  /** Makes every button afresh for a layout (a new screen size or language). */
  build(layout: RagdollLayout): void {
    this.clearObjects();
    this.layout = layout;
    const bar = this.scene.add.rectangle(0, layout.toolbar.y, layout.toolbar.w, layout.toolbar.h, 0x0a1628, 1);
    bar.setOrigin(0).setDepth(DEPTH - 1).setInteractive();
    this.objects.push(bar);

    this.stars = this.key(layout.stars, this.hudIcon('star'), 16, () => this.onButton('goals'));
    for (const id of HUD_BUTTONS) {
      const size = layout.looks[id] === 'captioned' ? 10 : 13;
      this.buttons.set(id, this.key(layout.buttons[id], this.hudIcon('goals'), size, () => this.onButton(id)));
    }
    TOOLS.forEach((tool, i) => this.cells.set(tool, this.cell(tool, layout.tools[i])));

    this.buildDummies(layout);

    this.note = this.scene.add
      .text(layout.stage.w / 2, layout.stage.y + 8, '', {
        fontFamily: HUB_FONT,
        fontSize: `${layout.stage.w < 520 ? 12 : 14}px`,
        fontStyle: '700',
        color: '#eef5ff',
        align: 'center',
        backgroundColor: '#07111dcc',
        padding: { x: 12, y: 6 },
        wordWrap: { width: Math.min(620, layout.stage.w - 40) },
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH)
      .setResolution(dpr())
      .setVisible(false);
    this.noteColor = '';
    this.objects.push(this.note);
    if (this.state) this.update(this.state);
  }

  private buildDummies({ dummyBar: box, sections, dummies }: RagdollLayout): void {
    // It takes its own presses, so a near miss between two pictures does not drop a dummy behind it.
    const bar = this.scene.add.rectangle(box.x, box.y, box.w, box.h, 0x0a1628, 0.86).setOrigin(0);
    this.dummyBar = bar.setStrokeStyle(1, 0x35507a).setDepth(DEPTH - 1).setInteractive().setVisible(false);
    this.objects.push(this.dummyBar);
    SECTION_IDS.forEach((section, i) => {
      const tab = this.key(sections[i], this.hudIcon('star'), 13, () => this.onSection(section));
      tab.icon.setVisible(false);
      tab.root.setVisible(false);
      this.fit(tab.label, t(`ragdoll.section.${section}`), sections[i].w - 8);
      this.sections.set(section, tab);
      SECTIONS[section].forEach((choice, j) => {
        const key = this.key(dummies[j], this.iconKey(`dummy-${choice}`, dummyIcon(choice)), 9, () => this.onDummy(choice));
        key.icon.setDisplaySize(38, 38);
        key.label.setVisible(false);
        key.root.setVisible(false);
        this.dummies.set(choice, { ...key, section });
      });
    });
  }

  private drawDummies(state: HudState, layout: RagdollLayout): void {
    this.dummyBar?.setVisible(state.choosing);
    this.note?.setY(state.choosing ? layout.dummyBar.y + layout.dummyBar.h + 6 : layout.stage.y + 8);
    for (const [section, tab] of this.sections) {
      tab.root.setVisible(state.choosing);
      this.paintChosen(tab, state.section === section);
    }
    for (const [choice, key] of this.dummies) {
      key.root.setVisible(state.choosing && key.section === state.section);
      this.paintChosen(key, state.dummy === choice);
    }
  }

  private paintChosen(key: Key, chosen: boolean): void {
    if (key.drawn === String(chosen)) return;
    key.drawn = String(chosen);
    this.paintFace(key, chosen ? '#24598c' : '#14294a', chosen ? '#7be0ff' : '#2c4570', chosen ? 2.5 : 1);
  }

  private cell(tool: Tool, box: Box): Cell {
    const key = this.key(box, this.iconKey(`tool-${tool}`, TOOL_ICONS[tool]), box.w < 60 ? 9 : 11, () => this.onTool(tool));
    const price = this.text(box.w < 60 ? 10 : 12, '#ffe28a', '900');
    const lock = this.scene.add.image(0, 0, this.hudIcon('lock'));
    key.root.addAt(price, 3);
    key.root.addAt(lock, 4);
    const cell: Cell = { ...key, price, lock, hover: false };
    const hit = key.root.list[key.root.list.length - 1];
    hit.on('pointerover', () => this.setHover(cell, true));
    hit.on('pointerout', () => this.setHover(cell, false));
    return cell;
  }

  private setHover(cell: Cell, on: boolean): void {
    cell.hover = on;
    cell.drawn = '';
    if (this.state) this.update(this.state);
  }

  private paintFace(key: Key, fill: string, edge: string, edgeWidth: number): void {
    const { w, h } = key.box;
    key.face.setTexture(faceTexture(this.scene, w, h, fill, edge, edgeWidth)).setDisplaySize(w, h);
  }

  /** Shrinks a label that is too long for its space. */
  private fit(label: Phaser.GameObjects.Text, value: string, room: number): void {
    label.setText(value).setScale(1);
    if (label.width > room) label.setScale(Math.max(0.6, room / label.width));
  }

  private drawButton(key: Key, look: ButtonLook, icon: HudIcon, words: string, lit: boolean): void {
    const drawn = `${icon}|${words}|${lit}`;
    if (key.drawn === drawn) return;
    key.drawn = drawn;
    this.paintFace(key, lit ? '#24598c' : '#14294a', lit ? '#7be0ff' : '#35507a', lit ? 2 : 1);
    const { w, h } = key.box;
    key.icon.setTexture(this.hudIcon(icon));
    key.label.setVisible(look !== 'icon');
    if (look === 'captioned') {
      key.icon.setDisplaySize(24, 24).setPosition(0, -7);
      this.fit(key.label, words, w - 6);
      key.label.setPosition(0, h / 2 - 10);
    } else if (look === 'labelled') {
      const size = Math.min(24, h - 12);
      this.fit(key.label, words, w - size - 18);
      const total = size + 6 + key.label.displayWidth;
      key.icon.setDisplaySize(size, size).setPosition(-total / 2 + size / 2, 0);
      key.label.setPosition(total / 2 - key.label.displayWidth / 2, 0);
    } else {
      key.icon.setDisplaySize(26, 26).setPosition(0, 0);
    }
  }

  update(state: HudState): void {
    this.state = state;
    const layout = this.layout;
    if (!layout || !this.stars) return;

    this.drawButton(this.stars, 'labelled', 'star', String(state.stars), false);
    const count = `${state.goalsDone}/${state.goalsTotal}`;
    const faces: Record<HudButton, [HudIcon, string, boolean]> = {
      goals: ['goals', layout.buttons.goals.w >= 100 ? `${t('ragdoll.hud.goals')} ${count}` : count, false],
      pause: [state.paused ? 'play' : 'pause', t(state.paused ? 'ragdoll.hud.play' : 'ragdoll.hud.pause'), state.paused],
      slow: ['slow', t('ragdoll.hud.slow'), state.slow],
      gravity: ['gravity', t(gravityKey(state.gravity)), state.gravity !== 'earth'],
      stand: [
        state.standing ? 'stand' : 'floppy',
        t(state.standing ? 'ragdoll.hud.stand' : 'ragdoll.hud.floppy'),
        !state.standing,
      ],
      wave: ['wave', t('ragdoll.hud.wave'), false],
      erupt: ['erupt', t('ragdoll.hud.erupt'), false],
      hurricane: ['hurricane', t('ragdoll.hud.hurricane'), false],
      hole: ['hole', t('ragdoll.hud.hole'), false],
      sound: [state.sound ? 'sound' : 'muted', t(state.sound ? 'ragdoll.hud.sound' : 'ragdoll.hud.muted'), false],
      clear: ['clear', t('ragdoll.hud.clear'), false],
    };
    for (const [id, [icon, words, lit]] of Object.entries(faces) as [HudButton, [HudIcon, string, boolean]][]) {
      const key = this.buttons.get(id);
      if (key) this.drawButton(key, layout.looks[id], icon, words, lit);
    }
    for (const [tool, cell] of this.cells) this.drawCell(tool, cell, state);
    this.drawDummies(state, layout);

    if (state.hint !== this.hintText) {
      this.hintText = state.hint;
      this.hintLeft = HINT_MS;
    }
  }

  private drawCell(tool: Tool, cell: Cell, state: HudState): void {
    const item = isItem(tool) ? tool : null;
    const locked = item !== null && state.locked.has(item);
    const ready = locked && item !== null && state.stars >= PRICES[item];
    const selected = state.tool === tool;
    const drawn = `${locked}|${ready}|${selected}|${cell.hover}`;
    if (cell.drawn === drawn) return;
    cell.drawn = drawn;

    const fill = selected ? '#24598c' : cell.hover ? '#1c3862' : locked ? '#0f1e36' : '#14294a';
    this.paintFace(cell, fill, selected ? '#7be0ff' : ready ? '#ffd84d' : '#2c4570', selected || ready ? 2.5 : 1);

    const { w, h } = cell.box;
    const tall = h >= 56;
    const name = t(toolKey(tool));
    // A short cell has room for one line under the picture: the price while locked, else the name.
    const showName = tall || !locked;
    const lines = (showName ? 1 : 0) + (locked ? 1 : 0);
    const size = Math.max(20, Math.min(42, w - 12, h - 8 - lines * 12));
    const top = -h / 2 + 3;
    cell.icon.setDisplaySize(size, size).setPosition(0, top + size / 2).setAlpha(locked ? 0.42 : 1);
    cell.label.setVisible(showName).setAlpha(locked ? 0.75 : 1);
    if (showName) {
      this.fit(cell.label, name, w - 5);
      cell.label.setPosition(0, h / 2 - (locked ? 19 : 9));
    }
    cell.price.setVisible(locked);
    cell.lock.setVisible(locked);
    if (locked && item) {
      this.fit(cell.price, `★ ${PRICES[item]}`, w - 5);
      cell.price.setPosition(0, h / 2 - 8);
      cell.lock.setDisplaySize(18, 18).setPosition(w / 2 - 11, -h / 2 + 11);
    }
  }

  /** A short message in place of the advice. `now` cuts in; otherwise it waits its turn. */
  toast(message: string, now = false): void {
    if (now || this.toastLeft <= 0) {
      if (now) this.toastQueue = [];
      this.toastText = message;
      this.toastLeft = TOAST_MS;
    } else if (this.toastText !== message && !this.toastQueue.includes(message)) {
      this.toastQueue = [...this.toastQueue.slice(-2), message];
    }
  }

  /** The star counter hops when stars arrive. */
  hop(): void {
    this.starPulse = 1;
  }

  tick(ms: number): void {
    this.clock += ms;
    this.toastLeft = Math.max(0, this.toastLeft - ms);
    const waiting = this.toastLeft <= 0 ? this.toastQueue.shift() : undefined;
    if (waiting !== undefined) {
      this.toastText = waiting;
      this.toastLeft = TOAST_MS;
    }
    this.hintLeft = Math.max(0, this.hintLeft - ms);
    this.starPulse = Math.max(0, this.starPulse - ms / 320);
    if (this.stars) this.stars.root.setScale(1 + Math.sin(this.starPulse * Math.PI) * 0.16);

    // Locked objects that can now be afforded glow gently.
    for (const [tool, cell] of this.cells) {
      const ready = this.state && isItem(tool) && this.state.locked.has(tool) && this.state.stars >= PRICES[tool];
      cell.lock.setAlpha(ready ? 0.65 + 0.35 * Math.sin(this.clock / 180) : 1);
    }

    const note = this.note;
    if (!note) return;
    const toasting = this.toastLeft > 0;
    const value = toasting ? this.toastText : this.hintText;
    // While paused the advice stays; otherwise it fades once read.
    const left = toasting ? this.toastLeft : this.state?.paused ? HINT_MS : this.hintLeft;
    // On the smallest phones the open chooser leaves it no room above the floor.
    const fits = !this.layout || note.y + 30 < this.layout.toolbar.y;
    note.setVisible(value !== '' && left > 0 && fits);
    if (!note.visible) return;
    if (note.text !== value) note.setText(value);
    // Phaser redraws a text to change its colour, so only when it really changes.
    const color = toasting ? '#ffe28a' : '#eef5ff';
    if (color !== this.noteColor) {
      this.noteColor = color;
      note.setColor(color);
    }
    note.setAlpha(Math.min(1, left / 350));
  }

  private clearObjects(): void {
    for (const object of this.objects) object.destroy();
    this.objects = [];
    this.buttons.clear();
    this.cells.clear();
    this.dummies.clear();
    this.sections.clear();
    this.dummyBar = null;
    this.stars = null;
    this.note = null;
  }

  destroy(): void {
    this.clearObjects();
    this.state = null;
    this.layout = null;
    this.toastQueue = [];
    this.toastLeft = 0;
    this.hintText = '';
  }
}
