/**
 * Squad Showdown — the Phaser scene of the first-person team shooter. The rules are in showdownRules.ts,
 * the 3D picture in showdownWorld3d.ts (on a canvas behind this one), the room of friends in
 * showdownNet.ts and its sheet in showdownLobby.ts. This file draws the menu (weapon, team sizes,
 * practice or friends) and the HUD (crosshair, health, names, map), reads the keys, mouse and
 * thumbs, and steps the rules at a fixed 60 Hz.
 *
 * Bots play in practice only. With friends this browser moves and hurts its own fighter alone and
 * shows the others from what their browsers send.
 *
 * Called by: src/games/squad-showdown/index.ts (registry)
 */
import Phaser from 'phaser';
import { t } from '../../i18n';
import { playEndFanfare, playSfx } from '../../presentation/audio/sfx';
import { bindClearKeysOnBlur } from '../../presentation/input/clearKeysOnBlur';
import { clearSearchParam } from '../../presentation/scenes/pickerUrl';
import { GamePanel, createBackPill, type GamePanelSpec } from '../../presentation/ui/gamePanel';
import { placeInviteKey } from '../../presentation/ui/inviteKey';
import { HUB_FONT, HUB_GOLD, HUB_INK } from '../../presentation/ui/hubCardArt';
import { pressedClick } from '../../presentation/ui/pressedClick';
import { reportPlay } from '../../scoreboard/scoreboard';
import { MAP_ICONS, MAP_NAMES, MAP_PERKS, SIDE_ICONS, WEAPON_ICONS, WEAPON_NAMES, openLobby, shownName, sideLabel, type Lobby } from './showdownLobby';
import { hostRoom, joinRoom, takePendingRoom, type RoomSession } from './showdownNet';
import {
  ARENA,
  BODY,
  KILLS_TO_WIN,
  MODE_IDS,
  MAPS,
  MAP_IDS,
  SIDE_IDS,
  sees,
  type MapId,
  type SideId,
  WEAPONS,
  WEAPON_IDS,
  applyFire,
  botInput,
  heardFrom,
  createBot,
  createWorld,
  packFire,
  packState,
  practiceSeats,
  scoreOf,
  stepWorld,
  unpackFire,
  unpackState,
  winnerOf,
  type Bot,
  type Fighter,
  type Input,
  type ModeId,
  type Room,
  type Seat,
  type ShowdownEvent,
  type WeaponId,
  type World,
} from './showdownRules';
import { playBoom, playShot } from './showdownSounds';
import { BOOM_TIME, FX_TIME, NAME_HEIGHT, ShowdownWorld3d, TEAM_COLORS, type Fx } from './showdownWorld3d';

const TICK = 1 / 60;
/** S let go sooner than this was a tap: a slide. Held longer, it was a run. */
const SLIDE_TAP_MS = 220;
/** After a long stall (a background tab), catch up at most this many steps instead of spiralling. */
const MAX_STEPS_PER_FRAME = 6;
/** How often this player's place is sent to the others, in seconds. */
const SEND_EVERY = 0.1;
/** How far the view turns: for each pixel the mouse or a thumb moves, and each second an arrow key is held. */
const MOUSE_TURN = 0.0025;
const THUMB_TURN = 0.006;
const KEY_TURN = 2.6;
const GOOD = { sword: 'showdown.good.sword', sniper: 'showdown.good.sniper', slingshot: 'showdown.good.slingshot', rpg: 'showdown.good.rpg', minigun: 'showdown.good.minigun' } as const;
const BAD = { sword: 'showdown.bad.sword', sniper: 'showdown.bad.sniper', slingshot: 'showdown.bad.slingshot', rpg: 'showdown.bad.rpg', minigun: 'showdown.bad.minigun' } as const;

type Phase = 'menu' | 'lobby' | 'playing' | 'paused' | 'over';
type Text = Phaser.GameObjects.Text;
interface Stick {
  id: number;
  ox: number;
  oy: number;
  dx: number;
  dy: number;
}
const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

export class ShowdownScene extends Phaser.Scene {
  private phase: Phase = 'menu';
  private weapon: WeaponId = 'sword';
  private mode: ModeId = '1v1';
  private map: MapId = 'arena';
  private side: SideId = 'grenade';
  private world: World | null = null;
  private world3d: ShowdownWorld3d | null = null;
  private myId = 'me';
  /** The fighters this browser moves and hurts: everybody in practice, this player's with friends. */
  private owned: ReadonlySet<string> = new Set();
  private bots = new Map<string, Bot>();
  private names = new Map<string, string>();
  /** Where the other players' fighters were last said to be; they glide there. */
  private targets = new Map<string, { x: number; y: number }>();
  private session: RoomSession | null = null;
  private room: Room | null = null;
  private lobby: Lobby | null = null;
  /** The match being played, by the room's count; and one already on when this player joined, to sit out. */
  private round = 0;
  private lateRound = -1;
  /** Goes up when the scene closes, so a join that answers late is dropped. */
  private run = 0;
  private busy = false;
  private acc = 0;
  private sendIn = 0;
  private lastShotSound = 0;
  private aim = 0;
  private firing = false;
  /** Asked for since the last step: a tap of S or of the thumb's buttons. */
  private slideAsked = false;
  private tossAsked = false;
  private jumpAsked = false;
  /** The sniper's scope: asked for (right mouse button held, or the thumb's scope button), and in use right now. */
  private scoped = false;
  private zoomed = false;
  private sniper = false;
  private touch = false;
  private moveStick: Stick | null = null;
  /** The right thumb: it turns the view as it slides, and shoots too if it came down on the fire button. */
  private look: { id: number; x: number; fire: boolean } | null = null;
  /** This player's health a frame ago, and how much of the red flash for losing some is left. */
  private lastHp = 0;
  private hurt = 0;
  private fx: Fx[] = [];
  private keys: Phaser.Input.Keyboard.Key[] = [];
  private g: Phaser.GameObjects.Graphics | null = null;
  private menu: Phaser.GameObjects.Container | null = null;
  private score: Text | null = null;
  private info: Text | null = null;
  private health: Text | null = null;
  private hint: Text | null = null;
  private pauseKey: Text | null = null;
  private labels: Text[] = [];
  private panel: GamePanel | null = null;
  private unbindBlur: (() => void) | null = null;

  constructor() {
    super('SquadShowdown');
  }

  create(): void {
    this.phase = 'menu';
    this.world = null;
    this.touch = window.matchMedia('(pointer: coarse)').matches;
    createBackPill(this, `← ${t('hub.title')}`, () => this.scene.start('GamePicker'));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    try {
      this.world3d = new ShowdownWorld3d(this.game.canvas.parentElement ?? document.body);
    } catch (error) {
      // No WebGL. Left to throw, it would freeze the whole hub, not just this game.
      console.error('Squad Showdown could not start WebGL:', error);
      this.openPanel({
        pill: t('showdown.pill'),
        title: t('hub.showdown.title'),
        copy: t('hub.loadError'),
        buttons: [{ label: `← ${t('hub.title')}`, primary: true, onClick: () => this.scene.start('GamePicker') }],
      });
      return;
    }

    this.g = this.add.graphics().setDepth(5);
    this.score = this.text(20, HUB_INK).setOrigin(0.5, 0);
    this.info = this.text(30, HUB_GOLD).setOrigin(0.5);
    this.health = this.text(16, HUB_INK).setOrigin(0.5, 1);
    this.hint = this.text(13, '#dbe9f7').setOrigin(0.5, 1);
    this.pauseKey = this.text(22, HUB_INK).setOrigin(1, 0).setText('❚❚').setPadding(12, 6, 12, 10);
    this.pauseKey.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.pause());

    this.input.addPointer(2); // two thumbs, and a spare for a palm
    this.input.mouse?.disableContextMenu(); // the right button is the scope
    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);
    this.input.manager.events.on('pointerlockchange', this.onLockChange, this);
    const keyboard = this.input.keyboard;
    keyboard?.on('keydown', this.onKeyDown, this);
    this.keys = keyboard ? ['A', 'D', 'W', 'S', 'LEFT', 'RIGHT', 'UP', 'DOWN', 'SPACE', 'SHIFT', 'J', 'F'].map((key) => keyboard.addKey(key)) : [];
    // S held is running; S tapped is a slide.
    // One press, one throw: a key held down would empty the pocket.
    this.keys[11]?.on('down', () => {
      if (this.phase === 'playing') this.tossAsked = true;
    });
    this.keys[3]?.on('up', (key: Phaser.Input.Keyboard.Key) => {
      if (key.duration < SLIDE_TAP_MS && this.phase === 'playing') this.slideAsked = true;
    });
    this.unbindBlur = bindClearKeysOnBlur(this.game, () => this.keys, () => this.letGo());
    this.scale.on('resize', this.layout, this);

    this.showMenu();
    this.inviteKey();
    // Invited (`?join=<code>`), or the host: the picker's invite sheet has opened the room already.
    const code = takePendingRoom() ?? new URLSearchParams(window.location.search).get('join');
    if (code) {
      clearSearchParam('join');
      void this.enter(code.toUpperCase());
    }
  }

  /**
   * The invite key beside "← Games": its sheet opens a room and invites the friend, and this player
   * follows them into it. Not in a room: its own sheet invites, and a match must not be held up.
   */
  private inviteKey(): void {
    placeInviteKey(this.session ? null : undefined, () => {
      const code = takePendingRoom();
      if (code) void this.enter(code);
    });
  }

  private text(size: number, color: string): Text {
    return this.add
      .text(0, 0, '', { fontFamily: HUB_FONT, fontSize: `${size}px`, fontStyle: '800', color, align: 'center', stroke: '#0b1225', strokeThickness: 4 })
      .setDepth(6)
      .setResolution(Math.min(window.devicePixelRatio || 1, 2));
  }

  private letGo(): void {
    this.moveStick = this.look = null;
    this.firing = this.scoped = this.slideAsked = this.jumpAsked = this.tossAsked = false;
  }

  private readonly layout = (): void => {
    const { width: vw, height: vh } = this.scale;
    if (vw < 1 || vh < 1) return;
    this.score?.setPosition(vw / 2, 44);
    this.info?.setPosition(vw / 2, vh * 0.3);
    this.health?.setPosition(vw / 2, vh - 58);
    this.world3d?.setSize(vw, vh);
    this.hint?.setPosition(vw / 2, vh - 10).setWordWrapWidth(vw - 24);
    this.pauseKey?.setPosition(vw - 4, 4);
    if (!this.world) this.buildMenu();
  };

  // ---------------------------------------------------------------- the menu

  private showMenu(): void {
    this.closePanel();
    this.clearMatch();
    this.phase = 'menu';
    this.layout();
  }

  private clearMatch(): void {
    this.world = null;
    this.fx = [];
    this.letGo();
    for (const label of this.labels) label.destroy();
    this.labels = [];
    this.g?.clear();
    this.world3d?.show(false);
    this.input.mouse?.releasePointerLock();
    for (const text of [this.score, this.info, this.health, this.hint, this.pauseKey]) text?.setVisible(false);
  }

  /** One key of the menu, centred on (x, y). */
  private key(x: number, y: number, w: number, h: number, label: string, on: boolean, onClick: () => void): void {
    const face = this.add.graphics();
    face.fillStyle(on ? 0x2f6d8f : 0x12253c, 0.94).fillRoundedRect(x - w / 2, y - h / 2, w, h, 12);
    face.lineStyle(3, on ? 0xffe28a : 0x328da8, 1).strokeRoundedRect(x - w / 2, y - h / 2, w, h, 12);
    const text = this.text(15, HUB_INK).setOrigin(0.5).setPosition(x, y).setText(label);
    text.setScale(Math.min(1, (w - 10) / text.width, (h - 4) / text.height));
    const hit = this.add.rectangle(x, y, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    const click = pressedClick(() => {
      playSfx('select');
      onClick();
    });
    hit.on('pointerdown', click.down).on('pointerout', click.out).on('pointerup', click.up);
    this.menu?.add([face, text, hit]);
  }

  private buildMenu(): void {
    this.menu?.destroy();
    const menu = (this.menu = this.add.container(0, 0).setDepth(10));
    const { width: vw, height: vh } = this.scale;
    const wide = vw >= 620;
    const width = Math.min(vw - 20, 760);
    const h = Math.max(30, Math.min(50, vh / (wide ? 12 : 16)));
    const gap = 8;
    const line = (size: number, color: string, y: number, words: string): Text => {
      const text = this.text(size, color).setOrigin(0.5, 0).setPosition(vw / 2, y).setWordWrapWidth(width).setText(words);
      menu.add(text);
      return text;
    };
    /** A row of keys of one width across the menu. */
    const keys = (y: number, labels: readonly string[], on: number, pick: (i: number) => void): void => {
      const w = (width - gap * (labels.length - 1)) / labels.length;
      for (const [i, label] of labels.entries()) {
        this.key(vw / 2 - width / 2 + w / 2 + i * (w + gap), y, w, h, label, i === on, () => pick(i));
      }
    };

    let y = 40;
    y += line(Math.min(30, h * 0.7), HUB_GOLD, y, t('hub.showdown.title')).height + h / 2 + 4;
    keys(y, WEAPON_IDS.map((id) => `${WEAPON_ICONS[id]}\n${t(WEAPON_NAMES[id])}`), WEAPON_IDS.indexOf(this.weapon), (i) => this.pick(WEAPON_IDS[i]!));
    y += h / 2 + 6;
    y += line(13, '#baf7c0', y, `👍 ${t(GOOD[this.weapon])}`).height;
    y += line(13, '#ffc2c7', y, `👎 ${t(BAD[this.weapon])}`).height + h / 2 + 6;
    // What to throw with the other hand.
    keys(y, SIDE_IDS.map((id) => sideLabel(id, wide ? ' ' : '\n')), SIDE_IDS.indexOf(this.side), (i) => {
      this.side = SIDE_IDS[i]!;
      this.buildMenu();
    });
    y += h + gap;
    const pickMode = (from: number) => (i: number): void => {
      this.mode = MODE_IDS[from + i]!;
      this.buildMenu();
    };
    const at = MODE_IDS.indexOf(this.mode);
    if (wide) {
      keys(y, MODE_IDS, at, pickMode(0));
    } else {
      keys(y, MODE_IDS.slice(0, 4), at, pickMode(0));
      y += h + gap;
      keys(y, MODE_IDS.slice(4), at - 4, pickMode(4));
    }
    y += h + gap;
    keys(y, MAP_IDS.map((id) => `${MAP_ICONS[id]}\n${t(MAP_NAMES[id])}`), MAP_IDS.indexOf(this.map), (i) => {
      this.map = MAP_IDS[i]!;
      this.buildMenu();
    });
    y += h / 2 + 4;
    y += line(12, '#ffe28a', y, `✨ ${t(MAP_PERKS[this.map])}`).height + h / 2 + 6;
    const actions: readonly [string, () => void][] = [
      [`🤖 ${t('showdown.practice')}`, () => this.startPractice()],
      [`👥 ${t('showdown.friends')}`, () => void this.enter(null)],
      [`🔑 ${t('showdown.join')}`, () => this.askCode()],
    ];
    if (wide) {
      keys(y, actions.map(([label]) => label), -1, (i) => actions[i]![1]());
    } else {
      for (const [label, act] of actions) {
        this.key(vw / 2, y, width, h, label, false, act);
        y += h + gap;
      }
      y -= h + gap;
    }
    y += h / 2 + 8;
    line(12, '#dbe9f7', y, `${t('showdown.noBots')}\n${t(this.touch ? 'showdown.touch' : 'showdown.controls')}`);
  }

  private pick(weapon: WeaponId): void {
    this.weapon = weapon;
    this.buildMenu();
  }

  // ---------------------------------------------------------------- a room of friends

  private askCode(): void {
    const code = window.prompt(t('lobby.prompt'))?.trim().toUpperCase();
    if (code) void this.enter(code);
  }

  /** Into a friend's room, or a new one this player hosts when there is no code. */
  private async enter(code: string | null): Promise<void> {
    if (this.busy || this.session) return;
    this.busy = true;
    const run = this.run;
    let latest: Room | null | undefined;
    try {
      if (!code) {
        code = await hostRoom(this.mode, this.map);
        takePendingRoom(); // it is opened right here
      }
      const side = this.side;
      const session = await joinRoom(code, this.weapon, {
        room: (room) => (this.session ? this.onRoom(room) : void (latest = room)),
        state: (uid, text) => this.onState(uid, text),
        fire: (uid, text) => this.onFire(uid, text),
      }, side);
      if (typeof session === 'string') return this.sorry(t(`lobby.reason.${session}`));
      if (run !== this.run) return session.leave(); // the game was closed meanwhile
      this.session = session;
      this.inviteKey();
      this.round = 0;
      this.lateRound = session.first.state === 'play' ? session.first.round : -1;
      this.openRoom();
      if (latest !== undefined) this.onRoom(latest);
    } catch (error) {
      console.warn('[KANE] showdown room did not open', error);
      if (run === this.run) this.sorry(t('lobby.reason.offline'));
    } finally {
      this.busy = false;
    }
  }

  private sorry(copy: string): void {
    this.openPanel({
      pill: t('showdown.pill'),
      title: t('hub.showdown.title'),
      copy,
      buttons: [{ label: t('lobby.close'), primary: true, onClick: () => this.showMenu() }],
    });
  }

  /** The sheet of the room, over the menu. */
  private openRoom(): void {
    const session = this.session;
    if (!session) return;
    this.showMenu();
    this.phase = 'lobby';
    this.lobby?.close();
    this.lobby = openLobby(session, () => this.leaveRoom());
    if (this.room) this.lobby.show(this.room);
  }

  private leaveRoom(): void {
    this.session?.leave();
    this.session = null;
    this.inviteKey();
    this.room = null;
    this.lobby?.close();
    this.lobby = null;
    this.showMenu();
  }

  private onRoom(room: Room | null): void {
    const session = this.session;
    if (!session) return;
    if (!room) {
      this.leaveRoom();
      return this.sorry(t('showdown.lobby.hostLeft'));
    }
    this.room = room;
    const mine = room.p[session.uid];
    if (mine) [this.weapon, this.side] = [mine.w, mine.s];
    if (this.world) {
      for (const fighter of this.world.fighters) {
        if (room.p[fighter.id] || fighter.gone) continue;
        Object.assign(fighter, { gone: true, hp: 0 });
      }
    }
    if (room.state === 'play' && room.round !== this.round && room.round !== this.lateRound && mine) {
      this.round = room.round;
      this.lobby?.close();
      this.lobby = null;
      // By id, so every browser puts the same fighter in the same place.
      const seats = Object.entries(room.p).sort(([a], [b]) => (a < b ? -1 : 1));
      for (const [uid, seat] of seats) this.names.set(uid, shownName(seat.n));
      this.startMatch(seats.map(([id, seat]): Seat => ({ id, team: seat.t, weapon: seat.w, side: seat.s })), session.uid, [session.uid], room.map);
    } else if (room.state === 'lobby' && this.phase !== 'lobby') {
      this.openRoom();
    }
    this.lobby?.show(room);
  }

  private onState(uid: string, text: unknown): void {
    const state = unpackState(text);
    const fighter = uid === this.myId ? undefined : this.world?.fighters.find((f) => f.id === uid);
    if (!state || !fighter || fighter.gone || state.round !== this.round) return;
    // Back from a knock-out: it appears at its own end instead of gliding across the arena.
    if (fighter.hp <= 0 && state.hp > 0) Object.assign(fighter, { x: state.x, y: state.y });
    this.targets.set(uid, state);
    fighter.aim = state.aim;
    fighter.z = state.z;
    fighter.hp = Math.min(state.hp, fighter.maxHp);
    fighter.deaths = Math.max(fighter.deaths, state.deaths);
  }

  private onFire(uid: string, text: unknown): void {
    const fire = unpackFire(uid, text);
    const shooter = this.world?.fighters.find((f) => f.id === uid);
    // This player's own shots are flying already; nobody shoots with a weapon they do not hold.
    if (!this.world || !fire || uid === this.myId || (shooter?.weapon !== fire.weapon && shooter?.side !== fire.weapon)) return;
    const events: ShowdownEvent[] = [{ kind: 'fire', fire }];
    applyFire(this.world, fire, this.owned, events);
    for (const event of events) this.react(event, false);
  }

  // ---------------------------------------------------------------- a match

  private startPractice(): void {
    const seats = practiceSeats(this.mode, this.weapon, Math.random, this.side);
    this.names = new Map(seats.map(({ id }, i) => [id, id === 'me' ? t('lobby.you') : `🤖 ${i}`]));
    this.bots = new Map(seats.filter(({ id }) => id !== 'me').map(({ id }) => [id, createBot(Math.random)]));
    this.startMatch(seats, 'me', seats.map(({ id }) => id), this.map);
  }

  private startMatch(seats: readonly Seat[], me: string, owned: readonly string[], map: MapId): void {
    this.closePanel();
    this.clearMatch();
    this.menu?.destroy();
    this.menu = null;
    this.world = createWorld(seats, map);
    this.myId = me;
    this.owned = new Set(owned);
    if (this.session) this.bots = new Map();
    this.targets = new Map();
    this.labels = this.world.fighters.map((fighter) =>
      this.text(13, css(TEAM_COLORS[fighter.team])).setOrigin(0.5, 1).setText(this.names.get(fighter.id) ?? '').setVisible(false),
    );
    const mine = this.world.fighters.find((fighter) => fighter.id === me);
    this.aim = mine?.aim ?? 0;
    this.lastHp = mine?.hp ?? 0;
    this.hurt = 0;
    this.world3d?.cast(this.world, me, mine?.weapon ?? this.weapon);
    this.world3d?.show(true);
    this.acc = this.sendIn = 0;
    this.phase = 'playing';
    for (const text of [this.score, this.info, this.health, this.pauseKey]) text?.setVisible(true);
    this.hint?.setVisible(!this.touch).setText(t('showdown.controls'));
    playSfx('hero');
    reportPlay('squad-showdown');
    this.layout();
  }

  /** Forward is where this player looks: the keys and the left thumb walk that way and sideways to it. */
  private readInput(): Input {
    const down = (i: number): number => (this.keys[i]?.isDown ? 1 : 0);
    const stick = this.moveStick;
    const ahead = stick ? -stick.dy / 44 : Math.max(down(2), down(6)) - down(7);
    const right = stick ? stick.dx / 44 : down(1) - down(0);
    const aim = this.aim + (down(5) - down(4)) * KEY_TURN * TICK;
    // Kept between minus and plus half a turn, however long the player spins.
    this.aim = Math.atan2(Math.sin(aim), Math.cos(aim));
    const input: Input = {
      x: Math.cos(this.aim) * ahead - Math.sin(this.aim) * right,
      y: Math.sin(this.aim) * ahead + Math.cos(this.aim) * right,
      aim: this.aim,
      fire: this.firing || this.look?.fire === true || down(8) === 1,
      // The thumb runs by pushing the stick right out to its rim.
      sprint: stick ? Math.hypot(stick.dx, stick.dy) > 42 : down(3) === 1,
      jump: down(10) === 1 || this.jumpAsked,
      slide: this.slideAsked,
      toss: this.tossAsked,
    };
    this.jumpAsked = this.slideAsked = this.tossAsked = false;
    return input;
  }

  update(_time: number, delta: number): void {
    const world = this.world;
    if (!world) return;
    const dt = Math.min(delta, 100) / 1000;
    const me = world.fighters.find((fighter) => fighter.id === this.myId);
    // Practice stops for the pause menu; friends play on, and this player's fighter stands still.
    const stepping = this.phase === 'playing' || (this.phase === 'paused' && this.session !== null);
    if (stepping && me) {
      this.acc += dt;
      for (let steps = 0; this.acc >= TICK && steps < MAX_STEPS_PER_FRAME; steps++, this.acc -= TICK) {
        const inputs = new Map<string, Input>();
        if (this.phase === 'playing') inputs.set(me.id, this.readInput());
        for (const [id, bot] of this.bots) {
          const fighter = world.fighters.find((f) => f.id === id);
          if (fighter && fighter.hp > 0) inputs.set(id, botInput(world, fighter, bot, TICK, Math.random));
        }
        for (const event of stepWorld(world, TICK, inputs, this.owned, Math.random)) this.react(event, true);
      }
      if (this.acc >= TICK) this.acc = 0;
      for (const [id, target] of this.targets) {
        const fighter = world.fighters.find((f) => f.id === id);
        if (!fighter) continue;
        fighter.x += (target.x - fighter.x) * Math.min(1, dt * 14);
        fighter.y += (target.y - fighter.y) * Math.min(1, dt * 14);
      }
      this.sendIn -= dt;
      if (this.session && this.sendIn <= 0) {
        this.sendIn = SEND_EVERY;
        this.session.sendState(packState(me, this.round));
      }
      const winner = winnerOf(world);
      if (winner !== null) this.endMatch(winner === me.team);
    }
    for (const fx of this.fx) fx.age += dt;
    this.fx = this.fx.filter((fx) => fx.age < (fx.kind === 'boom' ? BOOM_TIME : FX_TIME));
    if (me) this.draw(world, me, dt);
  }

  /** How near and on which side this player hears something at (x, y). */
  private hears(x: number, y: number): { near: number; pan: number } {
    const me = this.world?.fighters.find((fighter) => fighter.id === this.myId);
    return heardFrom(me ?? { x, y }, this.aim, x, y);
  }

  /** `mine` is false for a shot another browser sent: it is shown, not sent on again. */
  private react(event: ShowdownEvent, mine: boolean): void {
    if (event.kind === 'fire') {
      const { fire } = event;
      if (mine) this.session?.sendFire(packFire(fire));
      if (fire.by === this.myId) this.world3d?.fired();
      if (fire.weapon === 'sword') this.fx.push({ kind: 'slash', x: fire.x, y: fire.y, r: WEAPONS.sword.range + BODY, a: fire.a, age: 0 });
      // Several miniguns at once would otherwise be one long buzz: the other weapons are always heard.
      if (fire.weapon === 'minigun') {
        if (this.time.now - this.lastShotSound < 60) return;
        this.lastShotSound = this.time.now;
      }
      const { near, pan } = this.hears(fire.x, fire.y);
      // A throw is an arm through the air, like the swing of a sword.
      playShot(fire.weapon in WEAPONS ? (fire.weapon as WeaponId) : 'sword', near, pan);
    } else if (event.kind === 'boom') {
      this.fx.push({ kind: 'boom', x: event.x, y: event.y, r: event.r, a: 0, age: 0 });
      this.world3d?.scorch(event.x, event.y, event.r);
      const { near, pan } = this.hears(event.x, event.y);
      playBoom(near, pan);
    } else if (event.kind === 'hit') {
      this.fx.push({ kind: 'hit', x: event.x, y: event.y, r: 16, a: 0, age: 0 });
    } else if (event.kind === 'out') {
      playSfx('alert');
      // The others learn of a knock-out at once, not at the next tenth of a second.
      this.sendIn = 0;
    }
  }

  /** Where the right thumb shoots from. */
  private fireSpot(): { x: number; y: number; r: number } {
    return { x: this.scale.width - 78, y: this.scale.height - 104, r: 42 };
  }

  /** The thumb's buttons for a jump and a slide, beside the fire button. */
  private jumpSpot(): { x: number; y: number; r: number } {
    return { x: this.scale.width - 172, y: this.scale.height - 70, r: 30 };
  }

  private slideSpot(): { x: number; y: number; r: number } {
    return { x: this.scale.width - 166, y: this.scale.height - 146, r: 26 };
  }

  private tossSpot(): { x: number; y: number; r: number } {
    return { x: this.scale.width - 148, y: this.scale.height - 218, r: 26 };
  }

  /** Where the right thumb puts the sniper's scope to the eye, and takes it away again. */
  private scopeSpot(): { x: number; y: number; r: number } {
    return { x: this.scale.width - 78, y: this.scale.height - 196, r: 28 };
  }

  /** The view through the scope: black all round a circle, a cross of hairs, and a red dot on the target. */
  private drawScope(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number): void {
    const { width: vw, height: vh } = this.scale;
    g.fillStyle(0x000000, 1);
    g.fillRect(0, 0, vw, y - r + 1).fillRect(0, y + r - 1, vw, vh - y - r + 1);
    g.fillRect(0, y - r, x - r + 1, r * 2).fillRect(x + r - 1, y - r, vw - x - r + 1, r * 2);
    // The four corners of the square that the circle sits in.
    for (let quarter = 0; quarter < 4; quarter++) {
      const from = (quarter * Math.PI) / 2;
      const points = [new Phaser.Math.Vector2(x + r * Math.SQRT2 * Math.cos(from + Math.PI / 4), y + r * Math.SQRT2 * Math.sin(from + Math.PI / 4))];
      for (let i = 0; i <= 12; i++) points.push(new Phaser.Math.Vector2(x + r * Math.cos(from + (i * Math.PI) / 24), y + r * Math.sin(from + (i * Math.PI) / 24)));
      g.fillPoints(points, true);
    }
    g.lineStyle(5, 0x000000, 1).strokeCircle(x, y, r);
    // Hairs that are thick at the rim and fine in the middle.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      g.lineStyle(5, 0x000000, 1).lineBetween(x + dx * r, y + dy * r, x + dx * r * 0.32, y + dy * r * 0.32);
      g.lineStyle(1.5, 0x000000, 1).lineBetween(x + dx * r * 0.32, y + dy * r * 0.32, x + dx * 9, y + dy * 9);
    }
    g.fillStyle(0xff1e1e, 1).fillCircle(x, y, 3);
  }

  private draw(world: World, me: Fighter, dt: number): void {
    const g = this.g;
    const world3d = this.world3d;
    if (!g || !world3d) return;
    const { width: vw, height: vh } = this.scale;
    this.sniper = me.weapon === 'sniper' && me.hp > 0;
    this.zoomed = this.sniper && this.phase === 'playing' && (this.scoped || this.keys[9]?.isDown === true);
    world3d.draw(world, me, this.aim, this.fx, dt, this.zoomed);
    g.clear();

    // Losing health flashes the whole view red.
    if (me.hp < this.lastHp) this.hurt = 0.35;
    this.lastHp = me.hp;
    this.hurt = Math.max(0, this.hurt - dt);
    if (this.hurt > 0) g.fillStyle(0xff2a3a, this.hurt).fillRect(0, 0, vw, vh);

    // A name and a health bar over everybody in sight.
    for (const [i, fighter] of world.fighters.entries()) {
      const label = this.labels[i];
      const seen = fighter !== me && fighter.hp > 0 && sees(world, me.x, me.y, fighter.x, fighter.y);
      const at = seen ? world3d.project(fighter.x, fighter.y, NAME_HEIGHT + fighter.z, vw, vh) : null;
      label?.setVisible(at !== null);
      if (!at) continue;
      label?.setPosition(at.x, at.y - 9);
      g.fillStyle(0x0b1225, 0.7).fillRect(at.x - 24, at.y - 7, 48, 6);
      g.fillStyle(TEAM_COLORS[fighter.team], 1).fillRect(at.x - 24, at.y - 7, (48 * fighter.hp) / fighter.maxHp, 6);
    }

    if (me.hp > 0) {
      const [x, y] = [vw / 2, vh / 2];
      if (this.zoomed) {
        this.drawScope(g, x, y, Math.min(vw, vh) * 0.44);
      } else {
        // A sniper aims with a fine black cross and a red dot; the others with a plain white cross.
        g.lineStyle(this.sniper ? 1.5 : 2, this.sniper ? 0x000000 : 0xffffff, 0.9);
        const [near, far] = this.sniper ? [7, 24] : [5, 13];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) g.lineBetween(x + dx * near, y + dy * near, x + dx * far, y + dy * far);
        if (this.sniper) g.fillStyle(0xff1e1e, 1).fillCircle(x, y, 2.5);
      }
      // A ring that closes as the weapon reloads.
      if (me.cooldown > 0.25) {
        const done = 1 - me.cooldown / WEAPONS[me.weapon].cooldown;
        g.lineStyle(3, 0xffe28a, 0.9).beginPath();
        g.arc(x, y, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * done).strokePath();
      }
    }
    const bar = Math.min(260, vw * 0.5);
    g.fillStyle(0x0b1225, 0.7).fillRoundedRect(vw / 2 - bar / 2, vh - 54, bar, 14, 5);
    if (me.hp > 0) g.fillStyle(me.safe > 0 ? 0xffe28a : 0x6dff8f, 1).fillRoundedRect(vw / 2 - bar / 2, vh - 54, (bar * me.hp) / me.maxHp, 14, 5);
    this.health?.setText(`${WEAPON_ICONS[me.weapon]} ${Math.ceil(me.hp)}   ${SIDE_ICONS[me.side]} ×${me.sides}`);

    // The map from above, small, in the corner: walls, everybody still standing, and which way this player looks.
    // Not in the backrooms: nobody has a map of those.
    if (MAPS[world.map].radar) {
      const k = Math.min(150, vw * 0.3) / ARENA.w;
      const [mx, my] = [12, 54];
      g.fillStyle(0x0b1225, 0.55).fillRect(mx, my, ARENA.w * k, ARENA.h * k);
      g.fillStyle(0xc9d6e2, 0.8);
      for (const wall of MAPS[world.map].walls) g.fillRect(mx + wall.x * k, my + wall.y * k, wall.w * k, wall.h * k);
      for (const fighter of world.fighters) {
        if (fighter.hp <= 0) continue;
        g.fillStyle(fighter === me ? 0xffffff : TEAM_COLORS[fighter.team], 1).fillCircle(mx + fighter.x * k, my + fighter.y * k, fighter === me ? 4 : 3);
      }
      g.lineStyle(2, 0xffffff, 1).lineBetween(mx + me.x * k, my + me.y * k, mx + (me.x + Math.cos(this.aim) * 90) * k, my + (me.y + Math.sin(this.aim) * 90) * k);
    }

    if (this.touch && this.phase === 'playing') {
      const spot = this.fireSpot();
      g.fillStyle(0xff6b76, this.look?.fire ? 0.75 : 0.4).fillCircle(spot.x, spot.y, spot.r);
      g.lineStyle(3, 0xffffff, 0.6).strokeCircle(spot.x, spot.y, spot.r);
      if (this.sniper) {
        // The scope button: a small ring with a cross in it.
        const scope = this.scopeSpot();
        g.fillStyle(0x0b1225, this.scoped ? 0.85 : 0.5).fillCircle(scope.x, scope.y, scope.r);
        g.lineStyle(3, 0xffffff, 0.7).strokeCircle(scope.x, scope.y, scope.r);
        g.lineBetween(scope.x - 14, scope.y, scope.x + 14, scope.y).lineBetween(scope.x, scope.y - 14, scope.x, scope.y + 14);
        g.fillStyle(0xff1e1e, 1).fillCircle(scope.x, scope.y, 3);
      }
      // Jump: an arrow up. Slide: an arrow down and along.
      const [jump, slide, toss] = [this.jumpSpot(), this.slideSpot(), this.tossSpot()];
      // Throw: a ball, while there is one left.
      g.fillStyle(0xffb04a, me.sides > 0 ? 0.9 : 0.25).fillCircle(toss.x, toss.y, 9);
      for (const spot of [jump, slide, toss]) {
        g.fillStyle(0x0b1225, 0.5).fillCircle(spot.x, spot.y, spot.r);
        g.lineStyle(3, 0xffffff, 0.6).strokeCircle(spot.x, spot.y, spot.r);
      }
      g.fillStyle(0xffffff, 0.85).fillTriangle(jump.x, jump.y - 14, jump.x - 13, jump.y + 8, jump.x + 13, jump.y + 8);
      g.lineStyle(4, 0xffffff, 0.85).lineBetween(slide.x - 12, slide.y - 8, slide.x, slide.y + 6).lineBetween(slide.x, slide.y + 6, slide.x + 13, slide.y + 6);
      const stick = this.moveStick;
      if (stick) {
        g.lineStyle(3, 0xffffff, 0.35).strokeCircle(stick.ox, stick.oy, 44);
        g.fillStyle(0xffffff, 0.35).fillCircle(stick.ox + stick.dx, stick.oy + stick.dy, 20);
      }
    }

    const blue = scoreOf(world, 0);
    const red = scoreOf(world, 1);
    this.score?.setText(`🔵 ${blue} – ${red} 🔴\n${t('showdown.goal', { n: KILLS_TO_WIN })}`).setFontSize(vw < 500 ? 15 : 20);
    this.info?.setText(me.hp <= 0 && this.phase !== 'over' ? t('showdown.out', { n: Math.ceil(me.respawn) }) : '');
  }

  private endMatch(won: boolean): void {
    this.phase = 'over';
    this.letGo();
    this.input.mouse?.releasePointerLock();
    playEndFanfare(won);
    const session = this.session;
    const host = session !== null && this.room?.host === session.uid;
    this.openPanel({
      pill: session ? (this.room?.mode ?? '') : this.mode,
      title: t(won ? 'showdown.won' : 'showdown.lost'),
      copy: session && !host ? t('showdown.lobby.waitHost') : undefined,
      buttons: session
        ? [
            ...(host ? [{ label: t('showdown.toRoom'), primary: true, onClick: () => session.setMeta({ state: 'lobby' }) }] : []),
            { label: t('lobby.leave'), onClick: () => this.leaveRoom() },
          ]
        : [
            { label: t('showdown.again'), primary: true, onClick: () => this.startPractice() },
            { label: t('showdown.change'), onClick: () => this.showMenu() },
          ],
    });
  }

  private pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.letGo();
    this.input.mouse?.releasePointerLock();
    this.openPanel({
      pill: t('run.pause.pill'),
      title: t('hub.showdown.title'),
      copy: t('showdown.how', { n: KILLS_TO_WIN }),
      note: this.session ? t('showdown.noPause') : undefined,
      buttons: [
        { label: t('run.pause.resume'), primary: true, onClick: () => this.resume() },
        this.session ? { label: t('lobby.leave'), onClick: () => this.leaveRoom() } : { label: t('showdown.change'), onClick: () => this.showMenu() },
      ],
    });
  }

  private resume(): void {
    if (this.phase !== 'paused') return;
    this.closePanel();
    this.phase = 'playing';
    this.acc = 0;
    this.lockMouse();
  }

  /** Lets the mouse turn the view without a button held. The arrow keys still turn where a browser refuses. */
  private lockMouse(): void {
    if (this.touch || this.input.mouse?.locked) return;
    Promise.resolve(this.game.canvas.requestPointerLock?.()).catch(() => undefined);
  }

  /** Esc gives the mouse back to the browser, which does not pass the key on. */
  private onLockChange(_event: Event, locked: boolean): void {
    if (!locked) this.pause();
    else if (this.phase !== 'playing') this.input.mouse?.releasePointerLock();
  }

  // ---------------------------------------------------------------- keys, mouse and thumbs

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.phase === 'menu' && !this.panel) {
      const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      const turn = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
      if (step) this.pick(WEAPON_IDS[(WEAPON_IDS.indexOf(this.weapon) + step + WEAPON_IDS.length) % WEAPON_IDS.length]!);
      else if (turn) {
        this.map = MAP_IDS[(MAP_IDS.indexOf(this.map) + turn + MAP_IDS.length) % MAP_IDS.length]!;
        this.buildMenu();
      } else if (event.key === 'Enter') this.startPractice();
    } else if (event.key === 'Escape') {
      if (this.phase === 'playing') this.pause();
      else this.resume();
    }
  };

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void => {
    this.touch = pointer.wasTouch;
    // A press on a real button (the "← Games" pill, pause, a panel key) is that button's.
    if (this.phase !== 'playing' || over.length > 0) return;
    const scope = this.scopeSpot();
    const near = (spot: { x: number; y: number; r: number }): boolean => Math.hypot(pointer.x - spot.x, pointer.y - spot.y) < spot.r * 1.25;
    if (!pointer.wasTouch) {
      if (pointer.button === 2) this.scoped = true;
      else this.firing = true;
      this.lockMouse();
    } else if (this.sniper && Math.hypot(pointer.x - scope.x, pointer.y - scope.y) < scope.r * 1.4) {
      this.scoped = !this.scoped;
    } else if (near(this.jumpSpot())) {
      this.jumpAsked = true;
    } else if (near(this.slideSpot())) {
      this.slideAsked = true;
    } else if (near(this.tossSpot())) {
      this.tossAsked = true;
    } else if (pointer.x < this.scale.width / 2) {
      // The left thumb walks; the right one looks round, and shoots from the fire button.
      this.moveStick ??= { id: pointer.id, ox: pointer.x, oy: pointer.y, dx: 0, dy: 0 };
    } else if (!this.look) {
      const spot = this.fireSpot();
      this.look = { id: pointer.id, x: pointer.x, fire: Math.hypot(pointer.x - spot.x, pointer.y - spot.y) < spot.r * 1.3 };
    }
  };

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (this.phase !== 'playing') return;
    const { moveStick: stick, look } = this;
    // Through the scope everything is closer, so the view turns more slowly.
    const slow = this.zoomed ? 0.3 : 1;
    if (this.input.mouse?.locked) {
      this.aim += pointer.movementX * MOUSE_TURN * slow;
    } else if (look?.id === pointer.id) {
      this.aim += (pointer.x - look.x) * THUMB_TURN * slow;
      look.x = pointer.x;
    } else if (stick?.id === pointer.id) {
      const dx = pointer.x - stick.ox;
      const dy = pointer.y - stick.oy;
      const far = Math.max(1, Math.hypot(dx, dy) / 44);
      stick.dx = dx / far;
      stick.dy = dy / far;
    }
  };

  private readonly onPointerUp = (pointer: Phaser.Input.Pointer): void => {
    if (this.moveStick?.id === pointer.id) this.moveStick = null;
    if (this.look?.id === pointer.id) this.look = null;
    if (pointer.wasTouch) return;
    if (pointer.button === 2) this.scoped = false;
    else this.firing = false;
  };

  private openPanel(spec: GamePanelSpec): void {
    this.closePanel();
    this.panel = new GamePanel(this, spec);
  }

  private closePanel(): void {
    this.panel?.destroy();
    this.panel = null;
  }

  private onShutdown = (): void => {
    this.run += 1;
    this.scale.off('resize', this.layout, this);
    this.input.off('pointerdown', this.onPointerDown, this);
    this.input.off('pointermove', this.onPointerMove, this);
    this.input.off('pointerup', this.onPointerUp, this);
    this.input.off('pointerupoutside', this.onPointerUp, this);
    this.input.keyboard?.off('keydown', this.onKeyDown, this);
    this.input.manager.events.off('pointerlockchange', this.onLockChange, this);
    this.input.mouse?.releasePointerLock();
    this.unbindBlur?.();
    this.unbindBlur = null;
    this.closePanel();
    this.session?.leave();
    this.session = null;
    this.room = null;
    this.lobby?.close();
    this.lobby = null;
    this.world = null;
    this.world3d?.dispose();
    this.world3d = null;
    this.menu = null;
    this.g = null;
    this.score = this.info = this.health = this.hint = this.pauseKey = null;
    this.labels = [];
    this.keys = [];
    this.fx = [];
    this.letGo();
  };
}
