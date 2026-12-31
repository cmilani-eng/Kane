/**
 * Horror Hub — the Phaser scene: the four-story menu with its pictures, the age check, the words
 * and scare meter over the 3D view, the controls, and pausing. The rules are in horrorRules.ts
 * (plain data, tested), the 3D view in horrorWorld.ts and the sound in horrorAudio.ts. The last
 * story is not over when it says so: then comes the chase in horrorChase.ts.
 *
 * The age check asks and trusts the answer. Nothing about the player is stored or sent.
 *
 * Called by: ./index.ts (registry)
 */
import Phaser from 'phaser';
import { isReduceMotion } from '../../database/motionPrefs';
import { t } from '../../i18n';
import { stopAmbientBgm } from '../../presentation/audio/bgm';
import { playEndFanfare, playSfx } from '../../presentation/audio/sfx';
import { bindClearKeysOnBlur } from '../../presentation/input/clearKeysOnBlur';
import { createBackPill, GamePanel, type GamePanelSpec } from '../../presentation/ui/gamePanel';
import { HUB_FONT, HUB_GOLD, HUB_INK } from '../../presentation/ui/hubCardArt';
import { reportPlay } from '../../scoreboard/scoreboard';
import { jump, moveLane } from '../on-the-run/runRules';
import { paint, paintSign, SYMBOLS } from './horrorArt';
import { HorrorAudio } from './horrorAudio';
import { along, createChase, CUT, DOOR_IN, hasMirror, inScene, mirrorAt, skipScene, stepChase, type Chase } from './horrorChase';
import {
  atComputer,
  atWork,
  bearing,
  canCrouch,
  canRun,
  CAUGHT,
  closetInReach,
  createGame,
  distance,
  doorOpen,
  hidden,
  itemsLeft,
  jobs,
  lightsOut,
  look,
  lunge,
  MAX_SCARE,
  goingHome,
  nextTarget,
  NOISES,
  onTheClock,
  seemsFine,
  SONG,
  STORIES,
  stepGame,
  workTime,
  type Game,
  type Noise,
  type Story,
  type StoryId,
} from './horrorRules';
import { HorrorWorld } from './horrorWorld';

/** Files in public/covers, each a view of its own story. */
const PICTURES: Record<StoryId, string> = {
  static: 'horror-static-man',
  inside: 'horror-hes-inside',
  watching: 'horror-hes-watching',
  unknown: 'horror-unknown',
};
const VIGNETTE_KEY = 'horror-vignette';
const signKey = (sign: number): string => `horror-sign-${sign}`;
/** The keys of the computer in the locked room, six to a row, and how far apart they are. */
const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '⌫'] as const;
const KEY_GAP = 50;
/** With this much of the clock left, in s, it ticks louder. */
const TICKS_LOUD = 20;
/** Radians for each pixel of mouse or thumb, and for each second on the arrow keys. */
const MOUSE_TURN = 0.0024;
const THUMB_TURN = 0.0062;
const KEY_TURN = 2.1;
const STICK_R = 56;
/** The buttons for the right thumb. */
const PAD_R = 36;
/** The chase: how long they have you before the panel opens. */
const CAUGHT_TIME = 1.9;
const MESSAGE_MS = 4200;
/** The chase: a drag this long, in px, is a swipe, as in On the Run. */
const SWIPE_PX = 26;
/** Narrower than this, the words over the view go one under another. */
const NARROW = 700;
const SCARE_COLORS = [0x5ee08a, 0xffd23f, 0xff8a3c, 0xff4646];

const tileKey = (id: StoryId): string => `horror-tile-${id}`;

export class HorrorHubScene extends Phaser.Scene {
  private world: HorrorWorld | null = null;
  private audio: HorrorAudio | null = null;
  private panel: GamePanel | null = null;
  /** The game under way, or behind the menu an empty building to look round. */
  private run: Game = createGame(STORIES[0]!);
  private phase: 'menu' | 'playing' | 'chase' | 'paused' | 'caught' | 'over' = 'menu';
  /** What comes after the last story, while it is going on and behind its last panel. */
  private chase: Chase | null = null;
  /** Seconds of play, for everything that moves. It stops while paused. */
  private clock = 0;
  private caughtFor = 0;
  private halfView = 0.8;

  private hud: Phaser.GameObjects.Container | null = null;
  private goal!: Phaser.GameObjects.Text;
  private meterLabel!: Phaser.GameObjects.Text;
  private message!: Phaser.GameObjects.Text;
  /** The big red words at the top: he is inside, or the clock. */
  private banner!: Phaser.GameObjects.Text;
  private work!: Phaser.GameObjects.Text;
  private marks!: Phaser.GameObjects.Graphics;
  private vignette!: Phaser.GameObjects.Image;
  private messageUntil = 0;
  private arrowY = 80;
  /** The locked room: the notes found so far, by sign, and the computer's own places, each a sign with its number. */
  private notes: { sign: Phaser.GameObjects.Image; digit: Phaser.GameObjects.Text }[] = [];
  private slots: { sign: Phaser.GameObjects.Image; digit: Phaser.GameObjects.Text }[] = [];
  private padKeys: Phaser.GameObjects.Text[] = [];
  private padHint!: Phaser.GameObjects.Text;
  /** What has been typed and not yet handed to the rules. */
  private digits: number[] = [];
  private lastTick = 0;
  private noise!: Phaser.GameObjects.Text;
  private noiseLabel!: Phaser.GameObjects.Text;
  private shownNoise: Noise | null = null;
  /** Run and crouch, for a touch screen: a tap turns one on, and another turns it off. */
  private pads: { name: 'run' | 'crouch' | 'hide'; label: Phaser.GameObjects.Text }[] = [];
  private running = false;
  /** Also what the C key turns on and off. */
  private crouching = false;
  /** The button for closets has been pressed, and the rules have not been told yet. */
  private using = false;

  private keys: Partial<Record<string, Phaser.Input.Keyboard.Key>> = {};
  private unbindBlur: (() => void) | null = null;
  /** The walking thumb: where it went down and how far it has moved, as -1..1. */
  private stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  /** The pointer that is turning the view by dragging, and where it was. */
  private drag: { id: number; x: number; y: number } | null = null;
  /** The chase: where the finger under way went down. */
  private swipe: { id: number; x: number; y: number } | null = null;

  constructor() {
    super('HorrorHub');
  }

  preload(): void {
    // If a picture fails to load, its card is drawn without it.
    for (const file of Object.values(PICTURES)) {
      if (!this.textures.exists(file)) this.load.image(file, `${import.meta.env.BASE_URL}covers/${file}.webp`);
    }
  }

  create(): void {
    this.clock = 0;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);
    createBackPill(this, `← ${t('hub.title')}`, () => this.leave());
    try {
      this.world = new HorrorWorld(this.game.canvas.parentElement ?? document.body);
    } catch (error) {
      // Left to throw, it would freeze the whole site and not only this game.
      console.error('Horror Hub could not start WebGL:', error);
      this.openPanel({
        pill: t('horror.pill'),
        title: t('hub.horror.title'),
        copy: t('hub.loadError'),
        buttons: [{ label: `← ${t('hub.title')}`, onClick: () => this.leave() }],
      });
      return;
    }
    this.audio = new HorrorAudio();
    for (const story of STORIES) this.paintTile(story);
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

  private openPanel(spec: GamePanelSpec): void {
    this.panel?.destroy();
    this.panel = new GamePanel(this, spec);
  }

  /** A story's picture with its name, its age and its scare level as a meter. */
  private paintTile(story: Story): void {
    const key = tileKey(story.id);
    if (this.textures.exists(key)) this.textures.remove(key);
    const file = PICTURES[story.id];
    this.textures.addCanvas(
      key,
      paint(480, 270, (ctx) => {
        ctx.fillStyle = '#12101a';
        ctx.fillRect(0, 0, 480, 270);
        if (this.textures.exists(file)) ctx.drawImage(this.textures.get(file).getSourceImage() as HTMLImageElement, 0, 0, 480, 270);
        const shade = ctx.createLinearGradient(0, 150, 0, 270);
        shade.addColorStop(0, 'rgba(0,0,0,0)');
        shade.addColorStop(1, 'rgba(0,0,0,0.85)');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 150, 480, 120);

        const color = `#${SCARE_COLORS[story.level - 1]!.toString(16).padStart(6, '0')}`;
        ctx.textBaseline = 'middle';
        ctx.font = `900 34px ${HUB_FONT}`;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(t(`horror.${story.id}.title`), 20, 214, 440);
        for (let i = 0; i < STORIES.length; i++) {
          ctx.fillStyle = i < story.level ? color : 'rgba(255,255,255,0.25)';
          ctx.fillRect(20 + i * 56, 240, 48, 12);
        }
        ctx.beginPath();
        ctx.arc(430, 50, 36, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.fillStyle = '#10131c';
        ctx.textAlign = 'center';
        ctx.font = `900 32px ${HUB_FONT}`;
        ctx.fillText(`${story.age}+`, 430, 52);
      }),
    );
  }

  private showMenu(): void {
    this.phase = 'menu';
    this.chase = null;
    this.audio?.stop();
    this.hud?.setVisible(false);
    this.run = createGame(STORIES[0]!);
    this.world?.show(this.run);
    this.openPanel({
      pill: t('horror.pill'),
      title: t('hub.horror.title'),
      copy: t('horror.copy'),
      tiles: STORIES.map((story) => ({
        texture: tileKey(story.id),
        label: t(`horror.level.${story.id}`),
        onClick: () => this.showStory(story),
      })),
      buttons: [],
    });
  }

  /** Keys 1 to 4 open a story, for players without a mouse or a touch screen. In the locked room they type the code. */
  private readonly onNumber = (event: KeyboardEvent): void => {
    if (this.phase === 'playing') {
      if (/^\d$/.test(event.key)) this.press(Number(event.key));
      else if (event.key === 'Backspace') this.press(-1);
      return;
    }
    const story = STORIES[Number(event.key) - 1];
    if (this.phase === 'menu' && story) this.showStory(story);
  };

  private controls(story: Story): string {
    const more = canCrouch(story) ? t('horror.controls.crouch') : canRun(story) ? t('horror.controls.run') : '';
    return `${t('horror.controls')} ${more}`.trim();
  }

  /** The story, what to do, and the age check. */
  private showStory(story: Story): void {
    playSfx('ui');
    this.openPanel({
      pill: `${t(`horror.level.${story.id}`)} · ${t('horror.age', { age: story.age })}`,
      title: t(`horror.${story.id}.title`),
      copy: t(`horror.${story.id}.story`),
      chain: t(`horror.${story.id}.goal`, { n: story.items }),
      result: t(story.id === 'unknown' ? 'horror.fans' : `horror.${story.id}.who`),
      note: this.controls(story),
      buttons: [
        { label: t('horror.start', { age: story.age }), onClick: () => this.play(story) },
        { label: t('horror.back'), onClick: () => this.showMenu() },
      ],
    });
  }

  private play(story: Story): void {
    this.panel?.destroy();
    this.panel = null;
    this.run = createGame(story);
    this.world?.show(this.run);
    this.phase = 'playing';
    this.chase = null;
    this.caughtFor = 0;
    this.crouching = false;
    this.digits = [];
    this.using = false;
    this.showHud();
    this.layout();
    this.letGo();
    stopAmbientBgm();
    this.audio?.start(story.id);
    this.say(t(`horror.${story.id}.first`));
    reportPlay('horror-hub');
    this.lockMouse();
  }

  /** Everything over the view, or only these. */
  private showHud(only?: Phaser.GameObjects.GameObject[]): void {
    this.hud?.setVisible(true);
    for (const one of (this.hud?.list ?? []) as Phaser.GameObjects.Text[]) one.setVisible(!only || only.includes(one));
  }

  /** The last story is not over when it says it is. `again` goes straight to the running. */
  private startChase(again = false): void {
    this.panel?.destroy();
    this.panel = null;
    this.phase = 'chase';
    this.caughtFor = 0;
    this.letGo();
    this.input.mouse?.releasePointerLock();
    this.showHud([this.vignette, this.marks, this.goal, this.meterLabel, this.message, this.work]);
    this.audio?.chase();
    const chase = (this.chase = createChase(again));
    if (again) return this.say(t('horror.chase.run'));
    playEndFanfare(true);
    this.say(`${t('horror.escaped')} ${t('horror.unknown.won')}`);
    this.world!.openCorridor().catch((error: unknown) => {
      // Without a corridor it really is over.
      console.warn('Horror Hub: the chase did not load', error);
      if (this.chase !== chase) return;
      this.chase = null;
      this.finish();
    });
  }

  private readonly pause = (): void => {
    if (this.phase !== 'playing' && (this.phase !== 'chase' || this.chase?.outcome !== 'running')) return;
    this.phase = 'paused';
    this.letGo();
    this.audio?.stop();
    this.input.mouse?.releasePointerLock();
    this.openPanel({
      pill: t(`horror.${this.run.story.id}.title`),
      title: t('horror.paused'),
      copy: this.chase ? t('horror.chase.run') : this.run.stage === 'locked' ? t('horror.watching.locked') : this.run.story.goal === 'rush' && this.run.stage === 'danger' ? t('horror.unknown.rush') : t(`horror.${this.run.story.id}.goal`, { n: this.run.story.items }),
      note: this.chase ? '' : this.controls(this.run.story),
      buttons: [
        { label: t('horror.continue'), onClick: () => this.unpause() },
        { label: t('horror.menu'), onClick: () => this.showMenu() },
      ],
    });
  };

  private unpause(): void {
    this.panel?.destroy();
    this.panel = null;
    if (this.chase) {
      this.phase = 'chase';
      this.audio?.chase();
      return;
    }
    this.phase = 'playing';
    this.audio?.start(this.run.story.id);
    // It goes on from the same word.
    const home = goingHome(this.run);
    if (home !== null) this.audio?.sing(home);
    this.lockMouse();
  }

  private finish(): void {
    const { story, outcome } = this.run;
    const { chase } = this;
    const won = chase ? chase.outcome === 'out' : outcome === 'won';
    this.phase = 'over';
    this.audio?.stop();
    this.hud?.setVisible(false);
    if (won) playEndFanfare(true);
    this.input.mouse?.releasePointerLock();
    this.openPanel({
      pill: t(`horror.${story.id}.title`),
      title: t(!won ? 'horror.caught' : this.run.story.night ? 'horror.survived' : 'horror.escaped'),
      copy: t(`horror.${chase ? 'chase' : story.id}.${won ? 'won' : 'lost'}`),
      buttons: [
        chase && !won ? { label: t('horror.chase.again'), onClick: () => this.startChase(true) } : { label: t('horror.again'), onClick: () => this.play(story) },
        { label: t('horror.menu'), onClick: () => this.showMenu() },
      ],
    });
  }

  // ---------------------------------------------------------------- words and meter

  private buildHud(): void {
    if (!this.textures.exists(VIGNETTE_KEY)) {
      this.textures.addCanvas(
        VIGNETTE_KEY,
        paint(256, 256, (ctx) => {
          const edge = ctx.createRadialGradient(128, 128, 60, 128, 128, 178);
          edge.addColorStop(0, 'rgba(60,0,0,0)');
          edge.addColorStop(1, 'rgba(40,0,0,0.95)');
          ctx.fillStyle = edge;
          ctx.fillRect(0, 0, 256, 256);
        }),
      );
    }
    const words = (size: number, color: string): Phaser.GameObjects.Text =>
      this.add
        .text(0, 0, '', { fontFamily: HUB_FONT, fontSize: `${size}px`, fontStyle: '800', color, stroke: '#05070c', strokeThickness: 5 })
        .setResolution(Math.min(window.devicePixelRatio || 1, 2));
    this.vignette = this.add.image(0, 0, VIGNETTE_KEY).setOrigin(0);
    this.marks = this.add.graphics();
    this.goal = words(16, HUB_INK);
    this.meterLabel = words(12, HUB_INK).setOrigin(1, 0).setText(t('horror.meter'));
    this.message = words(20, HUB_GOLD).setOrigin(0.5, 0).setAlign('center');
    this.banner = words(34, '#ff3b30').setOrigin(0.5, 0).setAlign('center').setStroke('#140000', 8);
    this.work = words(17, HUB_INK).setOrigin(0.5, 1);
    this.noise = words(18, HUB_INK).setOrigin(1, 0);
    this.noiseLabel = words(12, HUB_INK).setOrigin(1, 0).setText(t('horror.noise'));
    this.shownNoise = null;
    this.pads = (['run', 'crouch', 'hide'] as const).map((name) => ({ name, label: words(12, HUB_INK).setOrigin(0.5).setText(t(`horror.pad.${name}`)) }));
    const pads = this.pads.map(({ label }) => label);
    for (const sign of SYMBOLS.keys()) if (!this.textures.exists(signKey(sign))) this.textures.addCanvas(signKey(sign), paintSign(sign));
    const signed = (size: number): typeof this.notes => SYMBOLS.map((_, i) => ({ sign: this.add.image(0, 0, signKey(i)).setDisplaySize(size, size), digit: words(size * 0.86, HUB_INK).setOrigin(0.5) }));
    this.notes = signed(26);
    this.slots = signed(30);
    this.padKeys = KEYPAD.map((key) => words(22, HUB_INK).setOrigin(0.5).setText(key));
    this.padHint = words(14, HUB_GOLD).setOrigin(0.5, 1).setAlign('center').setText(t('horror.keypad'));
    const typing = [...[...this.notes, ...this.slots].flatMap(({ sign, digit }) => [sign, digit]), ...this.padKeys, this.padHint];
    this.hud = this.add
      .container(0, 0, [this.vignette, this.marks, this.goal, this.meterLabel, this.message, this.banner, this.work, this.noise, this.noiseLabel, ...pads, ...typing])
      .setDepth(20);
  }

  private readonly layout = (): void => {
    const { width, height } = this.scale;
    if (width < 1 || height < 1 || !this.world) return;
    this.halfView = this.world.resize(width, height);
    this.vignette.setDisplaySize(width, height);
    this.goal.setPosition(16, 54);
    this.meterLabel.setPosition(width - 16, 34);
    const narrow = width < NARROW;
    this.banner.setPosition(width / 2, narrow ? 108 : 8).setFontSize(narrow ? 28 : 38);
    this.arrowY = narrow ? 166 : 80;
    this.noiseLabel.setPosition(width - 16, 72);
    this.noise.setPosition(width - 16, 86);
    this.pads.forEach(({ label }, i) => label.setPosition(width - (i === 2 ? 150 : 58), height - 70 - (i % 2) * 88));
    // Under the arrow, clear of the thumbs.
    this.message.setPosition(width / 2, this.arrowY + 32).setWordWrapWidth(Math.min(680, width - 40));
    this.work.setPosition(width / 2, height * 0.7);
    this.notes.forEach(({ sign, digit }, i) => {
      sign.setPosition(30 + i * 62, 94);
      digit.setPosition(56 + i * 62, 94);
    });
    // Above the thumbs, or on a phone on its side between them.
    const top = narrow ? height * 0.5 : height - 178;
    this.slots.forEach(({ sign, digit }, i) => {
      sign.setPosition(width / 2 + (i - 1.5) * 74 - 17, top);
      digit.setPosition(width / 2 + (i - 1.5) * 74 + 17, top);
    });
    this.padHint.setPosition(width / 2, top - 26).setWordWrapWidth(width - 40);
    this.padKeys.forEach((key, i) => key.setPosition(width / 2 + ((i % 6) - 2.5) * KEY_GAP, top + 52 + Math.floor(i / 6) * KEY_GAP));
  };

  private press(digit: number): void {
    if (!atComputer(this.run)) return;
    this.digits.push(digit);
    playSfx('ui');
  }

  private say(words: string): void {
    this.message.setText(words);
    this.messageUntil = this.clock + MESSAGE_MS / 1000;
  }

  private drawHud(): void {
    const { run, marks } = this;
    const { width, height } = this.scale;
    const scare = run.scare / MAX_SCARE;
    const total = jobs(run).length;
    const rushing = run.story.goal === 'rush' && !seemsFine(run);
    this.goal.setText(!total ? '' : t(run.story.goal === 'rush' && !rushing ? 'horror.unknown.easy' : `horror.${run.story.id}.found`, { n: run.fright && !rushing && run.stage === 'danger' ? total : total - itemsLeft(run), total }));
    if (run.story.night) {
      // Midnight to six, five minutes at a time.
      const minutes = Math.min(355, Math.floor((run.night / run.story.night) * 72) * 5);
      const hour = Math.floor(minutes / 60);
      this.goal.setText(`${t('horror.inside.clock', { h12: hour || 12, h24: hour, m: String(minutes % 60).padStart(2, '0') })}\n${this.goal.text}`.trim());
    }
    const left = Math.max(0, Math.ceil(run.timer));
    const locked = run.stage === 'locked';
    if (rushing || locked) this.banner.setText(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    else this.banner.setText(run.story.goal === 'chores' && run.stage === 'danger' ? t(run.him.memory > 0 || run.him.opens ? 'horror.inside.saw' : 'horror.inside.banner') : '');
    // Before the panic there is nothing to count, and once he has you nothing else matters.
    const caught = this.phase === 'caught';
    if (locked) this.goal.setText(t('horror.watching.code'));
    if (caught) this.goal.setText('');
    if (caught) this.banner.setText('');
    this.banner.setAlpha(isReduceMotion() ? 1 : 0.8 + 0.2 * Math.sin(this.clock * 4));
    this.message.setAlpha(Phaser.Math.Clamp((this.messageUntil - this.clock) * 2, 0, 1));
    // Nothing red on the glass and nothing to read: only him, and the dark.
    this.vignette.setAlpha(caught ? 0 : 0.25 + scare * 0.75);
    this.meterLabel.setVisible(!caught);

    marks.clear();
    const { barX, barW } = caught ? { barX: 0, barW: 0 } : this.drawMeter(scare);

    const heard = !caught && canCrouch(run.story);
    this.noise.setVisible(heard);
    this.noiseLabel.setVisible(heard);
    if (heard) {
      const level = NOISES.indexOf(run.noise);
      const wide = (barW - 12) / NOISES.length;
      NOISES.forEach((_, i) => {
        marks.fillStyle(0x05070c, 0.7).fillRoundedRect(barX + i * (wide + 4) - 2, 54, wide + 4, 14, 5);
        marks.fillStyle(i <= level ? SCARE_COLORS[level]! : 0xffffff, i <= level ? 1 : 0.15).fillRoundedRect(barX + i * (wide + 4), 56, wide, 10, 4);
      });
      if (this.shownNoise !== run.noise) {
        this.shownNoise = run.noise;
        this.noise.setText(t(`horror.noise.${run.noise}`)).setColor(`#${SCARE_COLORS[level]!.toString(16).padStart(6, '0')}`);
      }
    }

    const job = caught ? null : atWork(run);
    this.work.setText(job ? t(rushing ? 'horror.chore.machine' : locked ? 'horror.chore.search' : `horror.chore.${job.kind as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`) : '');
    if (job) {
      const [x, y] = [width / 2 - 90, height * 0.7 + 8];
      marks.fillStyle(0x05070c, 0.7).fillRoundedRect(x - 3, y - 3, 186, 18, 9);
      marks.fillStyle(0xffd23f, 1).fillRoundedRect(x, y, Math.max(12, (180 * job.work) / workTime(run)), 12, 6);
    }
    const out = !caught && hidden(run);
    if (!job && !this.usesTouch() && (out || (!caught && closetInReach(run)))) this.work.setText(t(out ? 'horror.closet.out' : 'horror.closet.in'));
    this.drawCode(locked && !caught, !caught && atComputer(run));

    const target = caught || (run.fright && lightsOut(run)) ? null : nextTarget(run);
    if (target) {
      // Straight at it, through walls, so finding the way is still up to the player.
      const turn = bearing(run.player, target);
      const [cx, cy, sin, cos] = [width / 2, this.arrowY, Math.sin(turn), Math.cos(turn)];
      const at = (x: number, y: number): [number, number] => [cx + x * cos - y * sin, cy + x * sin + y * cos];
      marks.fillStyle(0x05070c, 0.55).fillCircle(cx, cy, 21);
      marks.fillStyle(doorOpen(run) ? 0x5ee08a : run.stage === 'danger' ? 0x8fd0ff : 0xffd23f, 1).fillTriangle(...at(0, -15), ...at(10, 11), ...at(-10, 11));
    }
    for (const { name, label } of this.pads) {
      label.setVisible(!caught && this.hasPad(name));
      if (!label.visible) continue;
      const on = name === 'run' ? this.running : name === 'crouch' ? this.crouching : true;
      if (name === 'hide') label.setText(t(out ? 'horror.pad.out' : 'horror.pad.hide'));
      marks.fillStyle(on ? 0xffd23f : 0x05070c, on ? 0.75 : 0.45).fillCircle(label.x, label.y, PAD_R);
      marks.lineStyle(3, 0xffffff, on ? 0.9 : 0.35).strokeCircle(label.x, label.y, PAD_R);
    }
    if (this.stick) {
      marks.lineStyle(3, 0xffffff, 0.35).strokeCircle(this.stick.x, this.stick.y, STICK_R);
      marks.fillStyle(0xffffff, 0.4).fillCircle(this.stick.x + this.stick.dx * STICK_R, this.stick.y + this.stick.dy * STICK_R, 24);
    } else if (this.usesTouch()) {
      marks.lineStyle(3, 0xffffff, 0.18).strokeCircle(88, height - 96, STICK_R);
    }
  }

  /** The chase: how far the door is, the mirror's frame, and a meter that says how near they are. */
  private drawChase(chase: Chase): void {
    const { marks } = this;
    const { width, height } = this.scale;
    const talking = inScene(chase);
    const { x, y, w, h } = mirrorAt(width, height);
    this.goal.setText(talking ? '' : t('horror.chase.left', { n: Math.ceil(DOOR_IN - along(chase)) }));
    // On a tall screen the way ahead is just under the mirror, and the floor behind you is free.
    this.message.setPosition(width / 2, !talking && height > width ? height - 110 : y + h + 14).setAlpha(Phaser.Math.Clamp((this.messageUntil - this.clock) * 2, 0, 1));
    this.work.setText(talking && this.canSkip(chase) ? t('run.cut.skip') : '').setPosition(width / 2, height - 24);
    this.meterLabel.setVisible(!talking);
    marks.clear();
    const scare = 1 - chase.run.lives / 4;
    this.vignette.setAlpha(talking ? 0 : scare * 0.6);
    if (!talking) this.drawMeter(scare);
    if (!hasMirror(chase)) return;
    marks.lineStyle(7, 0x14100c, 1).strokeRoundedRect(x - 2, y - 2, w + 4, h + 4, 8);
    marks.lineStyle(2, 0x8a7030, 1).strokeRoundedRect(x - 6, y - 6, w + 12, h + 12, 11);
  }

  /** The scene can be left once there is something of it to see. */
  private canSkip(chase: Chase): boolean {
    return inScene(chase) && chase.time > CUT.light + 0.25;
  }

  /** The scare meter, this full, 0..1. Returns where its bar starts and how wide it is. */
  private drawMeter(scare: number): { barX: number; barW: number } {
    const { marks } = this;
    const { width } = this.scale;
    const barW = Math.min(200, width * 0.36);
    const barX = width - 16 - barW;
    marks.fillStyle(0x05070c, 0.7).fillRoundedRect(barX - 3, 13, barW + 6, 20, 10);
    const color = SCARE_COLORS[Math.min(SCARE_COLORS.length - 1, Math.floor(scare * SCARE_COLORS.length))]!;
    if (scare > 0.01) marks.fillStyle(color, 1).fillRoundedRect(barX, 16, Math.max(14, barW * scare), 14, 7);
    marks.lineStyle(2, 0xffffff, 0.55).strokeRoundedRect(barX - 3, 13, barW + 6, 20, 10);
    return { barX, barW };
  }

  /** The notes found so far, and at the computer its keys. */
  private drawCode(inside: boolean, typing: boolean): void {
    const { run, marks } = this;
    const found = new Set(run.items.flatMap((item) => (item.got && item.when === 'locked' && item.note !== undefined ? [item.note] : [])));
    this.notes.forEach(({ sign, digit }, i) => {
      sign.setVisible(inside).setAlpha(found.has(i) ? 1 : 0.45);
      digit.setVisible(inside).setText(found.has(i) ? String(run.code[i]) : '?').setAlpha(found.has(i) ? 1 : 0.45);
    });
    for (const one of [...this.padKeys, this.padHint]) one.setVisible(typing);
    // A message lands in the same place on a phone held sideways, and matters more.
    this.padHint.setAlpha(1 - this.message.alpha);
    for (const { sign, digit } of this.slots) {
      sign.setVisible(typing);
      digit.setVisible(typing);
    }
    if (!typing) return;
    const { x, y } = this.slots[0]!.sign;
    marks.fillStyle(0x05070c, 0.72).fillRoundedRect(this.scale.width / 2 - 3 * KEY_GAP - 8, y - 24, 6 * KEY_GAP + 16, 52 + 2 * KEY_GAP + 6, 14);
    this.slots.forEach(({ sign, digit }, i) => {
      sign.setTexture(signKey(run.asked[i]!));
      digit.setText(run.typed[i] === undefined ? '' : String(run.typed[i]));
      marks.lineStyle(2, i === run.typed.length ? 0xffd23f : 0xffffff, i === run.typed.length ? 1 : 0.35).strokeRoundedRect(x + i * 74 + 18, y - 18, 32, 36, 6);
    });
    for (const key of this.padKeys) {
      marks.fillStyle(0xffffff, 0.13).fillRoundedRect(key.x - 22, key.y - 22, 44, 44, 9);
      marks.lineStyle(2, 0xffffff, 0.35).strokeRoundedRect(key.x - 22, key.y - 22, 44, 44, 9);
    }
  }

  // ---------------------------------------------------------------- controls

  private usesTouch(): boolean {
    return this.sys.game.device.input.touch && !this.input.mouse?.locked;
  }

  private hasPad(name: 'run' | 'crouch' | 'hide'): boolean {
    const { run } = this;
    if (!this.usesTouch()) return false;
    if (name === 'hide') return hidden(run) || !!closetInReach(run);
    return !hidden(run) && (name === 'run' ? canRun(run.story) : canCrouch(run.story));
  }

  private readonly use = (): void => void (this.using = this.phase === 'playing');

  private readonly crouch = (): void => {
    if (this.phase !== 'playing') return;
    this.crouching = !this.crouching;
    this.running = false;
  };

  private bindInput(): void {
    this.keys = (this.input.keyboard?.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SHIFT') ?? {}) as typeof this.keys;
    this.input.keyboard?.on('keydown-ESC', this.pause);
    this.input.keyboard?.on('keydown', this.onNumber);
    this.input.keyboard?.on('keydown', this.onChaseKey);
    this.input.keyboard?.on('keydown-C', this.crouch);
    this.input.keyboard?.on('keydown-E', this.use);
    this.input.on('pointerdown', this.onDown, this);
    this.input.on('pointermove', this.onMove, this);
    this.input.on('pointerup', this.onUp, this);
    this.input.on('pointerupoutside', this.onUp, this);
    this.input.manager.events.on('pointerlockchange', this.onLockChange, this);
    this.unbindBlur = bindClearKeysOnBlur(this.game, () => Object.values(this.keys), this.pause);
  }

  /** Lets the mouse turn the view without a button held. Dragging still works where a browser refuses. */
  private lockMouse(): void {
    if (this.input.activePointer.wasTouch || this.input.mouse?.locked) return;
    Promise.resolve(this.game.canvas.requestPointerLock?.()).catch(() => {
      if (this.phase === 'playing') this.say(t('horror.click'));
    });
  }

  /** Esc gives the mouse back to the browser, which does not pass the key on. */
  private onLockChange(_event: Event, locked: boolean): void {
    if (!locked) {
      // The chase lets go of the mouse on purpose.
      if (this.phase === 'playing') this.pause();
    } else if (this.phase !== 'playing') this.input.mouse?.releasePointerLock();
  }

  private letGo(): void {
    this.stick = null;
    this.drag = null;
    this.swipe = null;
    this.running = false;
  }

  /** The chase: to a side, or up. */
  private dodge(where: 'left' | 'right' | 'up'): void {
    const { chase } = this;
    if (this.phase !== 'chase' || !chase || inScene(chase)) return;
    if (where !== 'up') moveLane(chase.run, where === 'left' ? -1 : 1);
    else if (jump(chase.run)) playSfx('ui');
  }

  private readonly onChaseKey = (event: KeyboardEvent): void => {
    if (this.phase !== 'chase' || !this.chase || event.repeat || event.code === 'Escape') return;
    if (this.canSkip(this.chase)) return skipScene(this.chase);
    const where = ({ ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', Space: 'up' } as const)[event.code];
    if (!where) return;
    event.preventDefault();
    this.dodge(where);
  };

  private onDown(pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void {
    if (this.phase === 'chase' && this.chase && !over.length) {
      if (this.canSkip(this.chase)) skipScene(this.chase);
      else this.swipe ??= { id: pointer.id, x: pointer.x, y: pointer.y };
    }
    if (this.phase !== 'playing') return;
    const key = !this.input.mouse?.locked && atComputer(this.run) ? this.padKeys.findIndex(({ x, y }) => Math.abs(pointer.x - x) < KEY_GAP / 2 && Math.abs(pointer.y - y) < KEY_GAP / 2) : -1;
    if (key >= 0) {
      this.press(KEYPAD[key] === '⌫' ? -1 : Number(KEYPAD[key]));
      return;
    }
    const pad = pointer.wasTouch && this.pads.find(({ name, label }) => this.hasPad(name) && Math.hypot(pointer.x - label.x, pointer.y - label.y) < PAD_R + 6);
    if (pad) {
      if (pad.name === 'crouch') this.crouch();
      else if (pad.name === 'hide') this.use();
      else [this.running, this.crouching] = [!this.running, false];
      return;
    }
    if (!pointer.wasTouch) this.lockMouse();
    if (pointer.wasTouch && !this.stick && pointer.x < this.scale.width / 2) {
      this.stick = { id: pointer.id, x: pointer.x, y: pointer.y, dx: 0, dy: 0 };
    } else this.drag ??= { id: pointer.id, x: pointer.x, y: pointer.y };
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    if (this.swipe?.id === pointer.id) {
      const [dx, dy] = [pointer.x - this.swipe.x, pointer.y - this.swipe.y];
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
      this.swipe = null;
      if (Math.abs(dx) > Math.abs(dy)) this.dodge(dx < 0 ? 'left' : 'right');
      else if (dy < 0) this.dodge('up');
    }
    if (this.phase !== 'playing') return;
    if (this.input.mouse?.locked) {
      look(this.run, -pointer.movementX * MOUSE_TURN, -pointer.movementY * MOUSE_TURN);
    } else if (this.stick?.id === pointer.id) {
      const [dx, dy] = [(pointer.x - this.stick.x) / STICK_R, (pointer.y - this.stick.y) / STICK_R];
      const far = Math.max(1, Math.hypot(dx, dy));
      Object.assign(this.stick, { dx: dx / far, dy: dy / far });
    } else if (this.drag?.id === pointer.id) {
      look(this.run, -(pointer.x - this.drag.x) * THUMB_TURN, -(pointer.y - this.drag.y) * THUMB_TURN);
      Object.assign(this.drag, { x: pointer.x, y: pointer.y });
    }
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    if (this.swipe?.id === pointer.id) {
      // Only a tap: to the side of the screen it was on.
      this.swipe = null;
      this.dodge(pointer.x < this.scale.width / 2 ? 'left' : 'right');
    }
    if (this.stick?.id === pointer.id) this.stick = null;
    if (this.drag?.id === pointer.id) this.drag = null;
  }

  // ---------------------------------------------------------------- every frame

  override update(_time: number, delta: number): void {
    if (!this.world) return;
    const dt = Math.min(delta / 1000, 0.05);
    if (this.phase !== 'paused') this.clock += dt;
    if (this.phase === 'menu') look(this.run, dt * 0.12, 0);
    if (this.phase === 'playing') this.step(dt);
    if (this.phase === 'chase') this.stepChase(dt);
    if (this.chase) {
      this.world.renderChase(this.chase, this.clock, this.caughtFor, isReduceMotion());
      return;
    }
    if (this.phase === 'caught' && (this.caughtFor += dt) > CAUGHT[this.run.story.goal].end) this.finish();
    const caught = this.run.outcome === 'lost' ? this.caughtFor : null;
    this.world.render(this.run, this.clock, caught, isReduceMotion());
  }

  private stepChase(dt: number): void {
    const { audio, chase } = this;
    if (!chase) return;
    if (chase.outcome === 'caught' && (this.caughtFor += dt) > CAUGHT_TIME) return this.finish();
    // It stays dark for as long as the corridor takes to load.
    const waits = !this.world!.hasCorridor && chase.time + dt >= CUT.light;
    if (waits) this.messageUntil = this.clock + 1.2;
    for (const event of waits ? [] : stepChase(chase, dt)) {
      switch (event) {
        case 'whisper':
          audio?.slam();
          audio?.whisper();
          this.say(t('horror.unknown.whisper'));
          break;
        case 'turn':
          audio?.shock(1);
          break;
        case 'charge':
          audio?.rumble(2);
          audio?.croak(0.6, 0.7, 1);
          audio?.giggle(-0.4, 0.5, 0.8, 0.5);
          break;
        case 'run':
          audio?.slam();
          this.say(t('horror.chase.run'));
          break;
        case 'hit':
          audio?.slam();
          if (chase.run.lives > 1) audio?.giggle(0.5, 0.5, 0.9);
          else audio?.croak(-0.5, 0.7, 1);
          this.say(t('horror.chase.hit'));
          break;
        case 'caught':
          this.messageUntil = 0;
          audio?.attack(0.3, 0.9);
          break;
        case 'out':
          this.finish();
          return;
      }
    }
    this.drawChase(chase);
    const well = chase.time < CUT.whisper;
    const running = !inScene(chase) && chase.outcome === 'running';
    audio?.update(dt, {
      scare: well ? 0 : 1 - chase.run.lives / 4,
      near: well ? 0 : Math.max(0, 1 - chase.behind / 12),
      side: Math.sin(this.clock * 0.8),
      walking: running,
      calm: well,
      noise: running ? 'loud' : 'silent',
      haunted: running,
      damp: false,
    });
  }

  private step(dt: number): void {
    const { run } = this;
    const held = (...names: string[]): number => (names.some((name) => this.keys[name]?.isDown) ? 1 : 0);
    look(run, (held('LEFT') - held('RIGHT')) * KEY_TURN * dt, 0);
    const events = stepGame(
      run,
      {
        ahead: held('W', 'UP') - held('S', 'DOWN') - (this.stick?.dy ?? 0),
        side: held('D') - held('A') + (this.stick?.dx ?? 0),
        run: this.running || held('SHIFT') > 0,
        crouch: this.crouching,
        halfView: this.halfView,
        digit: this.digits.shift(),
        use: this.using,
      },
      dt,
    );
    this.using = false;
    const { audio } = this;
    // In the dark you hear it breathe right beside you.
    const near = lightsOut(run) && run.stage !== 'calm' ? 0.9 : run.him.here ? Math.max(0, 1 - distance(run.player, run.him) / 12) : 0;
    const side = Math.sin(bearing(run.player, run.him));
    const party = run.story.goal === 'party';
    const second = Math.ceil(run.timer);
    if (party && onTheClock(run) && !doorOpen(run) && second !== this.lastTick) audio?.tick(second <= TICKS_LOUD, second % 2 === 0);
    this.lastTick = second;
    // The words of its lullaby, as it sings them.
    const home = goingHome(run);
    const now = (at: number): boolean => home !== null && home >= at && home - dt < at;
    const line = SONG.lines.findIndex(now);
    if (line >= 0) this.say(t(`horror.unknown.song${(line + 1) as 1 | 2 | 3 | 4}`));
    if (now(SONG.cut)) this.messageUntil = 0;
    for (const event of events) {
      switch (event) {
        case 'item':
          playSfx('deposit');
          if (run.stage === 'locked') this.say(t('horror.watching.note'));
          break;
        case 'hid':
          audio?.creak();
          this.running = this.crouching = false;
          this.say(t('horror.inside.hidden'));
          break;
        case 'out':
          audio?.creak();
          this.messageUntil = 0;
          break;
        case 'opens':
          audio?.shock(1);
          audio?.croak(side, 0.6, 1);
          this.say(t('horror.inside.opens'));
          break;
        case 'locked':
          audio?.slam();
          this.say(t('horror.watching.locked'));
          break;
        case 'empty':
          audio?.giggle(side, 0.4, 0.7);
          this.say(t('horror.watching.empty'));
          break;
        case 'denied':
          audio?.giggle(0, 0.45, 1.05);
          this.say(t('horror.watching.denied'));
          break;
        case 'knock':
          audio?.knock(side);
          break;
        case 'home':
          playSfx('ability');
          this.say(t('horror.unknown.home'));
          audio?.sing(0);
          break;
        case 'omen':
          if (run.fright?.kind === 'fine') {
            playSfx('ability');
            this.say(t('horror.unknown.fine'));
          } else if (run.fright?.kind === 'dark') {
            audio?.slam();
            if (party) for (const [i, from] of [-1, 1].entries()) audio?.giggle(from, 0.22, 0.85 - i * 0.2, 0.5 + i * 0.9);
            else audio?.behindYou();
          } else if (run.fright?.kind === 'stare') {
            this.messageUntil = 0;
            audio?.windDown();
          } else if (run.fright?.kind === 'gone') {
            audio?.hush(1.4);
            audio?.giggle(-side, 0.2, 0.62, 1.5);
            this.say(t('horror.watching.gone'));
          } else if (!party) audio?.rumble(1.8);
          break;
        case 'boo':
          // Nobody says a word until it is over.
          this.messageUntil = 0;
          audio?.hush(1);
          if (run.fright?.kind === 'blink' || run.fright?.kind === 'burst') audio?.slam();
          break;
        case 'lunge':
          audio?.attack(0, lunge(run)!.hold);
          break;
        case 'trap':
          this.say(t('horror.unknown.trap'));
          break;
        case 'wrong':
          playSfx('build');
          this.say(t('horror.wrong'));
          break;
        case 'door':
          playSfx('ability');
          this.say(t('horror.doorOpen'));
          break;
        case 'danger':
          audio?.slam();
          if (run.story.goal === 'chores') {
            audio?.shatter();
            this.say(t('horror.inside.dark'));
          }
          if (run.story.goal === 'party') this.say(t('horror.watching.panic'));
          if (run.story.goal === 'rush') {
            this.world?.castChase();
            audio?.rumble(1);
            this.say(t('horror.unknown.rush'));
          }
          break;
        case 'calm':
          playSfx('ui');
          this.say(t('horror.inside.gone'));
          break;
        case 'guest':
          audio?.gust(side, 0.3, 0.4);
          break;
        case 'yours':
          audio?.shock(1);
          audio?.giggle(side, 0.4, 0.66, 0.4);
          this.say(t('horror.rule.chaser'));
          break;
        case 'whisper':
          audio?.whisper();
          this.say(t('horror.unknown.whisper'));
          break;
        case 'sleep':
          audio?.whisper(true);
          this.say(t('horror.unknown.sleep'));
          break;
        case 'spotted':
          audio?.shock(0.9);
          audio?.croak(side, 0.7, 1);
          // He sees you in the same moment he whispers: the whisper stays.
          if (!events.includes('whisper')) this.say(t('horror.spotted'));
          break;
        case 'heard':
          audio?.shock(0.4);
          this.say(t('horror.heard'));
          break;
        case 'seen':
          audio?.shock(near);
          break;
        case 'appear':
          audio?.gust(side, 0.3, 0.9);
          break;
        case 'won':
          if (run.story.goal === 'rush') this.startChase();
          else this.finish();
          break;
        case 'lost':
          this.phase = 'caught';
          this.letGo();
          this.messageUntil = 0;
          audio?.caught(run.story.id);
      }
    }
    if (this.hud?.visible) this.drawHud();
    if (this.phase !== 'playing') return;
    audio?.update(dt, {
      scare: run.scare / MAX_SCARE,
      near,
      side,
      walking: run.him.walking,
      calm: seemsFine(run),
      noise: canCrouch(run.story) ? run.noise : 'silent',
      haunted: run.story.goal === 'chores' && run.stage === 'danger',
      damp: run.story.goal === 'rush' && !seemsFine(run),
    });
  }

  private onShutdown(): void {
    this.phase = 'menu';
    this.scale.off('resize', this.layout, this);
    this.input.manager.events.off('pointerlockchange', this.onLockChange, this);
    this.input.mouse?.releasePointerLock();
    this.unbindBlur?.();
    this.unbindBlur = null;
    this.panel?.destroy();
    this.panel = null;
    this.audio?.dispose();
    this.audio = null;
    this.world?.dispose();
    this.world = null;
    this.hud = null;
    this.letGo();
  }
}
