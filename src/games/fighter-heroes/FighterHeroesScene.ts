/**
 * Fighter Heroes — the Phaser scene of the 3D fighting game. The rules are in fightRules.ts, the
 * computer's fighter in fightAi.ts, the points and who they bought in fightStore.ts and the 3D picture in fightWorld.ts,
 * on a canvas behind this one. This file draws the menu, the health bars and the on-screen buttons,
 * reads the keys and touches, and steps the rules at a fixed 60 Hz.
 *
 * Called by: src/games/fighter-heroes/index.ts (registry)
 */
import Phaser from 'phaser';
import { getLocale, t, type MessageKey } from '../../i18n';
import { playEndFanfare, playSfx, type SfxKey } from '../../presentation/audio/sfx';
import { bindClearKeysOnBlur } from '../../presentation/input/clearKeysOnBlur';
import { GamePanel, createBackPill, type GamePanelSpec } from '../../presentation/ui/gamePanel';
import { HUB_FONT, HUB_GOLD, HUB_INK } from '../../presentation/ui/hubCardArt';
import { pressedClick } from '../../presentation/ui/pressedClick';
import { reportPlay } from '../../scoreboard/scoreboard';
import { hasFreeFighters } from '../../social/ownerState';
import { aiInput, createBrain, type Brain } from './fightAi';
import { COLORS } from './fightCast';
import {
  FIGHTERS,
  FIGHTER_IDS,
  FULL_ENERGY,
  LEVEL_IDS,
  LOSS_POINTS,
  READY_TIME,
  SPECIAL_IDS,
  WINS_NEEDED,
  WIN_POINTS,
  buy,
  createMatch,
  owns,
  pickFoe,
  priceOf,
  stepMatch,
  type Action,
  type FightEvent,
  type Fighter,
  type FighterId,
  type Input,
  type LevelId,
  type Match,
  type Progress,
  type Rank,
  type SpecialId,
} from './fightRules';
import { loadProgress, saveProgress } from './fightStore';
import { FightWorld, HOMES } from './fightWorld';

const TICK = 1 / 60;
/** After a long stall (a background tab), catch up at most this many steps instead of spiralling. */
const MAX_STEPS_PER_FRAME = 6;

/** By letter, not by place on the keyboard: A must be A on a French keyboard too. */
const KEYS: Record<string, Action> = { p: 'punch', k: 'kick', c: 'carry', a: 'parry', s: 'special', j: 'jump', h: 'pull', r: 'swap', t: 'tail' };

const ICONS: Record<FighterId, string> = { fire: '🔥', water: '🌊', giant: '🗿', earth: '🌱', nebula: '🌌', zombie: '🧟', dragon: '🐉', kungfu: '🥋', ghost: '👻', spartan: '🛡️', blackhole: '🌀', mirror: '🪞', copycat: '😼' };

/** The touch buttons, in two rows of three from the bottom left. The moves only some fighters have go after the first five. */
const BUTTONS: readonly { action: Action; icon: string; label: MessageKey }[] = [
  { action: 'punch', icon: '👊', label: 'fighter.act.punch' },
  { action: 'kick', icon: '🦶', label: 'fighter.act.kick' },
  { action: 'carry', icon: '💪', label: 'fighter.act.carry' },
  { action: 'parry', icon: '✋', label: 'fighter.act.parry' },
  { action: 'special', icon: '⭐', label: 'fighter.act.special' },
  { action: 'jump', icon: '⏫', label: 'fighter.act.jump' },
  { action: 'pull', icon: '🌀', label: 'fighter.act.pull' },
  { action: 'swap', icon: '🔄', label: 'fighter.act.swap' },
  { action: 'tail', icon: '🦎', label: 'fighter.act.tail' },
];
const ARROWS = [
  { x: -1, y: 0, icon: '◀' },
  { x: 1, y: 0, icon: '▶' },
  { x: 0, y: 1, icon: '▲' },
  { x: 0, y: -1, icon: '▼' },
] as const;

const NAMES: Record<FighterId, MessageKey> = {
  fire: 'fighter.name.fire',
  water: 'fighter.name.water',
  giant: 'fighter.name.giant',
  earth: 'fighter.name.earth',
  nebula: 'fighter.name.nebula',
  zombie: 'fighter.name.zombie',
  dragon: 'fighter.name.dragon',
  kungfu: 'fighter.name.kungfu',
  ghost: 'fighter.name.ghost',
  spartan: 'fighter.name.spartan',
  blackhole: 'fighter.name.blackhole',
  mirror: 'fighter.name.mirror',
  copycat: 'fighter.name.copycat',
};
const ABOUT: Record<FighterId, MessageKey> = {
  fire: 'fighter.about.fire',
  water: 'fighter.about.water',
  giant: 'fighter.about.giant',
  earth: 'fighter.about.earth',
  nebula: 'fighter.about.nebula',
  zombie: 'fighter.about.zombie',
  dragon: 'fighter.about.dragon',
  kungfu: 'fighter.about.kungfu',
  ghost: 'fighter.about.ghost',
  spartan: 'fighter.about.spartan',
  blackhole: 'fighter.about.blackhole',
  mirror: 'fighter.about.mirror',
  copycat: 'fighter.about.copycat',
};
/** The maps are the fighters' homes, named for what they look like. */
const MAPS: Record<FighterId, { readonly icon: string; readonly name: MessageKey }> = {
  fire: { icon: '🌋', name: 'fighter.map.volcano' },
  water: { icon: '🧊', name: 'fighter.map.glacier' },
  giant: { icon: '🌵', name: 'fighter.map.desert' },
  earth: { icon: '🌳', name: 'fighter.map.forest' },
  nebula: { icon: '🌌', name: 'fighter.map.galaxy' },
  zombie: { icon: '🌙', name: 'fighter.map.graveyard' },
  dragon: { icon: '☁️', name: 'fighter.map.sky' },
  kungfu: { icon: '⛩️', name: 'fighter.map.temple' },
  ghost: { icon: '🏛️', name: 'fighter.map.ruins' },
  spartan: { icon: '🏟️', name: 'fighter.map.arena' },
  blackhole: { icon: '☄️', name: 'fighter.map.space' },
  mirror: { icon: '💎', name: 'fighter.map.crystals' },
  copycat: { icon: '🌆', name: 'fighter.map.city' },
};
const RANKS: Record<Rank, { readonly name: MessageKey; readonly color: number }> = {
  common: { name: 'fighter.rank.common', color: 0xb8c4d6 },
  uncommon: { name: 'fighter.rank.uncommon', color: 0x4ddb6a },
  rare: { name: 'fighter.rank.rare', color: 0x3aa0ff },
  legendary: { name: 'fighter.rank.legendary', color: 0xffb020 },
  ultra: { name: 'fighter.rank.ultra', color: 0xff3ea5 },
};
const LEVEL_NAMES: Record<LevelId, MessageKey> = {
  easy: 'skate.level.easy',
  medium: 'skate.level.medium',
  hard: 'skate.level.hard',
};

const SOUNDS: Partial<Record<FightEvent['kind'], SfxKey>> = {
  swing: 'gather',
  hit: 'attack',
  parry: 'build',
  grab: 'select',
  uncarried: 'build',
  free: 'select',
  special: 'ability',
  jump: 'ui',
  pull: 'ability',
  swap: 'ability',
  choose: 'select',
  ko: 'alert',
  fight: 'hero',
};

/** While `choosing` a special the fight stands still. */
type Phase = 'menu' | 'playing' | 'choosing' | 'paused' | 'over';
/** What the menu is asking for: your fighter and the level, then who to fight, then where. */
type Step = 'fighter' | 'foe' | 'map';
const TITLES: Record<Step, MessageKey> = { fighter: 'hub.fighter.title', foe: 'fighter.choose', map: 'fighter.chooseMap' };
type Text = Phaser.GameObjects.Text;

const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
const nameOf = (id: FighterId): string => `${ICONS[id]} ${t(NAMES[id])}`;
/** 10,000 rather than 10000. */
const num = (n: number, short = false): string => n.toLocaleString(getLocale(), short ? { notation: 'compact' } : undefined);


export class FighterHeroesScene extends Phaser.Scene {
  private phase: Phase = 'menu';
  private world: FightWorld | null = null;
  private me: FighterId = 'fire';
  private level: LevelId = 'easy';
  /** Who to fight: null is anyone, picked at random. */
  private foe: FighterId | null = null;
  /** Whose home to fight in: null is any of them. */
  private map: FighterId | null = null;
  private step: Step = 'fighter';
  private progress: Progress = { points: 0, bought: [] };
  /** Whether the menu on the screen was made with every fighter free. */
  private allFree = false;
  /** The part of the menu's height left free for the fighter, as shares from the top. */
  private stage = { top: 0.2, bottom: 0.8 };
  /** Until when it says why the other fighter could not be picked up. */
  private uncarriedUntil = 0;
  private match: Match | null = null;
  private brain: Brain = createBrain();
  /** Time not yet spent on fixed steps, in seconds. */
  private acc = 0;
  /** Actions pressed since the last step. */
  private presses: Action[] = [];
  /** For a fighter who may use any special: the one lit up, and the one just taken, on its way to the rules. */
  private special: SpecialId = 'fire';
  private picked: SpecialId | undefined;
  private touch = false;
  /** The finger on the arrow buttons, and which way it points. */
  private pad: { id: number; x: number; y: number } | null = null;
  /** Fingers on action buttons, so the picture can show them pressed. */
  private readonly held = new Map<number, Action>();
  /** Where the touch buttons are: their size, the middle of the arrows and of each action. */
  private spots = { r: 30, padX: 0, padY: 0, actions: [] as { action: Action; x: number; y: number }[] };

  private arrows: Phaser.Input.Keyboard.Key[] = [];
  private g: Phaser.GameObjects.Graphics | null = null;
  private menu: Phaser.GameObjects.Container | null = null;
  private big: Text | null = null;
  private small: Text | null = null;
  private hint: Text | null = null;
  private pauseKey: Text | null = null;
  private names: Text[] = [];
  private padLabels: Text[] = [];
  private actionLabels: Text[] = [];
  private panel: GamePanel | null = null;
  private unbindBlur: (() => void) | null = null;

  constructor() {
    super('FighterHeroes');
  }

  create(): void {
    this.phase = 'menu';
    this.match = null;
    this.progress = loadProgress();
    this.touch = window.matchMedia('(pointer: coarse)').matches;
    createBackPill(this, `← ${t('hub.title')}`, () => this.scene.start('GamePicker'));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    try {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.world = new FightWorld(this.game.canvas.parentElement ?? document.body, calm);
    } catch (error) {
      // No WebGL. Left to throw, it would freeze the whole hub, not just this game.
      console.error('Fighter Heroes could not start WebGL:', error);
      this.openPanel({
        pill: t('fighter.pill'),
        title: t('hub.fighter.title'),
        copy: t('hub.loadError'),
        buttons: [{ label: `← ${t('hub.title')}`, primary: true, onClick: () => this.scene.start('GamePicker') }],
      });
      return;
    }

    this.g = this.add.graphics().setDepth(5);
    this.big = this.text(56, HUB_INK).setOrigin(0.5);
    this.small = this.text(16, HUB_GOLD).setOrigin(0.5, 0);
    this.hint = this.text(13, '#dbe9f7').setOrigin(0.5, 1);
    this.names = [this.text(14, HUB_INK).setOrigin(0, 0), this.text(14, HUB_INK).setOrigin(1, 0)];
    this.padLabels = ARROWS.map(({ icon }) => this.text(20, HUB_INK).setOrigin(0.5).setText(icon));
    this.actionLabels = BUTTONS.map(({ icon, label }) => this.text(11, HUB_INK).setOrigin(0.5).setText(`${icon}\n${t(label)}`));
    this.pauseKey = this.text(22, HUB_INK).setOrigin(1, 0).setText('❚❚').setPadding(12, 6, 12, 10);
    this.pauseKey.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.pause());

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);
    const keyboard = this.input.keyboard;
    keyboard?.on('keydown', this.onKeyDown, this);
    this.arrows = keyboard ? ['LEFT', 'RIGHT', 'UP', 'DOWN'].map((key) => keyboard.addKey(key)) : [];
    this.unbindBlur = bindClearKeysOnBlur(this.game, () => this.arrows, () => this.letGo());
    this.scale.on('resize', this.layout, this);

    this.showMenu();
  }

  private text(size: number, color: string): Text {
    return this.add
      .text(0, 0, '', { fontFamily: HUB_FONT, fontSize: `${size}px`, fontStyle: '800', color, align: 'center', stroke: '#0b1225', strokeThickness: 4 })
      .setDepth(6)
      .setResolution(Math.min(window.devicePixelRatio || 1, 2));
  }

  /** What may be played: the owner, and players the owner allowed, have every fighter. Never saved, so it can be taken back. */
  private get mine(): Progress {
    return hasFreeFighters() ? { ...this.progress, bought: FIGHTER_IDS } : this.progress;
  }

  private letGo(): void {
    this.pad = null;
    this.held.clear();
    this.presses = [];
  }

  // ---------------------------------------------------------------- places on the screen

  private readonly layout = (): void => {
    const { width: vw, height: vh } = this.scale;
    if (vw < 1 || vh < 1) return;
    this.world?.setSize(vw, vh);
    const r = Math.max(26, Math.min(44, vw * 0.075, vh * 0.09));
    const step = r * 2.2;
    this.spots = {
      r,
      padX: 14 + r * 2.4,
      padY: vh - 14 - r * 2.4,
      actions: BUTTONS.map(({ action }, i) => {
        // The extra moves this fighter has, side by side.
        const place = i < 5 ? i : 5 + BUTTONS.slice(5, i).filter((it) => this.has(it.action)).length;
        return { action, x: vw - 12 - r - (2 - (place % 3)) * step, y: vh - 14 - r - Math.floor(place / 3) * step };
      }),
    };
    for (const [i, label] of this.padLabels.entries()) {
      label.setPosition(this.spots.padX + ARROWS[i].x * r * 1.4, this.spots.padY - ARROWS[i].y * r * 1.4);
    }
    for (const [i, label] of this.actionLabels.entries()) {
      label.setFontSize(Math.max(10, r * 0.34)).setPosition(this.spots.actions[i].x, this.spots.actions[i].y);
    }
    this.big?.setPosition(vw / 2, vh * 0.34).setFontSize(Math.max(38, Math.min(84, vw * 0.11)));
    this.small?.setPosition(vw / 2, 112);
    this.hint?.setPosition(vw / 2, vh - 12).setWordWrapWidth(vw - 24);
    this.pauseKey?.setPosition(vw - 4, 4);
    this.names[0]?.setPosition(12, 78);
    this.names[1]?.setPosition(vw - 12, 78);
    this.hint?.setText(this.controls());
    if (this.phase === 'menu') this.buildMenu();
    else this.drawFight();
    if (this.phase === 'choosing') this.buildPicker();
  };

  // ---------------------------------------------------------------- the menu

  private showMenu(): void {
    this.closePanel();
    this.phase = 'menu';
    this.step = 'fighter';
    this.match = null;
    this.world?.cast([this.me], this.me);
    this.layout();
  }

  private pick(id: FighterId): void {
    if (id === this.me) return;
    this.me = id;
    playSfx('select');
    this.world?.cast([id], id);
    this.buildMenu();
  }

  private pickLevel(level: LevelId): void {
    this.level = level;
    this.goTo('foe');
  }

  private goTo(step: Step): void {
    this.step = owns(this.mine, this.me) ? step : 'fighter';
    playSfx('select');
    this.buildMenu();
  }

  private back(): void {
    this.goTo(this.step === 'map' ? 'foe' : 'fighter');
  }

  /** Takes a foe or a map, null for any, and goes on to what comes next. */
  private choose(id: FighterId | null): void {
    if (this.step === 'foe') {
      this.foe = id;
      this.goTo('map');
    } else {
      this.map = id;
      this.startFight();
    }
  }

  /** One key of the menu, centred on (x, y). */
  private key(x: number, y: number, w: number, h: number, label: string, fill: number, edge: number, onClick: () => void): void {
    const face = this.add.graphics();
    face.fillStyle(fill, 0.92).fillRoundedRect(x - w / 2, y - h / 2, w, h, 14);
    face.lineStyle(3, edge, 1).strokeRoundedRect(x - w / 2, y - h / 2, w, h, 14);
    const text = this.text(15, HUB_INK).setOrigin(0.5).setPosition(x, y).setWordWrapWidth(w - 6).setText(label);
    text.setScale(Math.min(1, (w - 10) / text.width, (h - 4) / text.height));
    const hit = this.add.rectangle(x, y, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    const click = pressedClick(onClick);
    hit.on('pointerdown', click.down).on('pointerout', click.out).on('pointerup', click.up);
    this.menu?.add([face, text, hit]);
  }

  private buildMenu(): void {
    this.menu?.destroy();
    this.menu = this.add.container(0, 0).setDepth(10);
    this.allFree = hasFreeFighters();
    this.g?.clear();
    for (const text of [this.big, this.small, this.hint, this.pauseKey, ...this.names, ...this.padLabels, ...this.actionLabels]) {
      text?.setVisible(false);
    }

    const { width: vw, height: vh } = this.scale;
    const wide = vw > vh * 1.1;
    const words = (size: number, color: string, content: string, x: number, y: number, wrap: number): Text => {
      const made = this.text(size, color).setOrigin(0.5, 0).setWordWrapWidth(wrap).setText(content).setPosition(x, y);
      this.menu?.add(made);
      return made;
    };

    // Beside the "← Games" pill when there is room, below it when there is not.
    const title = words(Math.max(24, Math.min(46, vw * 0.06)), HUB_INK, t(TITLES[this.step]).toLocaleUpperCase(), vw / 2, wide ? 6 : 42, vw);
    const score = words(14, HUB_GOLD, this.step === 'fighter' ? t('fighter.points', { points: num(this.progress.points) }) : t(LEVEL_NAMES[this.level]), vw / 2, title.y + title.height, vw - 24);

    // The fighters, or their homes, along the bottom: one row where there is room, else two or three.
    const cols = !wide ? 5 : vw >= 1100 ? FIGHTER_IDS.length : 7;
    const gapPx = 8;
    const tileW = Math.min(150, (vw - 24 - (cols - 1) * gapPx) / cols);
    const tileH = Math.max(48, Math.min(62, vh * 0.12));
    const rows = Math.ceil(FIGHTER_IDS.length / cols);
    const bottom = vh - 14 - (wide ? 0 : 50 + 14);
    const tilesTop = bottom - rows * (tileH + gapPx) + gapPx;
    const scoreEnd = score.y + score.height;
    // Beside the fighter the three levels share the height there is.
    const levelH = wide ? Math.min(50, (tilesTop - scoreEnd - 32) / 3) : 50;
    const chosen = { fighter: this.me, foe: this.foe, map: this.map }[this.step];
    for (const [i, id] of FIGHTER_IDS.entries()) {
      const row = Math.floor(i / cols);
      // The last row may be shorter, and stays in the middle.
      const inRow = Math.min(cols, FIGHTER_IDS.length - row * cols);
      const x = vw / 2 + ((i % cols) - (inRow - 1) / 2) * (tileW + gapPx);
      const y = bottom - tileH / 2 - (rows - 1 - row) * (tileH + gapPx);
      if (this.step === 'map') {
        // In the map's own colours, for a taste of it.
        this.key(x, y, tileW, tileH, `${MAPS[id].icon}\n${t(MAPS[id].name)}`, HOMES[id].floor, id === chosen ? 0xffffff : HOMES[id].bottom, () => this.choose(id));
        continue;
      }
      // Anyone can be fought, bought or not.
      const label = `${this.step === 'foe' || owns(this.mine, id) ? ICONS[id] : `🔒\u00a0${num(priceOf(id), !wide)}`}\n${t(NAMES[id])}`;
      this.key(x, y, tileW, tileH, label, id === chosen ? 0x2b4a74 : 0x12253c, id === chosen ? 0xffffff : RANKS[FIGHTERS[id].rank].color, () => (this.step === 'foe' ? this.choose(id) : this.pick(id)));
    }

    // Who this is: at the left on a wide screen, under the title on a tall one.
    const middle = (scoreEnd + tilesTop) / 2;
    const infoW = wide ? vw * 0.27 : vw - 32;
    const infoX = wide ? 16 + infoW / 2 : vw / 2;
    const name = words(26, css(COLORS[this.me]), t(NAMES[this.me]).toLocaleUpperCase(), infoX, 0, infoW);
    const about = words(14, HUB_INK, t(ABOUT[this.me]), infoX, 0, infoW);
    const { name: rankName, color: rankColor } = RANKS[FIGHTERS[this.me].rank];
    const rank = words(13, css(rankColor), t(rankName), infoX, 0, infoW);
    // On a very low screen the words shrink rather than run over the buttons.
    const infoH = name.height + rank.height + about.height - 4;
    const fit = wide ? Math.min(1, (tilesTop - scoreEnd - 4) / infoH) : 1;
    name.setScale(fit).setY(wide ? middle - (infoH * fit) / 2 : scoreEnd + 4);
    rank.setScale(fit).setY(name.y + (name.height - 4) * fit);
    about.setScale(fit).setY(rank.y + rank.height * fit);
    const above = wide ? score : about;
    this.stage = { top: (above.y + above.height) / vh, bottom: tilesTop / vh };

    // The three levels, or any foe or map and the way back; a fighter not yet bought has a price there instead.
    if (!owns(this.mine, this.me)) {
      const w = wide ? infoW : vw - 32;
      const x = wide ? vw - 16 - w / 2 : vw / 2;
      const price = priceOf(this.me);
      const short = price - this.progress.points;
      if (short > 0) {
        const lock = words(16, HUB_GOLD, `🔒 ${t('fighter.short', { n: num(short), name: t(NAMES[this.me]) })}`, x, 0, w);
        lock.setY(wide ? middle - lock.height / 2 : vh - 14 - levelH / 2 - lock.height / 2);
      } else {
        this.key(x, wide ? middle : vh - 14 - levelH / 2, w, levelH, t('fighter.buy', { price: num(price) }), 0xa8791a, 0xffd23f, () => this.buy());
      }
      return;
    }
    const levelW = wide ? Math.max(130, Math.min(210, vw * 0.22)) : (vw - 24 - 2 * gapPx) / 3;
    const keys =
      this.step === 'fighter'
        ? LEVEL_IDS.map((level) => ({ label: `${t(LEVEL_NAMES[level])}  ★\u00a0${WIN_POINTS[level]}`, fill: 0x1c7a4d, edge: 0x4dedc4, onClick: () => this.pickLevel(level) }))
        : [
            { label: `🎲 ${t('fighter.random')}`, fill: 0x1c7a4d, edge: chosen ? 0x4dedc4 : 0xffffff, onClick: () => this.choose(null) },
            { label: t('skate.back'), fill: 0x12253c, edge: 0x7be0ff, onClick: () => this.back() },
          ];
    for (const [i, { label, fill, edge, onClick }] of keys.entries()) {
      const off = i - (keys.length - 1) / 2;
      const x = wide ? vw - 16 - levelW / 2 : vw / 2 + off * (levelW + gapPx);
      const y = wide ? middle + off * (levelH + 10) : vh - 14 - levelH / 2;
      this.key(x, y, levelW, levelH, label, fill, edge, onClick);
    }
  }

  /** The fight waits while a fighter who may use any special says which. */
  private openPicker(): void {
    this.phase = 'choosing';
    this.letGo();
    this.drawFight();
    this.buildPicker();
  }

  /** How many specials there are side by side. */
  private get pickerCols(): number {
    return this.scale.width > this.scale.height * 1.1 ? 6 : 4;
  }

  private buildPicker(): void {
    this.menu?.destroy();
    const { width: vw, height: vh } = this.scale;
    this.menu = this.add.container(0, 0).setDepth(10);
    this.menu.add(this.add.rectangle(vw / 2, vh / 2, vw, vh, 0x0b1225, 0.6));
    const cols = this.pickerCols;
    const rows = SPECIAL_IDS.length / cols;
    const gapPx = 8;
    const w = Math.min(130, (vw - 24 - (cols - 1) * gapPx) / cols);
    const h = Math.max(48, Math.min(70, vh * 0.14));
    const top = vh / 2 - (rows * (h + gapPx)) / 2;
    this.menu.add(this.text(Math.min(30, vw * 0.065), HUB_GOLD).setOrigin(0.5, 1).setPosition(vw / 2, top - 8).setText(t('fighter.pick')));
    for (const [i, id] of SPECIAL_IDS.entries()) {
      const x = vw / 2 + ((i % cols) - (cols - 1) / 2) * (w + gapPx);
      const y = top + h / 2 + Math.floor(i / cols) * (h + gapPx);
      const lit = id === this.special;
      this.key(x, y, w, h, `${ICONS[id]}\n${t(NAMES[id])}`, lit ? 0x2b4a74 : 0x12253c, lit ? 0xffffff : COLORS[id], () => this.takeSpecial(id));
    }
    this.key(vw / 2, top + rows * (h + gapPx) + 26, 130, 40, t('skate.back'), 0x12253c, 0x7be0ff, () => this.takeSpecial(null));
  }

  /** Back to the fight with this special, or, with null, with the energy still there. */
  private takeSpecial(id: SpecialId | null): void {
    if (this.phase !== 'choosing') return;
    this.menu?.destroy();
    this.menu = null;
    this.phase = 'playing';
    this.acc = 0;
    if (!id) return;
    this.special = this.picked = id;
    this.presses = ['special'];
  }

  private buy(): void {
    this.progress = buy(this.progress, this.me);
    saveProgress(this.progress);
    playSfx('hero');
    this.world?.burst(0, 1.4, 0.6, COLORS[this.me], 60, 5);
    this.buildMenu();
  }

  // ---------------------------------------------------------------- input

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.phase === 'menu') {
      const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      if (this.step !== 'fighter') {
        const list = this.step === 'foe' ? 'foe' : 'map';
        const ids = [null, ...FIGHTER_IDS];
        if (event.key === 'Enter') this.choose(this[list]);
        else if (event.key === 'Escape') this.back();
        else if (step) {
          this[list] = ids[(ids.indexOf(this[list]) + step + ids.length) % ids.length];
          this.buildMenu();
        }
        return;
      }
      if (step) this.pick(FIGHTER_IDS[(FIGHTER_IDS.indexOf(this.me) + step + FIGHTER_IDS.length) % FIGHTER_IDS.length]);
      const level = LEVEL_IDS[Number(event.key) - 1] ?? (event.key === 'Enter' ? this.level : undefined);
      if (level) this.pickLevel(level);
      return;
    }
    if (this.phase === 'choosing') {
      const cols = this.pickerCols;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[event.key];
      if (event.key === 'Escape') this.takeSpecial(null);
      else if (['Enter', ' ', 's', 'S'].includes(event.key)) this.takeSpecial(this.special);
      else if (step) {
        this.special = SPECIAL_IDS[(SPECIAL_IDS.indexOf(this.special) + step + SPECIAL_IDS.length) % SPECIAL_IDS.length];
        this.buildPicker();
      }
      return;
    }
    if (event.key === 'Escape') {
      if (this.phase === 'playing') this.pause();
      else if (this.phase === 'paused') this.resume();
      return;
    }
    const action = KEYS[event.key.toLowerCase()];
    if (this.phase === 'playing' && action) this.presses.push(action);
  };

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void => {
    if (pointer.wasTouch) this.touch = true;
    // A press on a real button (the "← Games" pill, pause, a panel key) is that button's.
    if (this.phase !== 'playing' || !this.touch || over.length > 0) return;
    const { r, padX, padY, actions } = this.spots;
    if (Math.hypot(pointer.x - padX, pointer.y - padY) < r * 3) {
      this.pad = { id: pointer.id, x: 0, y: 0 };
      this.onPointerMove(pointer);
      return;
    }
    const spot = actions.find(({ action, x, y }) => Math.hypot(pointer.x - x, pointer.y - y) < r * 1.1 && this.has(action));
    if (!spot) return;
    this.held.set(pointer.id, spot.action);
    this.presses.push(spot.action);
  };

  /** The finger may slide from one arrow to the next; between two it goes diagonally. */
  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (this.pad?.id !== pointer.id) return;
    const dx = pointer.x - this.spots.padX;
    const dy = this.spots.padY - pointer.y;
    const far = Math.hypot(dx, dy);
    const along = (d: number): number => (far < this.spots.r * 0.4 || Math.abs(d) < far * 0.38 ? 0 : Math.sign(d));
    this.pad.x = along(dx);
    this.pad.y = along(dy);
  };

  private readonly onPointerUp = (pointer: Phaser.Input.Pointer): void => {
    if (this.pad?.id === pointer.id) this.pad = null;
    this.held.delete(pointer.id);
  };

  private has(action: Action): boolean {
    const { jumps, pulls, swaps, tails } = FIGHTERS[this.me];
    if (action === 'jump') return jumps;
    if (action === 'pull') return pulls === true;
    if (action === 'swap') return swaps === true;
    return action === 'tail' ? tails === true : true;
  }

  /** The keys, with the extra moves this fighter has. */
  private controls(): string {
    const extra = Object.entries(KEYS).map(([key, action]) => {
      const button = BUTTONS.findIndex((it) => it.action === action);
      return button >= 5 && this.has(action) ? ` · ${key.toUpperCase()} ${t(BUTTONS[button].label).toLocaleLowerCase(getLocale())}` : '';
    });
    return t('fighter.controls', { extra: extra.join('') });
  }

  /** The arrows as seen on the screen, turned into a way across the arena floor. */
  private readInput(): Input {
    const down = (i: number): number => (this.arrows[i]?.isDown ? 1 : 0);
    const right = down(1) - down(0) || (this.pad?.x ?? 0);
    const away = down(2) - down(3) || (this.pad?.y ?? 0);
    const turn = this.world?.turn ?? Math.PI;
    return {
      x: -Math.cos(turn) * right + Math.sin(turn) * away,
      z: Math.sin(turn) * right + Math.cos(turn) * away,
      press: this.presses,
      pick: this.picked,
    };
  }

  // ---------------------------------------------------------------- a fight

  private startFight(): void {
    if (!owns(this.mine, this.me)) return;
    this.closePanel();
    this.menu?.destroy();
    this.menu = null;
    const foe = this.foe ?? pickFoe(this.me, this.mine, Math.random);
    this.match = createMatch(this.me, foe);
    this.brain = createBrain();
    this.world?.cast([this.me, foe], this.map ?? Phaser.Math.RND.pick([...FIGHTER_IDS]));
    this.acc = 0;
    this.letGo();
    this.phase = 'playing';
    reportPlay('fighter-heroes');
    this.layout();
  }

  update(_time: number, delta: number): void {
    const world = this.world;
    if (!world) return;
    const dt = Math.min(delta, 100) / 1000;
    const m = this.match;
    if (!m) {
      // The site hears who is signed in a moment after the menu is up.
      if (this.phase === 'menu' && this.allFree !== hasFreeFighters()) this.buildMenu();
      world.showcase(this.me, dt, this.stage);
      return;
    }
    if (this.phase !== 'playing') {
      world.show(m, this.phase === 'over' ? dt : 0);
      return;
    }

    // The knock-out blow plays slowly.
    const pace = m.phase === 'over' && m.t < 0.45 ? 0.35 : 1;
    // Fixed 1/60 s steps, as many as the elapsed time asks for, so every screen plays at one speed.
    this.acc += dt * pace;
    let done = 0;
    let choosing = false;
    while (this.acc >= TICK && done < MAX_STEPS_PER_FRAME && !choosing) {
      this.acc -= TICK;
      done++;
      const mine = this.readInput();
      this.presses = [];
      this.picked = undefined;
      const theirs = aiInput(m, 1, this.level, this.brain, TICK, Math.random);
      for (const event of stepMatch(m, [mine, theirs], TICK)) {
        this.react(m, event);
        if (event.kind === 'choose') choosing = true;
      }
    }
    if (done === MAX_STEPS_PER_FRAME) this.acc = 0;
    world.show(m, dt * pace);
    this.drawFight();
    if (choosing) this.openPicker();
    if (m.phase === 'done') this.endFight(m);
  }

  private react(m: Match, event: FightEvent): void {
    const sound = SOUNDS[event.kind];
    if (sound) playSfx(sound);
    if (!('who' in event)) return;
    const f = m.fighters[event.who];
    const foe = m.fighters[1 - event.who];
    if (event.kind === 'hit') {
      this.world?.burstAt(f, COLORS[foe.id], event.big ? 26 : 9);
      this.world?.jolt(event.big ? 0.32 : 0.07);
    } else if (event.kind === 'parry') {
      this.world?.burstAt(f, 0xffffff, 16);
    } else if (event.kind === 'uncarried') {
      this.world?.burstAt(f, COLORS[f.id], 10);
      if (event.who === 1) this.uncarriedUntil = this.time.now + 1200;
    } else if (event.kind === 'swap') {
      for (const it of m.fighters) this.world?.burstAt(it, COLORS[f.id], 26);
    } else if (event.kind === 'special') {
      this.world?.burstAt(f, COLORS[f.uses], 24);
    } else if (event.kind === 'ko') {
      this.world?.burstAt(f, 0xffd23f, 40);
      this.world?.jolt(0.4);
    }
  }

  private drawFight(): void {
    const { g, match: m } = this;
    if (!g || !m) return;
    const { width: vw } = this.scale;
    g.clear();
    const barW = Math.min(430, vw / 2 - 22);
    for (const i of [0, 1] as const) {
      const f = m.fighters[i];
      const left = i === 0 ? 12 : vw - 12 - barW;
      // Both bars empty towards the edge of the screen.
      const bar = (y: number, h: number, share: number, color: number): void => {
        g.fillStyle(0x0b1225, 0.75).fillRoundedRect(left - 2, y - 2, barW + 4, h + 4, 5);
        const w = barW * Math.max(0, Math.min(1, share));
        if (w > 0) g.fillStyle(color).fillRect(i === 0 ? left : left + barW - w, y, w, h);
      };
      const health = f.hp / FIGHTERS[f.id].health;
      bar(46, 16, health, health > 0.5 ? 0x4ddb6a : health > 0.25 ? 0xffc21a : 0xff4d4d);
      bar(66, 7, f.energy / FULL_ENERGY, f.energy >= FULL_ENERGY ? 0xffffff : COLORS[f.id]);
      for (let win = 0; win < WINS_NEEDED; win++) {
        const x = i === 0 ? left + barW - 9 - win * 20 : left + 9 + win * 20;
        g.fillStyle(0x0b1225, 0.75).fillCircle(x, 88, 8);
        if (win < m.wins[i]) g.fillStyle(0xffd23f).fillCircle(x, 88, 5.5);
      }
    }

    const { big, small } = this;
    const words =
      m.phase === 'ready'
        ? m.t < READY_TIME * 0.75
          ? t('fighter.round', { n: m.round })
          : t('fighter.ready')
        : m.phase === 'fight'
          ? m.t < 0.7
            ? t('fighter.fight')
            : ''
          : m.winner === null
            ? t('fighter.draw')
            : t('fighter.ko');
    big?.setVisible(words !== '').setText(words);
    const me = m.fighters[0];
    const tip =
      m.phase !== 'fight' || this.phase === 'choosing'
        ? ''
        : me.state === 'held'
          ? t('fighter.breakFree')
          : this.time.now < this.uncarriedUntil
            ? t(m.fighters[1].id === 'ghost' ? 'fighter.tooTransparent' : 'fighter.tooHeavy')
            : me.energy >= FULL_ENERGY
              ? t('fighter.special')
              : '';
    small?.setVisible(tip !== '').setText(tip);
    for (const [i, text] of this.names.entries()) {
      const { id, swapWait, tailWait } = m.fighters[i];
      // How long until they can trade places, or use their tail, again.
      const wait = (icon: string, left: number): string => ` ${icon} ${left > 0 ? Math.ceil(left) : '✓'}`;
      const { swaps, tails } = FIGHTERS[id];
      text.setVisible(true).setText(nameOf(id) + (swaps ? wait('🔄', swapWait) : '') + (tails ? wait('🦎', tailWait) : ''));
      // Clear of the two dots for rounds won.
      text.setScale(Math.min(1, (barW - 46) / text.width));
    }
    this.pauseKey?.setVisible(this.phase === 'playing');
    this.hint?.setVisible(!this.touch);
    this.drawButtons(g, me);
  }

  private drawButtons(g: Phaser.GameObjects.Graphics, me: Fighter): void {
    const { r, padX, padY, actions } = this.spots;
    for (const label of this.padLabels) label.setVisible(this.touch);
    for (const [i, label] of this.actionLabels.entries()) label.setVisible(this.touch && this.has(BUTTONS[i].action));
    if (!this.touch) return;
    for (const { x, y } of ARROWS) {
      const on = this.pad !== null && ((x !== 0 && this.pad.x === x) || (y !== 0 && this.pad.y === y));
      g.fillStyle(on ? 0x7be0ff : 0x12253c, on ? 0.8 : 0.6).fillCircle(padX + x * r * 1.4, padY - y * r * 1.4, r * 0.95);
      g.lineStyle(2, 0x7be0ff, 0.6).strokeCircle(padX + x * r * 1.4, padY - y * r * 1.4, r * 0.95);
    }
    const down = new Set(this.held.values());
    for (const { action, x, y } of actions) {
      if (!this.has(action)) continue;
      const lit = down.has(action);
      // These have to be waited for.
      const special = action === 'special' || action === 'swap' || action === 'tail';
      const ready = action === 'swap' ? me.swapWait <= 0 : action === 'tail' ? me.tailWait <= 0 : me.energy >= FULL_ENERGY;
      const edge = special ? (ready ? 0xffd23f : 0x6d7b90) : 0x7be0ff;
      g.fillStyle(lit ? edge : special && ready ? 0xa8791a : 0x12253c, lit ? 0.85 : 0.68).fillCircle(x, y, r);
      g.lineStyle(special && ready ? 4 : 2, edge, 0.9).strokeCircle(x, y, r);
    }
  }

  private endFight(m: Match): void {
    const won = m.winner === 0;
    const earned = won ? WIN_POINTS[this.level] : LOSS_POINTS;
    const before = this.progress.points;
    const points = before + earned;
    this.progress = { ...this.progress, points };
    saveProgress(this.progress);
    playEndFanfare(won);
    this.phase = 'over';
    this.letGo();
    this.drawFight();
    this.big?.setVisible(false);
    // Said once, by the fight that brings in the last of the price.
    const canBuy = FIGHTER_IDS.find((id) => !owns(this.mine, id) && points >= priceOf(id) && before < priceOf(id));
    this.openPanel({
      pill: t(LEVEL_NAMES[this.level]),
      title: t(won ? 'fighter.won' : 'fighter.lost'),
      copy: t('fighter.earned', { n: earned }),
      result: canBuy ? `${ICONS[canBuy]} ${t('fighter.canBuy', { name: t(NAMES[canBuy]) })}` : t('fighter.points', { points: num(points) }),
      buttons: [
        { label: t('fighter.again'), primary: true, onClick: () => this.startFight() },
        { label: t('fighter.change'), onClick: () => this.showMenu() },
      ],
    });
  }

  private pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.letGo();
    this.drawFight();
    this.openPanel({
      pill: t('run.pause.pill'),
      title: t('hub.fighter.title'),
      copy: t('fighter.how'),
      note: this.touch ? undefined : this.controls(),
      buttons: [
        { label: t('run.pause.resume'), primary: true, onClick: () => this.resume() },
        { label: t('fighter.change'), onClick: () => this.showMenu() },
      ],
    });
  }

  private resume(): void {
    if (this.phase !== 'paused') return;
    this.closePanel();
    this.phase = 'playing';
    this.acc = 0;
  }

  private openPanel(spec: GamePanelSpec): void {
    this.closePanel();
    this.panel = new GamePanel(this, spec);
  }

  private closePanel(): void {
    this.panel?.destroy();
    this.panel = null;
  }

  private onShutdown = (): void => {
    this.scale.off('resize', this.layout, this);
    this.input.off('pointerdown', this.onPointerDown, this);
    this.input.off('pointermove', this.onPointerMove, this);
    this.input.off('pointerup', this.onPointerUp, this);
    this.input.off('pointerupoutside', this.onPointerUp, this);
    this.input.keyboard?.off('keydown', this.onKeyDown, this);
    this.unbindBlur?.();
    this.unbindBlur = null;
    this.closePanel();
    this.letGo();
    this.world?.dispose();
    this.world = null;
    this.match = null;
    this.menu = null;
    this.g = null;
    this.big = this.small = this.hint = this.pauseKey = null;
    this.names = [];
    this.padLabels = [];
    this.actionLabels = [];
    this.arrows = [];
  };
}
