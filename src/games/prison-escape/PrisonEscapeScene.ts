/**
 * Prison Escape — the Phaser scene: the menu, the index of tactics, the words and bars over the 3D
 * view, the controls, pausing, and the guard's questions. The rules are in escapeRules.ts and
 * escapeDash.ts (plain data, tested), the 3D view in escapeWorld3d.ts.
 *
 * There is no tutorial on purpose: the index only fills in with what the player has found.
 *
 * Called by: ./index.ts (registry)
 */
import Phaser from 'phaser';
import { isReduceMotion } from '../../database/motionPrefs';
import { t, type MessageKey } from '../../i18n';
import { stopAmbientBgm } from '../../presentation/audio/bgm';
import { playEndFanfare, playSfx } from '../../presentation/audio/sfx';
import { bindClearKeysOnBlur } from '../../presentation/input/clearKeysOnBlur';
import { createBackPill, GamePanel, type GamePanelSpec } from '../../presentation/ui/gamePanel';
import { HUB_FONT, HUB_GOLD, HUB_INK } from '../../presentation/ui/hubCardArt';
import { reportPlay } from '../../scoreboard/scoreboard';
import { createDash, DASHES, stepDash, type Dash, type DashKind } from './escapeDash';
import type { ItemId } from './escapeMap';
import {
  answer,
  caught,
  createGame,
  DAY,
  escape,
  HEARTS,
  NIGHT,
  PICKED_UP,
  reachable,
  stepGame,
  SWING,
  swingAt,
  TACTIC_IDS,
  TACTICS,
  trespassing,
  type Game,
  type GameEvent,
  type TacticId,
} from './escapeRules';
import { findStep, loadIndex, type Index } from './escapeStore';
import { EscapeWorld3d } from './escapeWorld3d';

const STEP = 1 / 60;
/** Radians for each pixel of mouse or thumb, and for each second on the arrow keys. */
const MOUSE_TURN = 0.0025;
const THUMB_TURN = 0.006;
const KEY_TURN = 2.4;
const PITCH_MAX = 1.2;
const STICK_R = 52;
const PAD_R = 36;
const ICON = 40;
const TOAST_S = 4.5;
/** An upright screen narrower than this has the words in the middle below those in the corners. */
const NARROW = 700;
/** A phone or tablet: thumbs instead of keys. */
const THUMBS = window.matchMedia('(pointer: coarse)').matches;

const FACES: Record<TacticId, string> = {
  cop: '👮', head: '🗿', boat: '⛵', laundry: '🧦', spoon: '🥄', sewer: '👃', balloon: '🎈',
  dog: '🐶', seesaw: '💪', parcel: '📦', blackout: '🔦', heli: '🚁', inspector: '🎩',
};
const tileKey = (id: TacticId): string => `escape-tile-${id}`;
const iconKey = (item: ItemId): string => `escape-item-${item}`;
const name = (id: TacticId): string => t(`escape.tactic.${id}`);
const step = (id: TacticId, n: number): string => t(`escape.step.${id}.${n}` as MessageKey);

type PadName = 'use' | 'punch' | 'index' | 'pause';

export class PrisonEscapeScene extends Phaser.Scene {
  private world: EscapeWorld3d | null = null;
  private panel: GamePanel | null = null;
  /** The time in prison, or behind the menu an empty cell to look round. */
  private run: Game = createGame();
  /** The last, fast part of a way out, while it is going on and behind its panels. */
  private dash: Dash | null = null;
  private index: Index = loadIndex();
  private phase: 'menu' | 'playing' | 'dash' | 'panel' = 'menu';
  /** Seconds for everything that moves on the screen. */
  private clock = 0;
  /** Time not yet handed to the rules, which go in even steps. */
  private owed = 0;
  private turn = 0;
  private pitch = 0;

  private hud: Phaser.GameObjects.Container | null = null;
  private marks!: Phaser.GameObjects.Graphics;
  private day!: Phaser.GameObjects.Text;
  private warning!: Phaser.GameObjects.Text;
  private timers!: Phaser.GameObjects.Text;
  private prompt!: Phaser.GameObjects.Text;
  private message!: Phaser.GameObjects.Text;
  private toast!: Phaser.GameObjects.Text;
  private icons = new Map<ItemId, { picture: Phaser.GameObjects.Image; count: Phaser.GameObjects.Text }>();
  private pads: { name: PadName; label: Phaser.GameObjects.Text; r: number }[] = [];
  private messageUntil = 0;
  private toastUntil = 0;
  /** Red at the edges after a blow, from 1 to 0. */
  private ouch = 0;
  private lastRing = 0;

  private keys: Partial<Record<string, Phaser.Input.Keyboard.Key>> = {};
  private unbindBlur: (() => void) | null = null;
  private tapped = false;
  private punching = false;
  /** The thumb that holds the use button down. */
  private holding: number | null = null;
  /** The walking thumb: where it went down and how far it has moved, as -1..1. */
  private stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  /** The pointer that is turning the view by dragging, and where it was. */
  private drag: { id: number; x: number; y: number } | null = null;

  constructor() {
    super('PrisonEscape');
  }

  create(): void {
    this.clock = this.owed = this.ouch = 0;
    this.index = loadIndex();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);
    createBackPill(this, `← ${t('hub.title')}`, () => this.leave());
    try {
      this.world = new EscapeWorld3d(this.game.canvas.parentElement ?? document.body);
    } catch (error) {
      // Left to throw, it would freeze the whole site and not only this game.
      console.error('Prison Escape could not start WebGL:', error);
      this.openPanel({
        pill: t('escape.pill'),
        title: t('hub.prison.title'),
        copy: t('hub.loadError'),
        buttons: [{ label: `← ${t('hub.title')}`, onClick: () => this.leave() }],
      });
      return;
    }
    for (const [item, icon] of this.world.icons(96)) if (!this.textures.exists(iconKey(item))) this.textures.addCanvas(iconKey(item), icon);
    this.buildHud();
    this.bindInput();
    this.scale.on('resize', this.layout, this);
    this.layout();
    this.showMenu();
  }

  private leave(): void {
    this.scene.start('GamePicker');
  }

  // ---------------------------------------------------------------- panels

  /** Everything stands still behind a panel. */
  private openPanel(spec: GamePanelSpec): void {
    this.panel?.destroy();
    this.panel = new GamePanel(this, spec);
    if (this.phase !== 'menu') this.phase = 'panel';
    this.hud?.setVisible(false);
    this.letGo();
    this.input.mouse?.releasePointerLock();
  }

  /** Back to the prison, or to the dash that was going on. */
  private goOn(): void {
    this.panel?.destroy();
    this.panel = null;
    this.phase = this.dash ? 'dash' : 'playing';
    this.hud?.setVisible(true);
    this.lockMouse();
  }

  private found(): string {
    const n = TACTIC_IDS.filter((id) => this.index[id].steps.length).length;
    return t('escape.indexCopy', { n, total: TACTIC_IDS.length, out: this.escapes() });
  }

  private escapes(): number {
    return TACTIC_IDS.filter((id) => this.index[id].escaped).length;
  }

  private showMenu(): void {
    this.phase = 'menu';
    this.dash = null;
    this.run = createGame();
    this.openPanel({
      pill: t('escape.pill'),
      title: t('hub.prison.title'),
      copy: t('escape.copy'),
      chain: this.found(),
      note: t(THUMBS ? 'escape.touch' : 'escape.controls'),
      buttons: [
        { label: t('escape.start'), primary: true, onClick: () => this.play() },
        { label: t('escape.index'), onClick: () => this.showIndex(() => this.showMenu()) },
      ],
    });
  }

  private play(): void {
    this.run = createGame();
    this.dash = null;
    this.turn = this.run.me.turn;
    this.pitch = this.owed = this.ouch = this.messageUntil = this.toastUntil = 0;
    stopAmbientBgm();
    this.goOn();
    reportPlay('prison-escape');
  }

  private readonly pause = (): void => {
    if (this.phase !== 'playing' && this.phase !== 'dash') return;
    playSfx('ui');
    this.openPanel({
      pill: t('run.pause.pill'),
      title: t('hub.prison.title'),
      chain: this.found(),
      note: t(THUMBS ? 'escape.touch' : 'escape.controls'),
      buttons: [
        { label: t('run.pause.resume'), primary: true, onClick: () => this.goOn() },
        { label: t('escape.index'), onClick: () => this.showIndex(() => this.goOn()) },
        { label: t('escape.quit'), onClick: () => this.showMenu() },
      ],
    });
  };

  /** One picture for each tactic: a question mark until something of it has been found. */
  private paintTile(id: TacticId): void {
    const key = tileKey(id);
    if (this.textures.exists(key)) this.textures.remove(key);
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [480, 270];
    const c = canvas.getContext('2d');
    if (!c) return;
    const { steps, escaped } = this.index[id];
    const known = steps.length > 0;
    c.fillStyle = escaped ? '#b8862b' : known ? '#2b5a86' : '#141c2a';
    c.fillRect(0, 0, 480, 270);
    // Bars, and behind them whatever has been found out.
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 120px ${HUB_FONT}`;
    c.fillStyle = known ? '#ffffff' : '#3b4a63';
    c.fillText(known ? FACES[id] : '?', 240, 118);
    if (!escaped) {
      c.fillStyle = known ? 'rgba(8,14,24,0.35)' : 'rgba(8,14,24,0.7)';
      for (let x = 30; x < 480; x += 70) c.fillRect(x, 0, 14, 270);
    } else {
      c.font = `64px ${HUB_FONT}`;
      c.fillText('⭐', 424, 56);
    }
    const all = TACTICS[id];
    for (let n = 0; n < all; n++) {
      c.beginPath();
      c.arc(240 + (n - (all - 1) / 2) * 46, 228, 14, 0, Math.PI * 2);
      c.fillStyle = steps.includes(n) ? '#ffd23f' : 'rgba(0,0,0,0.45)';
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(255,255,255,0.6)';
      c.stroke();
    }
    this.textures.addCanvas(key, canvas);
  }

  private showIndex(back: () => void): void {
    playSfx('ui');
    for (const id of TACTIC_IDS) this.paintTile(id);
    this.openPanel({
      pill: t('escape.pill'),
      title: t('escape.index'),
      chain: this.found(),
      scroll: true,
      buttons: [{ label: t('escape.close'), primary: true, onClick: back }],
      tiles: TACTIC_IDS.map((id) => {
        const known = this.index[id].steps.length > 0;
        return { texture: tileKey(id), label: known ? name(id) : '???', onClick: () => known && this.showTactic(id, back) };
      }),
    });
  }

  /** What is known of one tactic. What is not known yet stays a gap. */
  private showTactic(id: TacticId, back: () => void): void {
    playSfx('ui');
    const { steps, escaped } = this.index[id];
    this.openPanel({
      pill: escaped ? '⭐' : `${steps.length}/${TACTICS[id]}`,
      title: name(id),
      copy: Array.from({ length: TACTICS[id] }, (_, n) => `${n + 1}. ${steps.includes(n) ? step(id, n) : '???'}`).join('\n'),
      buttons: [{ label: t('escape.close'), primary: true, onClick: () => this.showIndex(back) }],
    });
  }

  private readonly onTab = (event: KeyboardEvent): void => {
    event.preventDefault();
    if (this.phase === 'playing') this.showIndex(() => this.goOn());
  };

  /** The guard at the front door and his questions, one after another. */
  private ask(): void {
    const { quiz } = this.run;
    if (quiz === null) return this.goOn();
    this.openPanel({
      pill: t('escape.quiz.pill'),
      title: t(`escape.quiz.${quiz}.q` as MessageKey),
      buttons: Phaser.Utils.Array.Shuffle(['a', 'b', 'c']).map((key: string) => ({
        label: t(`escape.quiz.${quiz}.${key}` as MessageKey),
        newRow: true,
        onClick: () => {
          answer(this.run, key === 'a');
          this.ask();
        },
      })),
    });
  }

  private startDash(kind: DashKind): void {
    this.dash = createDash(kind, Math.random);
    this.world?.startDash(this.dash);
    this.goOn();
    this.say(THUMBS ? t('escape.dash.touch') : t(`escape.dash.${kind}`));
    playSfx('train');
  }

  private lostDash(kind: DashKind): void {
    playEndFanfare(false);
    this.openPanel({
      pill: name(this.run.dash!.tactic),
      title: t('escape.lost.title'),
      copy: t('escape.lost.copy'),
      buttons: [
        { label: t('escape.lost.retry'), primary: true, onClick: () => this.startDash(kind) },
        {
          label: t('escape.lost.cell'),
          onClick: () => {
            this.dash = null;
            caught(this.run);
            this.goOn();
          },
        },
      ],
    });
  }

  private finish(tactic: TacticId): void {
    playEndFanfare(true);
    this.openPanel({
      pill: name(tactic),
      title: t('escape.out.title'),
      copy: t('escape.out.copy', { tactic: name(tactic), days: this.run.days, n: this.escapes(), total: TACTIC_IDS.length }),
      buttons: [
        { label: t('escape.out.again'), primary: true, onClick: () => this.play() },
        { label: t('escape.index'), onClick: () => this.showIndex(() => this.showMenu()) },
      ],
    });
  }

  // ---------------------------------------------------------------- words and bars

  private buildHud(): void {
    const words = (size: number, color: string): Phaser.GameObjects.Text =>
      this.add
        .text(0, 0, '', { fontFamily: HUB_FONT, fontSize: `${size}px`, fontStyle: '800', color, stroke: '#05070c', strokeThickness: 5 })
        .setResolution(Math.min(window.devicePixelRatio || 1, 2))
        .setAlign('center');
    this.marks = this.add.graphics();
    this.day = words(16, HUB_INK);
    this.warning = words(20, '#ff5a4d').setOrigin(0.5, 0);
    this.timers = words(17, HUB_GOLD).setOrigin(0.5, 0);
    this.prompt = words(17, HUB_INK).setOrigin(0.5, 0);
    this.message = words(20, HUB_INK).setOrigin(0.5, 1);
    this.toast = words(18, HUB_GOLD).setOrigin(0.5, 0);
    this.pads = (
      [
        ['use', '✋', PAD_R + 6],
        ['punch', '👊', PAD_R],
        ['index', '📖', 24],
        ['pause', '❚❚', 24],
      ] as const
    ).map(([pad, face, r]) => ({ name: pad, label: words(pad === 'pause' ? 16 : r * 0.9, HUB_INK).setOrigin(0.5).setText(face).setPadding(4), r }));
    this.icons.clear();
    this.hud = this.add.container(0, 0, [this.marks, this.day, this.warning, this.timers, this.prompt, this.message, this.toast, ...this.pads.map(({ label }) => label)]);
  }

  private layout(): void {
    const { width, height } = this.scale;
    this.world?.resize(width, height);
    if (!this.hud) return;
    const top = width < NARROW && height > width ? 104 : 18;
    this.day.setPosition(16, 46);
    this.warning.setPosition(width / 2, top);
    this.timers.setPosition(width / 2, top + 28);
    this.toast.setPosition(width / 2, top + 62).setWordWrapWidth(Math.min(width - 48, 520));
    this.prompt.setPosition(width / 2, height / 2 + 26);
    // Clear of the thumb buttons: above them on an upright phone, between them on one held sideways.
    const upright = height > width;
    this.message.setPosition(width / 2, height * (THUMBS && upright ? 0.66 : height < 500 ? 0.84 : 0.78)).setWordWrapWidth(Math.min(width - (THUMBS && !upright ? 380 : 32), 620));
    const lift = upright ? 50 : 0;
    const at: Record<PadName, [number, number]> = {
      use: [width - 62, height - 150 - lift],
      punch: [width - 146, height - 112 - lift],
      index: [width - 84, 34],
      pause: [width - 32, 34],
    };
    for (const { name: pad, label } of this.pads) label.setPosition(...at[pad]);
  }

  private say(text: string): void {
    this.message.setText(text);
    this.messageUntil = this.clock + 1.8 + text.length * 0.055;
  }

  private bar(x: number, y: number, w: number, full: number, color: number): void {
    this.marks.fillStyle(0x05070c, 0.7).fillRoundedRect(x - 2, y - 2, w + 4, 12, 6);
    if (full > 0.02) this.marks.fillStyle(color, 1).fillRoundedRect(x, y, Math.max(8, w * Math.min(1, full)), 8, 4);
  }

  private hearts(n: number): string {
    return '❤️'.repeat(Math.max(0, n)) + '🖤'.repeat(Math.max(0, HEARTS - n));
  }

  private drawHud(): void {
    const { marks, run, dash } = this;
    const { width, height } = this.scale;
    marks.clear();
    const fade = (until: number): number => Phaser.Math.Clamp((until - this.clock) * 2, 0, 1);
    this.message.setAlpha(fade(this.messageUntil));
    this.toast.setAlpha(fade(this.toastUntil));
    if (run.hidden && !dash) this.drawSlit();
    if (this.ouch > 0) marks.fillStyle(0xd01818, this.ouch * (isReduceMotion() ? 0.2 : 0.4)).fillRect(0, 0, width, height);
    if (this.toast.alpha > 0) {
      const { x, y, width: w, height: h } = this.toast;
      marks.fillStyle(0x12253c, 0.9 * this.toast.alpha).fillRoundedRect(x - w / 2 - 18, y - 8, w + 36, h + 16, 14);
      marks.lineStyle(2, 0xffd23f, this.toast.alpha).strokeRoundedRect(x - w / 2 - 18, y - 8, w + 36, h + 16, 14);
    }
    for (const { name: pad, label, r } of this.pads) {
      const shown = this.hasPad(pad);
      label.setVisible(shown);
      if (!shown) continue;
      marks.fillStyle(0x12253c, pad === 'use' && this.holding !== null ? 0.9 : 0.6).fillCircle(label.x, label.y, r);
      marks.lineStyle(2, 0xffffff, 0.35).strokeCircle(label.x, label.y, r);
    }
    if (this.stick) {
      marks.lineStyle(3, 0xffffff, 0.35).strokeCircle(this.stick.x, this.stick.y, STICK_R);
      marks.fillStyle(0xffffff, 0.45).fillCircle(this.stick.x + this.stick.dx * STICK_R, this.stick.y + this.stick.dy * STICK_R, 20);
    }
    if (dash) {
      this.day.setText(this.hearts(dash.hearts));
      this.bar(16, 74, 130, dash.s / DASHES[dash.kind].length, 0x7be0ff);
      for (const text of [this.warning, this.timers, this.prompt]) text.setText('');
      for (const { picture, count } of this.icons.values()) {
        picture.setVisible(false);
        count.setVisible(false);
      }
    } else this.drawPrison();
  }

  /** Clock, hearts, warnings, what is in front of you, and your pockets. */
  private drawPrison(): void {
    const { run, marks } = this;
    const { width, height } = this.scale;
    this.day.setText(`${run.night ? '🌙' : '☀️'} ${t(run.night ? 'escape.night' : 'escape.day', { n: run.days })}  ${this.hearts(run.me.hearts)}`);
    this.bar(16, 74, 130, run.time / (run.night ? NIGHT : DAY), run.night ? 0x8fa6ff : 0xffd23f);

    const chased = run.hunt > 0 || run.guards.some(({ mode, area }) => mode === 'chase' && area === run.me.area);
    this.warning.setText(chased ? t('escape.wanted') : trespassing(run) ? t('escape.trespass') : '');
    const color = chased ? '#ff5a4d' : HUB_GOLD;
    if (this.warning.style.color !== color) this.warning.setColor(color);
    this.timers.setText(
      [run.alarm > 0 ? `🔔 ${t('escape.bell', { n: Math.ceil(run.alarm) })}` : '', run.dark > 0 ? `🔌 ${t('escape.power', { n: Math.ceil(run.dark) })}` : ''].filter(Boolean).join('   '),
    );

    const found = reachable(run);
    const [x, y] = [width / 2, height / 2];
    this.prompt.setText(found ? `${THUMBS ? '✋' : '[E]'} ${t(found.name)}${found.act.hold ? ` (${t('escape.hold')})` : ''}` : '');
    if (!run.hidden) {
      marks.fillStyle(0xffffff, 0.85).fillCircle(x, y, 2.5);
      if (found) marks.lineStyle(2.5, 0xffd23f, 1).strokeCircle(x, y, 9);
    }
    if (run.work) this.bar(x - 80, y + 56, 160, run.work.done, 0xffd23f);
    if (run.hidden) this.bar(x - 80, y + 56, 160, run.waited / PICKED_UP, 0x7be0ff);
    if (run.swing !== null) {
      const w = Math.min(300, width - 60);
      const [left, top] = [x - w / 2, y + 58];
      marks.fillStyle(0x05070c, 0.8).fillRoundedRect(left - 4, top - 4, w + 8, 28, 8);
      marks.fillStyle(0x5ee08a, 1).fillRect(left + w * SWING.from, top, w * (SWING.to - SWING.from), 20);
      marks.fillStyle(0xffffff, 1).fillRect(left + w * swingAt(run.swing) - 3, top - 6, 6, 32);
    }

    const mine = run.hidden ? [] : [...run.items.entries()];
    const row = Math.max(1, Math.floor((width - 24) / (ICON + 6)));
    for (const [item, { picture, count }] of this.icons) {
      picture.setVisible(!run.hidden && run.items.has(item));
      count.setVisible(!run.hidden && (run.items.get(item) ?? 0) > 1);
    }
    for (const [i, [item, n]] of mine.entries()) {
      const { picture, count } = this.icon(item);
      const inRow = Math.min(row, mine.length - Math.floor(i / row) * row);
      picture.setPosition(width / 2 + ((i % row) - (inRow - 1) / 2) * (ICON + 6), height - 30 - Math.floor(i / row) * (ICON + 6));
      count.setPosition(picture.x + ICON / 2 + 2, picture.y + ICON / 2 + 3).setText(String(n));
      marks.lineStyle(2, 0xffffff, 0.5).strokeRect(picture.x - ICON / 2, picture.y - ICON / 2, ICON, ICON);
    }
  }

  private icon(item: ItemId): { picture: Phaser.GameObjects.Image; count: Phaser.GameObjects.Text } {
    const known = this.icons.get(item);
    if (known) return known;
    const picture = this.add.image(0, 0, iconKey(item)).setDisplaySize(ICON, ICON);
    const count = this.add
      .text(0, 0, '', { fontFamily: HUB_FONT, fontSize: '15px', fontStyle: '900', color: HUB_GOLD, stroke: '#05070c', strokeThickness: 4 })
      .setOrigin(1, 1)
      .setVisible(false);
    // Under the marks, so that the frame goes round the picture.
    this.hud?.addAt(picture, 0).add(count);
    const made = { picture, count };
    this.icons.set(item, made);
    return made;
  }

  /** From inside a laundry trolley or a parcel the world is a slit. */
  private drawSlit(): void {
    const { width, height } = this.scale;
    this.marks.fillStyle(0x0a0806, 0.97).fillRect(0, 0, width, height * 0.4).fillRect(0, height * 0.56, width, height * 0.44);
  }

  // ---------------------------------------------------------------- controls

  private hasPad(pad: PadName): boolean {
    if (pad === 'pause') return !this.input.mouse?.locked;
    if (this.phase !== 'playing') return false;
    return pad === 'index' ? !this.input.mouse?.locked : THUMBS;
  }

  private bindInput(): void {
    this.keys = (this.input.keyboard?.addKeys('W,A,S,D,E,UP,DOWN,LEFT,RIGHT,SHIFT') ?? {}) as typeof this.keys;
    this.input.keyboard?.on('keydown-ESC', this.pause);
    this.input.keyboard?.on('keydown-TAB', this.onTab);
    this.input.keyboard?.on('keydown-I', this.onTab);
    this.input.keyboard?.on('keydown-E', (event: KeyboardEvent) => void (this.tapped ||= !event.repeat));
    this.input.keyboard?.on('keydown-F', () => void (this.punching = true));
    // The walking, the looking and the using thumb all at once.
    this.input.addPointer(2);
    this.input.on('pointerdown', this.onDown, this);
    this.input.on('pointermove', this.onMove, this);
    this.input.on('pointerup', this.onUp, this);
    this.input.on('pointerupoutside', this.onUp, this);
    this.input.manager.events.on('pointerlockchange', this.onLockChange, this);
    this.unbindBlur = bindClearKeysOnBlur(this.game, () => Object.values(this.keys), this.pause);
  }

  /** Lets the mouse turn the view without a button held. Dragging still works where a browser refuses. */
  private lockMouse(): void {
    if (THUMBS || this.input.mouse?.locked) return;
    Promise.resolve(this.game.canvas.requestPointerLock?.()).catch(() => undefined);
  }

  /** Esc gives the mouse back to the browser, which does not pass the key on. */
  private onLockChange(_event: Event, locked: boolean): void {
    if (!locked) this.pause();
    else if (this.phase !== 'playing' && this.phase !== 'dash') this.input.mouse?.releasePointerLock();
  }

  private letGo(): void {
    this.stick = this.drag = this.holding = null;
    this.tapped = this.punching = false;
  }

  private onDown(pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void {
    if (this.phase !== 'playing' && this.phase !== 'dash') return;
    if (this.input.mouse?.locked) {
      this.punching = true;
      return;
    }
    // A press on the "← Games" pill is the pill's.
    if (over.length) return;
    const pad = this.pads.find(({ name: one, label, r }) => this.hasPad(one) && Math.hypot(pointer.x - label.x, pointer.y - label.y) < r + 6)?.name;
    if (pad === 'pause') this.pause();
    else if (pad === 'index') this.showIndex(() => this.goOn());
    else if (pad === 'punch') this.punching = true;
    else if (pad === 'use') {
      this.tapped = true;
      this.holding = pointer.id;
    } else if (pointer.wasTouch && !this.stick && (this.dash || pointer.x < this.scale.width / 2)) {
      this.stick = { id: pointer.id, x: pointer.x, y: pointer.y, dx: 0, dy: 0 };
    } else {
      this.lockMouse();
      this.drag ??= { id: pointer.id, x: pointer.x, y: pointer.y };
    }
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    if (this.phase !== 'playing' && this.phase !== 'dash') return;
    if (this.input.mouse?.locked) {
      this.look(pointer.movementX * MOUSE_TURN, pointer.movementY * MOUSE_TURN);
    } else if (this.stick?.id === pointer.id) {
      const [dx, dy] = [(pointer.x - this.stick.x) / STICK_R, (pointer.y - this.stick.y) / STICK_R];
      const far = Math.max(1, Math.hypot(dx, dy));
      Object.assign(this.stick, { dx: dx / far, dy: dy / far });
    } else if (this.drag?.id === pointer.id) {
      this.look((pointer.x - this.drag.x) * THUMB_TURN, (pointer.y - this.drag.y) * THUMB_TURN);
      Object.assign(this.drag, { x: pointer.x, y: pointer.y });
    }
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    if (this.stick?.id === pointer.id) this.stick = null;
    if (this.drag?.id === pointer.id) this.drag = null;
    if (this.holding === pointer.id) this.holding = null;
  }

  private look(right: number, down: number): void {
    if (this.phase !== 'playing') return;
    this.turn += right;
    this.pitch = Phaser.Math.Clamp(this.pitch - down, -PITCH_MAX, PITCH_MAX);
  }

  // ---------------------------------------------------------------- every frame

  override update(_time: number, delta: number): void {
    const { world } = this;
    if (!world) return;
    const dt = Math.min(delta / 1000, 0.1);
    this.clock += dt;
    this.ouch = Math.max(0, this.ouch - dt * 1.6);
    const moving = this.phase === 'playing' || this.phase === 'dash';
    if (this.phase === 'menu') this.run.me.turn = Math.PI / 2 + Math.sin(this.clock * 0.16) * 2.2;
    this.owed = moving ? this.owed + dt : 0;
    const steer = this.held('D', 'RIGHT') - this.held('A', 'LEFT') + (this.stick?.dx ?? 0);
    while (this.owed >= STEP && (this.phase === 'playing' || this.phase === 'dash')) {
      this.owed -= STEP;
      if (this.phase === 'dash') this.stepDash(steer);
      else this.step();
    }
    // Still standing where it was behind a panel.
    const shown = moving || this.phase === 'menu' ? dt : 0;
    if (this.dash) world.drawDash(this.dash, steer, shown, isReduceMotion());
    else world.draw(this.run, this.phase === 'menu' ? 0 : this.pitch, shown);
    if (this.hud?.visible) this.drawHud();
  }

  private held(...names: string[]): number {
    return names.some((one) => this.keys[one]?.isDown) ? 1 : 0;
  }

  private step(): void {
    const { run, stick } = this;
    this.turn += (this.held('RIGHT') - this.held('LEFT')) * KEY_TURN * STEP;
    const events = stepGame(
      run,
      {
        ahead: this.held('W', 'UP') - this.held('S', 'DOWN') - (stick?.dy ?? 0),
        right: this.held('D') - this.held('A') + (stick?.dx ?? 0),
        // A thumb pushed right to the rim runs.
        run: this.held('SHIFT') > 0 || (stick !== null && Math.hypot(stick.dx, stick.dy) > 0.97),
        turn: this.turn,
        tap: this.tapped,
        hold: this.held('E') > 0 || this.holding !== null,
        punch: this.punching,
      },
      STEP,
    );
    this.tapped = this.punching = false;
    // The bell, and the noise of slow work.
    const every = run.alarm > 0 ? 1.1 : run.work ? 0.5 : Infinity;
    if (this.clock - this.lastRing > every) {
      this.lastRing = this.clock;
      playSfx(run.alarm > 0 ? 'alert' : 'gather');
    }
    for (const event of events) this.show(event);
  }

  private show(event: GameEvent): void {
    switch (event.kind) {
      case 'say':
        this.say(t(event.text, event.n === undefined ? undefined : { n: event.n }));
        break;
      case 'got':
        playSfx(event.made ? 'build' : 'deposit');
        this.say(t(event.item === 'key' ? 'escape.given' : event.made ? 'escape.made' : 'escape.got', { item: t(`escape.item.${event.item}`) }));
        break;
      case 'step': {
        const news = findStep(this.index, event.tactic, event.step);
        if (!news) break;
        playSfx(news === 'tactic' ? 'hero' : 'ability');
        this.toast.setText(`${t(news === 'tactic' ? 'escape.newTactic' : 'escape.newStep')}\n${FACES[event.tactic]} ${name(event.tactic)}: ${step(event.tactic, event.step)}`);
        this.toastUntil = this.clock + TOAST_S;
        break;
      }
      case 'spotted':
        playSfx('alert');
        break;
      case 'hurt':
        playSfx('attack');
        this.ouch = 1;
        break;
      case 'punch':
        this.world?.punched();
        break;
      case 'hit':
        playSfx('attack');
        break;
      case 'travel':
        playSfx('train');
        this.turn = this.run.me.turn;
        this.pitch = 0;
        break;
      case 'quiz':
        playSfx('ui');
        this.ask();
        break;
      case 'dash':
        this.startDash(event.dash);
        break;
      case 'caught':
        playEndFanfare(false);
        this.turn = this.run.me.turn;
        this.pitch = 0;
        this.messageUntil = 0;
        this.openPanel({
          pill: t('hub.prison.title'),
          title: t('escape.caught.title'),
          copy: t('escape.caught.copy'),
          buttons: [
            { label: t('escape.caught.again'), primary: true, onClick: () => this.goOn() },
            { label: t('escape.index'), onClick: () => this.showIndex(() => this.goOn()) },
          ],
        });
        break;
      case 'escaped':
        this.finish(event.tactic);
    }
  }

  private stepDash(steer: number): void {
    const { dash, run } = this;
    if (!dash) return;
    if (stepDash(dash, STEP, steer)) {
      playSfx('attack');
      this.ouch = 0.8;
      this.world?.bumped();
    }
    if (dash.outcome === 'lost') this.lostDash(dash.kind);
    if (dash.outcome !== 'won' || !run.dash) return;
    escape(run, run.dash.tactic);
    this.dash = null;
    this.phase = 'playing';
  }

  private onShutdown(): void {
    this.phase = 'menu';
    this.dash = null;
    this.scale.off('resize', this.layout, this);
    this.input.manager.events.off('pointerlockchange', this.onLockChange, this);
    this.input.mouse?.releasePointerLock();
    this.unbindBlur?.();
    this.unbindBlur = null;
    this.panel?.destroy();
    this.panel = null;
    this.world?.dispose();
    this.world = null;
    this.hud = null;
    this.icons.clear();
    this.letGo();
  }
}
