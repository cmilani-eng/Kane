/**
 * Horror Hub — the rules, with no Phaser, Three.js or browser code: the four stories, their maps,
 * how the player and the monster move, and the scare meter. Distances are metres, angles radians.
 *
 * Every story is the same job (find the things, then reach the door) against a monster with a
 * different rule, called its brain:
 *  - statue:  stands still while you look at him, and walks up when you do not;
 *  - hunter:  walks the rooms, and runs after you when he sees you, until he loses you;
 *  - watcher: never walks. He appears somewhere he can see you, and looking back fills the meter.
 * The creature in the last story swaps between all three.
 *
 * Called by: ./HorrorHubScene.ts, ./horrorWorld.ts
 * Tested by: ./horrorRules.test.ts
 */

export const CELL = 3;
export const PLAYER_SPEED = 3.3;
export const MAX_SCARE = 100;
const PLAYER_RADIUS = 0.45;
/** The most the camera may look up or down. */
const MAX_PITCH = 1.2;
const PICK_UP_AT = 1.5;
/** The door is set in the wall, so its centre is further away than a thing on the floor. */
const DOOR_AT = 2.4;
/** A statue or a hunter this close has caught you. Just short of half a corridor, so you can squeeze past. */
const TOUCH_AT = 0.9;
/** How far a hunter or a watcher can see. */
const SIGHT = 16;
/** A hunter still knows where you are for this long after losing sight of you. */
const MEMORY = 3.5;
/** How long a watcher stays before moving on, and how long he lets you stare at him. */
const WATCH_TIME = 8;
const STARE_TIME = 2.5;
/** How long the last creature keeps one brain, and how long it waits after changing. */
const CHANGE_EVERY = 16;
const CHANGE_WAIT = 2;
/** Everyone gets a head start. */
const HEAD_START = 5;

export type StoryId = 'static' | 'inside' | 'watching' | 'unknown';
export type Brain = 'statue' | 'hunter' | 'watcher';

export interface Story {
  readonly id: StoryId;
  /** The youngest age it is meant for. */
  readonly age: number;
  /** How scary it is, out of 4: the scare meter on its picture. */
  readonly level: 1 | 2 | 3 | 4;
  readonly brains: readonly Brain[];
  /** How many things to find. The map has more places than this, so each go is different. */
  readonly items: number;
  /** His speed when he is after you, and when he is only wandering. */
  readonly run: number;
  readonly walk: number;
  /** Meter points a second: the most he can add, and what being out of his sight takes off. */
  readonly rise: number;
  readonly fall: number;
  /** He scares you from this far away. */
  readonly reach: number;
  /** Getting caught ends with his face in yours. Off for the youngest. */
  readonly jump: boolean;
  /** Whether an arrow points at the next thing to find. */
  readonly arrow: boolean;
  /** `#` wall, `.` floor, `o` furniture (blocks feet, not eyes), `S` you, `M` him, `I` a thing, `D` door. */
  readonly map: readonly string[];
}

export const STORIES: readonly Story[] = [
  {
    id: 'static',
    age: 6,
    level: 1,
    brains: ['statue'],
    items: 4,
    run: 1.3,
    walk: 1.3,
    rise: 14,
    fall: 14,
    reach: 7,
    jump: false,
    arrow: true,
    map: [
      '#############',
      '#S..#...#..I#',
      '#...#.I.#...#',
      '#.......o...#',
      '#.oo.#####..#',
      '#....#I..#.##',
      '##.#.#...#..#',
      '#I.#...o....#',
      '#..##.##.oo.#',
      '#.....M#...I#',
      '#.I.o..#....D',
      '#############',
    ],
  },
  {
    id: 'inside',
    age: 8,
    level: 2,
    brains: ['hunter'],
    items: 4,
    run: 2.4,
    walk: 1.4,
    rise: 18,
    fall: 9,
    reach: 7,
    jump: true,
    arrow: true,
    map: [
      '###############',
      '#S..#..I.#...I#',
      '#...#.oo...o..#',
      '#.......#.....#',
      '##.##.###.##.##',
      '#...........o.#',
      '#.o.#.###.#...#',
      '#I..#.#M#.#..I#',
      '##.##.#.#.##.##',
      '#.............#',
      '#.oo.#.#..oo..#',
      '#I...#I#.....ID',
      '###############',
    ],
  },
  {
    id: 'watching',
    age: 10,
    level: 3,
    brains: ['watcher'],
    items: 5,
    run: 0,
    walk: 0,
    rise: 26,
    fall: 6,
    reach: SIGHT,
    jump: true,
    arrow: true,
    map: [
      '###############',
      '#S....#.....I.#',
      '#.....#.......#',
      '#..o.....o..o.#',
      '#....I#.......#',
      '##.####.###.###',
      '#I..#..I..#..I#',
      '#...#..o..#...#',
      '#......M......#',
      '#...#..o..#...#',
      '##.####.###.###',
      '#..o..#....o..#',
      '#I......I.....D',
      '###############',
    ],
  },
  {
    id: 'unknown',
    age: 10,
    level: 4,
    brains: ['hunter', 'statue', 'watcher'],
    items: 6,
    run: 3.0,
    walk: 2,
    rise: 34,
    fall: 5,
    reach: 11,
    jump: true,
    arrow: false,
    map: [
      '#################',
      '#S..#....I#....I#',
      '#...#.oo..#.oo..#',
      '#.....oo....oo..#',
      '###.###.####.##.#',
      '#I....#.#..#....#',
      '#.ooo.#.#.I#.oo.#',
      '#.....#.#..#.oo.#',
      '##.##......#....#',
      '#..##.##.###.####',
      '#.I#...#........#',
      '#..#.o.#.oo.oo..#',
      '#....M...oo.oo.I#',
      '#..#.I.#........D',
      '#################',
    ],
  },
];

export interface Point {
  x: number;
  z: number;
}

export interface Cell {
  readonly col: number;
  readonly row: number;
}

export interface Item extends Point {
  got: boolean;
}

/** What just happened, for the sounds and the words on screen. */
export type GameEvent = 'item' | 'door' | 'spotted' | 'appear' | 'change' | 'won' | 'lost';

export interface Game {
  readonly story: Story;
  readonly player: Point & { yaw: number; pitch: number };
  readonly him: Point & {
    yaw: number;
    /** Which of the story's brains he is using. */
    brain: number;
    walking: boolean;
    /** Seconds before he does anything. */
    wait: number;
    /** Hunter: seconds he still knows where you are, and where he is wandering to. */
    memory: number;
    goal: Cell | null;
    /** Watcher: seconds until he moves on, and how long you have been staring. */
    stay: number;
    stare: number;
    /** Seconds until the last creature changes. */
    change: number;
  };
  readonly items: Item[];
  readonly door: Point;
  scare: number;
  outcome: 'playing' | 'won' | 'lost';
  readonly random: () => number;
}

export interface MoveInput {
  /** -1..1, forwards and to the right. */
  readonly ahead: number;
  readonly side: number;
  /** Half the width of the player's view, so "looking at him" means he is on the screen. */
  readonly halfView: number;
}

const STEPS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

export const cellOf = (p: Point): Cell => ({ col: Math.floor(p.x / CELL), row: Math.floor(p.z / CELL) });
export const middleOf = (c: Cell): Point => ({ x: (c.col + 0.5) * CELL, z: (c.row + 0.5) * CELL });
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

export function tileAt(story: Story, { col, row }: Cell): string {
  return story.map[row]?.[col] ?? '#';
}

export function isWall(story: Story, cell: Cell): boolean {
  const tile = tileAt(story, cell);
  return tile === '#' || tile === 'D';
}

export function isFloor(story: Story, cell: Cell): boolean {
  return !isWall(story, cell) && tileAt(story, cell) !== 'o';
}

/** Every cell with one of these tiles. */
export function cellsWith(story: Story, tiles: string): Cell[] {
  const found: Cell[] = [];
  story.map.forEach((line, row) => {
    [...line].forEach((tile, col) => {
      if (tiles.includes(tile)) found.push({ col, row });
    });
  });
  return found;
}

/** Whether nothing but furniture stands between two points. */
export function canSee(story: Story, a: Point, b: Point): boolean {
  const steps = Math.ceil(distance(a, b) / 0.2);
  for (let i = 1; i < steps; i++) {
    const k = i / steps;
    if (isWall(story, cellOf({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }))) return false;
  }
  return true;
}

/** The way from a point to another, as an angle off the way the player faces: 0 ahead, positive to the right. */
export function bearing(player: Game['player'], to: Point): number {
  const angle = Math.atan2(to.x - player.x, -(to.z - player.z)) + player.yaw;
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/** Steps on foot from every reachable cell to `to`, by `row,col`. */
function stepsTo(story: Story, to: Cell): Map<string, number> {
  const steps = new Map([[`${to.row},${to.col}`, 0]]);
  const queue = [to];
  for (const cell of queue) {
    const next = steps.get(`${cell.row},${cell.col}`)! + 1;
    for (const [dc, dr] of STEPS) {
      const near = { col: cell.col + dc, row: cell.row + dr };
      const key = `${near.row},${near.col}`;
      if (steps.has(key) || !isFloor(story, near)) continue;
      steps.set(key, next);
      queue.push(near);
    }
  }
  return steps;
}

/** How many cells apart two places are on foot, or null when there is no way. */
export function walkLength(story: Story, from: Cell, to: Cell): number | null {
  return stepsTo(story, to).get(`${from.row},${from.col}`) ?? null;
}

function nextCell(story: Story, from: Cell, to: Cell): Cell {
  const steps = stepsTo(story, to);
  let best = from;
  let least = steps.get(`${from.row},${from.col}`) ?? Infinity;
  for (const [dc, dr] of STEPS) {
    const near = { col: from.col + dc, row: from.row + dr };
    const count = steps.get(`${near.row},${near.col}`) ?? Infinity;
    if (count < least) [best, least] = [near, count];
  }
  return best;
}

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)]!;

export function createGame(story: Story, random: () => number = Math.random): Game {
  const spots = cellsWith(story, 'I');
  while (spots.length > story.items) spots.splice(Math.floor(random() * spots.length), 1);
  const start = middleOf(cellsWith(story, 'S')[0]!);
  return {
    story,
    // Facing into the building: the start is always in the top left corner.
    player: { ...start, yaw: -Math.PI * 0.75, pitch: 0 },
    him: {
      ...middleOf(cellsWith(story, 'M')[0]!),
      yaw: 0,
      brain: 0,
      walking: false,
      wait: HEAD_START,
      memory: 0,
      goal: null,
      stay: 0,
      stare: 0,
      change: CHANGE_EVERY,
    },
    items: spots.map((cell) => ({ ...middleOf(cell), got: false })),
    door: middleOf(cellsWith(story, 'D')[0]!),
    scare: 0,
    outcome: 'playing',
    random,
  };
}

export const itemsLeft = (game: Game): number => game.items.filter((item) => !item.got).length;
export const brainOf = (game: Game): Brain => game.story.brains[game.him.brain]!;

/** Turn the player's head. */
export function look(game: Game, yaw: number, pitch: number): void {
  game.player.yaw += yaw;
  game.player.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, game.player.pitch + pitch));
}

/** Where the arrow points: the nearest thing still to find, then the door. */
export function nextTarget(game: Game): Point {
  const left = game.items.filter((item) => !item.got);
  if (!left.length) return game.door;
  return left.reduce((a, b) => (distance(game.player, b) < distance(game.player, a) ? b : a));
}

function blocked(story: Story, x: number, z: number): boolean {
  const r = PLAYER_RADIUS;
  return [
    [x - r, z - r],
    [x + r, z - r],
    [x - r, z + r],
    [x + r, z + r],
  ].some(([cx, cz]) => !isFloor(story, cellOf({ x: cx!, z: cz! })));
}

function movePlayer({ story, player }: Game, input: MoveInput, dt: number): void {
  // A diagonal is no faster than walking straight.
  const step = (PLAYER_SPEED * dt) / Math.max(1, Math.hypot(input.ahead, input.side));
  const sin = Math.sin(player.yaw);
  const cos = Math.cos(player.yaw);
  const x = player.x + (-sin * input.ahead + cos * input.side) * step;
  const z = player.z + (-cos * input.ahead - sin * input.side) * step;
  // One direction at a time, so he slides along a wall instead of sticking to it.
  if (!blocked(story, x, player.z)) player.x = x;
  if (!blocked(story, player.x, z)) player.z = z;
}

function walkHim(game: Game, to: Cell, speed: number, dt: number): void {
  const { him, story, player } = game;
  const here = cellOf(him);
  const next = nextCell(story, here, to);
  const there = cellOf(player);
  const sameRoom = here.col === there.col && here.row === there.row;
  const target = sameRoom ? player : middleOf(next);
  const gap = distance(him, target);
  if (gap < 0.01) return;
  const step = Math.min(gap, speed * dt);
  him.yaw = Math.atan2(target.x - him.x, target.z - him.z);
  him.x += ((target.x - him.x) / gap) * step;
  him.z += ((target.z - him.z) / gap) * step;
  him.walking = true;
}

/** Puts the watcher somewhere he can see the player from, behind them if there is such a place. */
function appear(game: Game, halfView: number): void {
  const { story, player, him } = game;
  const seen = cellsWith(story, '.SMI')
    .map(middleOf)
    .filter((p) => distance(p, player) >= 5 && distance(p, player) <= SIGHT - 3 && canSee(story, p, player));
  const behind = seen.filter((p) => Math.abs(bearing(player, p)) > halfView);
  const spots = behind.length ? behind : seen;
  // With nowhere to stand (a tight corner) he waits where he is.
  if (spots.length) Object.assign(him, pick(spots, game.random));
  him.stay = WATCH_TIME;
  him.stare = 0;
}

function stepHim(game: Game, looking: boolean, sees: boolean, input: MoveInput, dt: number): GameEvent[] {
  const { story, him, player } = game;
  const events: GameEvent[] = [];
  him.walking = false;

  if (him.wait > 0) {
    him.wait -= dt;
    return events;
  }
  if (story.brains.length > 1) {
    him.change -= dt;
    if (him.change <= 0) {
      him.brain = (him.brain + 1) % story.brains.length;
      Object.assign(him, { change: CHANGE_EVERY, wait: CHANGE_WAIT, memory: 0, goal: null, stay: 0, stare: 0 });
      return ['change'];
    }
  }

  const faceYou = (): void => {
    him.yaw = Math.atan2(player.x - him.x, player.z - him.z);
  };
  switch (brainOf(game)) {
    case 'statue':
      if (looking) faceYou();
      else walkHim(game, cellOf(player), story.run * (story.brains.length > 1 ? 0.8 : 1), dt);
      break;
    case 'hunter': {
      if (sees) {
        if (him.memory <= 0) events.push('spotted');
        him.memory = MEMORY;
      } else him.memory -= dt;
      if (him.memory > 0) {
        him.goal = null;
        walkHim(game, cellOf(player), story.run, dt);
        break;
      }
      const here = cellOf(him);
      if (!him.goal || (him.goal.col === here.col && him.goal.row === here.row)) {
        him.goal = pick(cellsWith(story, '.SMI'), game.random);
      }
      walkHim(game, him.goal, story.walk, dt);
      break;
    }
    case 'watcher':
      him.stay -= dt;
      if (looking) him.stare += dt;
      if (him.stare > STARE_TIME || (him.stay <= 0 && !looking)) {
        appear(game, input.halfView);
        events.push('appear');
      }
      faceYou();
  }
  return events;
}

/** Meter points a second right now: more the closer he is, less when he cannot see you. */
function scareRate(game: Game, looking: boolean, sees: boolean): number {
  const { story, him, player } = game;
  if (him.wait > 0 || !sees) return -story.fall;
  if (brainOf(game) === 'watcher') return looking ? story.rise : story.rise * 0.2;
  const near = 1 - distance(him, player) / story.reach;
  return near > 0 ? story.rise * near : -story.fall;
}

export function stepGame(game: Game, input: MoveInput, dt: number): GameEvent[] {
  if (game.outcome !== 'playing') return [];
  const { story, player, him } = game;
  movePlayer(game, input, dt);

  const events: GameEvent[] = [];
  for (const item of game.items) {
    if (item.got || distance(item, player) > PICK_UP_AT) continue;
    item.got = true;
    events.push(itemsLeft(game) ? 'item' : 'door');
  }
  if (!itemsLeft(game) && distance(game.door, player) < DOOR_AT) {
    game.outcome = 'won';
    return [...events, 'won'];
  }

  const sees = distance(him, player) < SIGHT && canSee(story, him, player);
  const looking = sees && Math.abs(bearing(player, him)) < input.halfView;
  events.push(...stepHim(game, looking, sees, input, dt));

  game.scare = Math.max(0, Math.min(MAX_SCARE, game.scare + scareRate(game, looking, sees) * dt));
  const touched = him.wait <= 0 && brainOf(game) !== 'watcher' && distance(him, player) < TOUCH_AT;
  if (touched || game.scare >= MAX_SCARE) {
    game.scare = MAX_SCARE;
    game.outcome = 'lost';
    events.push('lost');
  }
  return events;
}
