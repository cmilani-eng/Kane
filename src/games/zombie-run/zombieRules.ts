/**
 * Zombie Run — the rules, with no browser or Phaser code: the rifle, the zombies, the fence, the
 * power-ups and the practice range. A run is plain data; `stepRun` moves it on by a slice of time
 * and `shoot` fires one round at a point on the picture. Both say what happened, so the scene can
 * play sounds. Every random choice comes from the `rng` passed in, so tests can replay a run.
 *
 * Two modes share everything here. In `waves` zombies come wave by wave and bite the fence. In
 * `practice` there is no fence to lose: boards stand on the range and cardboard copies of the
 * zombies the player has met walk past, to shoot at for as long as they like.
 *
 * Called by: ./ZombieRunScene.ts, ./zombieArt.ts
 * Tested by: ./zombieRules.test.ts, ./zombiePractice.test.ts, ./zombieBalance.test.ts
 */
import {
  HORIZON_Y,
  VIEW_W,
  boardOf,
  boardZoneAt,
  figureOf,
  project,
  zoneAt,
} from './zombieField';
import { KINDS, buildOf, indexKindOf, type KindId, type ZombieType } from './zombieKinds';
import { bossGrowth, buildWave, newKindInWave, specialGrowth, waveToughness, type Spawn } from './zombieWaves';

type Rng = () => number;

// ---------------------------------------------------------------- the rifle

export const WEAPON_IDS = ['sniper', 'scatter', 'popper', 'revolver', 'cannon', 'crossbow', 'soaker'] as const;
export type WeaponId = (typeof WEAPON_IDS)[number];

export interface Weapon {
  readonly mag: number;
  /** Seconds between two shots. */
  readonly bolt: number;
  readonly reload: number;
  readonly body: number;
  readonly head: number;
  /** How far a shot spreads on the picture at arm's length, hurting everything inside. 0 for a single round. */
  readonly spread: number;
}

/**
 * The sniper rifle hits hard and slowly, the scatter gun hurts a whole clump, the popper sprays small rounds.
 * The revolver forgives a body shot, and the cannon is one big blast and a long reload.
 * The crossbow is one bolt with the hardest head shot and a quick reload; the soaker sprays small splashes.
 */
export const WEAPONS: Readonly<Record<WeaponId, Weapon>> = {
  sniper: { mag: 5, bolt: 0.5, reload: 1.3, body: 50, head: 150, spread: 0 },
  scatter: { mag: 2, bolt: 0.45, reload: 1.4, body: 60, head: 90, spread: 70 },
  popper: { mag: 18, bolt: 0.11, reload: 1.8, body: 20, head: 45, spread: 0 },
  revolver: { mag: 6, bolt: 0.3, reload: 1.5, body: 65, head: 100, spread: 0 },
  cannon: { mag: 1, bolt: 0.5, reload: 1.8, body: 110, head: 110, spread: 115 },
  crossbow: { mag: 1, bolt: 0.3, reload: 0.9, body: 80, head: 200, spread: 0 },
  soaker: { mag: 8, bolt: 0.25, reload: 1.6, body: 25, head: 40, spread: 60 },
};

/** The sniper rifle's own numbers: every run starts with it. */
export const MAG_SIZE = WEAPONS.sniper.mag;
/** Seconds to work the bolt between two shots. */
export const BOLT_TIME = WEAPONS.sniper.bolt;
export const RELOAD_TIME = WEAPONS.sniper.reload;
export const BODY_DAMAGE = WEAPONS.sniper.body;
export const HEAD_DAMAGE = WEAPONS.sniper.head;
/** A headshot pop scores half as much again. */
export const HEAD_BONUS = 1.5;

// ---------------------------------------------------------------- the fence

export const FENCE_MAX = 100;
/** Seconds between two bites from a zombie that has reached the fence. */
export const BITE_EVERY = 1.2;
/** What a cleared wave mends. */
export const WAVE_REPAIR = 20;

// ---------------------------------------------------------------- power-ups

export const POWER_IDS = ['rapid', 'blast', 'freeze', 'double', 'repair', 'shove', 'zap', 'heavy', 'shield', 'slow', 'sharp', 'hammer', 'thorns', 'lucky', 'treasure'] as const;
export type PowerId = (typeof POWER_IDS)[number];
/** Power-ups that last a while. The others (`repair`, `shove`, `zap`, `hammer`) act at once. */
export const TIMED_POWERS = ['rapid', 'blast', 'freeze', 'double', 'heavy', 'shield', 'slow', 'sharp', 'thorns', 'lucky'] as const;
export type TimedPowerId = (typeof TIMED_POWERS)[number];

export const POWER_SECONDS: Record<TimedPowerId, number> = { rapid: 8, blast: 8, freeze: 5, double: 12, heavy: 10, shield: 8, slow: 8, sharp: 8, thorns: 10, lucky: 12 };
export const REPAIR_AMOUNT = 35;
/** What Lightning takes off every zombie on the field. */
export const ZAP_DAMAGE = 100;
/** What a Mega Hammer takes off the one zombie nearest the fence. */
export const HAMMER_DAMAGE = 500;
/** Spiky Fence: what a zombie loses each time it bites. Lucky Clover: how much sooner the next balloon comes. Treasure Chest: its points. */
export const THORN_DAMAGE = 50;
export const LUCKY_PACE = 3;
export const TREASURE_POINTS = 200;
/** How much of their pace zombies keep in Sticky Mud. */
export const SLOW_PACE = 0.5;
/** A Stinker's cloud: how far it reaches on the picture at arm's length, and what it takes off. */
export const BURST_RADIUS = 120;
export const BURST_DAMAGE = 100;
/** A Hopper leaps for the first `HOP_LEAP` seconds of every `HOP_EVERY`, this high in its own units. */
export const HOP_EVERY = 2;
export const HOP_LEAP = 0.5;
export const HOP_HEIGHT = 45;
/** Seconds between two green zombies a Caller brings in. */
export const CALL_EVERY = 5;
/** How far back a Big Gust throws every zombie, in field lengths. */
export const SHOVE_BACK = 0.3;
/** Bolt time with Rapid Fire, which also needs no reloading. */
export const RAPID_BOLT = 0.14;
/** How far a Blast Round reaches on the picture, for something standing at arm's length. */
export const BLAST_RADIUS = 95;
export const BALLOON_RADIUS = 24;
/** The band of sky the balloons drift through: below the readouts, above the field. */
export const BALLOON_SKY_TOP = 86;
export const BALLOON_SKY_DEPTH = 50;

const isTimed = (power: PowerId): power is TimedPowerId => (TIMED_POWERS as readonly string[]).includes(power);

// ---------------------------------------------------------------- what is on the field

export interface Zombie {
  readonly id: number;
  readonly type: ZombieType;
  /** Cardboard copies on the practice range never reach for the fence. */
  readonly cardboard: boolean;
  x: number;
  /** Where it would walk without swaying. */
  readonly lane: number;
  d: number;
  hp: number;
  readonly maxHp: number;
  /** Seconds since it arrived: drives the sway, the fading and the medic's rounds. */
  age: number;
  /** Speed against its kind's own; a Rager's climbs with every hit. */
  haste: number;
  /** Headshots its bucket will still soak up. */
  helmet: number;
  /** Seconds until its next bite, once at the fence. */
  biteIn: number;
  /** Seconds left of the flash after a hit. */
  hurt: number;
  /** Seconds until a medic next patches the others up, or a caller next calls. */
  healIn: number;
}

export interface Balloon {
  readonly id: number;
  readonly power: PowerId;
  x: number;
  y: number;
  readonly vx: number;
  readonly vy: number;
}

/** A board on the practice range. Each of the three stands in its own band of the field. */
export interface Target {
  readonly id: number;
  readonly band: number;
  x: number;
  readonly d: number;
  /** Lane widths per second; 0 for a board that stands still. */
  vx: number;
}

export type FxLabel = 'head' | 'bullseye' | 'miss' | 'clank' | 'heal' | 'through' | 'special';

export type Fx =
  | { readonly type: 'puff'; readonly x: number; readonly y: number; readonly size: number; readonly color: string; age: number }
  | { readonly type: 'spark'; readonly x: number; readonly y: number; age: number }
  | { readonly type: 'blast'; readonly x: number; readonly y: number; readonly r: number; age: number }
  | { readonly type: 'label'; readonly x: number; readonly y: number; readonly label: FxLabel; age: number }
  | { readonly type: 'points'; readonly x: number; readonly y: number; readonly points: number; age: number }
  | { readonly type: 'power'; readonly x: number; readonly y: number; readonly power: PowerId; age: number };

export const FX_SECONDS: Record<Fx['type'], number> = { puff: 0.45, spark: 0.18, blast: 0.35, label: 0.8, points: 0.8, power: 1.4 };

export type Mode = 'waves' | 'practice';
/** `intro`: the wave's name is up and its zombies are starting to arrive. `clear`: a breather. */
export type Stage = 'intro' | 'fight' | 'clear' | 'over';

export const INTRO_SECONDS = 2.6;
export const CLEAR_SECONDS = 2.2;

export interface Run {
  readonly mode: Mode;
  time: number;
  wave: number;
  stage: Stage;
  /** Seconds in this stage. */
  stageTime: number;
  /** Seconds since this wave's first zombie was due. */
  waveTime: number;
  queue: Spawn[];
  /** The kind this wave introduces, for the banner. */
  newKind: KindId | null;
  zombies: Zombie[];
  balloons: Balloon[];
  targets: Target[];
  fx: Fx[];
  fence: number;
  score: number;
  shots: number;
  hits: number;
  headshots: number;
  streak: number;
  bestStreak: number;
  weapon: WeaponId;
  ammo: number;
  /** Seconds until the bolt is home and the rifle can fire again. */
  bolt: number;
  /** Seconds left of a reload; 0 when not reloading. */
  reload: number;
  powers: Record<TimedPowerId, number>;
  balloonIn: number;
  /** Seconds until the next cardboard zombie (practice). */
  dummyIn: number;
  /** Seconds until each practice band's board is stood up again; 0 while it stands. */
  bandIn: number[];
  /** The kinds a practice run sends cardboard copies of. */
  readonly practiceKinds: readonly KindId[];
  /** Every kind met this run, in the order met. */
  seen: KindId[];
  popped: Partial<Record<KindId, number>>;
  /** Seconds left of the screen shake after a bite. */
  shake: number;
  nextId: number;
  over: boolean;
}

export type RunEvent =
  | 'shot'
  | 'hit'
  | 'head'
  | 'pop'
  | 'miss'
  | 'clank'
  | 'reload'
  | 'reloaded'
  | 'bite'
  | 'power'
  | 'wave'
  | 'clear'
  | 'over';

const BAND_DISTANCES = [0.14, 0.46, 0.8] as const;
const BAND_SPEEDS = [0, 0.32, 0.18] as const;

export function createRun(mode: Mode, rng: Rng, practiceKinds: readonly KindId[] = ['green']): Run {
  const run: Run = {
    mode,
    time: 0,
    wave: mode === 'waves' ? 1 : 0,
    stage: mode === 'waves' ? 'intro' : 'fight',
    stageTime: 0,
    waveTime: 0,
    queue: [],
    newKind: null,
    zombies: [],
    balloons: [],
    targets: [],
    fx: [],
    fence: FENCE_MAX,
    score: 0,
    shots: 0,
    hits: 0,
    headshots: 0,
    streak: 0,
    bestStreak: 0,
    weapon: 'sniper',
    ammo: MAG_SIZE,
    bolt: 0,
    reload: 0,
    powers: { rapid: 0, blast: 0, freeze: 0, double: 0, heavy: 0, shield: 0, slow: 0, sharp: 0, thorns: 0, lucky: 0 },
    balloonIn: mode === 'waves' ? 9 : 5,
    dummyIn: 1.5,
    bandIn: BAND_DISTANCES.map(() => 0),
    practiceKinds: practiceKinds.length > 0 ? practiceKinds : ['green'],
    seen: [],
    popped: {},
    shake: 0,
    nextId: 1,
    over: false,
  };
  if (mode === 'waves') beginWave(run, rng);
  else BAND_DISTANCES.forEach((_, band) => standBoard(run, band, rng));
  return run;
}

function beginWave(run: Run, rng: Rng): void {
  run.queue = buildWave(run.wave, rng);
  run.newKind = newKindInWave(run.wave);
  run.stage = 'intro';
  run.stageTime = 0;
  run.waveTime = 0;
}

function meet(run: Run, type: ZombieType): void {
  const kind = indexKindOf(type);
  if (!run.seen.includes(kind)) run.seen.push(kind);
}

function addZombie(run: Run, type: ZombieType, x: number, d: number, cardboard: boolean): Zombie {
  const build = buildOf(type);
  const growth = build.boss ? bossGrowth(run.wave) : build.special ? specialGrowth(run.wave) : 1;
  const hp = Math.round(build.hp * (cardboard ? 1 : waveToughness(run.wave) * growth));
  const zombie: Zombie = {
    id: run.nextId++,
    type,
    cardboard,
    x,
    lane: x,
    d,
    hp,
    maxHp: hp,
    age: 0,
    haste: 1,
    helmet: build.trick === 'helmet' ? 2 : 0,
    biteIn: 0.6,
    hurt: 0,
    healIn: 2.5,
  };
  run.zombies.push(zombie);
  if (!cardboard) meet(run, type);
  return zombie;
}

function standBoard(run: Run, band: number, rng: Rng): void {
  const speed = BAND_SPEEDS[band] ?? 0;
  run.targets.push({
    id: run.nextId++,
    band,
    x: (rng() * 2 - 1) * 0.8,
    d: BAND_DISTANCES[band] ?? 0.5,
    vx: speed === 0 ? 0 : rng() < 0.5 ? speed : -speed,
  });
}

// ---------------------------------------------------------------- reading a run

/** True while a Purple Phantom is see-through: shots go straight through it. Never at the fence. */
export function isFaded(zombie: Zombie): boolean {
  return buildOf(zombie.type).trick === 'fade' && zombie.d > 0.06 && zombie.age % 3.2 > 2;
}

/** How far off the ground a Hopper is in mid-leap, in its own units. 0 for anything standing, and for cardboard. */
export function liftOf(zombie: Zombie): number {
  if (buildOf(zombie.type).trick !== 'hop' || zombie.cardboard || zombie.d <= 0) return 0;
  const leap = (zombie.age % HOP_EVERY) / HOP_LEAP;
  return leap < 1 ? Math.sin(leap * Math.PI) * HOP_HEIGHT : 0;
}

export function isReloading(run: Run): boolean {
  return run.reload > 0;
}

/** Shots that hit, as a whole percentage; 0 before the first shot. */
export function accuracy(run: Run): number {
  return run.shots === 0 ? 0 : Math.round((run.hits / run.shots) * 100);
}

// ---------------------------------------------------------------- shooting

/** Put a fresh magazine in. Does nothing with a full one, mid-reload or under Rapid Fire. */
export function reload(run: Run): RunEvent[] {
  if (run.over || run.reload > 0 || run.ammo >= WEAPONS[run.weapon].mag || run.powers.rapid > 0) return [];
  run.reload = WEAPONS[run.weapon].reload;
  return ['reload'];
}

/** Take up another weapon. It comes out empty, so a swap costs that weapon's reload. */
export function switchWeapon(run: Run, id: WeaponId): RunEvent[] {
  if (run.over || run.weapon === id) return [];
  run.weapon = id;
  run.ammo = 0;
  run.bolt = 0;
  run.reload = WEAPONS[id].reload;
  return ['reload'];
}

function scoreFor(run: Run, points: number, head: boolean): number {
  return Math.round(points * (head ? HEAD_BONUS : 1) * (run.powers.double > 0 ? 2 : 1));
}

function spawnBalloonAt(run: Run, power: PowerId, x: number, y: number, vx: number, vy: number): void {
  run.balloons.push({ id: run.nextId++, power, x, y, vx, vy });
}

function randomPower(run: Run, rng: Rng): PowerId {
  // There is no fence to mend or guard on the practice range.
  const pool = run.mode === 'practice' ? POWER_IDS.filter((id) => id !== 'repair' && id !== 'shield' && id !== 'thorns') : POWER_IDS;
  return pool[Math.floor(rng() * pool.length)] ?? 'rapid';
}

function pop(run: Run, zombie: Zombie, head: boolean, rng: Rng, events: RunEvent[]): void {
  const build = buildOf(zombie.type);
  const spot = project(zombie.x, zombie.d);
  const size = spot.scale * build.size;
  run.zombies = run.zombies.filter((other) => other !== zombie);
  const points = scoreFor(run, build.points, head);
  run.score += points;
  const kind = indexKindOf(zombie.type);
  if (!zombie.cardboard) run.popped[kind] = (run.popped[kind] ?? 0) + 1;
  run.fx.push({ type: 'puff', x: spot.x, y: spot.y - 55 * size, size, color: build.skin, age: 0 });
  run.fx.push({ type: 'points', x: spot.x, y: spot.y - 110 * size, points, age: 0 });

  if (build.trick === 'split') {
    for (const side of [-1, 1]) {
      const mini = addZombie(run, 'mini', Math.max(-0.95, Math.min(0.95, zombie.x + side * 0.09)), zombie.d, zombie.cardboard);
      mini.age = rng() * 2;
    }
  }
  if (build.trick === 'loot' || build.boss) {
    spawnBalloonAt(run, randomPower(run, rng), spot.x, spot.y - 80 * size, (rng() - 0.5) * 20, -42);
  }
  if (build.trick === 'burst') {
    const reach = BURST_RADIUS * size;
    run.fx.push({ type: 'blast', x: spot.x, y: spot.y - 55 * size, r: reach, age: 0 });
    for (const other of [...run.zombies]) {
      // One cloud can set off the next Stinker, which may already have popped this one.
      if (!run.zombies.includes(other)) continue;
      const at = project(other.x, other.d);
      if (Math.hypot(at.x - spot.x, at.y - spot.y) <= reach) damage(run, other, BURST_DAMAGE, false, rng, events);
    }
  }
}

function damage(run: Run, zombie: Zombie, amount: number, head: boolean, rng: Rng, events: RunEvent[]): void {
  zombie.hp -= amount;
  zombie.hurt = 0.16;
  if (buildOf(zombie.type).trick === 'rage') zombie.haste = Math.min(3, zombie.haste + 0.5);
  if (zombie.hp <= 0) {
    events.push('pop');
    pop(run, zombie, head, rng, events);
  } else if (buildOf(zombie.type).trick === 'dodge') {
    zombie.x += zombie.x > 0 ? -0.35 : 0.35;
  }
}

function collect(run: Run, balloon: Balloon, rng: Rng, events: RunEvent[]): void {
  run.balloons = run.balloons.filter((other) => other !== balloon);
  run.fx.push({ type: 'puff', x: balloon.x, y: balloon.y, size: 0.7, color: '#ffffff', age: 0 });
  run.fx.push({ type: 'power', x: balloon.x, y: balloon.y, power: balloon.power, age: 0 });
  const power = balloon.power;
  if (isTimed(power)) run.powers[power] = POWER_SECONDS[power];
  else if (power === 'repair') run.fence = Math.min(FENCE_MAX, run.fence + REPAIR_AMOUNT);
  else if (power === 'treasure') run.score += scoreFor(run, TREASURE_POINTS, false);
  else if (power === 'zap') {
    run.shake = 0.25;
    for (const zombie of [...run.zombies]) {
      if (run.zombies.includes(zombie)) damage(run, zombie, ZAP_DAMAGE, false, rng, events);
    }
  } else if (power === 'hammer') {
    const nearest = run.zombies.reduce<Zombie | null>((best, zombie) => (best && best.d <= zombie.d ? best : zombie), null);
    if (nearest) {
      run.shake = 0.25;
      damage(run, nearest, HAMMER_DAMAGE, false, rng, events);
    }
  } else for (const zombie of run.zombies) zombie.d = Math.min(1, zombie.d + SHOVE_BACK);
  if (power === 'rapid') {
    run.reload = 0;
    run.ammo = WEAPONS[run.weapon].mag;
  }
}

function hitCounts(run: Run, head: boolean): void {
  run.hits++;
  if (head) run.headshots++;
  run.streak++;
  run.bestStreak = Math.max(run.bestStreak, run.streak);
}

/**
 * Fire one round at (px, py) on the picture. Nothing happens while the bolt is being worked or a
 * magazine is going in; an empty rifle starts its reload instead. The round strikes the nearest
 * thing under the crosshair: a balloon first (they hang in front of everything), then whichever
 * zombie or board stands closest to the fence. `slop` widens every mark, for a fingertip.
 */
export function shoot(run: Run, px: number, py: number, rng: Rng, slop = 0): RunEvent[] {
  if (run.over || run.stage === 'over' || run.reload > 0 || run.bolt > 0) return [];
  const rapid = run.powers.rapid > 0;
  if (run.ammo <= 0 && !rapid) return reload(run);

  const events: RunEvent[] = ['shot'];
  if (!rapid) run.ammo--;
  const weapon = WEAPONS[run.weapon];
  run.bolt = rapid ? Math.min(RAPID_BOLT, weapon.bolt) : weapon.bolt;
  run.shots++;
  run.fx.push({ type: 'spark', x: px, y: py, age: 0 });

  const balloon = run.balloons.find((b) => Math.hypot(px - b.x, py - b.y) <= BALLOON_RADIUS + slop);
  if (balloon) {
    collect(run, balloon, rng, events);
    hitCounts(run, false);
    events.push('power');
  }
  let struck = balloon ? true : strike(run, px, py, rng, slop, events);

  // A scatter gun always spreads; Blast Rounds make any weapon do it, and wider.
  const spread = Math.max(weapon.spread, run.powers.blast > 0 ? BLAST_RADIUS : 0);
  if (spread > 0 && py > HORIZON_Y - 30) {
    const reach = spread * Math.max(0.4, (py - HORIZON_Y) / 300 + 0.35);
    run.fx.push({ type: 'blast', x: px, y: py, r: reach, age: 0 });
    for (const zombie of [...run.zombies]) {
      if (isFaded(zombie) || !run.zombies.includes(zombie)) continue;
      const figure = figureOf(zombie.type, zombie.x, zombie.d, liftOf(zombie));
      const cx = (figure.left + figure.right) / 2;
      const cy = (figure.top + figure.bottom) / 2;
      if (Math.hypot(px - cx, py - cy) > reach) continue;
      if (!struck) {
        hitCounts(run, false);
        events.push('hit');
        struck = true;
      }
      damage(run, zombie, weapon.body, false, rng, events);
    }
  }

  if (!struck) {
    run.streak = 0;
    run.fx.push({ type: 'label', x: px, y: py - 14, label: 'miss', age: 0 });
    events.push('miss');
  }
  if (run.ammo <= 0 && !rapid) run.reload = weapon.reload;
  return events;
}

/** The one zombie or board the round lands on, if any. True when something was struck. */
function strike(run: Run, px: number, py: number, rng: Rng, slop: number, events: RunEvent[]): boolean {
  // Nearest the fence first: that is the one drawn in front.
  const zombies = [...run.zombies].sort((a, b) => a.d - b.d);
  const boards = [...run.targets].sort((a, b) => a.d - b.d);
  let through = false;

  for (const zombie of zombies) {
    const zone = zoneAt(figureOf(zombie.type, zombie.x, zombie.d, liftOf(zombie)), px, py, slop);
    if (!zone) continue;
    if (isFaded(zombie)) {
      through = true;
      continue;
    }
    const board = boards.find((b) => b.d < zombie.d && boardZoneAt(boardOf(b.x, b.d), px, py, slop));
    if (board) return strikeBoard(run, board, px, py, slop, rng, events);

    const struck = zone === 'head';
    if (struck && zombie.helmet > 0) {
      zombie.helmet--;
      zombie.hurt = 0.16;
      hitCounts(run, false);
      run.fx.push({ type: 'label', x: px, y: py - 14, label: 'clank', age: 0 });
      events.push('clank');
      return true;
    }
    // With Eagle Eye a hit anywhere counts as a head shot.
    const head = struck || run.powers.sharp > 0;
    hitCounts(run, head);
    if (head) run.fx.push({ type: 'label', x: px, y: py - 14, label: 'head', age: 0 });
    events.push(head ? 'head' : 'hit');
    const weapon = WEAPONS[run.weapon];
    damage(run, zombie, (head ? weapon.head : weapon.body) * (run.powers.heavy > 0 ? 2 : 1), head, rng, events);
    return true;
  }

  const board = boards.find((b) => boardZoneAt(boardOf(b.x, b.d), px, py, slop));
  if (board) return strikeBoard(run, board, px, py, slop, rng, events);
  if (through) run.fx.push({ type: 'label', x: px, y: py - 30, label: 'through', age: 0 });
  return false;
}

function strikeBoard(run: Run, target: Target, px: number, py: number, slop: number, rng: Rng, events: RunEvent[]): boolean {
  const board = boardOf(target.x, target.d);
  const bullseye = boardZoneAt(board, px, py, slop) === 'bullseye';
  hitCounts(run, bullseye);
  const points = scoreFor(run, bullseye ? 50 : 20, false);
  run.score += points;
  run.targets = run.targets.filter((other) => other !== target);
  run.bandIn[target.band] = 0.7 + rng() * 0.5;
  run.fx.push({ type: 'puff', x: board.x, y: board.y, size: board.r / 36, color: '#f4e3c1', age: 0 });
  run.fx.push({ type: 'points', x: board.x, y: board.y - board.r - 10, points, age: 0 });
  if (bullseye) run.fx.push({ type: 'label', x: px, y: py - 14, label: 'bullseye', age: 0 });
  events.push(bullseye ? 'head' : 'hit', 'pop');
  return true;
}

// ---------------------------------------------------------------- time passing

function stepZombies(run: Run, dt: number, rng: Rng, events: RunEvent[]): void {
  const frozen = run.powers.freeze > 0;
  for (const zombie of [...run.zombies]) {
    zombie.hurt = Math.max(0, zombie.hurt - dt);
    if (frozen) continue;
    const build = buildOf(zombie.type);
    zombie.age += dt;
    if (build.trick === 'weave') {
      zombie.x = Math.max(-0.95, Math.min(0.95, zombie.lane + Math.sin(zombie.age * 2.2) * 0.26));
    }
    if (build.trick === 'heal') {
      zombie.healIn -= dt;
      if (zombie.healIn <= 0) {
        zombie.healIn = 2.5;
        let healed = false;
        for (const other of run.zombies) {
          if (other === zombie || other.hp >= other.maxHp) continue;
          other.hp = Math.min(other.maxHp, other.hp + 50);
          healed = true;
        }
        if (healed) {
          const spot = project(zombie.x, zombie.d);
          run.fx.push({ type: 'label', x: spot.x, y: spot.y - 130 * spot.scale, label: 'heal', age: 0 });
        }
      }
    }
    if (build.trick === 'call') {
      zombie.healIn -= dt;
      if (zombie.healIn <= 0) {
        zombie.healIn = CALL_EVERY;
        // No rng in here: the sine of its age scatters the newcomers well enough.
        if (run.zombies.length < (zombie.cardboard ? 5 : 40)) addZombie(run, 'green', Math.sin(zombie.age * 7) * 0.85, 1, zombie.cardboard);
      }
    }

    if (zombie.d > 0) {
      // A Hopper waits, then leaps: over two seconds it covers the ground of a steady walk.
      const pace = build.trick === 'hop' ? (zombie.age % HOP_EVERY < HOP_LEAP ? 3.4 : 0.2) : 1;
      const mud = run.powers.slow > 0 ? SLOW_PACE : 1;
      zombie.d = Math.max(0, zombie.d - build.speed * zombie.haste * pace * mud * dt);
      continue;
    }
    if (zombie.cardboard) {
      // Walked the whole range: off it goes, and nobody is bitten.
      run.zombies = run.zombies.filter((other) => other !== zombie);
      continue;
    }
    zombie.biteIn -= dt;
    if (zombie.biteIn <= 0) {
      zombie.biteIn = BITE_EVERY;
      if (run.powers.thorns > 0) damage(run, zombie, THORN_DAMAGE, false, rng, events);
      if (run.powers.shield > 0) continue;
      run.fence = Math.max(0, run.fence - build.bite);
      run.shake = 0.25;
      events.push('bite');
    }
  }
}

function stepBalloons(run: Run, dt: number, rng: Rng): void {
  for (const balloon of run.balloons) {
    balloon.x += balloon.vx * dt;
    balloon.y += balloon.vy * dt;
  }
  run.balloons = run.balloons.filter((b) => b.x > -40 && b.x < VIEW_W + 40 && b.y > -40);
  if (run.stage !== 'fight' && run.stage !== 'intro') return;
  run.balloonIn -= dt * (run.powers.lucky > 0 ? LUCKY_PACE : 1);
  if (run.balloonIn > 0) return;
  run.balloonIn = 11 + rng() * 8;
  const fromLeft = rng() < 0.5;
  spawnBalloonAt(run, randomPower(run, rng), fromLeft ? -30 : VIEW_W + 30, BALLOON_SKY_TOP + rng() * BALLOON_SKY_DEPTH, (fromLeft ? 1 : -1) * (48 + rng() * 22), 0);
}

function stepPractice(run: Run, dt: number, rng: Rng): void {
  for (const target of run.targets) {
    if (target.vx === 0) continue;
    target.x += target.vx * dt;
    if (target.x > 0.85 || target.x < -0.85) {
      target.x = Math.max(-0.85, Math.min(0.85, target.x));
      target.vx = -target.vx;
    }
  }
  run.bandIn.forEach((wait, band) => {
    if (wait <= 0) return;
    run.bandIn[band] = wait - dt;
    if (run.bandIn[band] <= 0) {
      run.bandIn[band] = 0;
      standBoard(run, band, rng);
    }
  });
  run.dummyIn -= dt;
  if (run.dummyIn <= 0) {
    run.dummyIn = 3.2 + rng() * 1.6;
    if (run.zombies.length < 5) {
      const type = run.practiceKinds[Math.floor(rng() * run.practiceKinds.length)] ?? 'green';
      addZombie(run, type, (rng() * 2 - 1) * 0.85, 1, true);
    }
  }
}

function stepWaves(run: Run, dt: number, rng: Rng, events: RunEvent[]): void {
  run.stageTime += dt;
  if (run.stage === 'clear') {
    if (run.stageTime < CLEAR_SECONDS) return;
    run.wave++;
    beginWave(run, rng);
    events.push('wave');
    return;
  }
  if (run.stage === 'intro' && run.stageTime >= INTRO_SECONDS) run.stage = 'fight';

  if (run.powers.freeze <= 0) run.waveTime += dt;
  while (run.queue.length > 0 && run.queue[0].at <= run.waveTime) {
    const spawn = run.queue.shift();
    if (!spawn) break;
    addZombie(run, spawn.type, spawn.x, 1, false);
    if (KINDS[spawn.type].special) {
      // Called out as it steps on, so the player knows this one is not part of the usual wave.
      const spot = project(spawn.x, 1);
      run.fx.push({ type: 'label', x: spot.x, y: spot.y, label: 'special', age: 0 });
    }
  }

  if (run.fence <= 0) {
    run.stage = 'over';
    run.over = true;
    events.push('over');
    return;
  }
  if (run.queue.length === 0 && run.zombies.length === 0) {
    run.stage = 'clear';
    run.stageTime = 0;
    run.score += waveBonus(run.wave);
    run.fence = Math.min(FENCE_MAX, run.fence + WAVE_REPAIR);
    events.push('clear');
  }
}

/** Points for clearing a wave. */
export function waveBonus(wave: number): number {
  return 50 * wave;
}

/** Move the run on by `dt` seconds. */
export function stepRun(run: Run, dt: number, rng: Rng): RunEvent[] {
  if (run.over) return [];
  const events: RunEvent[] = [];
  run.time += dt;
  run.bolt = Math.max(0, run.bolt - dt);
  run.shake = Math.max(0, run.shake - dt);
  if (run.reload > 0) {
    run.reload = Math.max(0, run.reload - dt);
    if (run.reload === 0) {
      run.ammo = WEAPONS[run.weapon].mag;
      events.push('reloaded');
    }
  }
  // The freeze runs down before the zombies move, so the step it ends in is already a moving one.
  for (const power of TIMED_POWERS) run.powers[power] = Math.max(0, run.powers[power] - dt);
  for (const fx of run.fx) fx.age += dt;
  run.fx = run.fx.filter((fx) => fx.age < FX_SECONDS[fx.type]);

  stepZombies(run, dt, rng, events);
  stepBalloons(run, dt, rng);
  if (run.mode === 'practice') stepPractice(run, dt, rng);
  else stepWaves(run, dt, rng, events);
  return events;
}
