/**
 * Zombie Run — the Zombie Index: every kind of zombie. The normal ones come in wave order: wave 1
 * has only the first kind, wave 2 adds the second, and so on. Every fifth wave brings a boss
 * instead. The special ones come by chance (see zombieWaves.ts). Every kind has a class: tricky,
 * tough or weird.
 * No browser or Phaser code here, so the rules, the pictures and the index page all read one table.
 *
 * Called by: ./zombieWaves.ts, ./zombieRules.ts, ./zombieArt.ts, ./zombieIndexArt.ts, ./zombieStore.ts
 * Tested by: ./zombieKinds.test.ts
 */

/**
 * The normal zombies, in the order the waves bring them in: one new kind a wave, except on a
 * boss wave (see zombieWaves.ts).
 */
export const NORMAL_IDS = [
  'green',
  'blue',
  'yellow',
  'white',
  'orange',
  'purple',
  'brown',
  'red',
  'pink',
  'navy',
  'grey',
  'black',
  'teal',
  'magenta',
  'gold',
] as const;

/** A boss comes every `BOSS_EVERY` waves: these, in this order, then round again. */
export const BOSS_EVERY = 5;
export const BOSS_IDS = ['rainbow', 'jelly', 'titan', 'disco', 'frost', 'twister', 'shadow', 'magma', 'ghost', 'surgeon'] as const;

/**
 * The special zombies. They are in no wave's line-up: every wave has an even chance of sending
 * one of them, picked at random (see zombieWaves.ts).
 */
export const SPECIAL_IDS = ['ninja', 'vampire', 'knight', 'robot', 'clown', 'pinata', 'pirate', 'yeti', 'astronaut', 'chef', 'wizard', 'fairy', 'viking', 'cowboy'] as const;

/** Every kind, in index order: the normal ones, then the bosses, then the special ones. */
export const KIND_IDS = [...NORMAL_IDS, ...BOSS_IDS, ...SPECIAL_IDS] as const;
export type KindId = (typeof KIND_IDS)[number];

/** What sort of trouble a kind is. The index tells it even before the kind has been met. */
export const CLASS_IDS = ['tricky', 'tough', 'weird'] as const;
export type ZombieClass = (typeof CLASS_IDS)[number];

/** What a kind does that the others do not. */
export type Trick =
  /** Nothing special: its numbers are what set it apart. */
  | 'none'
  /** Sways from side to side as it comes. */
  | 'weave'
  /** Turns see-through now and then; shots pass through it while it is. */
  | 'fade'
  /** Speeds up every time it is hit. */
  | 'rage'
  /** Pops into two small fast ones. */
  | 'split'
  /** A bucket on its head soaks up the first headshots. */
  | 'helmet'
  /** Crawls: a low, small target. */
  | 'crawl'
  /** Patches up the other zombies while it lives. */
  | 'heal'
  /** Waits, then leaps forward. */
  | 'hop'
  /** Pops in a cloud that hurts the zombies close by. */
  | 'burst'
  /** Jumps aside when a hit does not pop it. */
  | 'dodge'
  /** Calls green zombies onto the field while it lives. */
  | 'call'
  /** Drops a power-up when popped. */
  | 'loot';

export interface Kind {
  readonly id: KindId;
  /** The wave this kind first appears in. A special zombie can turn up from wave 1. */
  readonly wave: number;
  readonly class: ZombieClass;
  /** Not in the wave line-up: it comes by chance, at most one a wave. */
  readonly special?: true;
  readonly hp: number;
  /** Field lengths per second: 0.05 crosses the field in 20 seconds. */
  readonly speed: number;
  /** Height against a plain zombie. */
  readonly size: number;
  /** Fence damage per bite. */
  readonly bite: number;
  readonly points: number;
  readonly trick: Trick;
  /** Share of an ordinary wave, against the others. 0 means it only comes when the wave sends for it. */
  readonly weight: number;
  /** The most of this kind one wave may hold. */
  readonly cap: number;
  /** How many arrive in the wave that introduces it. */
  readonly debut: number;
  /** A giant that comes alone on a boss wave, tougher each time round, and drops a power-up. */
  readonly boss?: true;
  readonly skin: string;
  readonly dark: string;
  readonly shirt: string;
}

type KindSpec = Omit<Kind, 'id' | 'wave'>;

const SPECS: Record<KindId, KindSpec> = {
  green: { class: 'tough', hp: 100, speed: 0.05, size: 1, bite: 5, points: 10, trick: 'none', weight: 6, cap: 99, debut: 6, skin: '#7ed957', dark: '#3f8f2b', shirt: '#6b5b4a' },
  blue: { class: 'tricky', hp: 50, speed: 0.095, size: 0.92, bite: 4, points: 15, trick: 'none', weight: 4, cap: 99, debut: 3, skin: '#62b6ff', dark: '#2a6fc0', shirt: '#f2f2f2' },
  yellow: { class: 'tricky', hp: 100, speed: 0.06, size: 1, bite: 5, points: 20, trick: 'weave', weight: 3, cap: 99, debut: 3, skin: '#ffe14d', dark: '#b8930f', shirt: '#7a4fd0' },
  white: { class: 'weird', hp: 100, speed: 0.06, size: 0.95, bite: 5, points: 25, trick: 'hop', weight: 2.5, cap: 99, debut: 3, skin: '#f1f3f7', dark: '#9aa3b5', shirt: '#e2574c' },
  orange: { class: 'tough', hp: 400, speed: 0.032, size: 1.45, bite: 12, points: 40, trick: 'none', weight: 1.5, cap: 6, debut: 2, skin: '#ff9a3d', dark: '#b85a0e', shirt: '#3d4a5c' },
  purple: { class: 'tricky', hp: 100, speed: 0.055, size: 1, bite: 6, points: 30, trick: 'fade', weight: 2.5, cap: 99, debut: 3, skin: '#b48cff', dark: '#6a3fc4', shirt: '#2c2350' },
  brown: { class: 'weird', hp: 150, speed: 0.045, size: 1.1, bite: 6, points: 25, trick: 'burst', weight: 2, cap: 99, debut: 3, skin: '#b98557', dark: '#6e4526', shirt: '#5d7a3a' },
  red: { class: 'tough', hp: 250, speed: 0.045, size: 1.05, bite: 8, points: 30, trick: 'rage', weight: 2, cap: 99, debut: 3, skin: '#ff5d5d', dark: '#b01f2a', shirt: '#2b2b33' },
  frost: { class: 'tough', hp: 1000, speed: 0.02, size: 2.1, bite: 30, points: 350, trick: 'hop', weight: 0, cap: 1, debut: 1, boss: true, skin: '#dff3ff', dark: '#8fb8d6', shirt: '#3d6fb8' },
  pink: { class: 'weird', hp: 150, speed: 0.045, size: 1.12, bite: 6, points: 25, trick: 'split', weight: 2, cap: 8, debut: 3, skin: '#ff8fd0', dark: '#c2408f', shirt: '#4a7a8c' },
  navy: { class: 'tricky', hp: 150, speed: 0.055, size: 1, bite: 6, points: 35, trick: 'dodge', weight: 2, cap: 99, debut: 3, skin: '#4c63c9', dark: '#24317a', shirt: '#1d2240' },
  grey: { class: 'tough', hp: 200, speed: 0.045, size: 1, bite: 7, points: 35, trick: 'helmet', weight: 2, cap: 99, debut: 3, skin: '#b9c2cc', dark: '#6b7783', shirt: '#8a4b2a' },
  black: { class: 'tricky', hp: 50, speed: 0.085, size: 0.85, bite: 5, points: 30, trick: 'crawl', weight: 2.5, cap: 99, debut: 3, skin: '#4a4f5e', dark: '#1d2029', shirt: '#30343f' },
  shadow: { class: 'tough', hp: 1000, speed: 0.016, size: 2.2, bite: 30, points: 400, trick: 'call', weight: 0, cap: 1, debut: 1, boss: true, skin: '#8d7ab8', dark: '#3a2f5c', shirt: '#15101f' },
  teal: { class: 'weird', hp: 150, speed: 0.04, size: 1, bite: 4, points: 40, trick: 'heal', weight: 1, cap: 3, debut: 2, skin: '#3fd6c4', dark: '#14897b', shirt: '#ffffff' },
  magenta: { class: 'weird', hp: 200, speed: 0.035, size: 1.05, bite: 5, points: 45, trick: 'call', weight: 1, cap: 2, debut: 1, skin: '#e85ad8', dark: '#8f2485', shirt: '#2e1a3d' },
  gold: { class: 'weird', hp: 100, speed: 0.1, size: 0.95, bite: 2, points: 60, trick: 'loot', weight: 0.5, cap: 2, debut: 1, skin: '#ffd23f', dark: '#b8860b', shirt: '#7a1f1f' },
  rainbow: { class: 'tough', hp: 1000, speed: 0.018, size: 2.3, bite: 30, points: 300, trick: 'none', weight: 0, cap: 1, debut: 1, boss: true, skin: '#9be36b', dark: '#3f8f2b', shirt: '#ff5d5d' },
  jelly: { class: 'weird', hp: 1000, speed: 0.017, size: 2.2, bite: 30, points: 600, trick: 'split', weight: 0, cap: 1, debut: 1, boss: true, skin: '#ff6f9c', dark: '#b0306a', shirt: '#7a2f5c' },
  disco: { class: 'tricky', hp: 1000, speed: 0.015, size: 2.1, bite: 30, points: 650, trick: 'dodge', weight: 0, cap: 1, debut: 1, boss: true, skin: '#74e0a0', dark: '#2f8f5c', shirt: '#d94fd0' },
  titan: { class: 'tough', hp: 1000, speed: 0.017, size: 2.2, bite: 30, points: 325, trick: 'helmet', weight: 0, cap: 1, debut: 1, boss: true, skin: '#9fb39a', dark: '#566b52', shirt: '#6b4a2f' },
  twister: { class: 'tricky', hp: 1000, speed: 0.017, size: 2.1, bite: 30, points: 375, trick: 'weave', weight: 0, cap: 1, debut: 1, boss: true, skin: '#6fe3ff', dark: '#1f8fb0', shirt: '#ffd23f' },
  magma: { class: 'tough', hp: 1000, speed: 0.014, size: 2.2, bite: 30, points: 450, trick: 'rage', weight: 0, cap: 1, debut: 1, boss: true, skin: '#ff7043', dark: '#8a2a12', shirt: '#33201c' },
  ghost: { class: 'tricky', hp: 1000, speed: 0.018, size: 2.1, bite: 30, points: 500, trick: 'fade', weight: 0, cap: 1, debut: 1, boss: true, skin: '#e8e4ff', dark: '#8f86c9', shirt: '#5a4fa3' },
  surgeon: { class: 'weird', hp: 1000, speed: 0.016, size: 2.2, bite: 30, points: 550, trick: 'heal', weight: 0, cap: 1, debut: 1, boss: true, skin: '#a8f0c6', dark: '#2f9a6a', shirt: '#f4fbff' },
  ninja: { class: 'tricky', special: true, hp: 150, speed: 0.085, size: 0.95, bite: 6, points: 80, trick: 'dodge', weight: 0, cap: 1, debut: 1, skin: '#e3cfa4', dark: '#14151c', shirt: '#14151c' },
  vampire: { class: 'tricky', special: true, hp: 200, speed: 0.06, size: 1.05, bite: 8, points: 80, trick: 'fade', weight: 0, cap: 1, debut: 1, skin: '#c9d6c2', dark: '#5b6b57', shirt: '#8f1d2c' },
  knight: { class: 'tough', special: true, hp: 400, speed: 0.035, size: 1.2, bite: 10, points: 100, trick: 'helmet', weight: 0, cap: 1, debut: 1, skin: '#a8c28a', dark: '#5f7a45', shirt: '#7f8fa3' },
  robot: { class: 'tough', special: true, hp: 500, speed: 0.03, size: 1.3, bite: 12, points: 100, trick: 'none', weight: 0, cap: 1, debut: 1, skin: '#8fa3ad', dark: '#4d5a63', shirt: '#56616b' },
  clown: { class: 'weird', special: true, hp: 150, speed: 0.05, size: 1.1, bite: 6, points: 80, trick: 'split', weight: 0, cap: 1, debut: 1, skin: '#fff5e6', dark: '#e0662a', shirt: '#3fa7ff' },
  pinata: { class: 'weird', special: true, hp: 250, speed: 0.045, size: 1.05, bite: 4, points: 120, trick: 'loot', weight: 0, cap: 1, debut: 1, skin: '#c6f24e', dark: '#7a9a1f', shirt: '#ff4f8b' },
  pirate: { class: 'tricky', special: true, hp: 200, speed: 0.065, size: 1.05, bite: 7, points: 80, trick: 'weave', weight: 0, cap: 1, debut: 1, skin: '#9fd18b', dark: '#4f7f3f', shirt: '#b3312c' },
  yeti: { class: 'tough', special: true, hp: 300, speed: 0.035, size: 1.35, bite: 12, points: 100, trick: 'rage', weight: 0, cap: 1, debut: 1, skin: '#eef6ff', dark: '#8fb0d0', shirt: '#cfe3f5' },
  astronaut: { class: 'weird', special: true, hp: 200, speed: 0.06, size: 1, bite: 6, points: 90, trick: 'hop', weight: 0, cap: 1, debut: 1, skin: '#8fdc7a', dark: '#3f8f2b', shirt: '#f1f3f7' },
  wizard: { class: 'weird', special: true, hp: 200, speed: 0.035, size: 1.05, bite: 5, points: 110, trick: 'call', weight: 0, cap: 1, debut: 1, skin: '#a7b8f0', dark: '#4a3f9a', shirt: '#5b3fa8' },
  fairy: { class: 'weird', special: true, hp: 150, speed: 0.05, size: 0.9, bite: 4, points: 100, trick: 'heal', weight: 0, cap: 1, debut: 1, skin: '#f7b6e6', dark: '#b0559a', shirt: '#8fe3c0' },
  viking: { class: 'tough', special: true, hp: 350, speed: 0.04, size: 1.25, bite: 11, points: 100, trick: 'helmet', weight: 0, cap: 1, debut: 1, skin: '#d9b38c', dark: '#8a5a2b', shirt: '#7a4a2a' },
  cowboy: { class: 'tricky', special: true, hp: 150, speed: 0.075, size: 1, bite: 6, points: 80, trick: 'dodge', weight: 0, cap: 1, debut: 1, skin: '#c4d98a', dark: '#6b7f3a', shirt: '#b5651d' },
  chef: { class: 'weird', special: true, hp: 200, speed: 0.05, size: 1.1, bite: 6, points: 80, trick: 'burst', weight: 0, cap: 1, debut: 1, skin: '#b9e08a', dark: '#5f8a36', shirt: '#ffffff' },
};

/** The wave each kind first appears in: every `BOSS_EVERY`th wave brings the next boss, every other wave the next normal kind. */
function firstWaves(): Record<KindId, number> {
  // A special zombie can turn up from wave 1.
  const waves = Object.fromEntries(SPECIAL_IDS.map((id) => [id, 1])) as Record<KindId, number>;
  BOSS_IDS.forEach((id, index) => {
    waves[id] = BOSS_EVERY * (index + 1);
  });
  let wave = 0;
  for (const id of NORMAL_IDS) {
    wave += (wave + 1) % BOSS_EVERY === 0 ? 2 : 1;
    waves[id] = wave;
  }
  return waves;
}

const FIRST_WAVES = firstWaves();

export const KINDS: Readonly<Record<KindId, Kind>> = Object.fromEntries(
  KIND_IDS.map((id) => [id, { id, wave: FIRST_WAVES[id], ...SPECS[id] }]),
) as Record<KindId, Kind>;

/** A Pink Splitter's two halves. Not a kind of its own: it has no page in the index. */
export type ZombieType = KindId | 'mini';

export interface Build {
  readonly hp: number;
  readonly speed: number;
  readonly size: number;
  readonly bite: number;
  readonly points: number;
  readonly trick: Trick;
  readonly boss?: true;
  readonly special?: true;
  readonly skin: string;
  readonly dark: string;
  readonly shirt: string;
}

const MINI: Build = { hp: 50, speed: 0.085, size: 0.62, bite: 3, points: 10, trick: 'none', skin: '#ffb3e0', dark: '#c2408f', shirt: '#4a7a8c' };

export function buildOf(type: ZombieType): Build {
  return type === 'mini' ? MINI : KINDS[type];
}

/** The kind a zombie is filed under in the index: a mini belongs to the Splitter. */
export function indexKindOf(type: ZombieType): KindId {
  return type === 'mini' ? 'pink' : type;
}

export function isKindId(value: unknown): value is KindId {
  return typeof value === 'string' && (KIND_IDS as readonly string[]).includes(value);
}

/** 1 to 5 pips for the index page, from the slowest / weakest kind to the fastest / toughest. */
export function pips(value: number, steps: readonly [number, number, number, number]): number {
  return 1 + steps.filter((step) => value >= step).length;
}
export const hpPips = (kind: Kind): number => pips(kind.hp, [100, 200, 400, 1000]);
export const speedPips = (kind: Kind): number => pips(kind.speed, [0.04, 0.055, 0.08, 0.095]);
export const bitePips = (kind: Kind): number => pips(kind.bite, [4, 6, 10, 20]);
