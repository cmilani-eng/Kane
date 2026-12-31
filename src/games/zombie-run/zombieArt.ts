/**
 * Zombie Run — the picture: the field at night (or the practice range by day), the zombies on
 * it, the balloons, the fence, the rifle scope and the readouts. Drawn on a 2D canvas that the
 * scene shows as a texture. All wording comes in through `ZombieLabels`, so this file knows no
 * language. Where things stand comes from zombieField.ts, the same numbers the rules shoot at.
 *
 * Called by: ./ZombieRunScene.ts
 * Tested by: ./zombieArt.test.ts
 */
import {
  BULLSEYE,
  FENCE_Y,
  HORIZON_Y,
  PAUSE_BUTTON,
  RELOAD_BUTTON,
  WEAPON_BUTTON,
  VIEW_H,
  VIEW_W,
  boardOf,
  project,
} from './zombieField';
import { drawZombie } from './zombieFigure';
import { buildOf, type KindId } from './zombieKinds';
import {
  BALLOON_RADIUS,
  CLEAR_SECONDS,
  FENCE_MAX,
  FX_SECONDS,
  INTRO_SECONDS,
  POWER_SECONDS,
  WEAPONS,
  TIMED_POWERS,
  accuracy,
  isFaded,
  liftOf,
  waveBonus,
  type Fx,
  type FxLabel,
  type PowerId,
  type WeaponId,
  type Run,
  type Zombie,
} from './zombieRules';

type Ctx = CanvasRenderingContext2D;

export const ART_FONT = 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;

export interface ZombieLabels {
  readonly kind: Readonly<Record<KindId, string>>;
  readonly power: Readonly<Record<PowerId, string>>;
  readonly weapon: Readonly<Record<WeaponId, string>>;
  readonly fx: Readonly<Record<FxLabel, string>>;
  readonly score: string;
  readonly fence: string;
  readonly reload: string;
  readonly reloading: string;
  readonly practice: string;
  wave(n: number): string;
  zombiesLeft(n: number): string;
  newKind(name: string): string;
  cleared(bonus: number): string;
  hits(hits: number, shots: number, percent: number): string;
  streak(now: number, best: number): string;
}

/** The places a run can be fought in. (The practice range is its own place, by day.) */
export const MAP_IDS = ['graveyard', 'desert', 'snow', 'city', 'beach', 'volcano', 'moon', 'jungle', 'candy', 'farm'] as const;
export type MapId = (typeof MAP_IDS)[number];

export interface FrameView {
  readonly labels: ZombieLabels;
  /** Where the run is fought: the graveyard when nothing is said. Only the scenery differs. */
  readonly map?: MapId;
  /** Where the rifle points on the picture, or null when there is no pointer to follow. */
  readonly aim: { readonly x: number; readonly y: number } | null;
  /** Show the magnifying scope round the aim point (a mouse), not just a crosshair (a finger). */
  readonly scope: boolean;
}

/** The little picture each power-up is known by. */
export const POWER_ICONS: Readonly<Record<PowerId, string>> = {
  rapid: '⚡',
  blast: '💥',
  freeze: '❄️',
  double: '✖️2',
  repair: '🔧',
  shove: '💨',
  zap: '🌩️',
  heavy: '💪',
  shield: '🛡️',
  slow: '🐌',
  sharp: '🎯',
  hammer: '🔨',
  thorns: '🌵',
  lucky: '🍀',
  treasure: '💰',
};
const POWER_COLOURS: Readonly<Record<PowerId, string>> = {
  rapid: '#ffd23f',
  blast: '#ff7a3d',
  freeze: '#8fdcff',
  double: '#c59bff',
  repair: '#7ed957',
  shove: '#e8f1ff',
  zap: '#fff27a',
  heavy: '#ff9a8a',
  shield: '#7be0ff',
  slow: '#c9a06b',
  sharp: '#ff8fd0',
  hammer: '#b8c4d6',
  thorns: '#b08968',
  lucky: '#4fd68a',
  treasure: '#f0b030',
};

export const SCOPE_RADIUS = 76;
export const SCOPE_ZOOM = 1.7;

function say(ctx: Ctx, text: string, x: number, y: number, size: number, colour: string, align: CanvasTextAlign = 'left', weight = 800): void {
  ctx.font = `${weight} ${size}px ${ART_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

/** The same words with a dark edge, to read over anything. */
function shout(ctx: Ctx, text: string, x: number, y: number, size: number, colour: string, align: CanvasTextAlign = 'center'): void {
  ctx.font = `900 ${size}px ${ART_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, size * 0.22);
  ctx.strokeStyle = 'rgba(8,14,28,0.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

function panel(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

// ---------------------------------------------------------------- the place

const STARS: readonly (readonly [number, number, number])[] = Array.from({ length: 46 }, (_, i) => {
  const x = (i * 197.3 + 31) % VIEW_W;
  const y = (i * 71.9 + 13) % (HORIZON_Y - 26);
  return [x, y, 0.6 + ((i * 37) % 10) / 9] as const;
});

function fillSky(ctx: Ctx, top: string, bottom: string): void {
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
  sky.addColorStop(0, top);
  sky.addColorStop(1, bottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, HORIZON_Y + 2);
}

function fillGround(ctx: Ctx, far: string, near: string): void {
  const ground = ctx.createLinearGradient(0, HORIZON_Y, 0, VIEW_H);
  ground.addColorStop(0, far);
  ground.addColorStop(1, near);
  ctx.fillStyle = ground;
  ctx.fillRect(0, HORIZON_Y, VIEW_W, VIEW_H - HORIZON_Y);
}

function drawStars(ctx: Ctx, time: number): void {
  for (const [x, y, r] of STARS) {
    ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.3 * Math.sin(time * 1.3 + x)})`;
    ctx.fillRect(x, y, r * 1.6, r * 1.6);
  }
}

/** A line of hills along the horizon, through the given crests. */
function drawHills(ctx: Ctx, colour: string, left: number, crests: readonly (readonly [number, number, number, number])[]): void {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(0, HORIZON_Y + 2);
  ctx.lineTo(0, left);
  for (const [cx, cy, x, y] of crests) ctx.quadraticCurveTo(cx, cy, x, y);
  ctx.lineTo(VIEW_W, HORIZON_Y + 2);
  ctx.closePath();
  ctx.fill();
}

function drawNight(ctx: Ctx, time: number): void {
  fillSky(ctx, '#0a0f2c', '#3b2a63');
  drawStars(ctx, time);
  ctx.fillStyle = 'rgba(255,244,200,0.14)';
  ctx.beginPath();
  ctx.arc(790, 62, 54, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(790, 62, 32, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(214,196,140,0.6)';
  for (const [x, y, r] of [[780, 52, 6], [802, 70, 8], [786, 78, 4]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // Hills, then the things that stand on them.
  drawHills(ctx, '#1c1a3a', 132, [[170, 96, 330, 140], [480, 110, 640, 138], [800, 104, VIEW_W, 130]]);
  ctx.fillStyle = '#12112a';
  for (const [x, h] of [[120, 26], [262, 20], [410, 24], [566, 18], [700, 26], [868, 22]] as const) {
    ctx.beginPath();
    ctx.roundRect(x - 9, HORIZON_Y - h, 18, h + 2, [9, 9, 0, 0]);
    ctx.fill();
  }
  ctx.strokeStyle = '#12112a';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(40, HORIZON_Y);
  ctx.lineTo(44, 110);
  ctx.moveTo(44, 132);
  ctx.lineTo(22, 108);
  ctx.moveTo(44, 124);
  ctx.lineTo(66, 98);
  ctx.moveTo(930, HORIZON_Y);
  ctx.lineTo(926, 116);
  ctx.moveTo(926, 136);
  ctx.lineTo(946, 112);
  ctx.stroke();

  fillGround(ctx, '#233b2c', '#3f6a35');
}

/** Sunset over the dunes, with cactuses on the skyline. */
function drawDesert(ctx: Ctx): void {
  fillSky(ctx, '#6b3a7a', '#ffb35c');
  ctx.fillStyle = 'rgba(255,236,170,0.25)';
  ctx.beginPath();
  ctx.arc(700, 132, 62, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#fff1a8';
  ctx.beginPath();
  ctx.arc(700, 132, 40, 0, TAU);
  ctx.fill();
  drawHills(ctx, '#b86a3a', 142, [[200, 104, 400, 148], [620, 118, VIEW_W, 138]]);
  ctx.fillStyle = '#2f6b3c';
  for (const [x, h] of [[110, 40], [560, 30], [850, 44]] as const) {
    ctx.beginPath();
    ctx.roundRect(x - 6, HORIZON_Y - h, 12, h + 2, 6);
    ctx.roundRect(x - 18, HORIZON_Y - h * 0.55, 14, 6, 3);
    ctx.roundRect(x - 18, HORIZON_Y - h * 0.85, 6, h * 0.36, 3);
    ctx.roundRect(x + 4, HORIZON_Y - h * 0.4, 14, 6, 3);
    ctx.roundRect(x + 12, HORIZON_Y - h * 0.75, 6, h * 0.41, 3);
    ctx.fill();
  }
  fillGround(ctx, '#c98a4a', '#e6bd78');
}

/** A cold evening: snowy hills, pine trees, and snow coming down. */
function drawSnow(ctx: Ctx, time: number): void {
  fillSky(ctx, '#1f3a63', '#b9d2ea');
  drawHills(ctx, '#e3edf7', 136, [[240, 100, 480, 144], [720, 106, VIEW_W, 132]]);
  for (const [x, h] of [[70, 44], [190, 30], [330, 38], [610, 34], [760, 46], [900, 32]] as const) {
    ctx.fillStyle = '#4a3423';
    ctx.fillRect(x - 3, HORIZON_Y - 8, 6, 10);
    ctx.fillStyle = '#1f4d3a';
    for (const [rise, half] of [[0, 0.42], [0.35, 0.3]] as const) {
      ctx.beginPath();
      ctx.moveTo(x, HORIZON_Y - h);
      ctx.lineTo(x + h * half, HORIZON_Y - 6 - h * rise);
      ctx.lineTo(x - h * half, HORIZON_Y - 6 - h * rise);
      ctx.closePath();
      ctx.fill();
    }
  }
  fillGround(ctx, '#c6d8ea', '#eef5fc');
  // The same scatter as the stars, falling: no second table to keep.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const [x, y, r] of STARS) {
    ctx.beginPath();
    ctx.arc(x + Math.sin(time + y) * 12, (y * 3.7 + time * 34 * r) % VIEW_H, r * 1.5, 0, TAU);
    ctx.fill();
  }
}

/** The city at night: a skyline of lit windows, and a road to defend. */
function drawCity(ctx: Ctx, time: number): void {
  fillSky(ctx, '#0b1026', '#3a2a5c');
  drawStars(ctx, time);
  for (let i = 0; i < 12; i++) {
    const x = i * 82 - 12;
    const h = 44 + ((i * 53) % 58);
    ctx.fillStyle = i % 2 ? '#161a36' : '#1e2244';
    ctx.fillRect(x, HORIZON_Y - h, 74, h + 2);
    ctx.fillStyle = 'rgba(255,214,110,0.8)';
    for (let row = 0; row * 14 + 20 < h; row++) {
      for (let col = 0; col < 4; col++) {
        // Most windows are lit; which ones never changes, so the skyline does not flicker.
        if ((i * 7 + row * 3 + col * 5) % 4) ctx.fillRect(x + 9 + col * 16, HORIZON_Y - h + 8 + row * 14, 8, 8);
      }
    }
  }
  fillGround(ctx, '#2a2c36', '#44475a');
}

/** A sunny beach: the sea along the skyline, and palm trees. */
function drawBeach(ctx: Ctx, time: number): void {
  fillSky(ctx, '#3fa9f5', '#cdeeff');
  ctx.fillStyle = '#fff1a8';
  ctx.beginPath();
  ctx.arc(680, 84, 30, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#1f7fc4';
  ctx.fillRect(0, HORIZON_Y - 30, VIEW_W, 32);
  // Wave crests, drifting slowly.
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 9; i++) ctx.fillRect(((i * 131 + time * 9) % (VIEW_W + 60)) - 60, HORIZON_Y - 24 + (i % 3) * 8, 46, 2);
  for (const [x, h, lean] of [[90, 74, 16], [230, 54, -12], [820, 66, -18], [915, 48, 10]] as const) {
    ctx.strokeStyle = '#7a5230';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, HORIZON_Y);
    ctx.quadraticCurveTo(x + lean * 0.2, HORIZON_Y - h * 0.5, x + lean, HORIZON_Y - h);
    ctx.stroke();
    ctx.fillStyle = '#2e8b4a';
    for (const turn of [-2.6, -1.9, -1.2, -0.5, 0.3, 3.4]) {
      ctx.beginPath();
      ctx.ellipse(x + lean + Math.cos(turn) * 15, HORIZON_Y - h + Math.sin(turn) * 9 + 4, 17, 5, turn, 0, TAU);
      ctx.fill();
    }
  }
  fillGround(ctx, '#e3c582', '#f6e3b0');
}

/** A volcano at night: lava down its side, and embers rising. */
function drawVolcano(ctx: Ctx, time: number): void {
  fillSky(ctx, '#1a0710', '#b03a1c');
  drawHills(ctx, '#3a1a1c', 140, [[160, 112, 300, 146], [760, 108, VIEW_W, 134]]);
  ctx.fillStyle = '#261114';
  ctx.beginPath();
  ctx.moveTo(250, HORIZON_Y + 2);
  ctx.lineTo(430, 88);
  ctx.lineTo(530, 88);
  ctx.lineTo(720, HORIZON_Y + 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,150,60,0.3)';
  ctx.beginPath();
  ctx.ellipse(480, 88, 74, 20, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.ellipse(480, 89, 50, 6, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#ff8a2a';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(470, 92);
  ctx.quadraticCurveTo(440, 118, 470, 140);
  ctx.quadraticCurveTo(490, 154, 470, HORIZON_Y);
  ctx.moveTo(505, 92);
  ctx.quadraticCurveTo(540, 116, 560, 142);
  ctx.stroke();
  // The same scatter as the stars, rising as embers.
  ctx.fillStyle = 'rgba(255,190,90,0.9)';
  for (const [x, y, r] of STARS) ctx.fillRect(x + Math.sin(time + y) * 8, HORIZON_Y - ((y * 3.7 + time * 22 * r) % HORIZON_Y), r * 2, r * 2);
  fillGround(ctx, '#5e322b', '#93523a');
}

/** The Moon: the Earth in a black sky, grey hills and craters. */
function drawMoon(ctx: Ctx, time: number): void {
  fillSky(ctx, '#02030a', '#161c38');
  drawStars(ctx, time);
  ctx.fillStyle = '#3d8bff';
  ctx.beginPath();
  ctx.arc(290, 72, 34, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#4fc26a';
  for (const [x, y, w, h] of [[276, 60, 14, 9], [304, 82, 11, 13], [296, 52, 8, 5]] as const) {
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0.4, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(286, 76, 25, 4, -0.3, 0, TAU);
  ctx.fill();
  drawHills(ctx, '#868c9c', 138, [[150, 112, 300, 146], [470, 122, 640, 140], [820, 106, VIEW_W, 132]]);
  fillGround(ctx, '#8a90a0', '#bcc1cd');
  // Craters, off to the sides of the lane.
  for (const [x, y, w] of [[60, 250, 44], [900, 300, 54], [30, 400, 60], [935, 440, 50], [130, 196, 26], [850, 206, 30]] as const) {
    ctx.fillStyle = 'rgba(60,66,84,0.5)';
    ctx.beginPath();
    ctx.ellipse(x, y, w, w * 0.3, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(225,229,238,0.5)';
    ctx.beginPath();
    ctx.ellipse(x, y + w * 0.09, w * 0.84, w * 0.2, 0, 0, TAU);
    ctx.fill();
  }
}

/** A jungle: tall trees with vines along the skyline, and fireflies. */
function drawJungle(ctx: Ctx, time: number): void {
  fillSky(ctx, '#0d3b2e', '#6fcf8f');
  drawHills(ctx, '#1f6b45', 140, [[200, 110, 420, 146], [700, 104, VIEW_W, 138]]);
  for (const [x, h] of [[40, 92], [150, 70], [300, 84], [640, 78], [790, 96], [920, 72]] as const) {
    ctx.fillStyle = '#4a3320';
    ctx.fillRect(x - 6, HORIZON_Y - h, 12, h + 2);
    ctx.fillStyle = '#14563a';
    for (const [dx, dy, r] of [[0, 0, 30], [-22, 12, 22], [22, 12, 22]] as const) {
      ctx.beginPath();
      ctx.arc(x + dx, HORIZON_Y - h + dy, r, 0, TAU);
      ctx.fill();
    }
    // A vine, swaying a little.
    ctx.strokeStyle = '#2f9a52';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 18, HORIZON_Y - h + 20);
    ctx.quadraticCurveTo(x + 26 + Math.sin(time * 1.3 + x) * 5, HORIZON_Y - h * 0.5, x + 16, HORIZON_Y - 8);
    ctx.stroke();
  }
  // The same scatter as the stars, drifting as fireflies.
  ctx.fillStyle = 'rgba(230,255,140,0.9)';
  for (const [x, y, r] of STARS) ctx.fillRect(x + Math.sin(time * 0.8 + y) * 12, y + Math.cos(time * 0.6 + x) * 6, r * 2, r * 2);
  fillGround(ctx, '#2f7a3f', '#58a85a');
}

/** Candy land: a pink sky, ice-cream hills and lollipops. */
function drawCandy(ctx: Ctx): void {
  fillSky(ctx, '#ff9ed2', '#ffe6f4');
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (const [x, y, w] of [[180, 52, 70], [520, 40, 84], [840, 66, 64]] as const) {
    ctx.beginPath();
    ctx.ellipse(x, y, w, 14, 0, 0, TAU);
    ctx.ellipse(x - w * 0.3, y - 9, w * 0.45, 14, 0, 0, TAU);
    ctx.fill();
  }
  drawHills(ctx, '#f7c6e0', 140, [[160, 106, 340, 146], [480, 118, 660, 140], [780, 102, VIEW_W, 134]]);
  for (const [x, h, colour] of [[70, 70, '#ff5d8f'], [250, 52, '#5fd0ff'], [700, 60, '#ffd23f'], [900, 76, '#8be05a']] as const) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 2.5, HORIZON_Y - h, 5, h + 2);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, HORIZON_Y - h, 19, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, HORIZON_Y - h, 11, 0.4, 4.6);
    ctx.stroke();
  }
  fillGround(ctx, '#ffc1dd', '#ffe3ef');
}

/** A farm at sunset: a red barn, a windmill turning, and hay bales. */
function drawFarm(ctx: Ctx, time: number): void {
  fillSky(ctx, '#f2784b', '#ffe1a1');
  ctx.fillStyle = '#fff1a8';
  ctx.beginPath();
  ctx.arc(480, HORIZON_Y - 6, 40, Math.PI, TAU);
  ctx.fill();
  drawHills(ctx, '#7aa84a', 142, [[140, 118, 380, 148], [620, 114, VIEW_W, 140]]);
  ctx.fillStyle = '#b3352b';
  ctx.fillRect(110, HORIZON_Y - 58, 96, 60);
  ctx.beginPath();
  ctx.moveTo(100, HORIZON_Y - 58);
  ctx.lineTo(158, HORIZON_Y - 96);
  ctx.lineTo(216, HORIZON_Y - 58);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f4e3c1';
  ctx.fillRect(144, HORIZON_Y - 34, 28, 36);
  ctx.fillStyle = '#8a7a66';
  ctx.fillRect(826, HORIZON_Y - 88, 8, 90);
  ctx.strokeStyle = '#f4e3c1';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const turn = time * 0.9 + (i * TAU) / 4;
    ctx.moveTo(830, HORIZON_Y - 88);
    ctx.lineTo(830 + Math.cos(turn) * 34, HORIZON_Y - 88 + Math.sin(turn) * 34);
  }
  ctx.stroke();
  ctx.fillStyle = '#e8c15a';
  for (const x of [300, 350, 660]) {
    ctx.beginPath();
    ctx.ellipse(x, HORIZON_Y - 10, 20, 13, 0, 0, TAU);
    ctx.fill();
  }
  fillGround(ctx, '#9a7a3e', '#c9a85c');
}

function drawDay(ctx: Ctx): void {
  fillSky(ctx, '#6ec3ff', '#d6f0ff');
  ctx.fillStyle = '#fff1a8';
  ctx.beginPath();
  ctx.arc(150, 60, 30, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const [x, y, w] of [[420, 50, 70], [700, 82, 90], [880, 38, 60]] as const) {
    ctx.beginPath();
    ctx.ellipse(x, y, w, 15, 0, 0, TAU);
    ctx.ellipse(x - w * 0.3, y - 10, w * 0.45, 15, 0, 0, TAU);
    ctx.fill();
  }
  drawHills(ctx, '#6fb86a', 138, [[240, 104, 480, 142], [720, 108, VIEW_W, 136]]);
  fillGround(ctx, '#8ccf6c', '#5fae4a');
}

interface Place {
  readonly draw: (ctx: Ctx, time: number) => void;
  /** The strip the zombies walk down, and the lines across it. */
  readonly lane: string;
  readonly line: string;
}

const PLACES: Readonly<Record<MapId | 'range', Place>> = {
  graveyard: { draw: drawNight, lane: 'rgba(120,104,84,0.42)', line: 'rgba(255,255,255,0.09)' },
  desert: { draw: drawDesert, lane: 'rgba(150,96,52,0.4)', line: 'rgba(255,255,255,0.22)' },
  snow: { draw: drawSnow, lane: 'rgba(120,150,185,0.4)', line: 'rgba(60,90,130,0.22)' },
  city: { draw: drawCity, lane: 'rgba(130,134,150,0.3)', line: 'rgba(255,214,90,0.4)' },
  beach: { draw: drawBeach, lane: 'rgba(190,150,90,0.38)', line: 'rgba(255,255,255,0.4)' },
  volcano: { draw: drawVolcano, lane: 'rgba(255,170,90,0.26)', line: 'rgba(255,214,90,0.35)' },
  moon: { draw: drawMoon, lane: 'rgba(70,76,96,0.3)', line: 'rgba(255,255,255,0.35)' },
  jungle: { draw: drawJungle, lane: 'rgba(120,92,56,0.45)', line: 'rgba(255,255,255,0.2)' },
  candy: { draw: drawCandy, lane: 'rgba(255,255,255,0.45)', line: 'rgba(255,93,143,0.4)' },
  farm: { draw: drawFarm, lane: 'rgba(120,84,44,0.4)', line: 'rgba(255,255,255,0.25)' },
  range: { draw: drawDay, lane: 'rgba(214,190,130,0.55)', line: 'rgba(255,255,255,0.4)' },
};

/** The strip the zombies walk down, and faint lines across it to judge distance by. */
function drawLane(ctx: Ctx, place: Place): void {
  const farL = project(-1, 1);
  const farR = project(1, 1);
  const nearL = project(-1, 0);
  const nearR = project(1, 0);
  ctx.fillStyle = place.lane;
  ctx.beginPath();
  ctx.moveTo(farL.x - 14, farL.y);
  ctx.lineTo(farR.x + 14, farR.y);
  ctx.lineTo(nearR.x + 40, VIEW_H);
  ctx.lineTo(nearL.x - 40, VIEW_H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = place.line;
  ctx.lineWidth = 2;
  for (const d of [0.8, 0.6, 0.4, 0.2]) {
    const a = project(-1.05, d);
    const b = project(1.05, d);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

/** Planks along the bottom, in front of everything on the field. They crack as the fence weakens. */
function drawFence(ctx: Ctx, run: Run): void {
  const top = FENCE_Y - 8;
  const health = run.mode === 'practice' ? 1 : run.fence / FENCE_MAX;
  for (let i = 0; i < 20; i++) {
    const x = i * 48;
    const lean = health < 0.35 && i % 3 === 0 ? 5 : 0;
    ctx.fillStyle = i % 2 === 0 ? '#9a6b3c' : '#8a5d32';
    ctx.beginPath();
    ctx.moveTo(x + 2, VIEW_H);
    ctx.lineTo(x + 2 + lean, top + 8);
    ctx.lineTo(x + 24 + lean, top - (i % 2 === 0 ? 4 : 0));
    ctx.lineTo(x + 46 + lean, top + 8);
    ctx.lineTo(x + 46, VIEW_H);
    ctx.closePath();
    ctx.fill();
    if (health < 0.7 && i % 4 === 1) {
      ctx.strokeStyle = '#3a2412';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 14, top + 12);
      ctx.lineTo(x + 24, top + 30);
      ctx.lineTo(x + 18, top + 46);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#6e4826';
  ctx.fillRect(0, top + 22, VIEW_W, 9);
  ctx.fillRect(0, top + 52, VIEW_W, 9);
}

// ---------------------------------------------------------------- what stands on it

function drawBoard(ctx: Ctx, x: number, d: number): void {
  const board = boardOf(x, d);
  const foot = project(x, d);
  ctx.strokeStyle = '#7a5530';
  ctx.lineWidth = Math.max(2, board.r * 0.16);
  ctx.beginPath();
  ctx.moveTo(board.x, board.y);
  ctx.lineTo(foot.x, foot.y);
  ctx.stroke();
  const rings: readonly (readonly [number, string])[] = [[1, '#f4f4f4'], [0.78, '#e2483d'], [0.58, '#f4f4f4'], [BULLSEYE, '#ffd23f']];
  for (const [share, colour] of rings) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(board.x, board.y, board.r * share, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = '#3a2412';
  ctx.lineWidth = Math.max(1.5, board.r * 0.07);
  ctx.beginPath();
  ctx.arc(board.x, board.y, board.r, 0, TAU);
  ctx.stroke();
}

function drawOneZombie(ctx: Ctx, run: Run, zombie: Zombie): void {
  const build = buildOf(zombie.type);
  const spot = project(zombie.x, zombie.d);
  const s = spot.scale * build.size;
  const frozen = run.powers.freeze > 0;
  ctx.save();
  ctx.translate(spot.x, spot.y);
  ctx.scale(s, s);
  if (zombie.cardboard) {
    // A cut-out on a stick: the practice range's stand-in for the real thing.
    ctx.fillStyle = '#7a5530';
    ctx.fillRect(-3, -20, 6, 24);
    ctx.fillStyle = '#c99a62';
    ctx.beginPath();
    if (build.trick === 'crawl') ctx.roundRect(-48, -48, 96, 52, 12);
    else ctx.roundRect(-36, -130, 72, 132, 16);
    ctx.fill();
  }
  if (isFaded(zombie)) ctx.globalAlpha = 0.25;
  drawZombie(ctx, zombie.type, {
    time: run.time,
    seed: zombie.id,
    hurt: zombie.hurt > 0,
    helmet: zombie.helmet,
    raging: zombie.haste > 1,
    lift: liftOf(zombie),
    still: frozen || zombie.cardboard,
  });
  ctx.globalAlpha = 1;
  const tall = build.trick === 'crawl' ? 46 : 128;
  if (frozen) {
    ctx.fillStyle = 'rgba(170,225,255,0.4)';
    ctx.beginPath();
    ctx.roundRect(-32, -tall, 64, tall + 2, 10);
    ctx.fill();
  }
  if (zombie.hp < zombie.maxHp) {
    // Thicker for a far-off zombie, so the bar is the same on the picture at any distance.
    const h = 5 / Math.max(0.5, s);
    const w = 44;
    ctx.fillStyle = 'rgba(8,14,28,0.75)';
    ctx.fillRect(-w / 2 - 1, -tall - h - 5, w + 2, h + 2);
    ctx.fillStyle = '#ff6b5e';
    ctx.fillRect(-w / 2, -tall - h - 4, w * Math.max(0, zombie.hp / zombie.maxHp), h);
  }
  ctx.restore();
}

function drawBalloons(ctx: Ctx, run: Run): void {
  for (const balloon of run.balloons) {
    const sway = Math.sin(run.time * 2 + balloon.id) * 3;
    const x = balloon.x + sway;
    const y = balloon.y;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y + BALLOON_RADIUS);
    ctx.quadraticCurveTo(x + 6, y + BALLOON_RADIUS + 12, x - 2, y + BALLOON_RADIUS + 24);
    ctx.stroke();
    ctx.fillStyle = POWER_COLOURS[balloon.power];
    ctx.beginPath();
    ctx.ellipse(x, y, BALLOON_RADIUS * 0.9, BALLOON_RADIUS, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.ellipse(x - 8, y - 9, 5, 8, 0.5, 0, TAU);
    ctx.fill();
    say(ctx, POWER_ICONS[balloon.power], x, y + 1, 18, '#1b2233', 'center', 900);
  }
}

/** Smoke, sparks and blasts: part of the world, so the scope magnifies them too. */
function drawBurst(ctx: Ctx, fx: Fx): void {
  const life = Math.min(1, fx.age / FX_SECONDS[fx.type]);
  if (fx.type === 'puff') {
    ctx.globalAlpha = 1 - life;
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * TAU;
      const reach = (16 + life * 46) * fx.size;
      ctx.fillStyle = i % 2 === 0 ? fx.color : '#ffffff';
      ctx.beginPath();
      ctx.arc(fx.x + Math.cos(angle) * reach, fx.y + Math.sin(angle) * reach * 0.8, (13 - life * 6) * fx.size, 0, TAU);
      ctx.fill();
    }
  } else if (fx.type === 'spark') {
    ctx.globalAlpha = 1 - life;
    ctx.strokeStyle = '#fff6c4';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const angle = Math.PI / 4 + (i * Math.PI) / 2;
      ctx.moveTo(fx.x + Math.cos(angle) * 4, fx.y + Math.sin(angle) * 4);
      ctx.lineTo(fx.x + Math.cos(angle) * (9 + life * 8), fx.y + Math.sin(angle) * (9 + life * 8));
    }
    ctx.stroke();
  } else if (fx.type === 'blast') {
    ctx.globalAlpha = 0.6 * (1 - life);
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.arc(fx.x, fx.y, fx.r * (0.4 + life * 0.6), 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * The words a shot throws up ("HEADSHOT!", "+15", a power-up's name). Drawn over the scope at
 * their plain size: magnified inside it they would cover the very thing being aimed at.
 */
function drawWords(ctx: Ctx, fx: Fx, labels: ZombieLabels): void {
  const life = Math.min(1, fx.age / FX_SECONDS[fx.type]);
  ctx.globalAlpha = 1 - life * life;
  if (fx.type === 'label') {
    const colour = fx.label === 'miss' || fx.label === 'through' ? '#c9d4e6' : fx.label === 'heal' ? '#7dffb0' : '#ffe14d';
    shout(ctx, labels.fx[fx.label], fx.x, fx.y - 22 - life * 26, fx.label === 'miss' ? 13 : 17, colour);
  } else if (fx.type === 'points') {
    shout(ctx, `+${fx.points}`, fx.x, fx.y - life * 30, 16, '#ffffff');
  } else if (fx.type === 'power') {
    shout(ctx, `${POWER_ICONS[fx.power]} ${labels.power[fx.power]}`, Math.min(VIEW_W - 110, Math.max(110, fx.x)), fx.y + 34 - life * 16, 20, POWER_COLOURS[fx.power]);
  }
  ctx.globalAlpha = 1;
}

/** Everything that is part of the world, which is also what the scope magnifies. */
function drawWorld(ctx: Ctx, run: Run, map: MapId): void {
  const place = PLACES[run.mode === 'practice' ? 'range' : map];
  place.draw(ctx, run.time);
  drawLane(ctx, place);

  // Furthest first, so whatever stands nearer is drawn over it.
  const standing: { d: number; draw: () => void }[] = [
    ...run.targets.map((target) => ({ d: target.d, draw: () => drawBoard(ctx, target.x, target.d) })),
    ...run.zombies.map((zombie) => ({ d: zombie.d, draw: () => drawOneZombie(ctx, run, zombie) })),
  ];
  standing.sort((a, b) => b.d - a.d);
  for (const thing of standing) thing.draw();

  drawFence(ctx, run);
  drawBalloons(ctx, run);
  for (const fx of run.fx) drawBurst(ctx, fx);
}

// ---------------------------------------------------------------- the rifle

function drawCrosshair(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.strokeStyle = 'rgba(10,14,24,0.9)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x - r, y);
  ctx.lineTo(x - 6, y);
  ctx.moveTo(x + 6, y);
  ctx.lineTo(x + r, y);
  ctx.moveTo(x, y - r);
  ctx.lineTo(x, y - 6);
  ctx.moveTo(x, y + 6);
  ctx.lineTo(x, y + r);
  ctx.stroke();
  ctx.fillStyle = '#ff3b3b';
  ctx.beginPath();
  ctx.arc(x, y, 2.2, 0, TAU);
  ctx.fill();
}

/** The scope: the world again, twice the size, inside a ring round the aim point. */
function drawScope(ctx: Ctx, run: Run, map: MapId, x: number, y: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, SCOPE_RADIUS, 0, TAU);
  ctx.clip();
  ctx.translate(x, y);
  ctx.scale(SCOPE_ZOOM, SCOPE_ZOOM);
  ctx.translate(-x, -y);
  drawWorld(ctx, run, map);
  ctx.restore();

  ctx.strokeStyle = '#10141f';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(x, y, SCOPE_RADIUS, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, SCOPE_RADIUS - 5, 0, TAU);
  ctx.stroke();
  drawCrosshair(ctx, x, y, SCOPE_RADIUS - 6);
}

// ---------------------------------------------------------------- readouts

function drawAmmo(ctx: Ctx, run: Run, labels: ZombieLabels): void {
  const weapon = WEAPONS[run.weapon];
  const x = 14;
  const y = VIEW_H - 56;
  panel(ctx, x, y, 176, 44, 12, 'rgba(8,14,28,0.72)');
  if (run.powers.rapid > 0) {
    say(ctx, `${POWER_ICONS.rapid} ∞`, x + 88, y + 23, 22, '#ffd23f', 'center', 900);
  } else if (run.reload > 0) {
    say(ctx, labels.reloading, x + 88, y + 15, 13, '#ffe28a', 'center', 800);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x + 14, y + 28, 148, 7);
    ctx.fillStyle = '#ffe28a';
    ctx.fillRect(x + 14, y + 28, 148 * (1 - run.reload / weapon.reload), 7);
  } else if (weapon.mag > 5) {
    // Too many rounds to draw one by one.
    say(ctx, `${run.ammo} / ${weapon.mag}`, x + 88, y + 23, 20, '#f2c14e', 'center', 900);
  } else {
    for (let i = 0; i < weapon.mag; i++) {
      // A round: brass case, pointed tip. Spent ones are left as outlines.
      const bx = x + 18 + i * 30;
      ctx.fillStyle = i < run.ammo ? '#f2c14e' : 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.moveTo(bx, y + 36);
      ctx.lineTo(bx, y + 18);
      ctx.quadraticCurveTo(bx + 8, y + 2, bx + 16, y + 18);
      ctx.lineTo(bx + 16, y + 36);
      ctx.closePath();
      ctx.fill();
    }
  }

  const key = RELOAD_BUTTON;
  const ready = run.ammo < weapon.mag && run.reload <= 0 && run.powers.rapid <= 0;
  panel(ctx, key.x, key.y + 4, key.w, key.h - 4, 12, 'rgba(0,0,0,0.35)');
  panel(ctx, key.x, key.y, key.w, key.h - 4, 12, ready ? '#7be0ff' : 'rgba(123,224,255,0.35)');
  say(ctx, labels.reload, key.x + key.w / 2, key.y + (key.h - 4) / 2, 15, '#06121f', 'center', 900);

  const swap = WEAPON_BUTTON;
  panel(ctx, swap.x, swap.y + 4, swap.w, swap.h - 4, 12, 'rgba(0,0,0,0.35)');
  panel(ctx, swap.x, swap.y, swap.w, swap.h - 4, 12, '#ffd23f');
  say(ctx, labels.weapon[run.weapon], swap.x + swap.w / 2, swap.y + (swap.h - 4) / 2, 13, '#06121f', 'center', 900);
}

function drawPowers(ctx: Ctx, run: Run, labels: ZombieLabels): void {
  const active = TIMED_POWERS.filter((id) => run.powers[id] > 0);
  const w = 132;
  let x = VIEW_W / 2 - (active.length * (w + 8) - 8) / 2;
  for (const id of active) {
    panel(ctx, x, VIEW_H - 50, w, 36, 10, 'rgba(8,14,28,0.78)');
    say(ctx, `${POWER_ICONS[id]} ${labels.power[id]}`, x + w / 2, VIEW_H - 37, 12, POWER_COLOURS[id], 'center', 800);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x + 10, VIEW_H - 24, w - 20, 4);
    ctx.fillStyle = POWER_COLOURS[id];
    ctx.fillRect(x + 10, VIEW_H - 24, (w - 20) * (run.powers[id] / POWER_SECONDS[id]), 4);
    x += w + 8;
  }
}

function drawHud(ctx: Ctx, run: Run, labels: ZombieLabels): void {
  panel(ctx, 10, 10, 206, 44, 12, 'rgba(8,14,28,0.72)');
  if (run.mode === 'practice') {
    say(ctx, labels.practice, 22, 32, 15, '#9be7ff');
    panel(ctx, VIEW_W / 2 - 170, 10, 340, 44, 12, 'rgba(8,14,28,0.72)');
    say(ctx, labels.hits(run.hits, run.shots, accuracy(run)), VIEW_W / 2, 23, 14, '#f5f8ff', 'center');
    say(ctx, labels.streak(run.streak, run.bestStreak), VIEW_W / 2, 42, 12, '#ffe28a', 'center', 700);
  } else {
    say(ctx, labels.wave(run.wave), 22, 24, 17, '#f5f8ff', 'left', 900);
    say(ctx, labels.zombiesLeft(run.queue.length + run.zombies.length), 22, 43, 11, '#bdcce0', 'left', 700);

    const bw = 250;
    const bx = VIEW_W / 2 - bw / 2;
    const share = Math.max(0, run.fence / FENCE_MAX);
    panel(ctx, bx - 12, 10, bw + 24, 44, 12, 'rgba(8,14,28,0.72)');
    say(ctx, `${labels.fence} ${Math.ceil(run.fence)}`, VIEW_W / 2, 23, 12, '#f5f8ff', 'center');
    panel(ctx, bx, 34, bw, 11, 5.5, 'rgba(255,255,255,0.16)');
    if (share > 0) panel(ctx, bx, 34, Math.max(11, bw * share), 11, 5.5, share > 0.5 ? '#7ed957' : share > 0.25 ? '#ffd23f' : '#ff5d5d');
  }

  panel(ctx, PAUSE_BUTTON.x - 178, 10, 168, 44, 12, 'rgba(8,14,28,0.72)');
  say(ctx, `${labels.score} ${run.score}`, PAUSE_BUTTON.x - 94, 32, 15, '#ffe28a', 'center', 900);
  panel(ctx, PAUSE_BUTTON.x, PAUSE_BUTTON.y, PAUSE_BUTTON.w, PAUSE_BUTTON.h, 12, 'rgba(8,14,28,0.72)');
  ctx.fillStyle = '#f5f8ff';
  ctx.fillRect(PAUSE_BUTTON.x + 16, PAUSE_BUTTON.y + 13, 5, 18);
  ctx.fillRect(PAUSE_BUTTON.x + 27, PAUSE_BUTTON.y + 13, 5, 18);

  drawAmmo(ctx, run, labels);
  drawPowers(ctx, run, labels);
}

/** The wave's name as it starts, with a picture of the zombie it brings in; and "cleared" when it ends. */
function drawBanner(ctx: Ctx, run: Run, labels: ZombieLabels): void {
  if (run.mode !== 'waves') return;
  const total = run.stage === 'intro' ? INTRO_SECONDS : run.stage === 'clear' ? CLEAR_SECONDS : 0;
  if (total === 0) return;
  const fade = Math.min(1, run.stageTime / 0.25, (total - run.stageTime) / 0.4);
  if (fade <= 0) return;
  ctx.globalAlpha = fade;
  const cy = 236;
  if (run.stage === 'clear') {
    shout(ctx, labels.cleared(waveBonus(run.wave)), VIEW_W / 2, cy, 38, '#7dffb0');
  } else {
    const kind = run.newKind;
    panel(ctx, VIEW_W / 2 - 260, cy - 62, 520, kind ? 124 : 84, 20, 'rgba(8,14,28,0.72)');
    shout(ctx, labels.wave(run.wave), VIEW_W / 2 + (kind ? 44 : 0), cy - (kind ? 26 : 20), 44, '#ffffff');
    if (kind) {
      shout(ctx, labels.newKind(labels.kind[kind]), VIEW_W / 2 + 44, cy + 26, 19, '#ffe28a');
      // On the field the giant is 2.3 times a plain zombie; here it is only a little bigger, so it fits.
      const s = 0.6 * Math.min(1.3, Math.max(0.85, buildOf(kind).size));
      ctx.save();
      ctx.translate(VIEW_W / 2 - 196, cy + 50);
      ctx.scale(s, s);
      drawZombie(ctx, kind, { time: run.time, helmet: 2 });
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}

/** One whole frame of a run. */
export function drawFrame(ctx: Ctx, run: Run, view: FrameView): void {
  ctx.save();
  if (run.shake > 0) ctx.translate(Math.sin(run.time * 90) * 5 * (run.shake / 0.25), Math.cos(run.time * 70) * 3 * (run.shake / 0.25));
  const map = view.map ?? 'graveyard';
  drawWorld(ctx, run, map);
  ctx.restore();
  drawHud(ctx, run, view.labels);
  drawBanner(ctx, run, view.labels);
  // After the readouts, so none of them ever sits between the player and what they are aiming at.
  if (view.aim) {
    if (view.scope) drawScope(ctx, run, map, view.aim.x, view.aim.y);
    else drawCrosshair(ctx, view.aim.x, view.aim.y, 16);
  }
  for (const fx of run.fx) drawWords(ctx, fx, view.labels);
}
