/**
 * Fighter Heroes — the Phaser scene of the 3D fighting game. The rules are in fightRules.ts, the
 * computer's fighter in fightAi.ts, the points and who they bought in fightStore.ts, the keys in fightKeys.ts and the 3D
 * picture in fightWorld.ts, on a canvas behind this one. This file draws the menu, the health bars and the on-screen
 * buttons, reads the keys and touches of one player or of two at the same screen, and steps the rules at a fixed 60 Hz.
 * The second player can also be a friend in another browser: see fightFriend.ts and networking/friendTable.ts.
 *
 * Called by: src/games/fighter-heroes/index.ts (registry)
 */
import Phaser from 'phaser';
import { getLocale, t, type MessageKey } from '../../i18n';
import { sitDown, tableIsOpen } from '../../networking/friendTable';
import { getLobbySession } from '../../networking/lobbySingleton';
import { playEndFanfare, playSfx, type SfxKey } from '../../presentation/audio/sfx';
import { bindClearKeysOnBlur } from '../../presentation/input/clearKeysOnBlur';
import { clearSearchParam } from '../../presentation/scenes/pickerUrl';
import { GamePanel, createBackPill, type GamePanelSpec } from '../../presentation/ui/gamePanel';
import { HUB_FONT, HUB_GOLD, HUB_INK } from '../../presentation/ui/hubCardArt';
import { placeInviteKey } from '../../presentation/ui/inviteKey';
import { pressedClick } from '../../presentation/ui/pressedClick';
import { reportPlay } from '../../scoreboard/scoreboard';
import { getFaces } from '../../social/faces';
import { hasFreeFighters } from '../../social/ownerState';
import { sendInvite } from '../../social/social';
import { aiInput, createBrain, type Brain } from './fightAi';
import { COLORS } from './fightCast';
import { FriendFight } from './fightFriend';
import { KEYS, PAIR_KEYS } from './fightKeys';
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

/** The arrow over each player's fighter, and their name when there are two. */
const PLAYER_COLORS = [0xffd23f, 0x7be0ff] as const;
/** Below this width two sets of touch buttons would be too small for fingers. */
const PAIR_TOUCH_MIN = 560;
/** Friends to invite with one press; the code and the link are there for everyone else. */
const MAX_INVITES = 3;

const ICONS: Record<FighterId, string> = { fire: '🔥', water: '🌊', giant: '🗿', earth: '🌱', nebula: '🌌', zombie: '🧟', dragon: '🐉', kungfu: '🥋', mouse: '🐭', ghost: '👻', spartan: '🛡️', blackhole: '🌀', mirror: '🪞', copycat: '😼' };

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
  mouse: 'fighter.name.mouse',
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
  mouse: 'fighter.about.mouse',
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
  mouse: { icon: '🧀', name: 'fighter.map.kitchen' },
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

/** While `choosing` a special the fight stands still. In the `lobby` a box about the second player takes the menu's place. */
type Phase = 'menu' | 'lobby' | 'playing' | 'choosing' | 'paused' | 'over';
/** What the menu is asking for: your fighter and the level (or only your fighter, `online`), then who to fight (or the second player's fighter), then where. */
type Step = 'fighter' | 'second' | 'online' | 'foe' | 'map';
const TITLES: Record<Step, MessageKey> = { fighter: 'hub.fighter.title', second: 'fighter.two.choose', online: 'fighter.net.choose', foe: 'fighter.choose', map: 'fighter.chooseMap' };
type Text = Phaser.GameObjects.Text;

const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
const nameOf = (id: FighterId): string => `${ICONS[id]} ${t(NAMES[id])}`;
/** 10,000 rather than 10000. */
const num = (n: number, short = false): string => n.toLocaleString(getLocale(), short ? { notation: 'compact' } : undefined);

/** One player at this screen: what they press, and what the screen shows for them. */
interface Seat {
  /** Actions pressed since the last step. */
  presses: Action[];
  /** For a fighter who may use any special: the one lit up, and the one just taken, on its way to the rules. */
  special: SpecialId;
  picked: SpecialId | undefined;
  /** The finger on the arrow buttons, and which way it points. */
  pad: { id: number; x: number; y: number } | null;
  /** Fingers on action buttons, so the picture can show them pressed. */
  readonly held: Map<number, Action>;
  /** Where the touch buttons are: their size, the middle of the arrows and of each action. */
  spots: { r: number; padX: number; padY: number; actions: { action: Action; x: number; y: number }[] };
  /** Until when it says why the other fighter could not be picked up. */
  uncarriedUntil: number;
  readonly tip: Text;
  readonly padLabels: readonly Text[];
  readonly actionLabels: readonly Text[];
}

export class FighterHeroesScene extends Phaser.Scene {
  private phase: Phase = 'menu';
  private world: FightWorld | null = null;
  private me: FighterId = 'fire';
  /** Two players at this screen, and the fighter of the second. */
  private pair = false;
  private second: FighterId = 'water';
  /** The friend in another browser, or the wait for one. Never together with `pair`. */
  private net: FriendFight | null = null;
  /** The friends the box with the code was drawn with. */
  private faces = getFaces();
  /** When a box was last closed: an Enter that did it is used up. */
  private boxClosedAt = -1;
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
  private match: Match | null = null;
  private brain: Brain = createBrain();
  /** Time not yet spent on fixed steps, in seconds. */
  private acc = 0;
  /** Always two; the second is only used by a pair. */
  private seats: Seat[] = [];
  /** Who is choosing a special. */
  private chooser: 0 | 1 = 0;
  private touch = false;

  private arrows: Phaser.Input.Keyboard.Key[] = [];
  private wasd: Phaser.Input.Keyboard.Key[] = [];
  private g: Phaser.GameObjects.Graphics | null = null;
  private menu: Phaser.GameObjects.Container | null = null;
  private big: Text | null = null;
  private hint: Text | null = null;
  private pauseKey: Text | null = null;
  private names: Text[] = [];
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
    this.hint = this.text(13, '#dbe9f7').setOrigin(0.5, 1);
    this.names = [this.text(14, HUB_INK).setOrigin(0, 0), this.text(14, HUB_INK).setOrigin(1, 0)];
    this.seats = [0, 1].map(() => ({
      presses: [],
      special: 'fire',
      picked: undefined,
      pad: null,
      held: new Map(),
      spots: { r: 30, padX: 0, padY: 0, actions: [] },
      uncarriedUntil: 0,
      tip: this.text(16, HUB_GOLD).setOrigin(0.5, 0),
      padLabels: ARROWS.map(({ icon }) => this.text(20, HUB_INK).setOrigin(0.5).setText(icon)),
      actionLabels: BUTTONS.map(({ icon, label }) => this.text(11, HUB_INK).setOrigin(0.5).setText(`${icon}\n${t(label)}`)),
    }));
    this.pauseKey = this.text(22, HUB_INK).setOrigin(1, 0).setText('❚❚').setPadding(12, 6, 12, 10);
    this.pauseKey.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.pause());

    this.input.addPointer(4); // two thumbs each
    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);
    const keyboard = this.input.keyboard;
    keyboard?.on('keydown', this.onKeyDown, this);
    const walk = (keys: string[]): Phaser.Input.Keyboard.Key[] => (keyboard ? keys.map((key) => keyboard.addKey(key)) : []);
    this.arrows = walk(['LEFT', 'RIGHT', 'UP', 'DOWN']);
    this.wasd = walk(['A', 'D', 'W', 'S']);
    this.unbindBlur = bindClearKeysOnBlur(this.game, () => [...this.arrows, ...this.wasd], () => this.letGo());
    this.scale.on('resize', this.layout, this);

    this.showMenu();
    // Invited (`?join=<code>`), or the host: the invite sheet has opened the lobby already.
    const code = new URLSearchParams(window.location.search).get('join');
    if (code) clearSearchParam('join');
    if (code || tableIsOpen()) this.meet(code);
    else this.placeInvite();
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
    for (const seat of this.seats) {
      seat.pad = null;
      seat.held.clear();
      seat.presses = [];
    }
  }

  /** The seats with someone in them. */
  private get players(): Seat[] {
    return this.pair ? this.seats : this.seats.slice(0, 1);
  }

  /** The fighter the menu is showing. */
  private get shown(): FighterId {
    return this.step === 'second' ? this.second : this.me;
  }

  /** Which fighter the first seat plays: the second one for the guest of a friend's room. */
  private get side(): 0 | 1 {
    return this.net && !this.net.host ? 1 : 0;
  }

  private get fitsPair(): boolean {
    return !this.touch || this.scale.width >= PAIR_TOUCH_MIN;
  }

  // ---------------------------------------------------------------- places on the screen

  private readonly layout = (): void => {
    const { width: vw, height: vh } = this.scale;
    if (vw < 1 || vh < 1) return;
    this.world?.setSize(vw, vh);
    // Two players have half of the screen each.
    const r = this.pair ? Math.min(44, (vw / 2 - 30) / 11.3, vh * 0.09) : Math.max(26, Math.min(44, vw * 0.075, vh * 0.09));
    const step = r * 2.2;
    const barW = Math.min(430, vw / 2 - 22);
    for (const [who, seat] of this.seats.entries()) {
      const left = who * (vw / 2);
      const right = this.pair && who === 0 ? vw / 2 : vw;
      const spots = {
        r,
        padX: left + 14 + r * 2.4,
        padY: vh - 14 - r * 2.4,
        actions: BUTTONS.map(({ action }, i) => {
          // The extra moves this fighter has, side by side.
          const place = i < 5 ? i : 5 + BUTTONS.slice(5, i).filter((it) => this.has(who, it.action)).length;
          return { action, x: right - 12 - r - (2 - (place % 3)) * step, y: vh - 14 - r - Math.floor(place / 3) * step };
        }),
      };
      seat.spots = spots;
      for (const [i, label] of seat.padLabels.entries()) {
        label.setPosition(spots.padX + ARROWS[i].x * r * 1.4, spots.padY - ARROWS[i].y * r * 1.4);
      }
      for (const [i, label] of seat.actionLabels.entries()) {
        label.setFontSize(Math.max(this.pair ? 8 : 10, r * 0.34)).setPosition(spots.actions[i].x, spots.actions[i].y);
      }
      // In the middle for one player, under their own name for each of two.
      if (this.pair) seat.tip.setPosition(who === 0 ? 12 + barW / 2 : vw - 12 - barW / 2, 102);
      else seat.tip.setPosition(vw / 2, 112);
    }
    this.big?.setPosition(vw / 2, vh * 0.34).setFontSize(Math.max(38, Math.min(84, vw * 0.11)));
    this.hint?.setPosition(vw / 2, vh - 12).setWordWrapWidth(vw - 24);
    this.pauseKey?.setPosition(vw - 4, 4);
    this.names[0]?.setPosition(12, 78);
    this.names[1]?.setPosition(vw - 12, 78);
    for (const [i, name] of this.names.entries()) name.setColor(this.pair || this.net ? css(PLAYER_COLORS[i ^ this.side]) : HUB_INK);
    this.hint?.setText(this.controls());
    if (this.phase === 'menu') this.buildMenu();
    else this.drawFight();
    if (this.phase === 'choosing') this.buildPicker();
  };

  // ---------------------------------------------------------------- the menu

  private showMenu(step: Step = 'fighter'): void {
    this.closePanel();
    this.phase = 'menu';
    this.step = step;
    this.match = null;
    this.world?.cast([this.me], this.me);
    this.layout();
  }

  private pick(id: FighterId): void {
    if (id === this.shown) return;
    if (this.step === 'second') this.second = id;
    else this.me = id;
    playSfx('select');
    this.world?.cast([id], id);
    this.buildMenu();
  }

  private pickLevel(level: LevelId): void {
    this.pair = false;
    this.level = level;
    this.goTo('foe');
  }

  private pickPair(): void {
    this.pair = true;
    this.goTo('second');
  }

  private goTo(step: Step): void {
    const was = this.shown;
    this.closePanel();
    this.phase = 'menu';
    if (!owns(this.mine, this.me)) this.step = this.net ? 'online' : 'fighter';
    else if (step === 'map' && this.pair && !owns(this.mine, this.second)) this.step = 'second';
    else this.step = step;
    if (this.shown !== was) this.world?.cast([this.shown], this.shown);
    playSfx('select');
    this.buildMenu();
  }

  private back(): void {
    this.goTo(this.step !== 'map' ? 'fighter' : this.net ? 'online' : this.pair ? 'second' : 'foe');
  }

  /** Takes a foe or a map, null for any, and goes on to what comes next. */
  private choose(id: FighterId | null): void {
    if (this.step === 'foe') {
      this.foe = id;
      this.goTo('map');
    } else {
      this.map = id;
      if (this.net) this.readyOnline();
      else this.startFight();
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
    const ofSeats = this.seats.flatMap(({ tip, padLabels, actionLabels }) => [tip, ...padLabels, ...actionLabels]);
    for (const text of [this.big, this.hint, this.pauseKey, ...this.names, ...ofSeats]) {
      text?.setVisible(false);
    }

    const { width: vw, height: vh } = this.scale;
    const wide = vw > vh * 1.1;
    const { step, shown } = this;
    const words = (size: number, color: string, content: string, x: number, y: number, wrap: number): Text => {
      const made = this.text(size, color).setOrigin(0.5, 0).setWordWrapWidth(wrap).setText(content).setPosition(x, y);
      this.menu?.add(made);
      return made;
    };

    // Beside the "← Games" pill when there is room, below it when there is not.
    const title = words(Math.max(24, Math.min(46, vw * 0.06)), HUB_INK, t(TITLES[this.step]).toLocaleUpperCase(), vw / 2, wide ? 6 : 42, vw);
    if (wide) title.setScale(Math.min(1, (vw - 300) / title.width));
    const points = t('fighter.points', { points: num(this.progress.points) });
    const under = this.net ? this.friendLine() : step === 'fighter' || step === 'second' ? points : t(this.pair ? 'chess.twoPlayers' : LEVEL_NAMES[this.level]);
    const score = words(14, HUB_GOLD, under, vw / 2, title.y + title.displayHeight, vw - 24);

    // The fighters, or their homes, along the bottom: one row where there is room, else two or three.
    const cols = !wide ? 5 : vw >= 1100 ? FIGHTER_IDS.length : 7;
    const gapPx = 8;
    const tileW = Math.min(150, (vw - 24 - (cols - 1) * gapPx) / cols);
    const tileH = Math.max(48, Math.min(62, vh * 0.12));
    const rows = Math.ceil(FIGHTER_IDS.length / cols);
    const bottom = vh - 14 - (wide ? 0 : 50 + 14);
    const tilesTop = bottom - rows * (tileH + gapPx) + gapPx;
    const scoreEnd = score.y + score.height;
    // Beside the fighter the three levels, and the key for two players, share the height there is.
    const levelH = wide ? Math.min(50, (tilesTop - scoreEnd - 12) / 4 - 8) : 50;
    const chosen = { fighter: this.me, second: this.second, online: this.me, foe: this.foe, map: this.map }[step];
    for (const [i, id] of FIGHTER_IDS.entries()) {
      const row = Math.floor(i / cols);
      // The last row may be shorter, and stays in the middle.
      const inRow = Math.min(cols, FIGHTER_IDS.length - row * cols);
      const x = vw / 2 + ((i % cols) - (inRow - 1) / 2) * (tileW + gapPx);
      const y = bottom - tileH / 2 - (rows - 1 - row) * (tileH + gapPx);
      if (step === 'map') {
        // In the map's own colours, for a taste of it.
        this.key(x, y, tileW, tileH, `${MAPS[id].icon}\n${t(MAPS[id].name)}`, HOMES[id].floor, id === chosen ? 0xffffff : HOMES[id].bottom, () => this.choose(id));
        continue;
      }
      // Anyone can be fought, bought or not.
      const label = `${step === 'foe' || owns(this.mine, id) ? ICONS[id] : `🔒\u00a0${num(priceOf(id), !wide)}`}\n${t(NAMES[id])}`;
      this.key(x, y, tileW, tileH, label, id === chosen ? 0x2b4a74 : 0x12253c, id === chosen ? 0xffffff : RANKS[FIGHTERS[id].rank].color, () => (step === 'foe' ? this.choose(id) : this.pick(id)));
    }

    // Who this is: at the left on a wide screen, under the title on a tall one.
    const middle = (scoreEnd + tilesTop) / 2;
    const infoW = wide ? vw * 0.27 : vw - 32;
    const infoX = wide ? 16 + infoW / 2 : vw / 2;
    const name = words(26, css(COLORS[shown]), t(NAMES[shown]).toLocaleUpperCase(), infoX, 0, infoW);
    const about = words(14, HUB_INK, t(ABOUT[shown]), infoX, 0, infoW);
    const { name: rankName, color: rankColor } = RANKS[FIGHTERS[shown].rank];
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
    if (!owns(this.mine, shown)) {
      const w = wide ? infoW : vw - 32;
      const x = wide ? vw - 16 - w / 2 : vw / 2;
      const price = priceOf(shown);
      const short = price - this.progress.points;
      if (short > 0) {
        const lock = words(16, HUB_GOLD, `🔒 ${t('fighter.short', { n: num(short), name: t(NAMES[shown]) })}`, x, 0, w);
        lock.setY(wide ? middle - lock.height / 2 : vh - 14 - levelH / 2 - lock.height / 2);
      } else {
        this.key(x, wide ? middle : vh - 14 - levelH / 2, w, levelH, t('fighter.buy', { price: num(price) }), 0xa8791a, 0xffd23f, () => this.buy());
      }
      return;
    }
    const keys =
      step === 'fighter'
        ? [
            ...LEVEL_IDS.map((level) => ({ label: `${t(LEVEL_NAMES[level])}  ★\u00a0${WIN_POINTS[level]}`, fill: 0x1c7a4d, edge: 0x4dedc4, onClick: () => this.pickLevel(level) })),
            { label: `👥 ${t('chess.twoPlayers')}`, fill: 0x1f4f8a, edge: 0x7be0ff, onClick: () => this.askWhere() },
          ]
        : [
            step === 'second' || step === 'online'
              ? { label: t('fighter.two.ready'), fill: 0x1c7a4d, edge: 0xffffff, onClick: () => this.onReady() }
              : { label: `🎲 ${t('fighter.random')}`, fill: 0x1c7a4d, edge: chosen ? 0x4dedc4 : 0xffffff, onClick: () => this.choose(null) },
            step === 'online'
              ? { label: t('lobby.leave').toLocaleUpperCase(), fill: 0x12253c, edge: 0x7be0ff, onClick: () => this.leaveFriend() }
              : { label: t('skate.back'), fill: 0x12253c, edge: 0x7be0ff, onClick: () => this.back() },
          ];
    const inRow = Math.max(3, keys.length);
    const levelW = wide ? Math.max(130, Math.min(210, vw * 0.22)) : (vw - 24 - (inRow - 1) * gapPx) / inRow;
    for (const [i, { label, fill, edge, onClick }] of keys.entries()) {
      const off = i - (keys.length - 1) / 2;
      const x = wide ? vw - 16 - levelW / 2 : vw / 2 + off * (levelW + gapPx);
      const y = wide ? middle + off * (levelH + 8) : vh - 14 - levelH / 2;
      this.key(x, y, levelW, levelH, label, fill, edge, onClick);
    }
  }

  /** The second player at this screen is ready, or this one of two online: now the map, which the host chooses. */
  private onReady(): void {
    if (this.net && !this.net.host) this.readyOnline();
    else this.goTo('map');
  }

  /** The fight waits while a fighter who may use any special says which. */
  private openPicker(who: 0 | 1): void {
    this.closePanel();
    this.phase = 'choosing';
    this.chooser = who;
    this.letGo();
    this.drawFight();
    this.buildPicker();
  }

  /** How many specials there are side by side. */
  private get pickerCols(): number {
    return this.scale.width > this.scale.height * 1.1 ? 7 : 5;
  }

  private buildPicker(): void {
    this.menu?.destroy();
    const { width: vw, height: vh } = this.scale;
    this.menu = this.add.container(0, 0).setDepth(10);
    this.menu.add(this.add.rectangle(vw / 2, vh / 2, vw, vh, 0x0b1225, 0.6));
    const cols = this.pickerCols;
    const rows = Math.ceil(SPECIAL_IDS.length / cols);
    const gapPx = 8;
    const w = Math.min(130, (vw - 24 - (cols - 1) * gapPx) / cols);
    const h = Math.max(48, Math.min(70, vh * 0.14));
    const top = vh / 2 - (rows * (h + gapPx)) / 2;
    this.menu.add(this.text(Math.min(30, vw * 0.065), HUB_GOLD).setOrigin(0.5, 1).setPosition(vw / 2, top - 8).setText(`${this.net ? '' : this.tag(this.chooser)}${t('fighter.pick')}`));
    for (const [i, id] of SPECIAL_IDS.entries()) {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, SPECIAL_IDS.length - row * cols);
      const x = vw / 2 + ((i % cols) - (inRow - 1) / 2) * (w + gapPx);
      const y = top + h / 2 + row * (h + gapPx);
      const lit = id === this.seats[this.chooser].special;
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
    this.net?.answer(id);
    // For a guest the host's rules do the rest.
    if (!id || this.side === 1) return;
    const seat = this.seats[this.chooser];
    seat.special = seat.picked = id;
    seat.presses = ['special'];
  }

  private buy(): void {
    this.progress = buy(this.progress, this.shown);
    saveProgress(this.progress);
    playSfx('hero');
    this.world?.burst(0, 1.4, 0.6, COLORS[this.shown], 60, 5);
    this.buildMenu();
  }

  // ---------------------------------------------------------------- a friend in another browser

  /** A box in the menu's place. */
  private lobbyBox(spec: Omit<GamePanelSpec, 'pill'> & { pill?: string }): void {
    this.phase = 'lobby';
    this.letGo();
    this.menu?.destroy();
    this.menu = null;
    this.openPanel({ pill: t('chess.friend.pill'), ...spec });
  }

  /** Is the second player here, at this screen, or somewhere else? */
  private askWhere(): void {
    this.lobbyBox({
      pill: t('chess.twoPlayers'),
      title: t('fighter.net.where'),
      note: this.fitsPair ? undefined : t('fighter.two.turn'),
      buttons: [
        ...(this.fitsPair ? [{ label: t('fighter.net.here'), primary: true, onClick: () => this.pickPair() }] : []),
        { label: t('fighter.net.room'), newRow: true, onClick: () => void this.makeRoom() },
        { label: t('fighter.net.join'), onClick: () => this.askCode() },
        { label: t('skate.back'), newRow: true, onClick: () => this.showMenu() },
      ],
    });
  }

  private async makeRoom(): Promise<void> {
    const { world } = this;
    this.lobbyBox({ title: t('chess.twoPlayers'), copy: '…', buttons: [{ label: t('skate.back'), onClick: () => this.showMenu() }] });
    await getLobbySession().host();
    // Or gone back meanwhile, to the menu or to the picker.
    if (world && this.world === world && this.phase === 'lobby') this.meet(null);
    else void getLobbySession().leave();
  }

  private askCode(): void {
    const code = window.prompt(t('lobby.prompt'))?.trim();
    if (code) this.meet(code);
  }

  /** Joins the friend's room under `code`, or with null waits in this player's own. */
  private meet(code: string | null): void {
    this.net?.leave();
    this.net = null;
    this.pair = false;
    this.showMenu();
    const host = { changed: () => this.friendChanged(), begin: (m: Match, home: FighterId) => this.begin(m, home) };
    this.net = new FriendFight(code, host, (at, events) => sitDown(at, events, true));
    this.placeInvite();
    this.friendChanged();
  }

  private leaveFriend(): void {
    this.net?.leave();
    this.net = null;
    this.placeInvite();
    this.showMenu();
  }

  /** Not while a friend is here, or on the way. */
  private placeInvite(): void {
    placeInviteKey(this.net ? null : undefined, () => this.meet(null));
  }

  private get leaveKey(): GamePanelSpec['buttons'][number] {
    return { label: t('lobby.leave').toLocaleUpperCase(), onClick: () => this.leaveFriend() };
  }

  /** What the friend is up to, before a fight. */
  private friendLine(): string {
    const { name = '', friendReady } = this.net ?? {};
    return t(friendReady ? 'fighter.net.ready' : 'fighter.net.choosing', { name });
  }

  /** The friend came, went or chose: what this player sees now. A fight that is on goes on. */
  private friendChanged(): void {
    const { net } = this;
    if (!net) return;
    if (this.phase === 'over') return this.onlineOver();
    if (net.state === 'gone') {
      const copy = net.reason ? t(net.reason) : t('chess.friend.left', { name: net.name });
      return this.lobbyBox({ title: t('chess.twoPlayers'), copy, buttons: [this.leaveKey] });
    }
    if (net.state === 'waiting') return this.showCode();
    if (net.ready) {
      return this.lobbyBox({
        title: t('fighter.net.wait', { name: net.name }),
        copy: this.friendLine(),
        buttons: [{ label: t('fighter.change'), onClick: () => this.changeOnline() }, this.leaveKey],
      });
    }
    if (this.phase === 'menu') this.buildMenu();
    else if (this.phase === 'lobby') {
      playSfx('ability');
      this.goTo('online');
    }
  }

  /** The code of this player's room, and the friends who could come; or the wait to get into a friend's. */
  private showCode(): void {
    const { code } = getLobbySession().peek();
    this.faces = getFaces();
    const me = this.faces.find((face) => face.me);
    const friends = this.faces.filter((face) => me && !face.me && face.online).slice(0, MAX_INVITES);
    if (!code) return this.lobbyBox({ title: t('chess.twoPlayers'), copy: t('chess.friend.joining'), buttons: [this.leaveKey] });
    const say = (text: string): void => this.panel?.setResult(text);
    const link = `${window.location.origin}/?game=fighter-heroes&join=${code}`;
    this.lobbyBox({
      title: code,
      copy: t('fighter.net.share'),
      result: t('chess.friend.waiting'),
      buttons: [
        {
          label: t('showdown.lobby.copy').toLocaleUpperCase(),
          onClick: () => void (navigator.clipboard?.writeText(link) ?? Promise.reject()).then(() => say(t('showdown.lobby.copied')), () => say(link)),
        },
        ...friends.map((face) => {
          const name = face.name || t('social.noName');
          const invite = { game: 'fighter-heroes', code };
          return {
            label: t('lobby.invite', { name }),
            newRow: true,
            onClick: () => void sendInvite(me!.uid, face.uid, invite).then(() => say(t('invite.sent', { name })), () => say(t('social.failed'))),
          };
        }),
        { ...this.leaveKey, newRow: true },
      ],
    });
  }

  private readyOnline(): void {
    if (!owns(this.mine, this.me)) return;
    this.net?.setReady(this.me, this.map);
    this.friendChanged();
  }

  private changeOnline(): void {
    this.net?.notReady();
    this.showMenu('online');
  }

  /** The end of a fight against a friend, or what is new since: they want another, or have left. */
  private onlineOver(): void {
    const { net, match: m } = this;
    if (!net || !m) return;
    const { name, ready, friendReady } = net;
    const gone = net.state === 'gone';
    const [one, two] = m.fighters;
    this.openPanel({
      pill: t('chess.friend.pill'),
      title: t(m.winner === this.side ? 'fighter.won' : 'fighter.lost'),
      copy: `${this.tag(0)}${nameOf(one.id)}  ${m.wins[0]} – ${m.wins[1]}  ${this.tag(1)}${nameOf(two.id)}`,
      result: gone ? t('chess.friend.left', { name }) : ready ? t('fighter.net.wait', { name }) : friendReady ? this.friendLine() : undefined,
      note: t('fighter.two.noPoints'),
      buttons: [
        ...(gone || ready ? [] : [{ label: t('fighter.again'), primary: true, onClick: () => this.readyOnline() }]),
        ...(gone ? [] : [{ label: t('fighter.change'), onClick: () => this.changeOnline() }]),
        this.leaveKey,
      ],
    });
  }

  // ---------------------------------------------------------------- input

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    // The box it closed has had this one.
    if (event.key === 'Enter' && this.boxClosedAt === this.time.now) return;
    if (this.phase === 'lobby') {
      if (event.key === 'Escape' && !this.net) this.showMenu();
      return;
    }
    if (this.phase === 'menu') {
      const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      if (this.step === 'foe' || this.step === 'map') {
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
      if (step) this.pick(FIGHTER_IDS[(FIGHTER_IDS.indexOf(this.shown) + step + FIGHTER_IDS.length) % FIGHTER_IDS.length]);
      if (this.step === 'second' || this.step === 'online') {
        if (event.key === 'Enter') this.onReady();
        else if (event.key === 'Escape' && !this.net) this.back();
        return;
      }
      const level = LEVEL_IDS[Number(event.key) - 1] ?? (event.key === 'Enter' ? this.level : undefined);
      if (level) this.pickLevel(level);
      else if (event.key === '4') this.askWhere();
      return;
    }
    const key = event.key.toLowerCase();
    if (this.phase === 'choosing') {
      // With the keys of whoever is choosing: the other one must not choose for them.
      const seat = this.seats[this.chooser];
      const walk = this.pair && this.chooser === 0 ? ['a', 'd', 'w', 's'] : ['arrowleft', 'arrowright', 'arrowup', 'arrowdown'];
      const step = [-1, 1, -this.pickerCols, this.pickerCols][walk.indexOf(key)];
      if (key === 'escape') this.takeSpecial(null);
      else if (key === 'enter' || key === ' ' || this.keysOf(this.chooser)[key] === 'special') this.takeSpecial(seat.special);
      else if (step) {
        seat.special = SPECIAL_IDS[(SPECIAL_IDS.indexOf(seat.special) + step + SPECIAL_IDS.length) % SPECIAL_IDS.length];
        this.buildPicker();
      }
      return;
    }
    if (event.key === 'Escape') {
      if (this.phase === 'playing') this.pause();
      else if (this.phase === 'paused') this.resume();
      return;
    }
    if (this.phase !== 'playing') return;
    for (const [i, seat] of this.players.entries()) {
      const action = this.keysOf(i)[key];
      if (action) seat.presses.push(action);
    }
  };

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void => {
    if (pointer.wasTouch) this.touch = true;
    // A press on a real button (the "← Games" pill, pause, a panel key) is that button's.
    if (this.phase !== 'playing' || !this.touch || over.length > 0) return;
    for (const [i, seat] of this.players.entries()) {
      const { r, padX, padY, actions } = seat.spots;
      const spot = actions.find(({ action, x, y }) => Math.hypot(pointer.x - x, pointer.y - y) < r * 1.1 && this.has(i, action));
      if (spot) {
        seat.held.set(pointer.id, spot.action);
        seat.presses.push(spot.action);
        return;
      }
      if (Math.hypot(pointer.x - padX, pointer.y - padY) < r * 3) {
        seat.pad = { id: pointer.id, x: 0, y: 0 };
        this.onPointerMove(pointer);
        return;
      }
    }
  };

  /** The finger may slide from one arrow to the next; between two it goes diagonally. */
  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    for (const { pad, spots } of this.seats) {
      if (pad?.id !== pointer.id) continue;
      const dx = pointer.x - spots.padX;
      const dy = spots.padY - pointer.y;
      const far = Math.hypot(dx, dy);
      const along = (d: number): number => (far < spots.r * 0.4 || Math.abs(d) < far * 0.38 ? 0 : Math.sign(d));
      pad.x = along(dx);
      pad.y = along(dy);
    }
  };

  private readonly onPointerUp = (pointer: Phaser.Input.Pointer): void => {
    for (const seat of this.seats) {
      if (seat.pad?.id === pointer.id) seat.pad = null;
      seat.held.delete(pointer.id);
    }
  };

  private keysOf(who: number): Readonly<Record<string, Action>> {
    return this.pair ? PAIR_KEYS[who] : KEYS;
  }

  /** "P1 ", or online "You " and the friend's name, where it has to be said whose fighter is meant. */
  private tag(who: number): string {
    if (this.net) return `${who === this.side ? t('lobby.you') : this.net.name} `;
    return this.pair ? `${t('fighter.two.short', { n: who + 1 })} ` : '';
  }

  /** Can the fighter of this seat do that? */
  private has(seat: number, action: Action): boolean {
    const { jumps, pulls, swaps, tails } = FIGHTERS[this.match?.fighters[seat ^ this.side].id ?? (seat === 0 ? this.me : this.second)];
    if (action === 'jump') return jumps;
    if (action === 'pull') return pulls === true;
    if (action === 'swap') return swaps === true;
    return action === 'tail' ? tails === true : true;
  }

  /** The keys, with the extra moves this fighter has. */
  private controls(): string {
    const list = (who: number, from = 0): string =>
      BUTTONS.slice(from)
        .filter(({ action }) => this.has(who, action))
        .map(({ action, label }) => {
          const key = Object.entries(this.keysOf(who)).find((it) => it[1] === action)?.[0] ?? '';
          return ` · ${key.toUpperCase()} ${t(label).toLocaleLowerCase(getLocale())}`;
        })
        .join('');
    return this.pair ? `${this.tag(0)}W A S D${list(0)}\n${this.tag(1)}← ↑ ↓ →${list(1)}` : t('fighter.controls', { extra: list(0, 5) });
  }

  /** The arrows as seen on the screen, turned into a way across the arena floor. */
  private readInput(who: number): Input {
    const seat = this.seats[who];
    const keys = this.pair && who === 0 ? this.wasd : this.arrows;
    const down = (i: number): number => (keys[i]?.isDown ? 1 : 0);
    const right = down(1) - down(0) || (seat.pad?.x ?? 0);
    const away = down(2) - down(3) || (seat.pad?.y ?? 0);
    const turn = this.world?.turn ?? Math.PI;
    const { presses: press, picked: pick } = seat;
    seat.presses = [];
    seat.picked = undefined;
    return {
      x: -Math.cos(turn) * right + Math.sin(turn) * away,
      z: Math.sin(turn) * right + Math.cos(turn) * away,
      press,
      pick,
    };
  }

  // ---------------------------------------------------------------- a fight

  private startFight(): void {
    if (!owns(this.mine, this.me) || (this.pair && !owns(this.mine, this.second))) return;
    const foe = this.pair ? this.second : this.foe ?? pickFoe(this.me, this.mine, Math.random);
    this.brain = createBrain();
    this.begin(createMatch(this.me, foe), this.map ?? Phaser.Math.RND.pick([...FIGHTER_IDS]));
  }

  private begin(m: Match, home: FighterId): void {
    this.closePanel();
    this.menu?.destroy();
    this.menu = null;
    this.match = m;
    const marks = this.net ? [PLAYER_COLORS[this.side], PLAYER_COLORS[1 - this.side]] : PLAYER_COLORS.slice(0, this.players.length);
    this.world?.cast(m.fighters.map(({ id }) => id), home, marks);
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
    this.net?.tick(dt, this.match && this.side === 1 ? this.readInput(0) : undefined);
    const { match: m, net } = this;
    if (!m) {
      if (this.phase === 'lobby' && net?.state === 'waiting' && this.faces !== getFaces()) this.showCode();
      // The site hears who is signed in a moment after the menu is up.
      if (this.phase === 'menu' && this.allFree !== hasFreeFighters()) this.buildMenu();
      world.showcase(this.shown, dt, this.stage);
      return;
    }
    // Against a friend elsewhere no box stops the fight.
    if (this.phase !== 'playing' && !(net && (this.phase === 'paused' || this.phase === 'choosing'))) {
      world.show(m, this.phase === 'over' ? dt : 0);
      return;
    }

    // The knock-out blow plays slowly.
    const pace = m.phase === 'over' && m.t < 0.45 ? 0.35 : 1;
    const still = net?.stopped === true;
    if (this.side === 1) for (const event of net!.news()) this.react(m, event);
    // Fixed 1/60 s steps, as many as the elapsed time asks for, so every screen plays at one speed. A guest's are done by the host.
    this.acc = still || this.side === 1 ? 0 : this.acc + dt * pace;
    let done = 0;
    let chooser: 0 | 1 | null = null;
    while (this.acc >= TICK && done < MAX_STEPS_PER_FRAME && chooser === null) {
      this.acc -= TICK;
      done++;
      const mine = this.readInput(0);
      const theirs = net ? net.theirs() : this.pair ? this.readInput(1) : aiInput(m, 1, this.level, this.brain, TICK, Math.random);
      for (const event of stepMatch(m, [mine, theirs], TICK)) {
        this.react(m, event);
        net?.saw(event);
        if (event.kind === 'choose') chooser ??= event.who;
      }
    }
    if (done === MAX_STEPS_PER_FRAME) this.acc = 0;
    world.show(m, still ? 0 : dt * pace);
    this.drawFight();
    if (net ? net.asksMe && this.phase !== 'choosing' : chooser !== null) this.openPicker(net ? 0 : chooser!);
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
      this.seats[(1 - event.who) ^ this.side].uncarriedUntil = this.time.now + 1200;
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

    const { big } = this;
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
    const { net } = this;
    for (const [i, seat] of this.players.entries()) {
      const who = i ^ this.side;
      const me = m.fighters[who];
      const tip =
        this.phase === 'choosing'
          ? ''
          : net?.waiting
            ? t('fighter.net.wait', { name: net.name })
            : net && net.ask === 1 - this.side
              ? t('fighter.net.picking', { name: net.name })
              : this.tipFor(m, who, seat);
      seat.tip.setVisible(tip !== '').setText(tip);
      if (this.pair) seat.tip.setScale(Math.min(1, barW / Math.max(1, seat.tip.width)));
      else seat.tip.setScale(1);
      this.drawButtons(g, seat, i, me);
    }
    for (const [i, text] of this.names.entries()) {
      const { id, swapWait, tailWait } = m.fighters[i];
      // How long until they can trade places, or use their tail, again.
      const wait = (icon: string, left: number): string => ` ${icon} ${left > 0 ? Math.ceil(left) : '✓'}`;
      const { swaps, tails } = FIGHTERS[id];
      text.setVisible(true).setText(this.tag(i) + nameOf(id) + (swaps ? wait('🔄', swapWait) : '') + (tails ? wait('🦎', tailWait) : ''));
      // Clear of the two dots for rounds won.
      text.setScale(Math.min(1, (barW - 46) / text.width));
    }
    this.pauseKey?.setVisible(this.phase === 'playing');
    this.hint?.setVisible(!this.touch);
  }

  /** What a player should know just now: how to get free, why a carry failed, or that the special is ready. */
  private tipFor(m: Match, who: number, { uncarriedUntil }: Seat): string {
    const me = m.fighters[who];
    if (m.phase !== 'fight') return '';
    if (me.state === 'held') return t('fighter.breakFree');
    if (me.state === 'trapped') return t('fighter.trapped');
    if (this.time.now < uncarriedUntil) return t(m.fighters[1 - who].id === 'ghost' ? 'fighter.tooTransparent' : 'fighter.tooHeavy');
    return me.energy >= FULL_ENERGY ? t('fighter.special') : '';
  }

  private drawButtons(g: Phaser.GameObjects.Graphics, { spots, pad, held, padLabels, actionLabels }: Seat, who: number, me: Fighter): void {
    const { r, padX, padY, actions } = spots;
    for (const label of padLabels) label.setVisible(this.touch);
    for (const [i, label] of actionLabels.entries()) label.setVisible(this.touch && this.has(who, BUTTONS[i].action));
    if (!this.touch) return;
    for (const { x, y } of ARROWS) {
      const on = pad !== null && ((x !== 0 && pad.x === x) || (y !== 0 && pad.y === y));
      g.fillStyle(on ? 0x7be0ff : 0x12253c, on ? 0.8 : 0.6).fillCircle(padX + x * r * 1.4, padY - y * r * 1.4, r * 0.95);
      g.lineStyle(2, 0x7be0ff, 0.6).strokeCircle(padX + x * r * 1.4, padY - y * r * 1.4, r * 0.95);
    }
    const down = new Set(held.values());
    for (const { action, x, y } of actions) {
      if (!this.has(who, action)) continue;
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
    this.phase = 'over';
    this.letGo();
    this.drawFight();
    this.big?.setVisible(false);
    if (this.net) {
      playEndFanfare(m.winner === this.side);
      return this.onlineOver();
    }
    const buttons = [
      { label: t('fighter.again'), primary: true, onClick: () => this.startFight() },
      { label: t('fighter.change'), onClick: () => this.showMenu() },
    ];
    if (this.pair) {
      // No points: one player could win them from nobody.
      playEndFanfare(true);
      const [one, two] = m.fighters;
      this.openPanel({
        pill: t('chess.twoPlayers'),
        title: t('fighter.two.won', { n: m.winner === 0 ? 1 : 2 }),
        copy: `${nameOf(one.id)}  ${m.wins[0]} – ${m.wins[1]}  ${nameOf(two.id)}`,
        note: t('fighter.two.noPoints'),
        buttons,
      });
      return;
    }
    const won = m.winner === 0;
    const earned = won ? WIN_POINTS[this.level] : LOSS_POINTS;
    const before = this.progress.points;
    const points = before + earned;
    this.progress = { ...this.progress, points };
    saveProgress(this.progress);
    playEndFanfare(won);
    // Said once, by the fight that brings in the last of the price.
    const canBuy = FIGHTER_IDS.find((id) => !owns(this.mine, id) && points >= priceOf(id) && before < priceOf(id));
    this.openPanel({
      pill: t(LEVEL_NAMES[this.level]),
      title: t(won ? 'fighter.won' : 'fighter.lost'),
      copy: t('fighter.earned', { n: earned }),
      result: canBuy ? `${ICONS[canBuy]} ${t('fighter.canBuy', { name: t(NAMES[canBuy]) })}` : t('fighter.points', { points: num(points) }),
      buttons,
    });
  }

  private pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.letGo();
    this.drawFight();
    this.openPanel({
      pill: t(this.net ? 'chess.friend.pill' : 'run.pause.pill'),
      title: t('hub.fighter.title'),
      copy: t(this.net ? 'chess.friend.goesOn' : 'fighter.how'),
      note: this.touch ? undefined : this.controls(),
      buttons: [
        { label: t('run.pause.resume'), primary: true, onClick: () => this.resume() },
        this.net ? this.leaveKey : { label: t('fighter.change'), onClick: () => this.showMenu() },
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
    if (!this.panel) return;
    this.panel.destroy();
    this.panel = null;
    this.boxClosedAt = this.time.now;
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
    this.net?.leave();
    this.net = null;
    this.closePanel();
    this.letGo();
    this.world?.dispose();
    this.world = null;
    this.match = null;
    this.menu = null;
    this.g = null;
    this.big = this.hint = this.pauseKey = null;
    this.names = [];
    this.seats = [];
    this.arrows = [];
    this.wasd = [];
  };
}
