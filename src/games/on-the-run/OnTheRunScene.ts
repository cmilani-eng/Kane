/**
 * On the Run — the Phaser scene of the three-lane runner. The rules are in runRules.ts (plain
 * data, tested) and the best scores in runStore.ts. This file draws the road with one Graphics
 * object each frame, reads the keys and swipes, steps the rules at a fixed 60 Hz and opens the
 * shared game panels for the menu, pause and game over. A run is a disco: runFunk.ts plays a funk
 * loop and the road, skyline and lights move to its beat. A short cutscene plays before a run
 * picked from the menu.
 *
 * Called by: src/games/on-the-run/index.ts (registry)
 */
import Phaser from 'phaser';
import { t, type MessageKey } from '../../i18n';
import { playSfx, type SfxKey } from '../../presentation/audio/sfx';
import { GamePanel, type GamePanelSpec, createBackPill } from '../../presentation/ui/gamePanel';
import { HUB_FONT } from '../../presentation/ui/hubCardArt';
import { reportPlay } from '../../scoreboard/scoreboard';
import {
  JUMP_TIME,
  MODES,
  MODE_IDS,
  SPAWN_Z,
  createRun,
  jump,
  moveLane,
  scoreOf,
  shownLane,
  stepRun,
  type Item,
  type ModeId,
  type Run,
  type RunEvent,
} from './runRules';
import { FunkBeat } from './runFunk';
import { loadBests, saveBests, type Bests } from './runStore';

const COVER_KEY = 'on-the-run-cover';
const TICK = 1 / 60;
/** After a long stall (a background tab), catch up at most this many steps instead of spiralling. */
const MAX_STEPS_PER_FRAME = 6;
/** A drag this long, in CSS pixels, is a swipe; anything shorter is a tap. */
const SWIPE_PX = 26;
/** How long the game-over box ignores its keys: the player is still tapping to dodge. */
const OVER_LOCK_MS = 700;
/** The cutscene before a run: seconds until the alarm goes off, and until the run starts. */
const CUT_ALARM = 1.5;
const CUT_TIME = 3.4;
const CUT_SKIP_AFTER = 0.25;
/** Metres from the eye to the runner: sets how fast things shrink with distance. */
const CAM = 22;
const PAGE_COLOR = 0x0b1225;
/** Beats a minute of the funk loop: the harder the getaway, the quicker the beat. */
const BPM: Record<ModeId, number> = { shop: 104, electronics: 114, jewels: 124 };
/** Building heights along the horizon, as shares of the tallest. */
const SKYLINE = [0.5, 0.8, 0.35, 0.65, 1, 0.45, 0.7, 0.3, 0.9, 0.55, 0.75, 0.4];

interface Theme {
  sky: number;
  far: number;
  side: number;
  road: number;
  line: number;
  crate: number;
  loot: number;
}

/** Shop: a street by day. Electronics: neon at dusk. Crown Jewels: a red carpet at night. */
const THEMES: Record<ModeId, Theme> = {
  shop: { sky: 0x7ec8f5, far: 0x5a8fb8, side: 0xb9c2c9, road: 0x4a5560, line: 0xf5f8ff, crate: 0xb07a3c, loot: 0xffd23f },
  electronics: { sky: 0x2b2a5a, far: 0x4b3f8f, side: 0x353a66, road: 0x1d2038, line: 0x5ff2ff, crate: 0x7a8bd6, loot: 0x5ff2ff },
  jewels: { sky: 0x1a0b2e, far: 0x3a2152, side: 0x2a1838, road: 0x7a1e2c, line: 0xffd76a, crate: 0xd8cdea, loot: 0x9ff4ff },
};

const MODE_KEYS: Record<ModeId, MessageKey> = {
  shop: 'run.mode.shop',
  electronics: 'run.mode.electronics',
  jewels: 'run.mode.jewels',
};

const SOUNDS: Record<RunEvent, SfxKey> = {
  loot: 'deposit',
  power: 'ability',
  shield: 'build',
  hit: 'alert',
  over: 'defeat',
};

const CUT_KEYS: Record<ModeId, MessageKey> = {
  shop: 'run.cut.shop',
  electronics: 'run.cut.electronics',
  jewels: 'run.cut.jewels',
};

type Phase = 'menu' | 'cutscene' | 'playing' | 'paused' | 'over';
type G = Phaser.GameObjects.Graphics;

/** A bright colour from around the rainbow: `h` in turns, so 0, 1 and 2 are all red. */
function hue(h: number): number {
  const f = (n: number): number => {
    const k = (n + (((h % 1) + 1) % 1) * 6) % 6;
    return Math.round(255 * (1 - 0.7 * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return (f(5) << 16) | (f(3) << 8) | f(1);
}

function quad(g: G, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, x4: number, y4: number): void {
  g.fillTriangle(x1, y1, x2, y2, x3, y3);
  g.fillTriangle(x1, y1, x3, y3, x4, y4);
}

/** One thing on the road, standing at (x, y) where a lane is `u` pixels wide. */
function drawItem(g: G, item: Item, x: number, y: number, u: number, theme: Theme, time: number): void {
  if (item.kind === 'crate') {
    g.fillStyle(0x000000, 0.25).fillEllipse(x, y, u * 0.9, u * 0.16);
    g.fillStyle(theme.crate).fillRect(x - u * 0.39, y - u * 0.8, u * 0.78, u * 0.8);
    g.fillStyle(0x000000, 0.22).fillRect(x - u * 0.39, y - u * 0.8, u * 0.78, u * 0.12);
    g.fillStyle(0xffffff, 0.18).fillRect(x - u * 0.27, y - u * 0.56, u * 0.54, u * 0.44);
    return;
  }
  if (item.kind === 'barrier') {
    g.fillStyle(0x2a2f3a);
    g.fillRect(x - u * 0.42, y - u * 0.3, u * 0.06, u * 0.3).fillRect(x + u * 0.36, y - u * 0.3, u * 0.06, u * 0.3);
    g.fillStyle(0xe5484d).fillRect(x - u * 0.45, y - u * 0.34, u * 0.9, u * 0.16);
    g.fillStyle(0xffffff);
    for (const at of [-0.3, 0, 0.3]) g.fillRect(x + (at - 0.07) * u, y - u * 0.34, u * 0.14, u * 0.16);
    return;
  }
  if (item.kind === 'axe') {
    // It hangs from a point above the middle of its two lanes. A red mark on the floor shows where it comes down.
    const at = shownLane(item);
    const pivotX = x + ((item.lane + (item.from ?? item.lane)) / 2 - at) * u;
    const pivotY = y - u * 2.1;
    const headY = y - u * (0.62 - 0.12 * Math.abs(item.lane - at));
    g.fillStyle(0xff2d55, 0.5 + 0.15 * Math.sin(time * 6)).fillEllipse(x + (item.lane - at) * u, y, u * 0.88, u * 0.2);
    g.fillStyle(0x000000, 0.25).fillEllipse(x, y, u * 0.6, u * 0.11);
    g.lineStyle(Math.max(1, u * 0.05), 0x5b4636).lineBetween(pivotX, pivotY, x, headY);
    g.fillStyle(0x2a2f3a).fillRect(pivotX - u * 0.09, pivotY - u * 0.05, u * 0.18, u * 0.1);
    for (const side of [-1, 1]) {
      g.fillStyle(0xd7dde6);
      quad(g, x, headY - u * 0.13, x + side * u * 0.36, headY - u * 0.3, x + side * u * 0.36, headY + u * 0.3, x, headY + u * 0.13);
      g.fillStyle(0xffffff, 0.8);
      quad(g, x + side * u * 0.3, headY - u * 0.27, x + side * u * 0.36, headY - u * 0.3, x + side * u * 0.36, headY + u * 0.3, x + side * u * 0.3, headY + u * 0.27);
    }
    g.fillStyle(0x5b4636).fillRect(x - u * 0.05, headY - u * 0.2, u * 0.1, u * 0.4);
    return;
  }
  if (item.kind === 'laser') {
    // A beam from edge to edge of the lane, so that a row of them joins into one line across the road.
    g.fillStyle(0x2a2f3a);
    for (const side of [-0.5, 0.5]) g.fillRect(x + side * u - u * 0.03, y - u * 0.3, u * 0.06, u * 0.3);
    g.fillStyle(0xff2d55, 0.25 + 0.1 * Math.sin(time * 4)).fillRect(x - u * 0.5, y - u * 0.36, u, u * 0.24);
    g.fillStyle(0xff2d55).fillRect(x - u * 0.5, y - u * 0.285, u, u * 0.09);
    g.fillStyle(0xffffff, 0.9).fillRect(x - u * 0.5, y - u * 0.255, u, u * 0.03);
    return;
  }
  if (item.kind === 'cart') {
    // A shop trolley, loaded. While it is still rolling, an arrow above it shows which way.
    g.fillStyle(0x000000, 0.25).fillEllipse(x, y, u * 0.8, u * 0.14);
    g.fillStyle(0x1b1f27);
    for (const side of [-0.24, 0.24]) g.fillCircle(x + side * u, y - u * 0.07, u * 0.07);
    g.fillStyle(theme.crate).fillRect(x - u * 0.26, y - u * 0.74, u * 0.52, u * 0.3);
    g.fillStyle(0xc9d1dc).fillRect(x - u * 0.34, y - u * 0.56, u * 0.68, u * 0.42);
    g.fillStyle(0x6b7686);
    for (const at of [-0.2, 0, 0.2]) g.fillRect(x + at * u - u * 0.015, y - u * 0.56, u * 0.03, u * 0.42);
    g.fillRect(x - u * 0.34, y - u * 0.38, u * 0.68, u * 0.03).fillRect(x - u * 0.4, y - u * 0.62, u * 0.8, u * 0.05);
    const dir = Math.sign(item.lane - shownLane(item));
    if (dir !== 0) {
      const ax = x + dir * u * (0.1 + 0.06 * Math.sin(time * 6));
      g.fillStyle(0xffe14d).fillTriangle(ax + dir * u * 0.2, y - u * 0.98, ax - dir * u * 0.08, y - u * 1.12, ax - dir * u * 0.08, y - u * 0.84);
      g.fillRect(Math.min(ax - dir * u * 0.3, ax - dir * u * 0.08), y - u * 1.02, u * 0.22, u * 0.08);
    }
    return;
  }
  // Loot and power-ups float and bob.
  const cy = y - u * (0.38 + Math.sin(time * 5 + item.z) * 0.03);
  if (item.kind === 'loot') {
    g.fillStyle(theme.loot);
    if (theme === THEMES.shop) {
      g.fillCircle(x, cy, u * 0.13).fillStyle(0xffffff, 0.45).fillCircle(x - u * 0.03, cy - u * 0.03, u * 0.05);
    } else if (theme === THEMES.electronics) {
      g.fillRoundedRect(x - u * 0.09, cy - u * 0.15, u * 0.18, u * 0.3, u * 0.03);
      g.fillStyle(0x10203a).fillRect(x - u * 0.065, cy - u * 0.11, u * 0.13, u * 0.19);
    } else {
      quad(g, x, cy - u * 0.17, x + u * 0.13, cy, x, cy + u * 0.17, x - u * 0.13, cy);
      g.fillStyle(0xffffff, 0.6).fillTriangle(x, cy - u * 0.17, x + u * 0.13, cy, x, cy);
    }
    return;
  }
  g.fillStyle(0xffffff, 0.22).fillCircle(x, cy, u * 0.34);
  if (item.kind === 'shield') {
    g.fillStyle(0x3d8bff).fillCircle(x, cy, u * 0.22);
    g.lineStyle(Math.max(1, u * 0.04), 0xffffff, 0.9).strokeCircle(x, cy, u * 0.13);
  } else if (item.kind === 'magnet') {
    g.lineStyle(u * 0.1, 0xe5484d).beginPath().arc(x, cy + u * 0.03, u * 0.14, 0, Math.PI).strokePath();
    for (const side of [-1, 1]) {
      g.fillStyle(0xe5484d).fillRect(x + side * u * 0.14 - u * 0.05, cy - u * 0.14, u * 0.1, u * 0.18);
      g.fillStyle(0xffffff).fillRect(x + side * u * 0.14 - u * 0.05, cy - u * 0.2, u * 0.1, u * 0.07);
    }
  } else {
    // Double loot: a gold star made of two triangles.
    const r = u * 0.24;
    g.fillStyle(0xffc21a);
    g.fillTriangle(x, cy - r, x + r * 0.87, cy + r * 0.5, x - r * 0.87, cy + r * 0.5);
    g.fillTriangle(x, cy + r, x + r * 0.87, cy - r * 0.5, x - r * 0.87, cy - r * 0.5);
  }
}

/**
 * The runner seen from behind: striped jumper, beanie and a bag of loot. `x` is the middle, `u` a
 * lane's width. `side` adds a face looking left, for the cutscene, where they run across the screen.
 */
function drawRunner(g: G, run: Run, x: number, ground: number, u: number, side = false): void {
  // Blinks while nothing can hurt them.
  if (!run.over && run.safe > 0 && Math.floor(run.safe * 10) % 2 === 0) return;
  const air = run.jump > 0 ? Math.sin(Math.PI * (1 - run.jump / JUMP_TIME)) : 0;
  const y = ground - air * u * 0.5;
  g.fillStyle(0x000000, 0.25).fillEllipse(x, ground, u * 0.5 * (1 - air * 0.4), u * 0.14);
  const stride = Math.sin(run.dist * 1.5) * u * 0.07;
  g.fillStyle(0x1b1f2a);
  g.fillRect(x - u * 0.14, y - u * 0.32, u * 0.11, u * 0.28 + stride).fillRect(x + u * 0.03, y - u * 0.32, u * 0.11, u * 0.28 - stride);
  g.fillStyle(0xf5f8ff).fillRoundedRect(x - u * 0.19, y - u * 0.7, u * 0.38, u * 0.42, u * 0.06);
  g.fillStyle(0x1b1f2a);
  for (const at of [0.63, 0.51, 0.39]) g.fillRect(x - u * 0.19, y - u * at, u * 0.38, u * 0.05);
  g.fillStyle(0xe8b88a).fillRect(x - u * 0.05, y - u * 0.76, u * 0.1, u * 0.08);
  g.fillStyle(0x1b1f2a).fillCircle(x, y - u * 0.84, u * 0.13);
  if (side) {
    g.fillStyle(0xe8b88a).fillCircle(x - u * 0.07, y - u * 0.8, u * 0.085);
    g.fillStyle(0x1b1f2a).fillCircle(x - u * 0.11, y - u * 0.82, u * 0.02);
  }
  g.fillStyle(0xc9a15a).fillCircle(x + u * 0.2, y - u * 0.56, u * 0.15);
  g.fillStyle(0x8a6a2f).fillCircle(x + u * 0.2, y - u * 0.71, u * 0.045);
  if (run.shield) {
    g.fillStyle(0x6bb8ff, 0.22).fillCircle(x, y - u * 0.45, u * 0.62);
    g.lineStyle(2, 0xffffff, 0.7).strokeCircle(x, y - u * 0.45, u * 0.62);
  }
}

export class OnTheRunScene extends Phaser.Scene {
  private phase: Phase = 'menu';
  private run: Run | null = null;
  private bests: Bests = loadBests();
  /** Time not yet spent on fixed steps, in seconds. */
  private acc = 0;
  /** Where the runner is drawn across the lanes: glides to `run.lane`. */
  private laneX = 1;
  private bob = 0;
  private newBest = false;
  /** When the game-over box opened (`performance.now()`): see `OVER_LOCK_MS`. */
  private overAt = 0;
  /** Where the press under way began; `done` once it has counted as a swipe. */
  private swipe: { x: number; y: number; done: boolean } | null = null;
  private readonly funk = new FunkBeat();
  /** True when the device asks for less motion: the picture keeps its colours but stops pulsing. */
  private calm = false;
  /** Sparkles thrown up by loot and power-ups, in screen pixels. */
  private sparks: { x: number; y: number; vx: number; vy: number; life: number; h: number }[] = [];
  /** Where the runner was last drawn, for the sparkles. */
  private runnerAt = { x: 0, y: 0 };

  private g: G | null = null;
  private hud: Phaser.GameObjects.Text[] = [];
  /** The cutscene under way: how far in it is, and a stand-in run to pose the runner with. */
  private cut: { mode: ModeId; t: number; actor: Run } | null = null;
  /** The cutscene's sign, caption and "skip" hint. */
  private cutTexts: Phaser.GameObjects.Text[] = [];
  private cover: Phaser.GameObjects.Image | null = null;
  private panel: GamePanel | null = null;

  constructor() {
    super('OnTheRun');
  }

  preload(): void {
    // The cover is a nicety: if it fails to load, the menu simply shows the plain page colour.
    if (!this.textures.exists(COVER_KEY)) {
      this.load.svg(COVER_KEY, `${import.meta.env.BASE_URL}covers/on-the-run.svg`, { width: 1290, height: 774 });
    }
  }

  create(): void {
    this.cameras.main.setBackgroundColor(PAGE_COLOR);
    this.bests = loadBests();
    this.run = null;
    this.cut = null;
    this.swipe = null;
    this.sparks = [];
    this.calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    if (this.textures.exists(COVER_KEY)) this.cover = this.add.image(0, 0, COVER_KEY).setDepth(0);
    this.g = this.add.graphics().setDepth(1);
    const text = (size: number, color: string): Phaser.GameObjects.Text =>
      this.add
        .text(0, 0, '', { fontFamily: HUB_FONT, fontSize: `${size}px`, fontStyle: '800', color, align: 'center', stroke: '#0b1225', strokeThickness: 4 })
        .setOrigin(0.5, 0)
        .setDepth(5)
        .setResolution(Math.min(window.devicePixelRatio || 1, 2));
    // Score, lives, power-ups and the pause key, in that order.
    this.hud = [text(26, '#f5f8ff'), text(22, '#ff6b7a'), text(14, '#ffe28a'), text(22, '#f5f8ff').setOrigin(1, 0).setText('❚❚')];
    this.cutTexts = [text(20, '#f5f8ff'), text(18, '#f5f8ff'), text(12, '#c7d2e5').setText(t('run.cut.skip'))];
    this.hud[3].setPadding(10, 4, 10, 8).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.pause());
    createBackPill(this, `← ${t('hub.title')}`, () => this.scene.start('GamePicker'));

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.keyboard?.on('keydown', this.onKeyDown, this);
    this.scale.on('resize', this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    this.layout();
    this.showMenu();
  }

  private readonly layout = (): void => {
    const { width: vw, height: vh } = this.scale;
    if (vw < 1 || vh < 1) return;
    this.hud[0]?.setPosition(vw / 2, 10);
    this.hud[1]?.setPosition(vw / 2, 42);
    this.hud[2]?.setPosition(vw / 2, 72);
    this.hud[3]?.setPosition(vw - 6, 8);
    if (this.cover) {
      this.cover.setPosition(vw / 2, vh / 2).setScale(Math.max(vw / this.cover.width, vh / this.cover.height));
    }
    this.draw();
  };

  // ---------------------------------------------------------------- picture

  private draw(): void {
    const g = this.g;
    const run = this.run;
    if (!g) return;
    if (this.phase === 'cutscene') return this.drawCutscene();
    g.clear();
    this.cover?.setVisible(!run);
    for (const text of this.hud) text.setVisible(run !== null);
    for (const text of this.cutTexts) text.setVisible(false);
    if (!run) return;

    const { width: vw, height: vh } = this.scale;
    const theme = THEMES[run.mode];
    const cx = vw / 2;
    const horizon = vh * 0.3;
    const ground = vh * 0.84;
    /** A lane's width at the runner, in pixels. */
    const laneW = Math.min(vw, vh * 0.8, 620) * 0.3;
    /** Size of something `z` metres ahead, as a share of its size at the runner. */
    const P = (z: number): number => CAM / (CAM + z);
    const Y = (p: number): number => horizon + (ground - horizon) * p;

    // The funk: everything pulses on the beat. `pulse` is 1 on the beat and 0 halfway to the next.
    const beat = this.calm ? 0 : this.funk.beat();
    const pulse = 0.5 + 0.5 * Math.cos(beat * Math.PI * 2);

    // Sky, a skyline that bounces like an equaliser, and a disco ball throwing coloured beams.
    g.fillStyle(theme.sky).fillRect(0, 0, vw, horizon);
    const bw = vw / SKYLINE.length;
    for (const [i, h] of SKYLINE.entries()) {
      const tall = h * horizon * 0.55 * (0.7 + 0.3 * (0.5 + 0.5 * Math.cos((beat + i * 0.37) * Math.PI * 2)));
      g.fillStyle(theme.far).fillRect(i * bw, horizon - tall, bw - 2, tall);
      g.fillStyle(hue(i / SKYLINE.length + beat * 0.05), 0.55).fillRect(i * bw, horizon - tall, bw - 2, 4);
    }
    g.fillStyle(theme.side).fillRect(0, horizon, vw, vh - horizon);
    const ballY = horizon * 0.58;
    const ballR = horizon * 0.11;
    if (!this.calm) {
      for (let i = 0; i < 4; i++) {
        const angle = Math.PI / 2 + Math.sin(beat * 0.5 + i * 1.7) * 1.2;
        const far = vh * 1.5;
        g.fillStyle(hue(i * 0.25 + beat * 0.06), 0.1);
        g.fillTriangle(cx, ballY, cx + Math.cos(angle - 0.09) * far, ballY + Math.sin(angle - 0.09) * far, cx + Math.cos(angle + 0.09) * far, ballY + Math.sin(angle + 0.09) * far);
      }
    }
    g.fillStyle(0x9aa3b5).fillRect(cx - 1, 0, 2, ballY - ballR);
    g.fillStyle(0xcfd6e4).fillCircle(cx, ballY, ballR);
    for (let i = 0; i < 6; i++) {
      const turn = beat * 0.6 + i * 1.05;
      g.fillStyle(hue(i / 6 + beat * 0.1), 0.9).fillCircle(cx + Math.cos(turn) * ballR * 0.6, ballY + Math.sin(turn * 1.3) * ballR * 0.6, ballR * 0.14);
    }

    const pBottom = (vh - horizon) / (ground - horizon);
    g.fillStyle(theme.road).fillTriangle(cx, horizon, cx - 1.5 * laneW * pBottom, vh, cx + 1.5 * laneW * pBottom, vh);

    // The road is a dance floor: rainbow tiles that slide past with the metres run and glow on the beat.
    for (let z = -(run.dist % 8); z < SPAWN_Z; z += 8) {
      const near = P(z);
      const far = P(z + 8);
      const tile = Math.round((run.dist + z) / 8);
      for (let lane = 0; lane < 3; lane++) {
        const left = (lane - 1.5) * laneW;
        const lit = (tile + lane) % 2 === 0;
        g.fillStyle(hue(tile * 0.13 + lane * 0.31 + beat * 0.06), lit ? 0.2 + 0.22 * pulse : 0.1);
        quad(g, cx + left * near, Y(near), cx + (left + laneW) * near, Y(near), cx + (left + laneW) * far, Y(far), cx + left * far, Y(far));
      }
    }
    // Lane lines and roadside posts, in colours that travel around the rainbow.
    for (let z = -(run.dist % 8); z < SPAWN_Z; z += 8) {
      const near = P(z);
      const far = P(z + 3);
      g.fillStyle(hue((run.dist + z) * 0.01 + beat * 0.1), 0.95);
      for (const side of [-0.5, 0.5]) {
        const x = side * laneW;
        const half = laneW * 0.02;
        quad(g, cx + (x - half) * near, Y(near), cx + (x + half) * near, Y(near), cx + (x + half) * far, Y(far), cx + (x - half) * far, Y(far));
      }
    }
    for (let z = SPAWN_Z - (run.dist % 16); z > -4; z -= 16) {
      const p = P(z);
      const tall = (1.1 + 0.3 * pulse) * laneW * p;
      g.fillStyle(hue(Math.round((run.dist + z) / 16) * 0.17 + beat * 0.1));
      for (const side of [-1.8, 1.8]) g.fillRect(cx + (side - 0.05) * laneW * p, Y(p) - tall, 0.1 * laneW * p, tall);
    }

    // The runner sways to the beat and leaves a rainbow behind them, widening towards the eye.
    const runnerX = cx + (this.laneX - 1) * laneW + Math.sin(beat * Math.PI) * laneW * 0.03;
    for (let i = 0; i < 5; i++) {
      const a = runnerX - cx + (i - 2.5) * laneW * 0.07;
      const b = a + laneW * 0.07;
      g.fillStyle(hue(i / 5 + beat * 0.1), 0.5);
      quad(g, cx + a, ground, cx + b, ground, cx + b * pBottom, vh, cx + a * pBottom, vh);
    }
    this.runnerAt = { x: runnerX, y: ground - laneW * 0.45 };

    // Far to near, with the runner in between: what has gone by is in front of them.
    let runnerDrawn = false;
    for (const item of [...run.items].sort((a, b) => b.z - a.z)) {
      if (!runnerDrawn && item.z <= 0) {
        drawRunner(g, run, runnerX, ground, laneW);
        runnerDrawn = true;
      }
      const p = P(item.z);
      drawItem(g, item, cx + (shownLane(item) - 1) * laneW * p, Y(p), laneW * p, theme, this.bob);
    }
    if (!runnerDrawn) drawRunner(g, run, runnerX, ground, laneW);
    for (const spark of this.sparks) {
      g.fillStyle(hue(spark.h), Math.min(1, spark.life * 2)).fillCircle(spark.x, spark.y, 2 + spark.life * 6);
    }
    this.hud[0].setScale(1 + 0.1 * pulse * (this.calm ? 0 : 1));

    const powers = [
      run.shield ? t('run.power.shield') : '',
      run.magnet > 0 ? `${t('run.power.magnet')} ${Math.ceil(run.magnet)}` : '',
      run.double > 0 ? `${t('run.power.double')} ${Math.ceil(run.double)}` : '',
    ].filter(Boolean);
    this.hud[0].setText(String(scoreOf(run)));
    this.hud[1].setText('♥'.repeat(run.lives));
    this.hud[2].setText(powers.join(' · ').toLocaleUpperCase());
  }

  /** Before a run: the runner creeps out of the place they robbed, the alarm goes off and they bolt. */
  private drawCutscene(): void {
    const g = this.g;
    const cut = this.cut;
    if (!g || !cut) return;
    g.clear();
    this.cover?.setVisible(false);
    const { width: vw, height: vh } = this.scale;
    const theme = THEMES[cut.mode];
    /** The runner's size: what a lane's width is on the road. */
    const u = Math.min(vw, vh) * 0.22;
    const ground = vh * 0.7;
    /** Seconds since the alarm went off; negative before it. */
    const since = cut.t - CUT_ALARM;
    // Two and a half flashes a second: kept under three, the limit for flashing lights.
    const flash = since >= 0 && Math.floor(since * 5) % 2 === 0;

    g.fillStyle(theme.sky).fillRect(0, 0, vw, ground);
    g.fillStyle(theme.side).fillRect(0, ground, vw, vh - ground);
    g.fillStyle(theme.road).fillRect(0, ground + u * 0.4, vw, vh);

    // The building against the right edge: sign, door, a window of loot and the alarm lamp.
    const bw = Math.min(vw * 0.66, u * 3.4);
    const bh = u * 2.3;
    const bx = vw - bw - vw * 0.03;
    const doorX = bx + u * 0.55;
    g.fillStyle(theme.far).fillRect(bx, ground - bh, bw, bh);
    g.fillStyle(0x000000, 0.35).fillRect(bx, ground - bh, bw, u * 0.5);
    g.fillStyle(0x10141f).fillRect(doorX - u * 0.3, ground - u * 1.15, u * 0.6, u * 1.15);
    const wx = doorX + u * 0.55;
    const ww = bx + bw - u * 0.2 - wx;
    g.fillStyle(0xffffff, 0.22).fillRect(wx, ground - u * 1.25, ww, u * 0.8);
    for (const at of [0.2, 0.5, 0.8]) {
      drawItem(g, { kind: 'loot', lane: 1, z: at * 9, passed: false }, wx + ww * at, ground - u * 0.5, u * 0.9, theme, cut.t);
    }
    g.fillStyle(flash ? 0xff3b47 : 0x6b1f2a).fillCircle(bx + u * 0.25, ground - bh - u * 0.1, u * (flash ? 0.16 : 0.12));
    if (flash) g.fillStyle(0xff3b47, 0.14).fillRect(0, 0, vw, vh);

    // Creeps out of the door, jumps at the alarm, then sprints off to the left.
    const actor = cut.actor;
    actor.dist = since < 0 ? cut.t * 2.5 : cut.t * 11;
    actor.jump = since >= 0 && since < 0.35 ? JUMP_TIME * (1 - since / 0.35) : 0;
    const x = doorX - Math.min(cut.t, CUT_ALARM) * u * 0.45 - (since > 0.35 ? (since - 0.35) ** 2 * u * 3 : 0);
    drawRunner(g, actor, x, ground + u * 0.12, u, true);

    this.cutTexts[0].setPosition(bx + bw / 2, ground - bh + u * 0.1);
    this.cutTexts[1].setPosition(vw / 2, ground + u * 0.55);
    this.cutTexts[2].setPosition(vw / 2, vh - 24);
  }

  // ---------------------------------------------------------------- input

  private act(what: 'left' | 'right' | 'jump'): void {
    const run = this.run;
    if (this.phase !== 'playing' || !run) return;
    if (what === 'jump') {
      if (jump(run)) playSfx('ui');
    } else {
      moveLane(run, what === 'left' ? -1 : 1);
    }
  }

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void => {
    // A press on a button (the "← Games" pill, a panel key, pause) is that button's.
    if (this.phase === 'cutscene') {
      if (over.length === 0) this.skipCutscene();
      return;
    }
    this.swipe = over.length > 0 || this.phase !== 'playing' ? null : { x: pointer.x, y: pointer.y, done: false };
  };

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    const swipe = this.swipe;
    if (!swipe || swipe.done || !pointer.isDown) return;
    const dx = pointer.x - swipe.x;
    const dy = pointer.y - swipe.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    swipe.done = true;
    if (Math.abs(dx) > Math.abs(dy)) this.act(dx < 0 ? 'left' : 'right');
    else if (dy < 0) this.act('jump');
  };

  private readonly onPointerUp = (pointer: Phaser.Input.Pointer): void => {
    // A tap moves towards the side of the screen it landed on.
    if (this.swipe && !this.swipe.done) this.act(pointer.x < this.scale.width / 2 ? 'left' : 'right');
    this.swipe = null;
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    if (this.phase === 'cutscene') return this.skipCutscene();
    const code = event.code;
    if (code === 'Escape' || code === 'KeyP') {
      if (this.phase === 'playing') this.pause();
      else if (this.phase === 'paused') this.resume();
      return;
    }
    if (this.phase !== 'playing') return;
    const what =
      code === 'ArrowLeft' || code === 'KeyA'
        ? 'left'
        : code === 'ArrowRight' || code === 'KeyD'
          ? 'right'
          : code === 'ArrowUp' || code === 'KeyW' || code === 'Space'
            ? 'jump'
            : null;
    if (!what) return;
    event.preventDefault();
    this.act(what);
  };

  // ---------------------------------------------------------------- a run

  private startCutscene(mode: ModeId): void {
    this.closePanel();
    this.phase = 'cutscene';
    this.cut = { mode, t: 0, actor: createRun(mode) };
    this.cutTexts[0].setText(t(MODE_KEYS[mode]).toLocaleUpperCase());
    this.cutTexts[1].setFontSize(18).setWordWrapWidth(this.scale.width - 32).setText(t(CUT_KEYS[mode]));
    for (const text of this.cutTexts) text.setVisible(true);
    this.draw();
  }

  /** Any key or tap skips the cutscene, but not the very press that started it. */
  private skipCutscene(): void {
    if (this.cut && this.cut.t > CUT_SKIP_AFTER) this.startRun(this.cut.mode);
  }

  private startRun(mode: ModeId): void {
    this.closePanel();
    this.cut = null;
    this.run = createRun(mode);
    this.laneX = this.run.lane;
    this.acc = 0;
    this.newBest = false;
    this.sparks = [];
    this.phase = 'playing';
    this.funk.start(BPM[mode]);
    reportPlay('on-the-run');
    this.draw();
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(delta, 100) / 1000;
    const cut = this.cut;
    if (this.phase === 'cutscene' && cut) {
      const alarmed = cut.t >= CUT_ALARM;
      cut.t += dt;
      if (!alarmed && cut.t >= CUT_ALARM) {
        playSfx('alert');
        this.cutTexts[1].setFontSize(40).setText(t('run.cut.run'));
      }
      if (cut.t >= CUT_TIME) this.startRun(cut.mode);
      else this.drawCutscene();
      return;
    }
    const run = this.run;
    if (this.phase !== 'playing' || !run) return;
    this.bob += dt;

    // Fixed 1/60 s steps, as many as the elapsed time asks for, so a 144 Hz screen is not 2.4x faster.
    this.acc += dt;
    let done = 0;
    while (this.acc >= TICK && done < MAX_STEPS_PER_FRAME) {
      this.acc -= TICK;
      done++;
      for (const event of new Set(stepRun(run, TICK, Math.random))) {
        playSfx(SOUNDS[event]);
        if (event === 'loot' || event === 'power') this.sparkle(event === 'power' ? 16 : 5);
        if (event === 'hit' || event === 'over') this.cameras.main.shake(180, 0.012);
      }
      if (run.over) break;
    }
    if (done === MAX_STEPS_PER_FRAME) this.acc = 0;

    this.laneX += (run.lane - this.laneX) * Math.min(1, dt * 18);
    for (const spark of this.sparks) {
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vy += 700 * dt;
      spark.life -= dt;
    }
    this.sparks = this.sparks.filter((spark) => spark.life > 0);
    this.draw();
    if (run.over) this.endRun(run);
  }

  /** Throw up `count` sparkles from the runner. */
  private sparkle(count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 120 + Math.random() * 260;
      this.sparks.push({ ...this.runnerAt, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 180, life: 0.35 + Math.random() * 0.35, h: Math.random() });
    }
  }

  private endRun(run: Run): void {
    this.funk.stop();
    const score = scoreOf(run);
    this.newBest = score > this.bests[run.mode];
    if (this.newBest) {
      this.bests = { ...this.bests, [run.mode]: score };
      saveBests(this.bests);
    }
    this.phase = 'over';
    this.overAt = performance.now();
    const settled = (action: () => void) => (): void => {
      if (performance.now() - this.overAt >= OVER_LOCK_MS) action();
    };
    this.openPanel({
      pill: t('run.over.pill'),
      title: t('run.over.title'),
      copy: t('run.over.stats', { score, metres: Math.floor(run.dist), loot: run.loot }),
      result: this.newBest ? t('run.over.newBest') : t('run.over.best', { mode: t(MODE_KEYS[run.mode]), score: this.bests[run.mode] }),
      buttons: [
        { label: t('run.over.again'), primary: true, onClick: settled(() => this.startRun(run.mode)) },
        { label: t('run.pause.menu'), onClick: settled(() => this.showMenu()) },
      ],
    });
  }

  private pause(): void {
    const run = this.run;
    if (this.phase !== 'playing' || !run) return;
    this.phase = 'paused';
    this.funk.stop();
    this.openPanel({
      pill: t('run.pause.pill'),
      title: t(MODE_KEYS[run.mode]),
      note: t('run.controls'),
      buttons: [
        { label: t('run.pause.resume'), primary: true, onClick: () => this.resume() },
        { label: t('run.over.again'), onClick: () => this.startRun(run.mode) },
        { label: t('run.pause.menu'), onClick: () => this.showMenu() },
      ],
    });
  }

  private resume(): void {
    if (this.phase !== 'paused') return;
    this.closePanel();
    this.phase = 'playing';
    this.acc = 0;
    if (this.run) this.funk.start(BPM[this.run.mode]);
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

  private showMenu(): void {
    this.funk.stop();
    this.phase = 'menu';
    this.run = null;
    this.cut = null;
    this.draw();
    const { shop, electronics, jewels } = this.bests;
    this.openPanel({
      pill: t('run.pill'),
      title: t('hub.run.title'),
      copy: t('run.copy'),
      result: shop + electronics + jewels > 0 ? t('run.best', { shop, electronics, jewels }) : t('run.noBest'),
      note: t('run.controls'),
      buttons: MODE_IDS.map((id, index) => ({
        label: `${t(MODE_KEYS[id]).toLocaleUpperCase()} ${'♥'.repeat(MODES[id].lives)}`,
        primary: index === 0,
        onClick: () => this.startCutscene(id),
      })),
    });
  }

  // ---------------------------------------------------------------- teardown

  private onShutdown = (): void => {
    this.scale.off('resize', this.layout, this);
    this.input.off('pointerdown', this.onPointerDown, this);
    this.input.off('pointermove', this.onPointerMove, this);
    this.input.off('pointerup', this.onPointerUp, this);
    this.input.keyboard?.off('keydown', this.onKeyDown, this);
    this.closePanel();
    this.funk.stop();
    this.g = null;
    this.hud = [];
    this.cutTexts = [];
    this.cut = null;
    this.cover = null;
    this.run = null;
  };
}
