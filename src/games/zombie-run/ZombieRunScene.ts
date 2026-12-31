/**
 * Zombie Run — the Phaser scene. The rules are in zombieRules.ts (plain data, tested), the kinds
 * of zombie in zombieKinds.ts, the waves in zombieWaves.ts, the picture in zombieArt.ts and
 * zombieIndexArt.ts (a 2D canvas shown here as a texture) and saved progress in zombieStore.ts.
 * The menu, pause and game-over boxes are the shared game panels. This file wires them together:
 * the pointer and keys, a fixed 60 Hz step so the game plays the same on any screen, sounds, and
 * moving between the menu, a run, the practice range and the Zombie Index.
 *
 * Called by: src/games/zombie-run/index.ts (registry)
 */
import Phaser from 'phaser';
import { t, type MessageKey } from '../../i18n';
import { playSfx, type SfxKey } from '../../presentation/audio/sfx';
import { GamePanel, type GamePanelSpec, createBackPill } from '../../presentation/ui/gamePanel';
import { reportPlay } from '../../scoreboard/scoreboard';
import { MAP_IDS, drawFrame, type MapId, type ZombieLabels } from './zombieArt';
import { PAUSE_BUTTON, RELOAD_BUTTON, VIEW_H, VIEW_W, WEAPON_BUTTON, inRect } from './zombieField';
import { INDEX_BACK, drawIndex, indexKindAt, indexKindsOf, indexTabAt, indexTabOf, type IndexLabels } from './zombieIndexArt';
import { KIND_IDS, type KindId } from './zombieKinds';
import {
  POWER_IDS,
  WEAPON_IDS,
  accuracy,
  createRun,
  reload,
  shoot,
  stepRun,
  switchWeapon,
  type FxLabel,
  type Mode,
  type PowerId,
  type Run,
  type RunEvent,
  type WeaponId,
} from './zombieRules';
import { bankRun, emptyProgress, loadProgress, meetKinds, saveProgress, type Progress } from './zombieStore';

const COVER_KEY = 'zombie-run-cover';
const FRAME_KEY = 'zombie-run-frame';
/** Room above the game for the "← Games" pill. */
const TOP_BAR = 52;
/** Below this many CSS pixels of height the bar above the game is given up, if the pill fits beside it. */
const SHORT_SCREEN = 520;
/** Width the "← Games" pill and the invite key need at the left edge. */
const PILL_ROOM = 140;
const TICK = 1 / 60;
/** After a long stall (a background tab), catch up at most this many steps instead of spiralling. */
const MAX_STEPS_PER_FRAME = 6;
/** How much wider every mark is for a fingertip, in picture units. */
const TOUCH_SLOP = 14;
/**
 * After the fence falls, how long the game-over box ignores its keys: the player is still
 * clicking at zombies, and one of those clicks would otherwise land on "Play again".
 */
const OVER_LOCK_MS = 700;
const PAGE_COLOR = 0x0b1225;

const KIND_KEYS = Object.fromEntries(KIND_IDS.map((id) => [id, `zombie.kind.${id}`])) as Record<KindId, MessageKey>;
const ABOUT_KEYS = Object.fromEntries(KIND_IDS.map((id) => [id, `zombie.about.${id}`])) as Record<KindId, MessageKey>;
const POWER_KEYS = Object.fromEntries(POWER_IDS.map((id) => [id, `zombie.power.${id}`])) as Record<PowerId, MessageKey>;
const WEAPON_KEYS = Object.fromEntries(WEAPON_IDS.map((id) => [id, `zombie.weapon.${id}`])) as Record<WeaponId, MessageKey>;
const FX_KEYS: Record<FxLabel, MessageKey> = {
  head: 'zombie.fx.head',
  bullseye: 'zombie.fx.bullseye',
  miss: 'zombie.fx.miss',
  clank: 'zombie.fx.clank',
  heal: 'zombie.fx.heal',
  through: 'zombie.fx.through',
  special: 'zombie.fx.special',
};

/** The one sound a shot makes besides the bang: the most telling thing that came of it. */
const SHOT_SOUNDS: readonly (readonly [RunEvent, SfxKey])[] = [
  ['power', 'ability'],
  ['head', 'hero'],
  ['pop', 'deposit'],
  ['clank', 'build'],
  ['hit', 'select'],
];
const STEP_SOUNDS: Partial<Record<RunEvent, SfxKey>> = {
  reloaded: 'ui',
  bite: 'alert',
  wave: 'train',
  clear: 'victory',
  over: 'defeat',
};

type Phase = 'menu' | 'index' | 'playing' | 'paused' | 'over';

const dprOf = (): number => Math.min(window.devicePixelRatio || 1, 2);
const mapOf = <K extends string>(keys: Record<K, MessageKey>): Record<K, string> =>
  Object.fromEntries(Object.entries<MessageKey>(keys).map(([id, key]) => [id, t(key)])) as Record<K, string>;

export class ZombieRunScene extends Phaser.Scene {
  private phase: Phase = 'menu';
  private progress: Progress = emptyProgress();
  private run: Run | null = null;
  /** True once the run under way has been added to the saved progress. */
  private banked = true;
  /** Where the next run is fought. Kept for as long as the game stays open. */
  private map: MapId = 'graveyard';
  /** Time not yet spent on fixed steps, in seconds. */
  private acc = 0;

  private canvas: HTMLCanvasElement | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private frameTexture: Phaser.Textures.CanvasTexture | null = null;
  private frameImage: Phaser.GameObjects.Image | null = null;
  private frameSerial = 0;
  /** Canvas pixels per picture unit: the picture is drawn at the size it is shown, so it stays sharp. */
  private res = 1;
  private cover: Phaser.GameObjects.Image | null = null;
  private panel: GamePanel | null = null;
  private stage = { x: 0, y: 0, w: VIEW_W, h: VIEW_H };

  /** Where the pointer is on the picture; null until it has been over the game. */
  private aim: { x: number; y: number } | null = null;
  /** True when the pointer last seen was a mouse: it gets the scope, a finger does not. */
  private mouseAim = false;
  private labels: ZombieLabels | null = null;
  private indexLabels: IndexLabels | null = null;
  private indexKind: KindId = KIND_IDS[0];
  private indexTime = 0;
  /** Where "Back" on the index leads: the menu, or the game-over box it was opened from. */
  private indexFrom: 'menu' | 'over' = 'menu';
  /** Kinds this run added to the index, for the game-over box. */
  private metThisRun: KindId[] = [];
  private newBest = false;
  /** When the game-over box opened (`performance.now()`): see `OVER_LOCK_MS`. */
  private overAt = 0;

  constructor() {
    super('ZombieRun');
  }

  preload(): void {
    // The cover is a nicety: if it fails to load, the menu simply shows the plain page colour.
    if (!this.textures.exists(COVER_KEY)) {
      this.load.svg(COVER_KEY, `${import.meta.env.BASE_URL}covers/zombie-run.svg`, { width: 1290, height: 774 });
    }
  }

  create(): void {
    this.cameras.main.setBackgroundColor(PAGE_COLOR);
    this.progress = loadProgress();
    this.phase = 'menu';
    this.run = null;
    this.banked = true;
    this.acc = 0;
    this.aim = null;
    this.buildLabels();

    this.frameImage = this.add.image(0, 0, '__DEFAULT').setDepth(1).setVisible(false);
    if (this.textures.exists(COVER_KEY)) this.cover = this.add.image(0, 0, COVER_KEY).setDepth(0);
    createBackPill(this, `← ${t('hub.title')}`, () => this.scene.start('GamePicker'));

    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.keyboard?.on('keydown', this.onKeyDown, this);
    this.scale.on('resize', this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    this.layout();
    this.showMenu();
  }

  private buildLabels(): void {
    const kind = mapOf(KIND_KEYS);
    this.labels = {
      kind,
      power: mapOf(POWER_KEYS),
      weapon: mapOf(WEAPON_KEYS),
      fx: mapOf(FX_KEYS),
      score: t('zombie.hud.score'),
      fence: t('zombie.hud.fence'),
      reload: t('zombie.hud.reload'),
      reloading: t('zombie.hud.reloading'),
      practice: t('zombie.hud.practice'),
      wave: (n) => t('zombie.hud.wave', { n }),
      zombiesLeft: (n) => t('zombie.hud.left', { n }),
      newKind: (name) => t('zombie.hud.newKind', { name }),
      cleared: (bonus) => t('zombie.hud.cleared', { bonus }),
      hits: (hits, shots, percent) => t('zombie.hud.hits', { hits, shots, percent }),
      streak: (now, best) => t('zombie.hud.streak', { now, best }),
    };
    this.indexLabels = {
      title: t('zombie.index.title'),
      back: t('zombie.index.back'),
      unknown: t('zombie.index.unknown'),
      unknownHint: t('zombie.index.unknownHint'),
      special: t('zombie.index.special'),
      specialChance: t('zombie.index.specialChance'),
      specialHint: t('zombie.index.specialHint'),
      klass: { tricky: t('zombie.class.tricky'), tough: t('zombie.class.tough'), weird: t('zombie.class.weird') },
      tabs: { normal: t('zombie.index.tab.normal'), boss: t('zombie.index.tab.boss'), special: t('zombie.index.tab.special') },
      health: t('zombie.index.health'),
      speed: t('zombie.index.speed'),
      bite: t('zombie.index.bite'),
      kind,
      about: mapOf(ABOUT_KEYS),
      found: (found, total) => t('zombie.index.found', { found, total }),
      wave: (n) => t('zombie.index.wave', { n }),
      firstWave: (n) => t('zombie.index.firstWave', { n }),
      points: (n) => t('zombie.index.points', { n }),
      popped: (n) => t('zombie.index.popped', { n }),
    };
  }

  // ---------------------------------------------------------------- stage

  /** A canvas of `res` pixels per picture unit, shown by the stage image. Replaces the one before. */
  private buildCanvas(res: number): void {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(VIEW_W * res);
    canvas.height = Math.round(VIEW_H * res);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is not available');
    const old = this.frameTexture?.key;
    const key = `${FRAME_KEY}-${++this.frameSerial}`;
    this.frameTexture = this.textures.addCanvas(key, canvas);
    this.frameImage?.setTexture(key);
    if (old && this.textures.exists(old)) this.textures.remove(old);
    this.canvas = canvas;
    this.ctx2d = ctx;
    this.res = res;
  }

  private readonly layout = (): void => {
    const { width: vw, height: vh } = this.scale;
    if (vw < 1 || vh < 1 || !this.frameImage) return;
    // A phone on its side has no height to spare for a bar above the game. If the picture at
    // full height leaves room beside it for the "← Games" pill, it takes the whole height and
    // keeps to the right of the pill.
    const fullScale = Math.min(vw / VIEW_W, (vh - 8) / VIEW_H);
    const beside = vh < SHORT_SCREEN && vw - VIEW_W * fullScale >= PILL_ROOM;
    const top = beside ? 4 : TOP_BAR;
    const availH = Math.max(1, vh - top - (beside ? 4 : 8));
    const scale = Math.min(vw / VIEW_W, availH / VIEW_H);
    const w = VIEW_W * scale;
    const h = VIEW_H * scale;
    const cx = beside ? Math.max(vw / 2, PILL_ROOM + w / 2) : vw / 2;
    const cy = top + availH / 2;
    this.stage = { x: cx - w / 2, y: cy - h / 2, w, h };

    // Never more pixels than the screen shows (and at most twice the picture), in quarter steps
    // so dragging a window edge does not rebuild the canvas on every pixel.
    const res = Math.min(2, Math.max(1, Math.ceil(((w * dprOf()) / VIEW_W) * 4) / 4));
    if (!this.canvas || res !== this.res) this.buildCanvas(res);
    this.frameImage.setPosition(cx, cy).setDisplaySize(w, h);

    if (this.cover) {
      const k = Math.max(vw / this.cover.width, vh / this.cover.height);
      this.cover.setPosition(vw / 2, vh / 2).setScale(k);
    }
    this.paint();
  };

  private setStageVisible(on: boolean): void {
    this.frameImage?.setVisible(on);
    this.cover?.setVisible(!on);
  }

  /** Hide the arrow while the scope stands in for it. */
  private syncCursor(): void {
    this.input.setDefaultCursor(this.phase === 'playing' && this.mouseAim ? 'none' : 'default');
  }

  private paint(): void {
    const ctx = this.ctx2d;
    if (!ctx || !this.frameTexture) return;
    ctx.setTransform(this.res, 0, 0, this.res, 0, 0);
    if (this.phase === 'index') {
      if (!this.indexLabels) return;
      drawIndex(ctx, {
        labels: this.indexLabels,
        found: this.progress.seen,
        popped: this.progress.popped,
        selected: this.indexKind,
        time: this.indexTime,
      });
    } else if (this.run && this.labels) {
      const aiming = this.phase === 'playing' && this.mouseAim && this.aim !== null;
      drawFrame(ctx, this.run, { labels: this.labels, aim: aiming ? this.aim : null, scope: true, map: this.map });
    } else {
      return;
    }
    this.frameTexture.refresh();
  }

  // ---------------------------------------------------------------- input

  /** A pointer's place on the picture, which may be outside it. */
  private toView(pointer: Phaser.Input.Pointer): { x: number; y: number } {
    return {
      x: ((pointer.x - this.stage.x) / this.stage.w) * VIEW_W,
      y: ((pointer.y - this.stage.y) / this.stage.h) * VIEW_H,
    };
  }

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    const at = this.toView(pointer);
    const inside = at.x >= 0 && at.x <= VIEW_W && at.y >= 0 && at.y <= VIEW_H;
    this.mouseAim = !pointer.wasTouch && inside;
    this.aim = inside ? at : null;
    this.syncCursor();
  };

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void => {
    // A press on a button (the "← Games" pill, a panel key) is that button's, not a shot.
    if (over.length > 0) return;
    const at = this.toView(pointer);
    if (this.phase === 'index') {
      if (inRect(INDEX_BACK, at.x, at.y)) this.leaveIndex();
      else {
        const open = indexTabOf(this.indexKind);
        const tab = indexTabAt(at.x, at.y);
        // The other tab opens on its first zombie; the open one keeps the zombie picked.
        if (tab) this.pickIndexKind(tab === open ? null : indexKindsOf(tab)[0]);
        else this.pickIndexKind(indexKindAt(at.x, at.y, open));
      }
      return;
    }
    const run = this.run;
    if (this.phase !== 'playing' || !run) return;
    if (inRect(PAUSE_BUTTON, at.x, at.y)) return this.pause();
    if (inRect(RELOAD_BUTTON, at.x, at.y) || pointer.rightButtonDown()) return this.playEvents(reload(run), true);
    if (inRect(WEAPON_BUTTON, at.x, at.y)) {
      return this.playEvents(switchWeapon(run, WEAPON_IDS[(WEAPON_IDS.indexOf(run.weapon) + 1) % WEAPON_IDS.length]), true);
    }
    if (at.x < 0 || at.x > VIEW_W || at.y < 0 || at.y > VIEW_H) return;
    this.aim = at;
    this.mouseAim = !pointer.wasTouch;
    this.fire(at.x, at.y, pointer.wasTouch ? TOUCH_SLOP : 0);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (this.phase === 'playing') this.pause();
      else if (this.phase === 'paused') this.resume();
      else if (this.phase === 'index') this.leaveIndex();
      return;
    }
    if (this.phase === 'index') {
      const step = event.code === 'ArrowRight' ? 1 : event.code === 'ArrowLeft' ? -1 : 0;
      if (step !== 0) {
        const at = KIND_IDS.indexOf(this.indexKind);
        this.pickIndexKind(KIND_IDS[(at + step + KIND_IDS.length) % KIND_IDS.length]);
      }
      return;
    }
    const run = this.run;
    if (this.phase !== 'playing' || !run) return;
    // The number keys: the weapons, in order.
    const picked = event.code.startsWith('Digit') ? WEAPON_IDS[Number(event.code.slice(5)) - 1] : undefined;
    if (picked) {
      this.playEvents(switchWeapon(run, picked), true);
    } else if (event.code === 'KeyR') {
      this.playEvents(reload(run), true);
    } else if (event.code === 'Space' && this.aim) {
      event.preventDefault();
      this.fire(this.aim.x, this.aim.y, 0);
    }
  };

  private fire(x: number, y: number, slop: number): void {
    if (!this.run) return;
    const events = shoot(this.run, x, y, Math.random, slop);
    if (events.includes('shot')) {
      playSfx('attack');
      const sound = SHOT_SOUNDS.find(([event]) => events.includes(event));
      if (sound) playSfx(sound[1]);
    } else {
      this.playEvents(events, true);
    }
  }

  /** `byHand`: the player asked for the reload, so it is worth a sound. */
  private playEvents(events: readonly RunEvent[], byHand = false): void {
    for (const event of events) {
      const sound = event === 'reload' && byHand ? 'train' : STEP_SOUNDS[event];
      if (sound) playSfx(sound);
    }
  }

  // ---------------------------------------------------------------- a run

  private startRun(mode: Mode): void {
    this.closePanel();
    this.run = createRun(mode, Math.random, this.progress.seen);
    this.banked = false;
    this.metThisRun = [];
    this.newBest = false;
    this.phase = 'playing';
    this.acc = 0;
    if (mode === 'waves') reportPlay('zombie-run');
    this.setStageVisible(true);
    this.syncCursor();
    this.paint();
  }

  update(_time: number, delta: number): void {
    if (this.phase === 'index') {
      this.indexTime += Math.min(delta, 100) / 1000;
      this.paint();
      return;
    }
    const run = this.run;
    if (this.phase !== 'playing' || !run) return;

    // Fixed 1/60 s steps, as many as the elapsed time asks for, so a 144 Hz screen is not 2.4x faster.
    this.acc += Math.min(delta, 100) / 1000;
    let done = 0;
    while (this.acc >= TICK && done < MAX_STEPS_PER_FRAME) {
      this.acc -= TICK;
      done++;
      this.playEvents(stepRun(run, TICK, Math.random));
      if (run.over) break;
    }
    if (done === MAX_STEPS_PER_FRAME) this.acc = 0;

    this.noteNewKinds(run);
    this.paint();
    if (run.over) this.endRun(run);
  }

  /** A kind met for the first time goes into the index at once, so leaving mid-run keeps it. */
  private noteNewKinds(run: Run): void {
    if (run.mode !== 'waves') return;
    const next = meetKinds(this.progress, run.seen);
    if (next === this.progress) return;
    for (const kind of next.seen) {
      if (!this.progress.seen.includes(kind)) this.metThisRun.push(kind);
    }
    this.progress = next;
    saveProgress(next);
  }

  /** Add the run to the saved progress, once, however it ends. */
  private bank(): void {
    const run = this.run;
    if (!run || this.banked) return;
    this.banked = true;
    this.newBest = run.mode === 'waves' && run.score > 0 && run.score > this.progress.bestScore;
    this.progress = bankRun(this.progress, {
      mode: run.mode,
      wave: run.wave,
      score: run.score,
      seen: run.seen,
      popped: run.popped,
      bestStreak: run.bestStreak,
    });
    saveProgress(this.progress);
  }

  private endRun(run: Run): void {
    this.bank();
    this.phase = 'over';
    this.overAt = performance.now();
    this.syncCursor();
    // Once more without the scope: the arrow is back, and it would freeze where the last shot went.
    this.paint();
    this.openPanel(this.overSpec(run));
  }

  private overSpec(run: Run): GamePanelSpec {
    const popped = Object.values(run.popped).reduce((sum, n) => sum + (n ?? 0), 0);
    const names = this.metThisRun.map((kind) => t(KIND_KEYS[kind])).join(', ');
    return {
      pill: t('zombie.over.pill'),
      title: t('zombie.over.title'),
      copy: t('zombie.over.stats', { wave: run.wave, score: run.score, popped, percent: accuracy(run) }),
      chain: names ? t('zombie.over.met', { names }) : undefined,
      result: this.newBest ? t('zombie.over.newBest') : this.bestLine(),
      buttons: [
        { label: t('zombie.over.again'), primary: true, onClick: () => this.whenOverSettled(() => this.startRun('waves')) },
        { label: t('zombie.index'), onClick: () => this.whenOverSettled(() => this.showIndex('over')) },
        { label: t('zombie.pause.menu'), onClick: () => this.whenOverSettled(() => this.showMenu()) },
      ],
    };
  }

  /** Run what a game-over key does, unless the box opened a moment ago (a click meant for a zombie). */
  private whenOverSettled(action: () => void): void {
    if (performance.now() - this.overAt < OVER_LOCK_MS) return;
    action();
  }

  private pause(): void {
    const run = this.run;
    if (this.phase !== 'playing' || !run) return;
    this.phase = 'paused';
    this.syncCursor();
    this.paint();
    const practice = run.mode === 'practice';
    this.openPanel({
      pill: t('zombie.pause.pill'),
      title: practice ? t('zombie.practice') : t('zombie.hud.wave', { n: run.wave }),
      copy: t('zombie.pause.stats', { score: run.score, hits: run.hits, shots: run.shots, percent: accuracy(run) }),
      note: practice ? t('zombie.practice.note') : t('zombie.controls'),
      buttons: [
        { label: t('zombie.pause.resume'), primary: true, onClick: () => this.resume() },
        { label: t('zombie.pause.restart'), onClick: () => this.restart(run.mode) },
        { label: t('zombie.pause.menu'), onClick: () => this.showMenu() },
      ],
    });
  }

  private resume(): void {
    if (this.phase !== 'paused') return;
    this.closePanel();
    this.phase = 'playing';
    this.acc = 0;
    this.syncCursor();
  }

  private restart(mode: Mode): void {
    this.bank();
    this.startRun(mode);
  }

  // ---------------------------------------------------------------- panels

  private openPanel(spec: GamePanelSpec): void {
    this.closePanel();
    this.panel = new GamePanel(this, spec);
  }

  private closePanel(): void {
    this.panel?.destroy();
    this.panel = null;
  }

  private bestLine(): string {
    const { bestWave, bestScore } = this.progress;
    return bestWave > 0 ? t('zombie.best', { wave: bestWave, score: bestScore }) : t('zombie.noBest');
  }

  private showMenu(): void {
    this.bank();
    this.phase = 'menu';
    this.run = null;
    this.setStageVisible(false);
    this.syncCursor();
    this.openPanel({
      pill: t('zombie.pill'),
      title: 'Zombie Run',
      copy: t('zombie.copy'),
      chain: t('zombie.found', { found: this.progress.seen.length, total: KIND_IDS.length }),
      result: this.bestLine(),
      note: t('zombie.controls'),
      buttons: [
        { label: t('zombie.play'), primary: true, onClick: () => this.startRun('waves') },
        { label: t('zombie.practice'), onClick: () => this.startRun('practice') },
        {
          label: t('zombie.map', { name: t(`zombie.map.${this.map}`) }),
          onClick: () => {
            this.map = MAP_IDS[(MAP_IDS.indexOf(this.map) + 1) % MAP_IDS.length];
            this.showMenu();
          },
        },
        { label: t('zombie.index'), onClick: () => this.showIndex('menu') },
      ],
    });
  }

  // ---------------------------------------------------------------- the Zombie Index

  private showIndex(from: 'menu' | 'over'): void {
    this.closePanel();
    this.indexFrom = from;
    // Open on the newest zombie the player has met: that is the page they came to read.
    this.indexKind = this.progress.seen[this.progress.seen.length - 1] ?? KIND_IDS[0];
    this.indexTime = 0;
    this.phase = 'index';
    this.setStageVisible(true);
    this.syncCursor();
    this.paint();
  }

  private pickIndexKind(kind: KindId | null): void {
    if (!kind || kind === this.indexKind) return;
    this.indexKind = kind;
    playSfx('ui');
  }

  private leaveIndex(): void {
    playSfx('ui');
    if (this.indexFrom === 'over' && this.run) {
      this.phase = 'over';
      this.overAt = 0;
      this.paint();
      this.openPanel(this.overSpec(this.run));
    } else {
      this.showMenu();
    }
  }

  // ---------------------------------------------------------------- teardown

  private onShutdown = (): void => {
    // Leaving by "← Games" in the middle of a run still keeps what it earned.
    this.bank();
    this.input.setDefaultCursor('default');
    this.scale.off('resize', this.layout, this);
    this.input.off('pointerdown', this.onPointerDown, this);
    this.input.off('pointermove', this.onPointerMove, this);
    this.input.keyboard?.off('keydown', this.onKeyDown, this);
    this.closePanel();
    const key = this.frameTexture?.key;
    if (key && this.textures.exists(key)) this.textures.remove(key);
    this.frameTexture = null;
    this.frameImage = null;
    this.canvas = null;
    this.ctx2d = null;
    this.cover = null;
    this.run = null;
    this.aim = null;
    this.labels = null;
    this.indexLabels = null;
  };
}
